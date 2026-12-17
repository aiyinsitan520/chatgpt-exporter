// Handles are structured-cloneable, not JSON. The site's IndexedDB is shared
// with same-origin scripts. Persist only after explicit opt-in in this profile.
const historyMarker='folder:history-v1:'+location.origin;
let historyScope=null, leaving=false;
const historyAvailable=()=>{
    try{return !!(GMStorage.supported && window.indexedDB && crypto.randomUUID)}
    catch{return false}
};
function historyStore(key,update){
    return new Promise((resolve,reject)=>{
        let db,tx,done=false;
        const finish=(err,value)=>{
            if(done)return;
            done=true;clearTimeout(timer);db?.close();
            if(err)reject(err);else resolve(value);
        };
        const timer=setTimeout(()=>{
            try{tx?.abort()}catch{}
            finish(Error('目录记录超时'));
        },5000);
        let open;
        try{open=window.indexedDB.open('chat-folder-history-v1',1)}
        catch(e){finish(e);return}
        open.onupgradeneeded=()=>open.result.createObjectStore('places');
        open.onerror=()=>finish(open.error);
        open.onblocked=()=>finish(Error('目录记录被占用'));
        open.onsuccess=()=>{
            db=open.result;
            if(done){db.close();return}
            try{
                tx=db.transaction('places',update?'readwrite':'readonly');
                const table=tx.objectStore('places');
                const read=table.get(key);
                let result;
                tx.onabort=()=>finish(tx.error||Error('目录记录已取消'));
                tx.oncomplete=()=>finish(null,result);
                read.onsuccess=()=>{
                    try{
                        result=read.result;
                        if(update){
                            result=update(result);
                            if(result===null)table.delete(key);else table.put(result,key);
                        }
                    }catch(err){tx.abort();finish(err)}
                };
            }catch(err){finish(err)}
        };
    });
}
async function verifiedHistoryKey(origin){
    const who=await principal(origin,true);
    const key=historyMarker+':'+await digest(JSON.stringify(who));
    if(leaving||origin!==identity())throw new Cancelled();
    return key;
}
function checkHistory(scope){
    if(leaving||historyScope!==scope||scope.origin!==identity()||accountChanged)throw new Cancelled();
}
function validPlace(entry){
    const h=entry?.handle;
    return typeof entry?.id==='string' && h?.kind==='directory' && typeof h.name==='string' &&
        typeof h.queryPermission==='function' && typeof h.getFileHandle==='function' &&
        typeof h.requestPermission==='function';
}
async function restoreHistory(){
    if(!historyAvailable() || leaving || selected>=0 || picking || busy || accountChanged ||
        isTemporaryChat() || isSharePage() || isDotPage())return;
    const origin=identity(),rev=revision;
    if(!GMStorage.get(historyMarker))return;
    const valid=()=>!leaving && !accountChanged && rev===revision && origin===identity() &&
        selected<0 && !picking && !busy && !auto.checked;
    try{
        const key=await verifiedHistoryKey(origin);
        const gen=GMStorage.get(key);
        if(!valid()||typeof gen!=='string'||!gen)return;
        const record=await historyStore(key);
        if(!valid()||GMStorage.get(key)!==gen)return;
        if(!record||record.gen!==gen||!Array.isArray(record.places)){
            status('本站目录记录不可用。请重新选择文件夹，再开启记忆。',true);
            return;
        }
        const places=slots.map((_,i)=>validPlace(record.places[i])?record.places[i]:null);
        const i=record.selected;
        if(!Number.isInteger(i)||!places[i])throw Error('目录记录缺失');
        let allowed=false;
        try{await permission(places[i].handle);allowed=true}catch{}
        if(!valid()||GMStorage.get(key)!==gen || await verifiedHistoryKey(origin)!==key ||
            !valid()||GMStorage.get(key)!==gen)return;
        historyScope={origin,key,gen,ids:places.map(p=>p?.id)};
        places.forEach((entry,n)=>slots[n]=entry?.handle||null);
        selected=i;context=origin;revision++;grant.hidden=allowed;
        if(allowed)status('已恢复 · '+nameOf(i)+'。自动保存已关闭。');
        else status('目录 '+(i+1)+' 已记住，需要重新授权。请点“重新授权”，自动保存未开启。',true);
    }catch{
        if(valid())status('未能恢复目录。请确认账号、网络和本站存储，或手动选择目录。',true);
    }
}
async function rememberPlaces(origin){
    const key=await verifiedHistoryKey(origin);
    if(context!==origin||selected<0||accountChanged)throw new Cancelled();
    const gen=crypto.randomUUID();
    const places=slots.map(handle=>handle?{id:crypto.randomUUID(),handle}:null);
    const scope={origin,key,gen,ids:places.map(p=>p?.id)};
    // Serialize the two stores across tabs. Reclaim a stale IDB generation only
    // after a new explicit consent, never restore it using a missing GM key.
    const previous=GMStorage.get(key);
    await navigator.locks.request('folder-history:'+key,async()=>{
        if(GMStorage.get(key)!==previous)throw new Cancelled();
        GMStorage.set(historyMarker,true);
        await historyStore(key,old=>{
            if(origin!==identity()||leaving||context!==origin||GMStorage.get(key)!==previous||
                (previous && old?.gen===previous))throw new Cancelled();
            return {gen,selected,places};
        });
        GMStorage.set(key,gen);
    });
    if(leaving||origin!==identity()||context!==origin)return;
    historyScope=scope;
    status('已记住目录 · '+nameOf(selected)+'。刷新后自动保存仍关闭。');
}
async function saveChoice(i,replaced=false){
    if(leaving||accountChanged)return;
    if(!historyAvailable()){
        if(replaced)status('当前目录 · '+nameOf(i)+'。浏览器或油猴存储不可用，仅本页有效。');
        return;
    }
    const origin=context,scope=historyScope;
    try{
        if(!scope){
            if(!replaced)return;
            const key=await verifiedHistoryKey(origin);
            if(context!==origin||leaving)return;
            const consent=GMStorage.get(key);
            if(consent===false)return;
            if(consent && (await historyStore(key))?.gen===consent){
                status('本页使用新选择。已有历史未覆盖，请刷新恢复。',true);return;
            }
            if(leaving||context!==origin||origin!==identity())return;
            if(!window.confirm('记住这个账号和工作区的 4 个目录及当前选择？\n目录句柄保存在本站浏览器数据库，同源脚本可能使用仍获授权的目录。请只选专用文件夹。\n取消则只在本页使用，之后可点“记住目录”。')){
                GMStorage.set(key,false);return;
            }
            await rememberPlaces(origin);
            return;
        }
        checkHistory(scope);
        const place={id:crypto.randomUUID(),handle:slots[i]};
        await historyStore(scope.key,old=>{
            checkHistory(scope);
            if(old?.gen!==scope.gen || GMStorage.get(scope.key)!==scope.gen ||
                old.places[i]?.id!==scope.ids[i])throw new Cancelled();
            if(replaced)old.places[i]=place;
            old.selected=i;
            return old;
        });
        if(replaced)scope.ids[i]=place.id;
    }catch(err){
        if(leaving||context!==origin||!sameContext())return;
        if(err instanceof ScopeError){accountChanged=true;disconnect(err.message);return}
        status(err instanceof Cancelled?'其他页面已更改目录记录。当前选择仅本页有效，请刷新。':
            '当前目录可在本页使用，但未能记住本次选择。请检查本站存储。',true);
    }
}
memory.onclick=async e=>{
    if(!e.isTrusted||picking||busy||auto.checked||!sameContext()||selected<0)return;
    const scope=historyScope,origin=context;
    picking=true;draw();
    try{
        if(!scope){
            if(window.confirm('记住当前四个位置？目录句柄保存在本站浏览器数据库，同源脚本可能使用仍获授权的目录。请只选专用文件夹。'))
                await rememberPlaces(origin);
        }else{
            if(!window.confirm('清除此账号和工作区的目录记忆并断开本页？保留备注及本地文件。浏览器权限请在网站设置中管理。'))return;
            checkHistory(scope);
            await historyStore(scope.key,old=>{
                checkHistory(scope);
                if((old && old.gen!==scope.gen)||GMStorage.get(scope.key)!==scope.gen)throw new Cancelled();
                return null;
            });
            if(GMStorage.get(scope.key)===scope.gen)GMStorage.set(scope.key,false);

            disconnect('已清除目录记忆。备注和本地文件已保留。');
            await loadAliases();
        }
    }catch{
        if(!leaving&&sameContext())status('目录记忆操作未完成，请刷新并检查本站存储。',true);
    }finally{picking=false;draw()}
};
