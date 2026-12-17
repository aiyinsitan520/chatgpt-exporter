from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
src=Path('ChatGPT-Folder.user.js').read_text(encoding='utf-8')
chat='11111111-1111-4111-8111-111111111111'
url='http://localhost:8888/c/'+chat
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,executable_path=os.environ.get('TEST_CHROME'))
 print('Isolated Chromium',b.version)
 context=b.new_context(viewport={'width':1200,'height':800},service_workers='block')
 p=context.new_page()
 p.set_default_timeout(4500)
 errors=[]
 p.on('pageerror',lambda err: (errors.append(str(err)),print('ERROR',err)))
 p.on('console',lambda msg:print(msg.type,msg.text[:180]) if msg.type=='error' else None)
 context.route('**/*',lambda route:route.fulfill(content_type='text/html; charset=utf-8',body='<main><div data-message-author-role="assistant" data-message-id="a1">初始解答</div><textarea id="prompt-textarea"></textarea></main>'))
 init="""async ()=>{
 window.unsafeWindow=window;
 window.__reactRouterContext={state:{loaderData:{root:{user:{id:'synthetic-user'}}}}};
 window.fetch=async()=>{throw Error('Unexpected network')};
 window.mockFiles=await navigator.storage.getDirectory();
 window.revoked=false;window.grants=0;window.picks=0;
 const names=['课程笔记','论文阅读','项目记录','练习题'];
 FileSystemDirectoryHandle.prototype.queryPermission=async()=>revoked?'prompt':'granted';
 FileSystemDirectoryHandle.prototype.requestPermission=async()=>{window.grants++;window.revoked=false;return 'granted'};
 const realName=Object.getOwnPropertyDescriptor(FileSystemHandle.prototype,'name').get;
 Object.defineProperty(FileSystemDirectoryHandle.prototype,'name',{get(){
    const raw=realName.call(this);
    return raw.startsWith('cgpt-folder-')?names[Number(raw.at(-1))]:raw;
 }});
 window.GM_getValue=(key,def)=>localStorage.getItem(key)??def;
 window.GM_setValue=(key,v)=>localStorage.setItem(key,v);
 window.GM_deleteValue=key=>localStorage.removeItem(key);
 window.writes=0;
 const closeFile=FileSystemWritableFileStream.prototype.close;
 FileSystemWritableFileStream.prototype.close=async function(){const r=await closeFile.call(this);writes++;return r};
 window.showDirectoryPicker=async ({id})=>{
   window.picks++;if(window.cancel)throw new DOMException("cancelled","AbortError")
   const h=await mockFiles.getDirectoryHandle(id,{create:true});
   Object.defineProperty(h,'name',{value:['课程笔记','论文阅读','项目记录','练习题'][Number(id.at(-1))]});
   h.queryPermission=async()=>revoked?'denied':'granted';
   h.requestPermission=async()=>{window.grants++;window.revoked=false;return 'granted'};
   return h;
 };
 let attach=Element.prototype.attachShadow;
 Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
 window.n=1;window.calls=0;
 window.mockFetch=async (id)=>{
    calls++;
    const message=(mid,role,parent,parts)=>({id:mid,parent,children:[],message:{id:mid,author:{role},status:'finished_successfully',end_turn:true,create_time:100,content:{content_type:parts.length>1?'multimodal_text':'text',parts},metadata:{}}});
    let mapping={root:{id:'root',parent:null,children:['u1'],message:null}};
    for(let j=1;j<=n;j++){
       const parts=['第几道模拟题？'+j];
       if(j===1)parts.push({content_type:'image_asset_pointer',asset_pointer:img});
       mapping['u'+j]=message('u'+j,'user',j===1?'root':'a'+(j-1),parts);
       mapping['a'+j]=message('a'+j,'assistant','u'+j,['第'+j+'轮回答']);
    }
    return {id,title:'测试对话',create_time:Math.floor(Date.now()/1000)-5,update_time:1797422397+n,current_node:'a'+n,mapping};
 };
 window.files=async i=>{
   let result={};
   async function read(dir,path){for await(const [key,value] of dir.entries()){
     if(value.kind==='directory')await read(value,path+key+'/');
     else{let file=await value.getFile();result[path+key]=key.endsWith('.md')?await file.text():file.size}
   }}
   await read(await mockFiles.getDirectoryHandle('cgpt-folder-'+i),'');
   return result
 };
 }"""
 img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
 # Substitute the synthetic account and conversation retrieval. The shipped Markdown and writer run unmodified.
 shipped=src.replace('async function _fetchSession() {','async function _fetchSession() {window.checks=(window.checks||0)+1;return {user:{id:window.sessionUser||"synthetic-user"}};').replace('async function fetchConversation(chatId) {','async function fetchConversation(chatId) { return window.mockFetch(chatId);')
 shipped=shipped.replace('function fetchConversations(offset = 0, limit = 20, signal) {',
      '''function fetchConversations(offset = 0, limit = 20, signal) {return {items:[
       {id:"11111111-1111-4111-8111-111111111111",update_time:1797422400,title:"高等数学"},
       {id:"22222222-2222-4222-8222-222222222222",update_time:1797422400,title:"线性代数"}],total:2};''')
 shipped=shipped.replace('var apiUrl = API_MAPPING[baseUrl];','var apiUrl = baseUrl + "/backend-api";')
 shipped=shipped.replace('async function fetchApi(url, options) {','''async function fetchApi(url, options) {
    const u=new URL(url);
    if(u.pathname.endsWith('/gizmos/snorlax/sidebar'))return {items:[{gizmo:{gizmo:{id:'g-p-course',display:{name:'数学 · 期末复习'}}}}]};
    if(u.pathname.endsWith('/gizmos/g-p-course/conversations'))return {items:[
       {id:"22222222-2222-4222-8222-222222222222",update_time:1797422400,title:"线性代数"},
       {id:"33333333-3333-4333-8333-333333333333",update_time:1797422400,title:"矩阵分析"}],cursor:null};
    throw Error('Unexpected API path');''')
 def load(page,setup=None,reload=False):
  if reload:page.reload()
  else:page.goto(url)
  page.evaluate(init)
  page.evaluate('v=>window.img=v',img)
  if setup:page.evaluate(setup)
  page.add_script_tag(content=shipped)
 load(p)
 host=p.locator('#chat-folder-tool')
 def shot(suffix=''):
  if os.environ.get('FOLDER_QA_SCREENSHOT'):
   path=Path(os.environ['FOLDER_QA_SCREENSHOT'])
   host.screenshot(path=path.with_name(path.stem+suffix+path.suffix),animations='disabled')
 def active(selector):
  return host.locator(selector).evaluate('el=>el.getRootNode().activeElement===el')
 def fits():
  assert host.locator('section').evaluate('s=>{const r=s.getBoundingClientRect();return s.scrollWidth<=s.clientWidth&&r.top>=0&&r.right<=innerWidth&&r.left>=0}')
 btn=lambda s:host.get_by_role('button',name=s,exact=True)
 first=lambda i:host.locator('.row').nth(i).locator('button').first
 note=lambda:host.locator('.note').inner_text()
 auto=host.locator('input[role=switch]')
 save=btn('保存当前对话')
 def open_list(target=host):
  expect(target.locator('.place')).to_be_enabled()
  if not target.locator('.manage').is_visible():target.locator('.place').click()
  target.locator('.manage').wait_for()
 def choose(i,target=host):
  expect(target.locator('.place')).to_be_enabled()
  if target.locator('.place').get_attribute('data-empty')=='true':
   assert i==0
   target.locator('.place').click()
  else:
   open_list(target);target.locator('.row').nth(i).locator('button').first.click()
  expect(target.locator('.place')).to_be_enabled()
 def tab(name):return host.get_by_role('tab',name=name,exact=True)
 def ready():
  p.wait_for_function("()=>!document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.place').disabled")
 btn('文件夹').click()
 assert auto.is_disabled()
 fits();shot('-empty')
 assert host.locator('section').evaluate('s=>s.offsetWidth')==480
 assert active('.place')
 assert tab('批量导出').is_enabled()
 tab('当前对话').focus()
 p.keyboard.press('ArrowRight')
 assert tab('批量导出').get_attribute('aria-selected')=='true'
 assert btn('查找对话').is_disabled() and btn('指定项目').is_disabled()
 p.keyboard.press('Home')
 assert tab('当前对话').get_attribute('aria-selected')=='true'
 p.keyboard.press('Escape')
 assert active('.toggle') and host.locator('section').is_hidden()
 p.keyboard.press('Enter')
 assert active('.place')
 assert host.locator('section').evaluate('s=>getComputedStyle(s).animationName')=='none'
 assert host.get_by_role('switch',name='有新回答时自动保存').count()==1
 p.once('dialog',lambda d:d.accept())
 choose(0);save.click();p.wait_for_timeout(500);print(note())
 mdname='ChatGPT-'+chat+'.md'
 f=p.evaluate('files(0)');print([(k,len(v) if type(v)==str else v) for k,v in f.items()])
 assert len(f)==2 and '第1轮回答' in f[mdname] and 'assets/' in f[mdname] and 'base64,' not in f[mdname]
 assert 68 in f.values()
 p.evaluate('window.cancel=true'); choose(1); p.evaluate('window.cancel=false')
 assert '课程笔记' in note()
 choose(1);choose(0);auto.check()
 p.wait_for_timeout(900);assert p.evaluate('calls')==1
 p.evaluate("""()=>{let stop=document.createElement('button');stop.dataset.testid='stop-button';stop.textContent='停止';document.body.append(stop);window.n=2}""")
 p.wait_for_timeout(1300); assert p.evaluate('calls')==1
 p.evaluate("""()=>{document.querySelector('main div').dataset.messageId='a2';document.querySelector('[data-testid=stop-button]').remove()}""")
 p.wait_for_timeout(6000);print(note())
 f=p.evaluate('files(0)');assert len(f)==2 and '第2轮回答' in f[mdname]
 assert p.evaluate('calls')==3
 choose(1)
 p.locator('textarea').press('Enter')
 p.evaluate("""()=>{window.n=3;document.querySelector('main div').dataset.messageId='a3'}""")
 p.wait_for_timeout(6000);print(note())
 assert '第3轮回答' in p.evaluate('files(1)')[mdname]
 assert '第3轮回答' not in p.evaluate('files(0)')[mdname]
 p.evaluate("""async name=>{const d=await mockFiles.getDirectoryHandle('cgpt-folder-1');const w=await(await d.getFileHandle(name)).createWritable();await w.write('个人笔记');await w.close()}""",mdname)
 save.click();p.wait_for_timeout(250);print(note());assert p.evaluate('files(1)')[mdname]=='个人笔记' and '保护' in note()
 p.evaluate('window.revoked=true');save.click();p.wait_for_timeout(200);print(note());assert not auto.is_checked()
 assert p.evaluate('grants')==0
 p.evaluate("document.documentElement.className='dark'")
 assert host.get_attribute('data-theme')=='dark'
 assert host.locator('.note.warn').is_visible() and host.locator('.toggle.warn').is_visible()
 assert host.locator('section').evaluate('s=>getComputedStyle(s).backgroundColor')=='rgb(23, 23, 23)'
 shot('-permission')
 p.evaluate("document.documentElement.className='light'")
 btn('重新授权').click()
 assert p.evaluate('grants')==1 and not auto.is_checked()
 print('PASS · explicit reauthorization, no automatic resumption')
 choose(2)
 p.evaluate("history.pushState({},'', '/')")
 host.get_by_label('自动保存范围').select_option('tab')
 auto.check()
 p.locator('textarea').press('Enter')
 p.evaluate('''()=>{history.pushState({},'', '/c/22222222-2222-4222-8222-222222222222');window.n=4;document.querySelector('main div').dataset.messageId='a4'}''')
 p.wait_for_timeout(6000)
 assert '第4轮回答' in p.evaluate('files(2)')['ChatGPT-22222222-2222-4222-8222-222222222222.md']
 p.evaluate("history.pushState({},'', '/c/33333333-3333-4333-8333-333333333333')")
 p.wait_for_timeout(4200)
 assert len(p.evaluate('files(2)'))==2
 print('PASS · new chat, no backfill on browsing')
 # Two pages share one origin, real Web Locks and Chromium's temporary OPFS.
 q=context.new_page()
 q.on('pageerror',lambda err: errors.append(str(err)))
 load(q)
 peer=q.locator('#chat-folder-tool')
 q.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.memory').textContent.includes('已记住目录')")
 peer.locator('.toggle').click()
 choose(3,peer)
 q.wait_for_function("()=>!document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.row button').disabled")
 auto.uncheck()
 p.evaluate("path=>{history.pushState({},'',path); n=1; document.querySelector('main div').dataset.messageId='a1'}",url)
 choose(3)
 p.wait_for_function("()=>!document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.row button').disabled")
 assert '其他页面已更改' in note(),note()
 before=p.evaluate('writes')+q.evaluate('writes')
 # Hold a real Web Lock so both page saves are demonstrably queued at once.
 p.evaluate("""key=>{window.lockReady=new Promise(r=>window.ready=r);
 navigator.locks.request(key,()=>new Promise(resolve=>{window.unlock=resolve;ready()}))}""",'chat-folder-'+chat)
 p.evaluate('lockReady')
 save.click();peer.locator('.primary').click()
 p.wait_for_function("async()=> (await navigator.locks.query()).pending.filter(x=>x.name.startsWith('chat-folder-')).length===2")
 p.evaluate('unlock()')
 for page in [p,q]:
  page.wait_for_function("()=>!document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.primary').disabled")
 assert p.evaluate('writes')+q.evaluate('writes')-before==2  # one image and one document
 assert '第1轮回答' in p.evaluate('files(3)')[mdname]
 assert '未变' in (note()+peer.locator('.note').inner_text())
 print('PASS · two Chromium tabs, one Markdown and one PNG committed')
 q.close()
 host.locator('.place').focus();p.keyboard.press('Alt+1')
 p.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.row button').ariaPressed==='true'")
 p.once('dialog',lambda d:d.accept('数学'))
 open_list();host.locator('.row').first.get_by_text('备注').click()
 btn('收起列表').click()
 assert '数学' in first(0).inner_text()
 host.get_by_label('自动保存范围').select_option('chat');auto.check()
 p.evaluate("history.pushState({},'', '/c/44444444-4444-4444-8444-444444444444')")
 p.wait_for_function("()=>!document.querySelector('#chat-folder-tool').shadowRoot.querySelector('[role=switch]').checked")
 assert '已停止' in note()
 load(p)
 p.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.row button').ariaPressed==='true'")
 host.locator('.toggle').click()
 p.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.row button').textContent.includes('数学')")
 assert '课程笔记' in first(0).inner_text() and not auto.is_disabled() and not auto.is_checked(),note()
 assert p.evaluate('[picks,grants,writes,calls]')==[0,0,0,0]
 assert all(x in first(i).inner_text() for i,x in enumerate(['课程笔记','论文阅读','项目记录','练习题']))
 assert '已记住目录' in host.locator('.memory').inner_text()
 shot('-restored')
 assert p.evaluate('calls')==0
 choose(0)
 assert not auto.is_checked()
 choose(1)
 choose(0)
 auto.check()
 # A one-shot save runs the shipped UI handler and keeps the automatic destination.
 open_list();btn('仅这次存到位置 2').click()
 p.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.note').textContent.includes('保护')")
 assert first(0).get_attribute('aria-pressed')=='true' and auto.is_checked()
 auto.uncheck()
 # The reloaded fixture is at turn 1, while the existing archive is at turn 2.
 save.click()
 p.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.note').textContent.includes('旧版本')")
 assert '第2轮回答' in p.evaluate('files(0)')[mdname]
 p.evaluate("()=>{n=3;document.querySelector('main div').dataset.messageId='a3'}")
 save.click()
 p.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.note').textContent.includes('已保存')")
 auto.check()
 p.locator('textarea').focus()
 fits();shot()
 p.evaluate("document.documentElement.className='dark'")
 p.emulate_media(reduced_motion='reduce',color_scheme='light')
 p.keyboard.press('Alt+2')
 assert first(0).get_attribute('aria-pressed')=='true'
 host.locator('.toggle').click()
 shot('-collapsed')
 host.locator('.toggle').click()
 assert host.locator('section').evaluate('s=>getComputedStyle(s).animationName')=='none'
 assert host.locator('.primary').evaluate('s=>getComputedStyle(s).transitionDuration')=='0s'
 assert host.get_attribute('data-theme')=='dark'
 shot('-dark')
 p.once('dialog',lambda d:d.accept('工程数学与数值计算课程复习资料课堂问答及实验记录文件夹'))
 open_list();host.locator('.row').nth(1).get_by_text('备注').click()
 shot('-locations')
 for width in [390,320]:
  p.set_viewport_size({'width':width,'height':565})
  fits()
  assert first(1).evaluate('el=>el.scrollWidth>el.clientWidth&&getComputedStyle(el).textOverflow==="ellipsis"')
  assert '论文阅读' in first(1).get_attribute('title')
  assert host.locator('.row').nth(1).get_by_text('更换').is_visible()
  if width==390:shot('-narrow')
 btn('收起列表').click()
 p.emulate_media(forced_colors='active')
 assert auto.evaluate('el=>getComputedStyle(el).appearance')=='auto'
 p.emulate_media(forced_colors='none',color_scheme='dark')
 p.evaluate("document.documentElement.className=''")
 assert host.get_attribute('data-theme')=='dark'
 p.evaluate("document.documentElement.className='light'")
 assert host.locator('section').evaluate('s=>getComputedStyle(s).backgroundColor')=='rgb(255, 255, 255)'
 print('PASS · one-shot, keyboard focus, Escape, light/dark, reduced motion, forced colors, 320/390px long names')
 print('PASS · hotkeys, alias, chat scope, refresh, no implicit grant, narrow panel')
 auto.uncheck()
 p.set_viewport_size({'width':1200,'height':840})
 fmt=host.get_by_label('导出格式')
 assert fmt.input_value()=='md'
 def settled():
  p.wait_for_function("()=>!document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.primary').disabled")
 # A terminal hidden system message is extra bookkeeping, not a new answer.
 p.evaluate("""()=>{const orig=window.mockFetch;window.mockFetch=async id=>{
 const raw=await orig(id);raw.mapping.tail={id:'tail',parent:raw.current_node,
 message:{id:'tail',author:{role:'system'},status:'finished_successfully',metadata:{is_visually_hidden_from_conversation:true}}};
 raw.current_node='tail';raw.update_time='2026-12-16T12:00:00Z';return raw};
 const el=document.querySelector('main div');el.removeAttribute('data-message-id');
 el.setAttribute('data-chatgpt-search-message-ids','thinking a3 tail')}""")
 for ext in ['md','html','json']:
  fmt.select_option(ext)
  save.click();settled()
  assert ('已保存' in note() or '内容未变' in note()),note()
  count=p.evaluate('writes')
  save.click();settled()
  assert '内容未变' in note() and p.evaluate('writes')==count,note()
 assert len(p.evaluate('files(0)'))==4
 assert p.evaluate("""async name=>{let d=await mockFiles.getDirectoryHandle('cgpt-folder-0');
   const read=async ext=>(await(await d.getFileHandle(name+'.'+ext)).getFile()).text();
   return JSON.parse(await read('json')).messages.length===6 && (await read('html')).includes('第3轮回答')}""",'ChatGPT-'+chat)
 fmt.select_option('md')
 auto.check()
 tab('批量导出').click()
 assert btn('关闭自动保存并继续').is_visible() and auto.is_checked()
 assert not btn('查找对话').is_visible()
 shot('-pause')
 btn('关闭自动保存并继续').click()
 assert not auto.is_checked()
 preview=btn('查找对话')
 assert preview.is_enabled()
 fits();shot('-batch')
 btn('近 7 天').click()
 assert btn('近 7 天').get_attribute('aria-pressed')=='true'
 btn('近 30 天').click()
 assert btn('近 30 天').get_attribute('aria-pressed')=='true'
 btn('不限日期').click()
 preview.click();settled()
 assert '未变 1' in host.locator('.batchBox').inner_text(),note()
 assert active('.results .line b')
 assert host.locator('.batchItems input').count()==1
 assert not host.locator('.batchItems input').is_checked()
 p.set_viewport_size({'width':390,'height':780});fits()
 shot('-incremental')
 btn('全选已列出').click()
 host.get_by_role('button',name='保存 1 条到「数学 / 课程笔记」').click();settled()
 assert '批量保存完成' in note() and '已保存 1' in note(),note()
 assert len(p.evaluate('files(0)'))==5
 before=p.evaluate('[writes,calls]')
 preview.click();settled()
 assert '未变 2' in host.locator('.batchBox').inner_text()
 assert p.evaluate('[writes,calls]')==before
 btn('修改筛选').click()
 btn('指定项目').click();settled()
 assert preview.is_disabled(),note()
 host.get_by_label('选择项目').select_option('g-p-course')
 btn('自定义').click()
 day=p.evaluate("new Date(1797422400000).toLocaleDateString('sv-SE')")
 host.get_by_label('开始日期').fill(day)
 host.get_by_label('结束日期').fill(day)
 p.set_viewport_size({'width':1200,'height':950});shot('-filters')
 preview.click();settled()
 assert host.locator('.batchItems input').count()==1 and '矩阵分析' in host.locator('.batchItems').inner_text(),note()
 assert '数学 · 期末复习 · '+day+' 至 '+day in host.locator('.results').inner_text()
 assert p.evaluate('[writes,calls]')==before
 p.set_viewport_size({'width':390,'height':950});fits()
 assert host.get_by_label('只保存新增或改过的对话').is_checked()
 btn('全选已列出').click()
 shot('-project')
 p.set_viewport_size({'width':320,'height':750});fits()
 btn('修改筛选').click();fits()
 host.get_by_label('只保存新增或改过的对话').uncheck()
 assert host.locator('.batchItems input').count()==0
 preview.click();settled()
 assert host.locator('.batchItems input').count()==2,note()
 btn('全选已列出').click()
 host.get_by_role('button',name='保存 2 条到「数学 / 课程笔记」').click();settled()
 assert '批量保存完成' in note() and '已保存 1' in note() and '未变 1' in note(),note()
 assert len(p.evaluate('files(0)'))==6
 tab('当前对话').click()
 assert not auto.is_checked()
 assert save.is_visible()
 print('PASS · project + local dates, full and delta preview, 320px, two selected, one new file')
 print('PASS · hidden terminal, grouped IDs, ISO times, MD / HTML / JSON, batch reads no unchanged details')
 # Real structured-clone of OPFS handles through Chromium IndexedDB.
 def wait_slot(page,i):
  page.wait_for_function("""i=>{const r=document.querySelector('#chat-folder-tool').shadowRoot;
   const b=r.querySelectorAll('.row button:first-child')[i];return !b.disabled&&b.ariaPressed==='true'}""",arg=i)
 choose(2);wait_slot(p,2)
 auto.check()
 load(p,reload=True);wait_slot(p,2);host.locator('.toggle').click()
 assert not auto.is_checked() and not auto.is_disabled()
 assert p.evaluate('[picks,grants,writes,calls]')==[0,0,0,0]
 print('PASS · reload restores four handles, last slot and alias with auto off and zero writes, picker or grants')
 q=context.new_page()
 q.on('pageerror',lambda err: errors.append(str(err)))
 load(q,"window.revoked=true");wait_slot(q,2)
 peer=q.locator('#chat-folder-tool');peer.locator('.toggle').click()
 assert peer.locator('.primary').is_disabled() and peer.locator('.grant').is_visible()
 assert '自动保存未开启' in peer.locator('.note').inner_text() and not peer.get_by_role('switch').is_checked()
 assert q.evaluate('[picks,grants,writes,calls]')==[0,0,0,0]
 peer.locator('.grant').click();wait_slot(q,2)
 assert q.evaluate('[picks,grants,writes,calls]')==[0,1,0,0]
 assert not peer.locator('.primary').is_disabled() and not peer.get_by_role('switch').is_checked()
 assert '项目记录' in peer.locator('.toggle').inner_text()
 print('PASS · new tab with expired permission keeps slot; explicit grant only, no picker')
 assert '自动保存未开启' not in peer.locator('.note').inner_text()
 saved=p.evaluate('files(0)')
 p.once('dialog',lambda d:d.accept())
 open_list();host.locator('.memory').click()
 p.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.note').textContent.includes('已清除')")
 assert p.evaluate('files(0)')==saved
 choose(1,peer)
 q.wait_for_function("()=>!document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.row button').disabled")
 load(p,reload=True)
 p.wait_for_timeout(250)
 assert p.evaluate("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelectorAll('.row[data-empty=true]').length") == 4
 assert p.evaluate('[picks,grants,writes,calls]')==[0,0,0,0]
 q.close()
 assert '数学' in first(0).inner_text()
 print('PASS · clear preserves notes, alias, stale tab cannot repopulate history')
 host.locator('.toggle').click()
 choose(0);wait_slot(p,0)
 p.once('dialog',lambda d:d.accept())
 open_list();host.locator('.memory').click()
 p.wait_for_function("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelector('.memory').textContent.includes('已记住目录')")
 # Clear only the fake GM preferences in this isolated, synthetic origin.
 p.evaluate("localStorage.clear()")
 load(p,reload=True)
 host.locator('.toggle').click()
 assert auto.is_disabled()
 p.once('dialog',lambda d:d.accept())
 choose(0);wait_slot(p,0)
 assert '已记住目录' in host.locator('.memory').inner_text(),note()
 load(p,reload=True);wait_slot(p,0)
 assert '课程笔记' in first(0).inner_text() and '选择文件夹' in first(1).inner_text()
 assert p.evaluate('[picks,grants,writes,calls]')==[0,0,0,0]
 print('PASS · orphaned IndexedDB generation recovered after fresh opt-in only')
 # No real network or cookies. Another synthetic login, then another workspace.
 for setup in [
   "window.__reactRouterContext.state.loaderData.root.user.id='second';window.sessionUser='second'",
   "window.__reactRouterContext.state.loaderData.root.account={id:'other-workspace'}"
 ]:
  load(p,setup,reload=True)
  p.wait_for_function("()=>window.checks>0")
  p.wait_for_timeout(100)
  assert p.evaluate("()=>document.querySelector('#chat-folder-tool').shadowRoot.querySelectorAll('.row[data-empty=true]').length")==4
  assert p.evaluate('[picks,grants,writes,calls]')==[0,0,0,0]
 load(p,reload=True);wait_slot(p,0)
 print('PASS · other user and workspace cannot restore this history; returning restores it')
 assert not errors,errors
 print('PASS')
 b.close()
