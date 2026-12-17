// Folder Edition's v1 paths remain valid. A v2 marker also binds the owner,
// conversation, tip and timestamp to the content. It is an edit guard, not a signature.
async function digest(data) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}
async function readFile(dir, name) {
    try { return await (await dir.getFileHandle(name)).getFile(); }
    catch (e) { if (e.name !== 'NotFoundError') throw e; return null; }
}
const editConflict = () => Error('检测到同名文件或手动编辑，已保护原文件。请换目录或先将旧文件改名。');
const stale = () => Error('本地记录更新或版本冲突，已跳过旧版本。请刷新后再试。');
const failedCreates = new WeakMap();
const seenVersions = new WeakMap();

async function readText(dir, name) {
    const file = await readFile(dir, name);
    if (!file) return null;
    try { return new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(await file.arrayBuffer()); }
    catch { throw editConflict(); }
}
async function parseRecord(text, format='md') {
    if (format === 'json') {
        // Preserve the serialized body verbatim, including whitespace, when verifying edits.
        const header = /^\{"_folder":"v2 (\d+) ([a-f0-9]{64}) ([\w.-]{1,150}) ([a-f0-9]{64})",\n/.exec(text);
        if (!header) throw editConflict();
        text = '<!-- folder-v2 '+header.slice(1).join(' ')+' -->\n{'+text.slice(header[0].length);
    }
    const v1 = /^<!-- folder-v1 (\d+) ([a-f0-9]{64}) -->\n/.exec(text);
    const v2 = /^<!-- folder-v2 (\d+) ([a-f0-9]{64}) ([\w.-]{1,150}) ([a-f0-9]{64}) -->\n/.exec(text);
    const match = v2 || v1;
    if (!match || (v1 && format !== 'md')) throw editConflict();
    const body = text.slice(match[0].length);
    const prefix = v2 ? v2.slice(1, 4).join(' ') + '\n' : '';
    if (await digest(prefix + body) !== match.at(-1)) throw editConflict();
    return { body, stamp:Number(match[1]), owner:v2?.[2], tip:v2?.[3] };
}

// A newer timestamp and a matching final ID cannot prove the server returned
// the full history. Compare the previous dialogue, excluding title/export time.
// A mismatch is recoverable: leave the old bytes intact and request a review.
function preservesHistory(before, after, format) {
    if (before === after) return true;
    if (format === 'json') {
        try {
            const old = JSON.parse(before).messages, next = JSON.parse(after).messages;
            return Array.isArray(old) && Array.isArray(next) && old.length > 0 && old.length <= next.length &&
                old.every((m,i) => m.id === next[i].id && m.role === next[i].role &&
                    JSON.stringify(m.content) === JSON.stringify(next[i].content));
        } catch { return false; }
    }
    function dialogue(text) {
        if (format === 'md') {
            const start = text.indexOf('\n#### ');
            return start >= 0 ? text.slice(start).trimEnd() : '';
        }
        const start = text.indexOf('<div class="conversation-item">');
        const end = text.lastIndexOf('\n    </div>\n\n\n    <script>');
        return start >= 0 && end > start ? text.slice(start,end).trimEnd() : '';
    }
    const old = dialogue(before), next = dialogue(after);
    if (!old || !next.startsWith(old)) return false;
    const tail = next.slice(old.length);
    return !tail || (format === 'md' ? /^\n{2,}#### /.test(tail) : /^\s*<div class="conversation-item">/.test(tail));
}

// Follow an existing branch while its saved tip is an ancestor. At a fork,
// route by the first diverging node so later turns keep the same filename.
async function targetFor(dir, item, owner, body, automatic, check, format) {
    const ext = '.' + format;
    const { raw, path, stamp, tip } = item;
    const stem = 'ChatGPT-' + raw.id;
    const scoped = stem + '--' + owner.slice(0, 16);
    // Once a scoped file exists it stays authoritative, even if the v1 file
    // is subsequently edited, moved, or removed.
    let name = await readFile(dir, scoped + ext) ? scoped + ext : stem + ext;
    let fork = -1;
    for (;;) {
        check();
        const old = await readText(dir, name);
        if (old === null || (old === '' && failedCreates.get(dir)?.has(name))) return { name, old };
        const record = await parseRecord(old, format);
        if (!record.owner) {
            // Never silently take ownership of a file that predates account binding.
            if (name !== stem + ext) throw editConflict();
            if (!automatic && record.stamp <= stamp &&
                (record.body === body || body.startsWith(record.body.trimEnd() + '\n\n'))) {
                check();
                if (window.confirm('发现未修改的 2.44.0.1 存档，内容与当前分支相符。确认继续更新原文件？取消将保留旧文件，另存新版。'))
                    return { name, old };
            }
            name = scoped + ext;
            continue;
        }
        if (record.owner !== owner) {
            if (name !== stem + ext) throw editConflict();
            name = scoped + ext;
            continue;
        }
        const seen = seenVersions.get(dir)?.get(name);
        if (seen && (record.stamp < seen.stamp ||
            (record.stamp === seen.stamp && record.tip !== seen.tip))) throw editConflict();
        if (path.includes(record.tip)) {
            if (record.stamp > stamp || (record.tip === tip && record.stamp === stamp && record.body !== body))
                throw stale();
            if (!preservesHistory(record.body, body, format))
                throw Error('早先的问答缺失或已变化，已保护旧存档。请刷新后重试，或换文件夹另存。');
            return { name, old, stamp:record.stamp, unchanged:record.tip === tip && record.body === body };
        }
        if (!Object.hasOwn(raw.mapping, record.tip)) throw stale();
        const previous = lineage(raw.mapping, record.tip);
        const split = path.findIndex((node, i) => node !== previous[i]);
        if (split <= fork || split < 1) throw stale();
        fork = split;
        name = scoped + '-b' + (await digest(path[fork])).slice(0, 16) + ext;
    }
}

// Check the file again after staging. Aborting rather than closing keeps the old bytes.
async function guardedWrite(dir, name, data, original, check, permission, rootDir=dir, path=name) {
    check();
    const handle = await dir.getFileHandle(name, {create:true});
    let stream;
    try {
        stream = await handle.createWritable();
        await stream.write(data);
        await permission();
        if (original === null || original === '') {
            if ((await handle.getFile()).size) throw editConflict();
        } else if (await readText(dir, name) !== original) throw editConflict();
        check();
        await stream.close();
        failedCreates.get(rootDir)?.delete(path);
    } catch (e) {
        if (stream) await stream.abort().catch(() => {});
        if (original === null) {
            if (!failedCreates.has(rootDir)) failedCreates.set(rootDir, new Set());
            failedCreates.get(rootDir).add(path);
        }
        throw e;
    }
}

async function commit(dir, item, owner, output, automatic, check, permission) {
    check();
    await permission();
    const { body, assets, format } = output;
    const target = await targetFor(dir, item, owner, body, automatic, check, format);
    let restored = 0;
    for (const [name, base64] of assets) {
        check();
        if (!/^image-[a-f0-9]{16}\.[a-z0-9]+$/i.test(name)) throw Error('图片名称异常，已停止。');
        const images = await dir.getDirectoryHandle('assets', {create:true});
        const blob = base64ToBlob(base64);
        const file = await readFile(images, name);
        if (file && !(file.size === 0 && failedCreates.get(dir)?.has('assets/' + name))) {
            if (file.size !== blob.size || await digest(await file.arrayBuffer()) !== await digest(await blob.arrayBuffer()))
                throw Error('同名图片内容不同，已保护现有文件。请检查 assets 目录。');
            continue;
        }
        await guardedWrite(images, name, blob, file ? '' : null, check, permission, dir, 'assets/' + name);
        restored++;
    }
    check();
    if (!target.unchanged) {
        const prefix = [item.stamp, owner, item.tip].join(' ');
        const hash = await digest(prefix + '\n' + body);
        const next = format === 'json' ?
            '{"_folder":"v2 '+prefix+' '+hash+'",\n'+body.slice(1) :
            '<!-- folder-v2 ' + prefix + ' ' + hash + ' -->\n' + body;
        await guardedWrite(dir, target.name, new Blob([next]), target.old, check, permission);
    } else if (await readText(dir, target.name) !== target.old) throw editConflict();
    if (!seenVersions.has(dir)) seenVersions.set(dir, new Map());
    seenVersions.get(dir).set(target.name, {stamp:target.unchanged ? target.stamp : item.stamp, tip:item.tip});
    return { name:target.name, unchanged:target.unchanged && !restored, created:target.old===null };
}
