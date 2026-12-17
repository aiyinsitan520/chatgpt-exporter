// Only compare non-secret account IDs. Nothing here reads or stores an access token.
function identity() {
    const page = _unsafeWindow.__reactRouterContext?.state?.loaderData?.root;
    const boot = page?.clientBootstrap;
    const user = boot?.session?.user?.id || boot?.user?.id || page?.user?.id || '';
    const workspace = getCookie('_account');
    return JSON.stringify([user, workspace, boot?.account?.id || page?.account?.id || '']);
}

async function principal(context, recheck=false) {
    const [pageUser, selector, pageAccount] = JSON.parse(context);
    const user = (await fetchSession())?.user?.id;
    // The upstream session is cached. Recheck the user immediately before writing
    // so a login change in another tab cannot reuse that cache.
    const currentUser = recheck || !pageUser ? (await _fetchSession())?.user?.id : pageUser;
    const workspace = selector ? await getTeamAccountId() : null;
    if (!user || currentUser !== user || (pageUser && pageUser !== user) || (selector && !workspace) ||
        (workspace && pageAccount && workspace !== pageAccount) || identity() !== context)
        throw new ScopeError('账号或工作区无法确认，请刷新后重新连接文件夹。');
    return [user, workspace || pageAccount || 'personal'];
}

async function ownerFor(context,id,recheck=false) {
    return digest(JSON.stringify([...await principal(context,recheck),id]));
}

class ScopeError extends Error {}
class Cancelled extends Error {}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Validate every link BEFORE upstream code walks the tree. No first-leaf fallback.
function lineage(mapping, tip) {
    const path = [], visited = new Set();
    for (let key = tip; key != null; ) {
        const node = Object.hasOwn(mapping, key) && mapping[key];
        if (!node || typeof key !== 'string' || !key || node.id !== key || visited.has(key))
            throw Error('分支不完整，旧存档已保留。请刷新后重试。');
        if (node.parent == null && node.message && node.message.author?.role !== 'system')
            throw Error('缺少上级消息，已停止保存。');
        visited.add(key);
        path.push(key);
        key = node.parent;
    }
    if (path.length < 2 || !path.some(key => mapping[key].message?.author?.role === 'user'))
        throw Error('找不到完整的对话分支，请刷新后重试。');
    return path.reverse();
}

function milliseconds(value) {
    const numeric = typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) ? Number(value) : value;
    const ms = typeof numeric === 'number' && numeric >= 1e12 ? numeric : toMs(numeric);
    return Number.isSafeInteger(Math.round(ms)) && ms > 0 ? Math.round(ms) : 0;
}

function candidate(raw, id, expected, diagnostic) {
    const reject = reason => { diagnostic.reason = reason; return null; };
    if (raw?.id !== id || (raw.conversation_id != null && raw.conversation_id !== id))
        throw Error('会话标识不一致，保存已取消。');
    const mapping = raw.mapping;
    let tip = raw.current_node;
    if (typeof tip !== 'string' || !tip || !mapping || !Object.hasOwn(mapping, tip))
        return reject('服务端还没有当前分支');
    const path = lineage(mapping, tip);
    // Only peel successful, invisible system bookkeeping. A pending user turn,
    // tool call, hidden assistant or failed answer must never select an older answer.
    const suffix = new Set();
    while (path.length > 1) {
        const m = mapping[tip].message;
        if (m?.author?.role !== 'system' || !m.metadata?.is_visually_hidden_from_conversation ||
            m.status !== 'finished_successfully' || m.metadata?.is_complete === false) break;
        suffix.add(tip);
        if (m.id) suffix.add(m.id);
        path.pop(); tip = path.at(-1);
    }
    const msg = mapping[tip].message;
    if (!msg || msg.author?.role !== 'assistant') return reject('分支末尾还没有最终回答');
    if (msg.status !== 'finished_successfully' || msg.end_turn === false || msg.metadata?.is_complete === false)
        return reject('服务端尚未标记回答成功结束');
    if (!/^[\w.-]{1,150}$/.test(tip)) return reject('分支编号格式异常');
    if (expected) {
        // A group may contain reasoning, the answer and trailing system metadata.
        // Unknown IDs after the matching answer can indicate a stale server snapshot.
        const ids = expected.ids || [expected.id];
        const index = ids.findLastIndex(key => key === msg.id || key === tip);
        if (index < 0 || ids.slice(index+1).some(key => !suffix.has(key)))
            return reject('网页回答与服务端分支的编号不一致');
    }
    const imageEnd = msg.content?.content_type === 'text' && !msg.content.parts?.join('').trim() &&
        path.at(-2) && mapping[path.at(-2)].message?.author?.role === 'tool' &&
        !shouldSkipMessageInExport(mapping[path.at(-2)].message);
    if ((shouldSkipMessageInExport(msg) && !imageEnd) || msg.metadata?.is_visually_hidden_from_conversation ||
        msg.metadata?.is_thinking_preamble_message || (msg.recipient && msg.recipient !== 'all'))
        return reject('最新节点是隐藏内容、工具调用或空回答');
    const branch = Object.fromEntries(path.map((key, i) => [key, {
        ...mapping[key], children: i + 1 < path.length ? [path[i + 1]] : [],
    }]));
    const stamp = milliseconds(raw.update_time);
    if (!stamp) return reject('服务端没有提供有效更新时间');
    return {raw,path,tip,stamp,branch:{...raw,current_node:tip,mapping:branch,
        create_time:milliseconds(raw.create_time)/1000,update_time:stamp/1000}};
}

async function synced(id, expected, automatic, check, newSince) {
    let previous;
    const diagnostic = {};
    for (let i = 0; i < 4; i++) {
        if (i) await sleep([0, 800, 1600, 3200][i]);
        check();
        const raw = await fetchConversation(id);
        check();
        const item = candidate(raw, id, expected, diagnostic);
        if (!item) { previous = null; continue; }
        if (newSince) {
            const created = milliseconds(raw.create_time);
            if (!created || created < newSince - 120000 || created > Date.now() + 120000)
                throw Error('新对话的时间与发送动作不符，已跳过。请核对后手动保存。');
        }
        if (!automatic && raw.mapping[item.tip].message.end_turn === true &&
            item.tip === raw.current_node && (expected?.ids?.length || 1) === 1) return item;
        const fingerprint = await digest(JSON.stringify([item.path, item.stamp,
            raw.mapping[item.tip].message.content, raw.mapping[item.path.at(-2)].message?.content]));
        if (previous === fingerprint) return item;
        previous = fingerprint;
        diagnostic.reason = '连续两次读取的回答尚未稳定';
    }
    throw Error('未确认同步（4 次核对）· '+diagnostic.reason+'。未写入，请核对当前分支后重试。');
}

async function renderBranch(item, owner, check, format) {
    const branch = structuredClone(item.branch);
    // Filter first. Sibling resources must never enter the fetch/cache/write pipeline.
    await replaceImageSources(branch, async (src, { messageId }) => {
        check();
        return fetchImage(src, branch.id, messageId, undefined, 'folder-v2/' + owner + '/');
    });
    check();
    const assets = new Map();
    const prepared = await extractImageFiles(branch, assets);
    if (collectImageSources(prepared).some(img => /^(sediment:|file-service:|sandbox:|data:)/i.test(img.src)))
        throw Error('有图片尚未就绪，已保留旧存档。请稍后重试或用原菜单导出。');
    const conv = processConversation(prepared, {enableThinking:false, canvasLabels:i18n.t});
    if (!conv.conversationNodes.some(n => n.message?.author.role === 'assistant') && !assets.size)
        throw Error('尚未获取到回答，请稍后重试。');
    let body;
    if (format === 'html') {
        body = standardizeLineBreaks(conversationToHtml(conv, defaultAvatar, [], new Date(item.stamp)));
    } else if (format === 'json') {
        // Export the active visible dialogue only. Omit session fields and hidden reasoning.
        body = JSON.stringify({id:conv.id,title:conv.title,current_node:item.tip,
            messages:conv.conversationNodes.map(({message:m})=>({
                id:m.id,role:m.author.role,create_time:m.create_time,content:m.content
            }))}, null, 2);
    } else if (format === 'md') {
        body = standardizeLineBreaks(conversationToMarkdown(conv, [], 'files'));
    } else throw Error('不支持此导出格式。');
    const references = new Set(Array.from(body.matchAll(/assets\/(image-[a-f0-9]{16}\.[a-z0-9]+)/gi), m => m[1]));
    for (const name of assets.keys()) if (!references.has(name)) assets.delete(name);
    return { body, assets, format };
}
