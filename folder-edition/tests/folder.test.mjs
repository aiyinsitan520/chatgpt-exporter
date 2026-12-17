import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {setImmediate as settle} from 'node:timers/promises'
import {kit, chat, node, image, png, id, other, filename, trusted} from './harness.mjs'
import {memoryFolder} from './memory.mjs'

const sha=data=>createHash('sha256').update(data).digest('hex')
const body=text=>text.slice(text.indexOf('\n')+1)
const legacy=md=>'<!-- folder-v1 101000 '+sha(md)+' -->\n'+md
const visibleFiles=d=>[...d.files.keys()].filter(k=>k.endsWith('.md'))

test('01 default off, four slots, cancellation, same physical entry, explicit switch',async()=>{
    const w=await kit({pick:false})
    assert.equal(w.ui.auto.checked,false)
    assert.equal(w.ui.auto.disabled,true)
    assert.equal(w.ui.scope.value,'chat')
    assert.equal(w.ui.rows.length,4)
    await w.choose(0)
    w.cancel=true;await w.choose(1)
    assert.equal(w.ui.controls().selected,0)
    w.cancel=false;w.disks[1]=w.disk;await w.choose(1)
    assert.equal(w.ui.controls().selected,0)
    assert.match(w.ui.rows[1].use.textContent,/选择文件夹/)
    await w.choose(3);await w.choose(0)
    assert.equal(w.pickers.length,4)
    assert.deepEqual(w.pickers.at(-1),{mode:'readwrite',id:'cgpt-folder-3'})
})
test('02 same name, different handles and one-shot save leave automatic selection alone',async()=>{
    const w=await kit()
    w.disks[1]=memoryFolder('A')
    await w.choose(1);await w.choose(0)
    w.toggle()
    w.ui.rows[1].once.onclick(trusted);await w.idle()
    assert.equal(w.ui.controls().selected,0)
    assert.equal(w.disk.files.size,0)
    await w.turn(chat(2))
    assert.match(await w.disk.text(filename),/回答 2/)
    assert.doesNotMatch(await w.disks[1].text(filename),/回答 2/)
})
test('03 refresh restores only an opt-in slot label and never restores write authority or auto',async()=>{
    const w=await kit()
    w.alias='微积分';w.ui.rows[0].rename.onclick(trusted);w.toggle()
    assert.equal(w.settings.size,1)
    assert.deepEqual(JSON.parse([...w.settings.values()][0]),['微积分'])
    const b=await kit({settings:w.settings,pick:false})
    assert.match(b.ui.rows[0].use.textContent,/重新连接.*微积分/)
    assert.equal(b.ui.auto.checked,false);assert.equal(b.ui.auto.disabled,true)
    assert.equal(b.pickers.length,0)
    const c=await kit({settings:w.settings,pick:false,account:'different'})
    assert.doesNotMatch(c.ui.rows[0].use.textContent,/微积分/)
})
test('04 chat scope stops on navigation, tab scope does not backfill existing history',async()=>{
    const w=await kit()
    w.toggle();w.location.pathname='/c/'+other;w.tick()
    assert.equal(w.ui.auto.checked,false)
    w.toggle(true,'tab');w.location.pathname='/c/'+id;w.tick();w.tick(6000)
    assert.equal(w.ui.auto.checked,true)
    assert.equal(w.calls,0)
    await w.turn(chat(2));assert.match(await w.disk.text(filename),/回答 2/)
})
test('05 share, temporary, dots, blank and malformed ID never fetch or write',async()=>{
    const w=await kit()
    for(const path of ['/share/'+id,'/c/'+id+'?temporary-chat=true','/dots/demo','/','/c/no-id']){
        w.location.href='https://chatgpt.com'+path
        await w.save()
    }
    assert.equal(w.calls,0);assert.equal(w.disk.files.size,0)
})
test('06 streamed answer waits through a stale snapshot and requires two matching final reads',async()=>{
    const w=await kit();w.toggle();w.running=true;w.set(chat(2));w.tick();w.tick(12000)
    assert.equal(w.calls,0)
    const waiting=chat(2)
    waiting.mapping.a2.message.status='in_progress'
    w.get=()=>[chat(),waiting,chat(2),chat(2)][w.calls-1]
    w.running=false;w.tick();w.tick(3100);await w.idle()
    assert.equal(w.calls,4);assert.deepEqual(w.disk.paths(),[filename])
    assert.match(await w.disk.text(filename),/回答 2/)
    w.tick(7000);assert.equal(w.calls,4)
})
test('07 stale ID never wins after retries and neither does a missing DOM identifier',async()=>{
    const w=await kit();w.toggle();w.get=()=>chat()
    await w.turn(chat(2));assert.equal(w.calls,4)
    assert.match(w.note(),/未确认/);assert.equal(w.disk.files.size,0)
    w.item.mid='';await w.save();assert.match(w.note(),/编号/)
    assert.equal(w.calls,4)
})
for(const [reason,mutate] of Object.entries({
    paused:m=>m.status='in_progress', cancelled:m=>m.status='cancelled',
    failed:m=>m.status='failed', incomplete:m=>m.end_turn=false,
    hidden:m=>m.metadata.is_visually_hidden_from_conversation=true,
    preamble:m=>m.metadata.is_thinking_preamble_message=true,
    tool:m=>m.recipient='python', partial:m=>m.metadata.is_complete=false,
})){
    test('08 '+reason+' is never committed, even on manual save',async()=>{
        const w=await kit();mutate(w.raw.mapping.a1.message);await w.save()
        assert.equal(w.disk.files.size,0);assert.equal(w.calls,4);assert.match(w.note(),/同步/)
    })
}
test('09 stop during fetch invalidates in-flight job',async()=>{
    const w=await kit();w.toggle()
    w.get=()=>{w.toggle(false);return w.raw}
    await w.turn(chat(2))
    assert.equal(w.disk.files.size,0);assert.equal(w.ui.auto.checked,false)
    assert.match(w.note(),/已关闭/)
})
test('10 navigate or change visible answer while waiting for network',async()=>{
    for(const change of [w=>w.location.pathname='/c/'+other,w=>w.item.mid='different']){
        const w=await kit();w.get=()=>{change(w);return w.raw}
        await w.save();assert.equal(w.disk.files.size,0);assert.match(w.note(),/取消/)
    }
})
test('11 response identity mismatch, missing tip, broken chain and cycle fail closed',async()=>{
    for(const mutate of [x=>x.conversation_id=other,x=>x.current_node='',
        x=>x.mapping.a1.parent='missing',x=>x.mapping.u1.parent='a1']){
        const w=await kit();mutate(w.raw);await w.save();assert.equal(w.disk.files.size,0)
    }
})
test('12 stable ID across title changes, byte-identical retries do not write',async()=>{
    const w=await kit()
    await w.save();await w.save()
    assert.match(w.note(),/未变/)
    w.set(chat(2));w.raw.title='新标题';await w.save()
    assert.deepEqual(w.disk.paths(),[filename,filename])
    assert.equal(visibleFiles(w.disk).length,1)
    assert.match(await w.disk.text(filename),/新标题/)
})
test('13 same title, two conversations, two files',async()=>{
    const w=await kit();await w.save()
    w.location.pathname='/g/g-demo/c/'+other;w.set(chat(1,other));await w.save()
    assert.deepEqual(visibleFiles(w.disk),[filename,'ChatGPT-'+other+'.md'])
})
test('14 sibling assets are excluded before network and disk; math, GFM, code and PNG survive',async()=>{
    const w=await kit()
    const fence=String.fromCharCode(96).repeat(3)
    const text=['行内 \\(x_1^2\\)','', '\\[','\\frac{1}{2}','\\]','','| 列 | 值 |','| --- | --- |','| A | 42 |','',fence+'js','const x = 42;',fence].join('\n')
    w.raw.mapping.u1.message.content={content_type:'multimodal_text',parts:['题目',image()]}
    w.raw.mapping.a1.message.content.parts=[text]
    w.raw.mapping.sibling=node('sibling','u1','assistant',['unselected',image('sediment://not-requested')])
    w.raw.mapping.u1.children.push('sibling')
    await w.save();await w.save()
    const md=await w.disk.text(filename)
    assert.ok(md.includes('$x_1^2$'));assert.ok(md.includes('$$\n\\frac{1}{2}\n$$'))
    assert.match(md,/\|\s*A\s*\|\s*42\s*\|/)
    assert.ok(md.includes(fence+'js\nconst x = 42;\n'+fence))
    assert.doesNotMatch(md,/unselected/)
    assert.deepEqual(w.attachments,[])
    const [asset]=w.disk.paths()
    assert.match(asset,/^assets\/image-[a-f\d]{16}\.png$/)
    assert.ok(md.includes(asset));assert.deepEqual(w.disk.paths(),[asset,filename])
    assert.equal(Buffer.from(await w.disk.files.get(asset).arrayBuffer()).toString('base64'),png.split(',')[1])
})
function fork() {
    const x=chat()
    x.mapping.u1.children.push('b1')
    x.mapping.b1=node('b1','u1','assistant',['分支 B'])
    x.current_node='b1';x.update_time=102
    return x
}
test('15 regenerated answer keeps original, subsequent appends follow the new branch file',async()=>{
    const w=await kit();await w.save()
    const original=await w.disk.text(filename)
    const x=fork();w.set(x);await w.save()
    const branch=visibleFiles(w.disk).find(n=>n!==filename)
    assert.match(branch,/--[a-f0-9]{16}-b[a-f0-9]{16}\.md$/)
    x.mapping.b1.children=['u2'];x.mapping.u2=node('u2','b1','user',['continue'])
    x.mapping.b2=node('b2','u2','assistant',['分支 B 续']);x.current_node='b2';x.update_time++
    w.set(x);await w.save()
    assert.equal(visibleFiles(w.disk).length,2)
    assert.equal(await w.disk.text(filename),original)
    assert.match(await w.disk.text(branch),/分支 B 续/);assert.doesNotMatch(await w.disk.text(branch),/回答 1/)
    w.set(chat());await w.save();assert.match(w.note(),/未变/)
})
test('16 overlapping tabs share one commit, then a stale tab cannot roll it back',async()=>{
    const a=await kit(),b=await kit({disk:a.disk})
    await Promise.all([a.save(),b.save()])
    assert.deepEqual(a.disk.paths(),[filename])
    b.set(chat(2));await b.save();await a.save()
    assert.match(a.note(),/旧版本/);assert.match(await a.disk.text(filename),/回答 2/)
    assert.equal(a.disk.paths().length,2)
})
test('17 different accounts and workspaces with same synthetic UUID are isolated',async()=>{
    const disk=memoryFolder()
    for(const [account,workspace] of [['A',''],['B',''],['A','W1'],['A','W2']]){
        const w=await kit({disk,account,workspace})
        w.raw.title='document-'+account+workspace
        await w.save()
    }
    assert.equal(visibleFiles(disk).length,4)
    assert.match(await disk.text(filename),/document-A\n/)
})
test('18 account or workspace switch during fetch disconnects handles and turns auto off',async()=>{
    for(const change of [w=>w.user.id='B',w=>w.workspace='W2']){
        const w=await kit();w.toggle()
        w.get=()=>{change(w);return w.raw}
        await w.turn(chat(2))
        assert.equal(w.disk.files.size,0)
        assert.equal(w.ui.controls().selected,-1);assert.equal(w.ui.auto.checked,false)
        assert.match(w.note(),/账号或工作区/)
    }
})
test('19 prompt and denied do not request permission until a user clicks grant',async()=>{
    const w=await kit();w.toggle()
    for(const permission of ['prompt','denied']){
        w.disk.state.permission=permission;await w.save()
        assert.equal(w.disk.state.requests,0);assert.equal(w.ui.auto.checked,false)
        assert.equal(w.ui.grant.hidden,false);assert.equal(w.calls,0)
    }
    w.disk.state.nextGrant='granted'
    await w.ui.grant.onclick({isTrusted:false});assert.equal(w.disk.state.requests,0)
    await w.ui.grant.onclick(trusted);assert.equal(w.disk.state.requests,1)
    assert.equal(w.ui.auto.checked,false);await w.save();assert.ok(w.disk.files.has(filename))
})
test('20 manual edits, foreign files and unowned zero-byte files survive',async()=>{
    for(const text of ['personal notes','','<!-- folder-v2 invalid -->\npersonal notes']){
        const w=await kit();w.disk.put(filename,text);await w.save()
        assert.equal(await w.disk.text(filename),text);assert.match(w.note(),/保护/)
        assert.equal(w.disk.paths().length,0)
    }
})
test('21 edit occurs while writer is staging, so the stream is aborted',async()=>{
    const w=await kit();await w.save();w.set(chat(2))
    const old=w.disk.root.queryPermission
    w.disk.root.queryPermission=async o=>{
        if(w.disk.paths('write').length===2)w.disk.put(filename,'concurrent hand edit')
        return old(o)
    }
    await w.save();assert.equal(await w.disk.text(filename),'concurrent hand edit')
    assert.deepEqual(w.disk.paths('abort'),[filename]);assert.match(w.note(),/保护/)
})
test('22 failed first write or close, retry the owned empty entry only',async()=>{
    for (const op of ['open','write','close']){
        const w=await kit();w.disk.fail(op,filename)
        await w.save();assert.match(w.note(),/空间不足/)
        assert.equal(w.disk.paths().length,0)
        await w.save();assert.deepEqual(w.disk.paths(),[filename])
    }
})
test('23 permission lost mid-write aborts, old bytes and stopped mode survive',async()=>{
    const w=await kit();await w.save();const old=await w.disk.text(filename)
    w.toggle();w.disk.fail('close',filename,'NotAllowedError')
    await w.turn(chat(2))
    assert.equal(await w.disk.text(filename),old)
    assert.deepEqual(w.disk.paths('abort'),[filename])
    assert.equal(w.ui.auto.checked,false);assert.match(w.note(),/授权/)
})
test('24 missing image and corrupt same-length asset preserve the old snapshot',async()=>{
    const w=await kit();await w.save();const old=await w.disk.text(filename)
    const c=chat(2)
    c.mapping.u2.message.content={content_type:'multimodal_text',parts:['new',image('sediment://missing')]}
    w.set(c);await w.save()
    assert.match(w.note(),/图片尚未就绪/);assert.equal(await w.disk.text(filename),old)
    c.mapping.u2.message.content.parts[1]=image();await w.save()
    const asset=w.disk.paths().find(k=>k.startsWith('assets/'))
    w.disk.put(asset,new Uint8Array(68));await w.save()
    assert.match(w.note(),/同名图片/);assert.equal(w.disk.paths().filter(p=>p===asset).length,1)
})
test('25 v1 unchanged text requires confirmation, edited v1 cannot be claimed',async()=>{
    const w=await kit();await w.save()
    const original=legacy(body(await w.disk.text(filename)))
    w.disk.put(filename,original);w.confirm=true;await w.save()
    assert.match(await w.disk.text(filename),/^<!-- folder-v2 /)
    w.disk.put(filename,original+'my note');await w.save()
    assert.equal(await w.disk.text(filename),original+'my note');assert.match(w.note(),/保护/)
})
test('26 v1 auto creates a scoped copy and future saves stay with it',async()=>{
    const w=await kit();await w.save()
    const original=legacy(body(await w.disk.text(filename)))
    w.disk.put(filename,original);w.toggle();await w.turn(chat(2))
    assert.equal(visibleFiles(w.disk).length,2)
    w.confirm=true;w.set(chat(3));await w.save()
    assert.equal(await w.disk.text(filename),original)
    const next=visibleFiles(w.disk).find(f=>f!==filename)
    assert.match(await w.disk.text(next),/回答 3/)
})
test('27 substantial conversation and ten thousand idle ticks do not add requests or writes',async()=>{
    const w=await kit();w.toggle()
    for(let i=0;i<10000;i++)w.tick()
    assert.equal(w.calls,0)
    w.set(chat(250));await w.save()
    const md=await w.disk.text(filename)
    assert.match(md,/合成问题 1\n/);assert.match(md,/回答 250/)
    assert.equal(w.calls,1);assert.deepEqual(w.disk.paths(),[filename])
})
test('28 selecting another folder during debounce drops the old task without rerouting it',async()=>{
    const w=await kit();w.toggle();w.send();w.set(chat(2));w.tick()
    await w.choose(1);w.tick(5000);await settle()
    assert.equal(w.calls,0)
    await w.turn(chat(3))
    assert.equal(w.disk.files.size,0);assert.match(await w.disks[1].text(filename),/回答 3/)
})

test('29 a complete older signed version manually restored in this page is protected',async()=>{
    const w=await kit();await w.save();const first=await w.disk.text(filename)
    w.set(chat(2));await w.save();w.disk.put(filename,first)
    w.set(chat(3));await w.save()
    assert.equal(await w.disk.text(filename),first);assert.match(w.note(),/保护/)
})
test('30 live user no longer matches the upstream cached identity just before commit',async()=>{
    const w=await kit();w.toggle()
    w.get=()=>{w.account='switched-in-another-tab';return w.raw}
    await w.turn(chat(2))
    assert.equal(w.disk.files.size,0);assert.equal(w.ui.controls().selected,-1)
    assert.equal(w.ui.auto.checked,false);assert.match(w.note(),/账号或工作区/)
})
test('31 changes in the last answer between final snapshots restart confirmation',async()=>{
    const w=await kit();w.toggle()
    w.get=()=>{const x=chat(2);if(w.calls===1)x.mapping.a2.message.content.parts=['partial'];return x}
    await w.turn(chat(2))
    assert.equal(w.calls,3);assert.deepEqual(w.disk.paths(),[filename])
    assert.doesNotMatch(await w.disk.text(filename),/partial/)
})
test('32 navigating from a new prompt to old history cannot capture that old chat',async()=>{
    const w=await kit()
    w.location.pathname='/';w.clock=100000000;w.toggle(true,'tab');w.send()
    w.location.pathname='/c/'+id;w.set(chat(2))
    w.tick();w.tick(3100);await w.idle()
    assert.match(w.note(),/发送动作/);assert.equal(w.disk.files.size,0)
})
test('33 rate limit, unsupported lock manager and unavailable directory never fall back to downloads',async()=>{
    const w=await kit();w.get=()=>{throw Object.assign(Error('limit'),{name:'RateLimitError',retryAfterMs:32000})}
    await w.save();assert.match(w.note(),/32 秒/);assert.equal(w.calls,1)
    w.ctx.navigator.locks=undefined
    await w.save();assert.match(w.note(),/多标签/);assert.equal(w.calls,1)
    assert.equal(w.disk.files.size,0)
    const v=await kit();v.toggle()
    v.disk.root.getFileHandle=async()=>{throw new DOMException('gone','NotFoundError')}
    await v.turn(chat(2));assert.match(v.note(),/找不到目录/);assert.equal(v.ui.auto.checked,false)
})
test('34 empty final acknowledgement after successful tool image still exports its bytes',async()=>{
    const w=await kit()
    const x=chat()
    x.mapping.pic=node('pic','u1','tool',[image()])
    x.mapping.a1.parent='pic';x.mapping.a1.message.content.parts=['']
    w.set(x);await w.save()
    assert.match(await w.disk.text(filename),/assets\/image-/)
    assert.equal(w.disk.paths().length,2)
})
test('35 corrupt or failed image staging leaves previous Markdown, then retries successfully',async()=>{
    const w=await kit();await w.save();const old=await w.disk.text(filename)
    const x=chat(2);x.mapping.u2.message.content={content_type:'multimodal_text',parts:[image(),'look']}
    w.set(x)
    const asset='assets/image-'+sha(Buffer.from(png.split(',')[1],'base64')).slice(0,16)+'.png'
    w.disk.fail('write',asset);await w.save()
    assert.equal(await w.disk.text(filename),old)
    await w.save();assert.match(await w.disk.text(filename),/回答 2/)
    assert.deepEqual(w.disk.paths(),[filename,asset,filename])
})
test('36 manual one-shot permission failure does not disable the unrelated automatic destination',async()=>{
    const w=await kit();await w.choose(1);await w.choose(0);w.toggle()
    w.disks[1].state.permission='denied'
    await w.save(1);assert.equal(w.ui.auto.checked,true);assert.equal(w.ui.controls().selected,0)
    await w.turn(chat(2));assert.match(await w.disk.text(filename),/回答 2/)
    assert.equal(w.disks[1].files.size,0)
})

test('37 a timed-out request cannot write when it finally resolves',async()=>{
    const w=await kit()
    let release
    w.get=()=>new Promise(resolve=>{release=resolve})
    w.ctx.setTimeout=(fn,ms)=>setTimeout(fn,ms===60000?40:1)
    await w.save()
    assert.match(w.note(),/超时/);assert.equal(w.ui.controls().busy,false)
    release(chat());await settle();await settle()
    assert.equal(w.disk.files.size,0)
    w.get=()=>chat();await w.save()
    assert.deepEqual(w.disk.paths(),[filename])
})
test('38 page exit and refused grant never silently re-arm a directory',async()=>{
    const w=await kit();w.toggle()
    w.disk.state.permission='prompt';await w.save()
    w.disk.state.nextGrant='denied'
    await w.ui.grant.onclick(trusted)
    assert.equal(w.ui.auto.checked,false);assert.equal(w.ui.grant.hidden,false)
    assert.equal(w.disk.state.requests,1);assert.equal(w.calls,0)
    w.disk.state.nextGrant='granted';await w.ui.grant.onclick(trusted)
    w.toggle();w.send();w.set(chat(2));w.tick()
    w.events.pagehide();w.tick(4000)
    assert.equal(w.ui.auto.checked,false);assert.equal(w.ui.controls().selected,-1)
    assert.equal(w.calls,0);assert.equal(w.disk.files.size,0)
})
test('39 full HTML and newlines in slot notes remain plain text and never form a path',async()=>{
    const w=await kit()
    w.alias='<b>资料</b> / ..';w.ui.rows[0].rename.onclick(trusted)
    assert.match(w.ui.rows[0].use.textContent,/<b>资料<\/b>/)
    assert.equal(w.ui.rows[0].use.children.length,0)
    await w.save();assert.deepEqual(w.disk.paths(),[filename])
})
test('40 a cancelled v1 adoption writes a new file and never asks again for that target',async()=>{
    const w=await kit();await w.save()
    const original=legacy(body(await w.disk.text(filename)))
    w.disk.put(filename,original)
    let asks=0;w.ctx.confirm=()=>{asks++;return false}
    await w.save();w.set(chat(2));await w.save()
    assert.equal(asks,1);assert.equal(await w.disk.text(filename),original)
    assert.equal(visibleFiles(w.disk).length,2)
})

function hiddenTail(x) {
    x.mapping.tail={id:'tail',parent:x.current_node,children:[],message:{id:'tail',author:{role:'system'},
        metadata:{is_visually_hidden_from_conversation:true},status:'finished_successfully'}}
    x.current_node='tail'
    return x
}
test('41 hidden terminal bookkeeping, grouped answer IDs and ISO update times resolve to one file',async()=>{
    const w=await kit()
    w.raw=hiddenTail(chat());w.raw.update_time='2026-12-16T05:30:00Z'
    w.item.getAttribute=k=>k==='data-chatgpt-search-message-ids'?'reason a1 tail':null
    await w.save();assert.equal(w.calls,2);assert.deepEqual(w.disk.paths(),[filename])
    assert.match(await w.disk.text(filename),/回答 1/)
    await w.save();assert.equal(w.disk.paths().length,1)
})
test('42 stale grouped answer, failed or unknown trailing node never selects an older turn',async()=>{
    for(const kind of ['user','tool','assistant','pending','unknown']){
        const w=await kit()
        w.raw=hiddenTail(chat())
        if(kind==='pending')w.raw.mapping.tail.message.status='in_progress'
        else if(kind==='unknown')w.item.getAttribute=k=>k==='data-chatgpt-search-message-ids'?'a1 unseen':null
        else w.raw.mapping.tail.message.author.role=kind
        await w.save();assert.equal(w.disk.files.size,0);assert.match(w.note(),/未确认同步/)
    }
})
test('43 stable diagnostic distinguishes server completion, time and ID failure',async()=>{
    for(const [reason,mutate] of [[/编号/,w=>w.item.mid='different'],[/更新时间/,w=>w.raw.update_time=null],
        [/成功结束/,w=>w.raw.mapping.a1.message.end_turn=false]]){
        const w=await kit();mutate(w);await w.save();assert.match(w.note(),reason)
        assert.equal(w.disk.files.size,0)
    }
})
for(const fmt of ['md','html','json']){
    test('44 '+fmt+' ten retries, automatic growth, one image, edited archive protected',async()=>{
        const w=await kit();w.ui.type.value=fmt
        const path=filename.replace('.md','.'+fmt)
        function fixture(n){const x=chat(n);x.mapping.u1=node('u1','root','user',['图',image()]);return x}
        w.set(fixture(1))
        for(let i=0;i<10;i++){await w.save();w.tick(1100)}
        assert.equal(w.disk.files.size,2,w.note());assert.equal(w.disk.paths().length,2,w.note())
        assert.match(w.note(),/未变/)
        const text=await w.disk.text(path)
        assert.match(text,/assets\/image-/)
        if(fmt==='json')assert.equal(JSON.parse(text).messages[1].content.parts[0],'回答 1')
        if(fmt==='html')assert.match(text,/<!DOCTYPE html>/i)
        w.toggle();await w.turn(fixture(2))
        assert.equal(w.disk.files.size,2);assert.equal(w.disk.paths().length,3,w.note())
        assert.match(await w.disk.text(path),/回答 2/)
        w.disk.put(path,text+'my edit');await w.save()
        assert.equal(await w.disk.text(path),text+'my edit');assert.match(w.note(),/保护/)
    })
}
test('45 switching formats preserves one snapshot of each and never duplicates shared assets',async()=>{
    const w=await kit()
    w.raw.mapping.u1=node('u1','root','user',['图',image()])
    for(const fmt of ['md','html','json','md','json','html']){
        w.ui.type.value=fmt;w.ui.type.onchange();await w.save()
    }
    assert.equal(w.disk.files.size,4,w.note());assert.equal(w.disk.paths().length,4)
})
const row=(key,n=1)=>({id:key,update_time:100+n,title:'模拟标题'})
async function previewList(w) {
    if(w.ui.batchBox.hidden) w.ui.batch.onclick(trusted)
    await w.ui.scan.onclick(trusted)
}
function apiList(w,items) {
    w.page=(offset,limit)=>({items:items.slice(offset,offset+limit),total:items.length})
    w.get=key=>chat(items.find(x=>x.id===key).update_time-100,key)
}
test('46 batch preview filters metadata before loading, only writes selected, same folder and format skip, update in place',async()=>{
    const w=await kit(), items=[row(id),row(other),row(other),row('../bad')]
    apiList(w,items)
    assert.equal(w.pages.length,0)
    await previewList(w)
    assert.equal(w.calls,0);assert.equal(w.disk.files.size,0);assert.equal(w.ui.batchItems.children.length,2,w.note())
    w.ui.batchItems.children[0].children[0].checked=true;await w.ui.submit.onclick(trusted)
    assert.equal(w.disk.files.size,1,w.note());assert.equal(w.calls,2)
    await previewList(w)
    assert.equal(w.ui.batchItems.children.length,1);assert.match(w.ui.batchInfo.textContent,/未变 1/)
    w.ui.markPage.onclick(trusted);await w.ui.submit.onclick(trusted)
    assert.equal(w.disk.files.size,2);await previewList(w)
    assert.equal(w.ui.batchItems.children.length,0);assert.equal(w.calls,4)
    items[1]=row(other,2);await previewList(w);w.ui.markPage.onclick(trusted);await w.ui.submit.onclick(trusted)
    assert.equal(w.disk.files.size,2);assert.equal(w.disk.paths().length,3)
    assert.match(await w.disk.text('ChatGPT-'+other+'.md'),/回答 2/)
    w.ui.type.value='html';w.ui.type.onchange();await previewList(w)
    assert.equal(w.ui.batchItems.children.length,2);await w.choose(1);assert.equal(w.ui.results.hidden,true);assert.equal(w.ui.batchItems.children.length,0);assert.equal(w.ui.batchBox.hidden,false)
    w.ui.type.value='md';await previewList(w);assert.equal(w.ui.batchItems.children.length,2)
})
test('47 manual edits, protected legacy snapshots, stale batch results and account changes cannot be overwritten',async()=>{
    const w=await kit();apiList(w,[row(id),row(other)])
    w.disk.put(filename,'private note')
    w.disk.put('ChatGPT-'+other+'.md',legacy('保留'))
    await previewList(w)
    assert.match(w.ui.batchInfo.textContent,/保护 2/);assert.equal(w.ui.batchItems.children.length,0)
    await w.choose(1);await previewList(w);w.ui.markPage.onclick(trusted)
    w.user.id='changed';await w.ui.submit.onclick(trusted)
    assert.equal(w.ui.controls().selected,-1);assert.equal(w.disks[1].files.size,0)
    assert.equal(w.calls,0)
})
test('48 cancelled preview, expanded page and stale detail handling',async()=>{
    const w=await kit()
    apiList(w,[...Array.from({length:20},(_,i)=>row('11111111-1111-4111-8111-'+String(i).padStart(12,'0'))),row(other,3)])
    await previewList(w)
    assert.equal(w.ui.batchItems.children.length,21)
    assert.deepEqual(w.pages,[0])
    w.get=()=>chat(2,other)
    w.ui.batchItems.children.at(-1).children[0].checked=true;await w.ui.submit.onclick(trusted)
    assert.match(w.note(),/列表比详情更新/);assert.equal(w.disk.files.size,0)
    await previewList(w);w.ui.markPage.onclick(trusted);w.ui.dismiss.onclick(trusted)
    await w.ui.submit.onclick(trusted);assert.equal(w.disk.files.size,0)
})

const keyOf=n=>'33333333-3333-4333-8333-'+String(n).padStart(12,'0')
const runAll=async w=>{w.ui.markPage.onclick(trusted);await w.ui.submit.onclick(trusted)}
const filter=(field,value)=>{field.value=value;field.onchange(trusted)}
const openBatch=w=>w.ui.batch.onclick(trusted)
async function pickProject(w,getPage){
    w.api=(url,options)=>{
        assert.equal(options.signal.aborted,false)
        if(url.pathname.endsWith('/gizmos/snorlax/sidebar')){
            const next=url.searchParams.get('cursor')
            return {items:[{gizmo:{gizmo:{id:next?'g-p-lab':'g-p-art',display:{name:'同名项目'}}}}],cursor:next?null:'cursor2'}
        }
        assert.match(url.pathname,/\/gizmos\/g-p-lab\/conversations$/)
        return getPage(url.searchParams.get('cursor'))
    }
    w.ui.source.value='project';await w.ui.source.onchange(trusted)
    assert.equal(w.ui.scan.disabled,true,w.note())
    assert.equal(w.ui.project.children.length,3,w.note())
    assert.match(w.ui.project.children[2].textContent,/g-p-lab/)
    filter(w.ui.project,'g-p-lab')
}
test('49 no list on opening, invalid dates never query, changes invalidate selection',async()=>{
    const w=await kit();apiList(w,[row(id)])
    openBatch(w)
    assert.equal(w.pages.length,0)
    filter(w.ui.startDate,'2026-10-02');filter(w.ui.endDate,'2026-10-01')
    await previewList(w);assert.equal(w.pages.length,0);assert.match(w.note(),/开始日期/)
    filter(w.ui.startDate,'');await previewList(w);w.ui.markPage.onclick(trusted)
    filter(w.ui.endDate,'');await w.ui.submit.onclick(trusted)
    assert.equal(w.calls,0);assert.equal(w.ui.batchItems.children.length,0)
})
test('50 inclusive local day (including DST), ISO, milliseconds, missing dates and both open ends',async()=>{
    const w=await kit(),start=+new Date(2026,2,8),end=+new Date(2026,2,9)
    const items=[start-1,new Date(start).toISOString(),end-1,end/1000,null].map((update_time,i)=>({id:keyOf(i),update_time}))
    apiList(w,items);openBatch(w)
    filter(w.ui.startDate,'2026-03-08');filter(w.ui.endDate,'2026-03-08')
    await previewList(w);assert.equal(w.ui.batchItems.children.length,2,w.note())
    assert.match(w.ui.batchInfo.textContent,/缺日期 1/)
    filter(w.ui.startDate,'');await previewList(w);assert.equal(w.ui.batchItems.children.length,3)
    filter(w.ui.endDate,'');filter(w.ui.startDate,'2026-03-08')
    await previewList(w);assert.equal(w.ui.batchItems.children.length,3)
    assert.equal(w.calls,0)
})
test('51 scoped projects use real cursor helpers, exclude other projects, dedupe across pages',async()=>{
    const w=await kit(),cursors=[]
    openBatch(w)
    await pickProject(w,cursor=>{
        cursors.push(cursor)
        return cursor==='0'?{items:[row(id),{...row(keyOf(5)),gizmo_id:'g-p-art'}],cursor:'next'}:
            {items:[row(id),row(other)],cursor:null}
    })
    w.get=k=>({...chat(1,k),gizmo_id:'g-p-lab'})
    await previewList(w)
    assert.deepEqual(cursors,['0','next'],w.note());assert.deepEqual(w.pages,[])
    assert.equal(w.ui.batchItems.children.length,2)
    await runAll(w);assert.equal(w.disk.files.size,2,w.note())
    await previewList(w);assert.equal(w.ui.batchItems.children.length,0);assert.equal(w.calls,4)
    w.ui.delta.checked=false;w.ui.delta.onchange(trusted);await previewList(w)
    assert.equal(w.ui.batchItems.children.length,2);await runAll(w)
    assert.equal(w.disk.paths().length,2);assert.equal(w.calls,8)
})
test('52 date + project incremental skip, detail moved project or beyond date never writes',async()=>{
    const w=await kit(),start=+new Date(2026,4,2,9)
    openBatch(w)
    await pickProject(w,()=>({items:[id,other,keyOf(4)].map(id=>({id,update_time:start})),cursor:null}))
    filter(w.ui.startDate,'2026-05-02');filter(w.ui.endDate,'2026-05-02')
    w.get=k=>({...chat(1,k),project_id:k===other?'g-p-art':'g-p-lab',update_time:k===id?start+86400000:start})
    await previewList(w);await runAll(w)
    assert.match(w.note(),/已保存 1 .*跳过 2/);assert.equal(w.disk.files.size,1)
    await previewList(w);assert.match(w.ui.batchInfo.textContent,/跳过未变 1/)
})
test('53 repeated project cursor aborts without exporting partial results',async()=>{
    const w=await kit();openBatch(w)
    await pickProject(w,()=>({items:[row(id)],cursor:'loop'}))
    await previewList(w)
    assert.match(w.note(),/分页重复/);assert.equal(w.ui.batchItems.children.length,0)
    assert.equal(w.calls,0);assert.equal(w.disk.files.size,0)
})
test('54 more accumulates checked IDs across preview blocks, includes matches beyond empty pages',async()=>{
    const w=await kit();openBatch(w)
    const today=+new Date(2026,0,3,12)
    w.page=(offset)=>({items:[{id:keyOf(offset),update_time:offset<4?101:today}],total:7})
    filter(w.ui.startDate,'2026-01-03')
    await previewList(w);assert.equal(w.ui.batchItems.children.length,1)
    w.ui.markPage.onclick(trusted)
    assert.equal(w.ui.more.disabled,false);await w.ui.more.onclick(trusted)
    assert.equal(w.ui.batchItems.children.length,3);assert.equal(w.ui.more.hidden,true)
    w.get=k=>({...chat(1,k),update_time:today})
    await w.ui.submit.onclick(trusted)
    assert.deepEqual(w.disk.paths(),['ChatGPT-'+keyOf(4)+'.md'])
})
test('55 two parallel preparations, same content is not rewritten in full mode',async()=>{
    const w=await kit();apiList(w,Array.from({length:7},(_,i)=>row(keyOf(i))))
    let active=0,peak=0
    w.get=async k=>{peak=Math.max(peak,++active);await settle();active--;return chat(1,k)}
    await previewList(w);await runAll(w)
    assert.equal(peak,2);assert.equal(w.disk.paths().length,7,w.note())
    w.ui.delta.checked=false;w.ui.delta.onchange(trusted)
    await previewList(w);await runAll(w)
    assert.equal(w.disk.paths().length,7);assert.match(w.note(),/未变 7/)
})
test('56 concurrent cancellation invalidates both workers, waits for requests to finish',async()=>{
    const w=await kit();apiList(w,[row(id),row(other),row(keyOf(1))])
    let release
    const gate=new Promise(r=>release=r)
    w.get=async k=>{await gate;return chat(1,k)}
    await previewList(w);const pending=runAll(w)
    for(let i=0;i<500 && w.calls<2;i++)await new Promise(r=>setTimeout(r,1))
    w.ui.dismiss.onclick(trusted);assert.equal(w.ui.controls().busy,true)
    release();await pending
    assert.equal(w.disk.files.size,0);assert.equal(w.calls,2);assert.match(w.note(),/请求停止/)
})
test('57 rate limit halts both workers and starts no further conversations',async()=>{
    const w=await kit();apiList(w,[row(id),row(other),row(keyOf(1))])
    w.get=async k=>{
        if(k===id)throw Object.assign(Error('429'),{name:'RateLimitError',retryAfterMs:17000})
        await settle();return chat(1,k)
    }
    await previewList(w);await runAll(w)
    assert.match(w.note(),/17 秒/);assert.ok(w.calls<=2);assert.equal(w.disk.paths().length,0)
})
test('58 identity change purges the project picker and invalidates an open preview',async()=>{
    const w=await kit();openBatch(w)
    await pickProject(w,()=>({items:[row(id)],cursor:null}));await previewList(w)
    w.user.id='new-user';w.tick()
    assert.equal(w.ui.project.children.length,0);assert.equal(w.ui.batchBox.hidden,true)
    assert.equal(w.ui.controls().selected,-1);assert.equal(w.calls,0)
})

test('59 empty panel and untrusted controls cannot choose folders or enumerate projects',async()=>{
    const w=await kit({pick:false}),u=w.ui
    let requests=0
    w.api=()=>{requests++;return {items:[]}}
    u.batch.onclick({isTrusted:false})
    assert.equal(u.batchBox.hidden,true)
    openBatch(w);assert.equal(u.batchBox.hidden,false)
    assert.equal(u.sourceButtons[1].disabled,true)
    await u.sourceButtons[1].onclick(trusted);await u.scan.onclick(trusted)
    assert.equal(requests,0);assert.equal(w.pages.length,0)
    assert.equal(u.scan.disabled,true);assert.match(w.note(),/文件夹/)
    await u.place.onclick({isTrusted:false});assert.equal(w.pickers.length,0)
    await u.place.onclick(trusted)
    assert.equal(w.pickers.length,1);assert.equal(u.sourceButtons[1].disabled,false)
    assert.equal(u.scan.disabled,false);assert.equal(u.manage.hidden,true)
    u.place.onclick(trusted);assert.equal(u.manage.hidden,false)
    u.done.onclick();assert.equal(u.manage.hidden,true)
    assert.equal(w.calls,0);assert.equal(w.disk.files.size,0)
})
test('60 opening batch leaves auto active, only explicit pause lets a scan start and it stays off',async()=>{
    const w=await kit(),u=w.ui;apiList(w,[row(other)])
    w.toggle();openBatch(w)
    assert.equal(u.pauseBox.hidden,false);assert.equal(u.auto.checked,true)
    await u.scan.onclick(trusted);u.pause.onclick({isTrusted:false})
    assert.equal(w.pages.length,0);assert.equal(u.auto.checked,true)
    u.single.onclick(trusted);assert.equal(u.auto.checked,true)
    openBatch(w);u.pause.onclick(trusted)
    assert.equal(u.pauseBox.hidden,true);assert.equal(u.auto.checked,false)
    assert.match(w.note(),/手动开启/)
    await previewList(w);await runAll(w)
    assert.equal(w.disk.files.size,1);assert.equal(u.auto.checked,false)
    u.single.onclick(trusted);assert.equal(u.auto.checked,false)
})
test('61 an answer finishing during the batch pause explanation does not switch tabs',async()=>{
    const w=await kit();w.toggle();openBatch(w)
    await w.turn(chat(2))
    assert.equal(w.disk.files.size,1);assert.equal(w.ui.batchBox.hidden,false)
    assert.equal(w.ui.pauseBox.hidden,false);assert.equal(w.ui.auto.checked,true)
    assert.equal(w.pages.length,0)
})
for(const [choice,days] of [[1,7],[2,30]]){
    test('62 last '+days+' calendar days include both boundaries, recalculate after midnight',async()=>{
        const w=await kit(),u=w.ui;openBatch(w)
        w.clock=+new Date(2026,2,9,23,59)
        const lower=+new Date(2026,2,10-days),upper=+new Date(2026,2,10)
        const stamp=[lower-1,lower,upper-1,upper]
        w.page=()=>({items:stamp.map((update_time,i)=>({id:keyOf(i),update_time})),total:4})
        u.dateChoices[choice].onclick(trusted)
        assert.equal(u.dateChoices[choice]['aria-pressed'],'true')
        assert.equal(u.dates.hidden,true)
        await previewList(w)
        assert.equal(u.batchItems.children.length,2,w.note())
        assert.match(u.rangeInfo.textContent,/至 2026-03-09/)
        assert.match(u.batchInfo.textContent,/已检查 4 条 · 日期范围外 2 条/)
        assert.equal(u.submit.disabled,true);u.markPage.onclick(trusted)
        assert.match(u.submit.textContent,/保存 2 条到「A」/)
        u.refine.onclick(trusted);w.clock=upper+1
        await previewList(w)
        assert.match(u.rangeInfo.textContent,/至 2026-03-10/)
        assert.equal(u.batchItems.children.length,2)
        assert.equal(u.submit.disabled,true);assert.equal(w.calls,0)
    })
}
test('63 results start unchecked, count follows selection, refine keeps filters and drops the old selection',async()=>{
    const w=await kit(),u=w.ui;apiList(w,[row(id),row(other)])
    openBatch(w);u.dateChoices[3].onclick(trusted);assert.equal(u.dates.hidden,false)
    filter(u.startDate,'1969-12-30');filter(u.endDate,'1970-01-02')
    u.delta.checked=false;u.delta.onchange(trusted)
    await previewList(w)
    assert.equal(u.results.hidden,false);assert.equal(u.submit.disabled,true)
    assert.equal(u.selectedCount.textContent,'已选 0 / 2 条')
    const box=u.batchItems.children[1].children[0];box.checked=true;box.onchange()
    assert.equal(u.selectedCount.textContent,'已选 1 / 2 条')
    assert.equal(u.submit.textContent,'保存 1 条到「A」')
    u.markPage.onclick(trusted);assert.equal(u.markPage.textContent,'取消全选')
    u.refine.onclick(trusted);assert.equal(u.results.hidden,true)
    assert.equal(u.delta.checked,false);assert.equal(u.startDate.value,'1969-12-30')
    await u.submit.onclick(trusted);assert.equal(w.calls,0)
    u.dateChoices[0].onclick(trusted);assert.equal(u.startDate.value+u.endDate.value,'')
    assert.equal(u.dates.hidden,true)
})
test('64 changing format or directory after selection cannot use a stale submit or leave batch mode',async()=>{
    const w=await kit(),u=w.ui;apiList(w,[row(id)])
    for(const change of [()=>filter(u.type,'json'),()=>w.choose(1)]){
        await previewList(w);u.markPage.onclick(trusted)
        await change()
        assert.equal(u.results.hidden,true);assert.equal(u.batchBox.hidden,false)
        assert.match(w.note(),/重新查找/)
        await u.submit.onclick(trusted);assert.equal(w.calls,0)
    }
    await previewList(w);u.markPage.onclick(trusted)
    assert.match(u.submit.textContent,/保存 1 条到「B」/)
    await u.submit.onclick(trusted)
    assert.deepEqual(w.disks[1].paths(),[filename.replace('.md','.json')])
    assert.equal(w.disk.files.size,0)
})
test('65 expired access warning survives tab, period, delta and format changes with zero probes',async()=>{
    const w=await kit(),u=w.ui
    w.disk.root.queryPermission=async()=>'prompt';await w.choose(0)
    const warning=w.note();assert.match(warning,/重新授权/)
    let queries=0;w.api=()=>{queries++;return {items:[]}}
    openBatch(w);u.dateChoices[2].onclick(trusted)
    u.delta.checked=false;u.delta.onchange(trusted)
    filter(u.type,'html');await u.sourceButtons[1].onclick(trusted);await u.scan.onclick(trusted)
    assert.equal(u.grant.hidden,false);assert.equal(u.scan.disabled,true)
    assert.equal(w.note(),warning);assert.equal(queries,0);assert.equal(w.pages.length,0)
    assert.equal(w.calls,0);assert.equal(u.auto.checked,false)
})
test('66 collapsed activity distinguishes a read from a write, only completed saves use success styling',async()=>{
    const w=await kit(),u=w.ui;apiList(w,[row(other)])
    const activity=()=>u.toggle.children.at(-1).textContent
    const scanning=previewList(w)
    assert.equal(activity(),'查找中…');assert.equal(u.note['data-state'],'info')
    await scanning;assert.equal(w.calls,0);assert.equal(w.disk.files.size,0)
    u.markPage.onclick(trusted)
    const saving=u.submit.onclick(trusted)
    assert.equal(activity(),'保存中…')
    await saving;assert.equal(u.note['data-state'],'done')
    assert.equal(w.disk.files.size,1)
    await previewList(w)
    assert.equal(u.note['data-state'],'info');assert.match(w.note(),/保存过了/)
    u.single.onclick(trusted);w.get=()=>chat()
    await w.save();assert.equal(u.note['data-state'],'done')
})

for(const fmt of ['md','html','json']){
    test('67 '+fmt+' truncated history with a fresh timestamp and known tip cannot replace a longer file',async()=>{
        const w=await kit(),path=filename.replace('.md','.'+fmt)
        w.ui.type.value=fmt;w.set(chat(2));await w.save()
        const previous=await w.disk.text(path)
        assert.match(previous,/合成问题 1/)
        for(const parent of [null,'root']){
            for(const turns of [2,3]){
                const cut=chat(turns);cut.update_time+=10
                delete cut.mapping.u1;delete cut.mapping.a1
                cut.mapping.u2.parent=parent;cut.mapping.root.children=['u2']
                w.set(cut);await w.save()
                assert.equal(await w.disk.text(path),previous)
                assert.match(w.note(),/缺少上级|已保护旧存档/)
            }
        }
        const ok=chat(3);ok.title='课程修改名称';w.set(ok);await w.save()
        assert.match(await w.disk.text(path),/合成问题 3/,w.note())
        assert.equal(w.disk.files.size,1)
    })
}
test('68 an explicit changed tip survives incremental filtering even at the same timestamp',async()=>{
    const w=await kit();await w.save()
    const x=fork();x.update_time=101;w.set(x)
    w.page=()=>({items:[{...row(id),current_node:'b1'}],total:1})
    await previewList(w);assert.equal(w.ui.batchItems.children.length,1,w.note())
    await runAll(w);assert.equal(visibleFiles(w.disk).length,2,w.note())
    assert.match(await w.disk.text(filename),/回答 1/)
})
