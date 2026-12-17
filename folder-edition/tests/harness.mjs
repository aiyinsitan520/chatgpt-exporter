import { readFileSync } from 'node:fs'
import { createContext, Script } from 'node:vm'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { memoryFolder } from './memory.mjs'

export const id='11111111-1111-4111-8111-111111111111'
export const other='22222222-2222-4222-8222-222222222222'
export const filename='ChatGPT-'+id+'.md'
export const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
export const trusted={isTrusted:true}
export const image=(src=png)=>({content_type:'image_asset_pointer',asset_pointer:src})
export function node(id,parent,role,parts) {
    return {id,parent,children:[],message:{id,author:{role},status:'finished_successfully',
        end_turn:true,create_time:100,recipient:'all',metadata:{},
        content:{content_type:parts.some(x=>typeof x!=='string')?'multimodal_text':'text',parts}}}
}
export function chat(turns=1,chatId=id) {
    const mapping={root:{id:'root',parent:null,children:['u1'],message:null}}
    for(let n=1;n<=turns;n++){
        const parent=n===1?'root':'a'+(n-1)
        mapping['u'+n]=node('u'+n,parent,'user',['合成问题 '+n])
        mapping['a'+n]=node('a'+n,'u'+n,'assistant',['回答 '+n])
        mapping[parent].children=['u'+n]
        mapping['u'+n].children=['a'+n]
    }
    return {id:chatId,conversation_id:chatId,title:'模拟测试',create_time:100,
        update_time:100+turns,current_node:'a'+turns,mapping}
}
class E{
    constructor(tag){this.tag=tag;this.children=[];this.style={};this.checked=false;this.listeners={}}
    set textContent(value){this._text=value;this.children=[]}
    get textContent(){return this._text||''}
    append(v){this.children.push(v)}
    setAttribute(k,v){this[k]=v}
    getAttribute(k){return k==='data-message-id'?this.mid:null}
    addEventListener(k,v){this.listeners[k]=v}
    closest(s){return s.includes('prompt-textarea')?this:null}
    getClientRects(){return [1]}
    attachShadow(){return this}
}
let script=readFileSync(new URL('../ChatGPT-Folder.user.js',import.meta.url),'utf8')
function replaceOnce(from,to) {
    assert.equal(script.split(from).length,2,from)
    script=script.replace(from,()=>to)
}
replaceOnce('\n\tmain();\n\tfunction main()', '\n\tfunction main()')
replaceOnce('async function _fetchSession() {','async function _fetchSession() {return {user:{id:env.account}};')
replaceOnce('async function getTeamAccountId() {','async function getTeamAccountId() {return env.workspace;')
replaceOnce('async function fetchConversation(chatId) {','async function fetchConversation(chatId) {env.calls++;return structuredClone(await env.get(chatId));')
replaceOnce('function fetchConversations(offset = 0, limit = 20, signal) {','function fetchConversations(offset = 0, limit = 20, signal) {env.pages.push(offset);return env.page(offset,limit);')
replaceOnce('async function fetchAttachmentFile(fileId, dotRoomId) {','async function fetchAttachmentFile(fileId, dotRoomId) {env.attachments.push(fileId);throw new Error("synthetic missing");')
replaceOnce('\n    loadAliases().then(restoreHistory).catch(()=>{});',
    '    env.expose={single,place,manage,done,sourceButtons,dateChoices,dates,results,refine,pause,pauseBox,selectedCount,rangeInfo,memory,type,batch,source,project,startDate,endDate,delta,scan,markPage,submit,dismiss,more,batchInfo,batchBox,batchItems,rows,scope,auto,note,grant,save,toggle,run,lastReply,choose,controls:()=>({selected,busy,picking})};env.ready=loadAliases().then(restoreHistory);')
replaceOnce('async function fetchApi(url, options) {','async function fetchApi(url, options) {return env.api(new URL(url),options);')
const compiled=new Script(script,{filename:'ChatGPT-Folder.user.js'})
export async function kit({disk=memoryFolder('A'),account='fake-user',workspace='',settings=new Map(),pick=true}={}){
    const body=new E('body'), item=new E('div'),events={}
    const env={pages:[],calls:0,account,workspace,settings,disk,attachments:[],clock:100000,raw:chat(),running:false,
        disks:[disk,memoryFolder('B'),memoryFolder('C'),memoryFolder('D')],net:0,pickers:[],confirm:false}
    const user={id:account}
    const page={state:{loaderData:{root:{user}}}}
    const doc={body,head:new E('head'),createElement:t=>new E(t),createElementNS:(_,t)=>new E(t),documentElement:{lang:'en',getAttribute:k=>k==='data-theme'?'light':null},
        addEventListener:(key,fn)=>events[key]=fn,
        get cookie(){return env.workspace?'_account='+env.workspace:''},
        querySelectorAll:s=>s.includes('stop-button')?(env.running?[item]:[]):env.hidden?[]:[item]}
    const location=new URL('https://chatgpt.com/c/'+id)
    const ctx=createContext({
        env, AbortController, URL, URLSearchParams, Element:E, document:doc, navigator:{locks:navigator.locks}, location,
        console:{...console,error(){}}, TextEncoder,TextDecoder,crypto,atob,btoa,Blob,DOMException,structuredClone,
        __reactRouterContext:page, MutationObserver:class{observe(){}},
        Date:class extends Date{static now(){return env.clock}},
        setInterval(fn,ms){if(ms===700)env.poll=fn},
        setTimeout(fn,ms){return setTimeout(fn,ms>=30000?ms:1)},clearTimeout,
        fetch(){env.net++;throw Error('Unexpected network')},
        GM_getValue:(k,d)=>settings.get(k)??d,GM_setValue:(k,v)=>settings.set(k,v),GM_deleteValue:k=>settings.delete(k),
        prompt:()=>env.alias,confirm:()=>env.confirm,
        addEventListener:(k,v)=>events[k]=v,
        showDirectoryPicker:async options=>{
            env.pickers.push({...options})
            if(env.cancel)throw new DOMException('cancel','AbortError')
            const root=env.disks[Number(options.id.at(-1))].root
            root.isSameEntry=async other=>root===other
            return root
        },
    })
    ctx.window=ctx.self=ctx.top=ctx.unsafeWindow=ctx
    env.get=()=>env.raw
    item.mid='a1';item.textContent='回答 1'
    compiled.runInContext(ctx,{timeout:4000})
    await env.ready
    const ui=env.expose
    Object.assign(env,{user,item,ui,ctx,events,location,
        note:()=>ui.note.textContent,
        set(raw,mid=raw.current_node){env.raw=raw;item.mid=mid;item.textContent='answer '+mid},
        choose:i=>ui.choose(i),
        save:(i)=>ui.run(false,ui.lastReply(),i),
        toggle:(on=true,scope='chat')=>{ui.scope.value=scope;ui.auto.checked=on;ui.auto.onchange(trusted)},
        send:()=>events.keydown({isTrusted:true,type:'keydown',key:'Enter',target:item}),
        tick(ms=700){env.clock+=ms;env.poll()},
        async idle(){
            for(let i=0;i<3000;i++){
                if(!ui.controls().busy&&!ui.controls().picking){assert.equal(env.net,0);return}
                await delay(2)
            }
            throw Error('Save did not settle')
        },
        async turn(raw){env.send();env.set(raw);env.tick();env.tick(3100);await env.idle()},
    })
    if(pick)await env.choose(0)
    return env
}
