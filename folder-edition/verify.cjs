const fs=require('node:fs'),assert=require('node:assert/strict');
const real=Date.now(); let clock=real, tick=()=>{}, listener={},view={},running=false, rev=1, denied=false, canceled=false;
Date.now=()=>clock;
class E{
 constructor(t){this.tag=t;this.style={};this.children=[]}
 append(v){this.children.push(v)}
 attachShadow(){return this}
 setAttribute(){}
 addEventListener(){}
 getClientRects(){return [1]}
 closest(s){return s?.includes('#prompt-textarea')?this:null}
 getAttribute(s){return s==='data-message-id'?'a'+rev:null}
}
global.Element=E;
const body=new E('body'),item=new E('div');
global.document={cookie:'',body,head:new E('head'),createElement:t=>new E(t),createElementNS:(_,t)=>new E(t),addEventListener:(k,v)=>listener[k]=v,querySelectorAll:s=>s.includes('stop-button')?(running?[item]:[]):[item],documentElement:{getAttribute:()=>null,lang:'en'}};
global.window=global;global.top=global.self=global;global.unsafeWindow=global;
global.__reactRouterContext={state:{loaderData:{root:{user:{id:'synthetic-user'}}}}};
global.fetch=async()=>{throw Error('Unexpected network')};
const realDelay=global.setTimeout;
global.setTimeout=(fn,ms,...args)=>realDelay(fn,[800,1600,3200].includes(ms)?3:ms,...args);
global.MutationObserver=class {observe(){}};
global.setInterval=(fn,n)=>{if(n===700)tick=fn};
const id='11111111-1111-4111-8111-111111111111';
global.location=new URL('https://chatgpt.com/c/'+id);
const db=new Map();let writes=0;
function folder(path){
 return {name:path,queryPermission:async()=>denied?'denied':'granted',getDirectoryHandle:async name=>folder(path+'/'+name),
 async getFileHandle(name,o={}){
 let key=path+'/'+name;
 if(!db.has(key)&&!o.create)throw new DOMException('none','NotFoundError');
 if(!db.has(key))db.set(key,new Blob());
 let staged;
 return {getFile:async()=>db.get(key),createWritable:async()=>({write:async v=>staged=v,close:async()=>{db.set(key,staged);writes++},abort:async()=>{}})}
 }}
}
global.showDirectoryPicker=async ({id})=>{if(canceled)throw new DOMException('cancel','AbortError');return folder(id)};
const img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
let calls=0;
global.mockFetch=async id=>{
 calls++;
 const message=(mid,role,parent,parts)=>({id:mid,parent,children:[],message:{id:mid,author:{role},status:'finished_successfully',end_turn:true,create_time:100,content:{content_type:parts.length>1?'multimodal_text':'text',parts},metadata:{}}});
 let mapping={root:{id:'root',parent:null,children:['u1'],message:null}};
 for(let j=1;j<=rev;j++){
 const parts=['第几道模拟题？'+j];
 if(j===1)parts.push({content_type:'image_asset_pointer',asset_pointer:img});
 mapping['u'+j]=message('u'+j,'user',j===1?'root':'a'+(j-1),parts);
 mapping['a'+j]=message('a'+j,'assistant','u'+j,['第'+j+'轮回答']);
 }
 return {id,title:'测试对话',create_time:100,update_time:100+rev,current_node:'a'+rev,mapping};
};
const src=fs.readFileSync('ChatGPT-Folder.user.js','utf8').replace('async function _fetchSession() {','async function _fetchSession() {return {user:{id:"synthetic-user"}};').replace('\n\tmain();\n\tfunction main()', '\n\tfunction main()').replace('async function fetchConversation(chatId) {','async function fetchConversation(chatId) {return mockFetch(chatId);');
eval(src);
const delay=()=>new Promise(resolve=>setTimeout(resolve,50));
(async()=>{
 const host=body.children.at(-1),panel=host.children.find(x=>x.tag==='section');
 const flatten=el=>[el,...el.children.flatMap(flatten)];
 const find=name=>flatten(panel).find(el=>el.className===name);
 const list=find('list'),save=find('primary'),auto=find('autohead').children.find(el=>el.tag==='input'),note=find('note');
 const choose=async i=>{list.children[i].children[0].onclick({isTrusted:true});await delay()};
 const step=async ms=>{clock+=ms; tick();await delay()};
 const click=async e=>{e.onclick({isTrusted:true});await delay()};
 const key=i=>'cgpt-folder-'+i+'/ChatGPT-'+id+'.md';
 assert.equal(auto.disabled,true);await choose(0);await click(save);console.log(note.textContent);
 assert.equal(db.size,2);assert.match(await db.get(key(0)).text(),/assets\/image-/);
 assert.equal([...db.values()].find(f=>f.type==='').size>0,true);
 canceled=true;await choose(1);canceled=false;assert.match(note.textContent,/cgpt-folder-0/);
 await choose(1);await choose(0);
 auto.checked=true;auto.onchange({isTrusted:true});await step(4000);assert.equal(calls,1);
 running=true;rev=2;await step(700);await step(9000);assert.equal(calls,1);
 running=false;await step(800);await step(4000);console.log(note.textContent);
 assert.equal(db.size,2);assert.match(await db.get(key(0)).text(),/第2轮回答/);
 await step(5000);assert.equal(calls,3);
 await choose(1);listener.keydown({key:'Enter',isTrusted:true,type:'keydown',target:item});rev=3;
 await step(700);await step(3500);assert.match(await db.get(key(1)).text(),/第3轮回答/);assert.doesNotMatch(await db.get(key(0)).text(),/第3轮回答/);
 db.set(key(1),new Blob(['手动笔记']));await click(save);assert.equal(await db.get(key(1)).text(),'手动笔记');assert.match(note.textContent,/保护/);
 denied=true;await click(save);assert.equal(auto.checked,false);assert.match(note.textContent,/授权/);
 const prev=calls;location.pathname='/share/'+id;await click(save);assert.equal(prev,calls);
 console.log('PASS · markdown, image, cancel, switch, stream, debounce, quick turn, edits, revoked permission, share page');
})().catch(e=>{console.error(e);process.exitCode=1});
