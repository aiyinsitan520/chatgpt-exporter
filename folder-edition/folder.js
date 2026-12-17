// Folder edition 2.44.0.7 · opt-in directory history, automatic mode stays per-document.
(function folderEdition() {
    if (window.top !== window.self || !canSaveToFolder() || !document.body) return;
    const host = document.createElement('div');
    host.id = 'chat-folder-tool';
    host.style.cssText = 'position:fixed;right:16px;bottom:72px;z-index:999999;display:block';
    const root = host.attachShadow({mode:'closed'});
    const make = (tag, parent, text='') => {
        const el = document.createElement(tag);
        el.textContent = text;
        parent.append(el);
        return el;
    };
    // @include panel.js
    const slots=[null,null,null,null];
    let selected=-1, busy=false, warning=false, revision=0, picking=false, watch=null, bound=null;
    let context='', aliases=[], aliasKey='', aliasContext='', accountChanged=false;
    const rows=slots.map((_,i)=>{
        const r=make('div',list); r.className='row';
        const use=make('button',r);
        const once=make('button',r,'只存这次');
        once.setAttribute('aria-label','仅这次存到位置 '+(i+1));
        once.title='仅这次保存到此目录，不切换自动保存位置';
        const rename=make('button',r,'备注');
        const change=make('button',r,'更换');
        use.onclick=e=>{if(e.isTrusted) chooseAndFocus(i)};
        once.onclick=e=>{
            if(!e.isTrusted||busy||picking||!batchBox.hidden)return;
            manage.hidden=true;draw();run(false,lastReply(),i);
        };
        change.onclick=e=>{if(e.isTrusted&&!busy&&!picking) pick(i)};
        rename.onclick=e=>{
            if(!e.isTrusted||busy||picking||!slots[i]||!sameContext())return;
            const value=window.prompt('为这个位置设置备注（仅备注存入油猴，留空可清除）',aliases[i]||'');
            if(value===null)return;
            aliases[i]=value.trim().slice(0,24);
            try {
                if(!aliasKey)throw Error();
                GMStorage.set(aliasKey,aliases);
                status('备注已更新。');
            } catch { status('备注仅本页有效。'); }
        };
        rename.setAttribute('aria-label','备注位置 '+(i+1));
        change.setAttribute('aria-label','更换位置 '+(i+1));
        return {r,use,once,rename,change};
    });
    function slotLabel(i) {
        const name=slots[i]?.name;
        if(!name)return aliases[i]?'重新连接 · '+aliases[i]:'＋ 选择文件夹';
        return aliases[i]?aliases[i]+' / '+name:name;
    }
    function nameOf(i) {
        return (i+1)+' · '+slotLabel(i);
    }
    function draw() {
        rows.forEach(({r,use,once,rename,change},i)=>{
            r.setAttribute('data-empty',String(!slots[i]));
            r.setAttribute('data-current',String(i===selected));
            use.textContent=slotLabel(i);
            use.title=nameOf(i);
            use.setAttribute('aria-label','位置 '+nameOf(i));
            use.className=i===selected?'chosen':'';
            use.setAttribute('aria-pressed',String(i===selected));
            use.disabled=change.disabled=once.disabled=rename.disabled=busy||picking;
            change.hidden=rename.hidden=!slots[i];
            once.hidden=!slots[i]||i===selected||!batchBox.hidden;
        });
        const many=!batchBox.hidden;
        const missing=selected<0||!grant.hidden;
        const blocked=busy||picking;
        const chosen=selected>=0?slotLabel(selected):'选择文件夹';
        placeName.textContent=chosen;
        place.title=chosen;
        placeAction.textContent=selected<0?'':'切换';
        place.setAttribute('data-empty',String(selected<0));
        place.setAttribute('aria-expanded',String(!manage.hidden));
        place.setAttribute('aria-label',selected<0?'选择文件夹':'切换文件夹，当前为'+chosen);
        place.disabled=blocked;
        memory.hidden=selected<0||!historyAvailable();
        memory.disabled=blocked||auto.checked;
        memory.textContent=historyScope?'已记住目录 · 清除':'记住目录';
        type.disabled=blocked||auto.checked;
        singleBox.hidden=many;
        for(const t of [single,batch]){
            const active=(t===batch)===many;
            t.setAttribute('aria-selected',String(active));
            t.tabIndex=active?0:-1;t.disabled=blocked;
        }
        pauseBox.hidden=!auto.checked;
        pause.disabled=blocked;
        filterBar.hidden=auto.checked||!results.hidden;
        scan.hidden=filterBar.hidden;
        dismiss.hidden=!busy||!many||!preview;
        for(const field of [...sourceButtons,project,...dateChoices,startDate,endDate,delta,scan])
            field.disabled=blocked||auto.checked;
        sourceButtons[1].disabled ||= missing;
        scan.disabled ||= missing||(source.value==='project'&&!project.value);
        sourceButtons.forEach((button,i)=>button.setAttribute('aria-pressed',String((i===1)===(source.value==='project'))));
        dateChoices.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===preset)));
        dates.hidden=preset!==3;
        dateHint.hidden=preset!==3;
        deltaHint.textContent=delta.checked?'对照所选文件夹，跳过已经保存且没变的对话。':'列出所有符合条件的对话，内容相同的文件不会重写。';
        auto.disabled=missing||picking||(busy&&!auto.checked);
        scope.disabled=auto.checked||blocked;
        stateText.textContent=auto.checked?'已开启':'已关闭';
        hint.textContent=(scope.value==='chat'?'保存当前分支的全部问答，离开这条对话后停止。':'这个标签页里其他对话的新回答也会保存。')+
            (auto.checked?'刷新后停止。先关闭自动保存才能更改范围和格式。':'刷新后需重新开启。');
        save.disabled=missing||blocked;
        grant.disabled=busy||picking;
        toggle.className='toggle'+(auto.checked?' active':'')+(warning?' warn':'');
        toggle.setAttribute('aria-busy',String(busy));
        const activity=!many||auto.checked||preview?.saving?'保存中…':preview?'查找中…':'正在停止…';
        toggleText.textContent=warning?('存档提醒'+(auto.checked?' · 自动仍开':'')):busy?activity:
            auto.checked?'自动 · '+(scope.value==='chat'?'当前对话':'本标签页')+' · '+slotLabel(selected):
            selected<0?'文件夹':'文件夹 · '+slotLabel(selected);
        toggle.title=toggleText.textContent;
        toggle.setAttribute('aria-expanded',String(!panel.hidden));
    }
    function status(text,warn=false,complete=false) {
        warning=warn; note.textContent=text;
        note.className=warn?'note warn':'note';
        note.setAttribute('data-state',complete&&!warn?'done':'info');
        draw();
    }
    async function loadAliases() {
        const key=identity();
        if(!GMStorage.supported||!JSON.parse(key)[0])return;
        const storageKey='folder:aliases:'+await digest(key);
        if(key!==identity())return;
        aliasKey=storageKey;aliasContext=key;
        try {
            const stored=GMStorage.get(storageKey);
            if(Array.isArray(stored))aliases=stored.slice(0,4).map(s=>typeof s==='string'?s.slice(0,24):'');
        } catch { aliasKey=''; }
        draw();
    }
    function disconnect(message) {
        manage.hidden=true;
        clearBatch();
        revision++; auto.checked=false; watch=null; bound=null;
        historyScope=null;
        slots.fill(null); selected=-1; context=''; grant.hidden=true;
        aliases=[]; aliasKey='';aliasContext='';
        status(message,true);
    }
    function sameContext() {
        if(!context&&!aliasContext)return true;
        const actual=identity();
        if(aliasContext&&aliasContext!==actual){aliases=[];aliasKey='';aliasContext=''}
        if(!context||actual===context)return true;
        accountChanged=true;
        disconnect('账号或工作区已切换，已断开目录。请刷新后重新连接。');
        return false;
    }
    toggle.onclick=e=>{
        panel.hidden=!panel.hidden;
        panel.className=e.detail?'pop':'';
        sameContext(); draw();
        if(!panel.hidden){
            if(warning){note.scrollIntoView({block:'nearest'});(grant.hidden?close:grant).focus({preventScroll:true})}
            else (busy?close:!batchBox.hidden?batch:place).focus({preventScroll:true});
        }
    };
    place.onclick=e=>{
        if(!e.isTrusted||picking||busy||!sameContext())return;
        if(selected<0)return chooseAndFocus(0);
        manage.hidden=!manage.hidden;draw();
        if(!manage.hidden)rows[selected].use.focus?.();
    };
    done.onclick=()=>{manage.hidden=true;draw();place.focus?.()};
    close.onclick=()=>{manage.hidden=true;panel.hidden=true;draw();toggle.focus()};
    root.addEventListener('keydown',e=>{
        if(panel.hidden)return;
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!manage.hidden)done.onclick();else close.onclick();return}
        if(e.isTrusted&&e.altKey&&/^[1-4]$/.test(e.key)){
            e.preventDefault();e.stopPropagation();chooseAndFocus(Number(e.key)-1);
        }
    });
    tabs.addEventListener('keydown',e=>{
        if(!e.isTrusted||busy||picking||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const next=e.key==='Home'?single:e.key==='End'?batch:e.target===batch?single:batch;
        next.onclick(e);next.focus();
    });
    scope.onchange=()=>draw();
    async function activate(i,replaced=false) {
        const hadResults=!results.hidden;
        resetResults();manage.hidden=true;
        selected=i; revision++; grant.hidden=true; resetWatch();
        status('当前目录 · '+nameOf(i)+(auto.checked?'\n下一轮新回答将保存到这里。':''));
        await saveChoice(i,replaced);
        if(hadResults&&!warning&&selected===i)status('请按当前文件夹重新查找。'+note.textContent);
    }
    async function permission(dir) {
        if(!dir.queryPermission||await dir.queryPermission({mode:'readwrite'})!=='granted')
            throw new DOMException('Permission','NotAllowedError');
    }
    function lostPermission(i) {
        clearBatch();
        if(selected!==i)return status('位置 '+(i+1)+' 需要授权。请点该行“更换”，当前保存位置未变。',true);
        auto.checked=false; revision++; watch=null; bound=null;
        grant.hidden=false;
        status('目录 '+(i+1)+' 授权已失效，自动保存已暂停。请点“重新授权”或“更换”，再手动开启。',true);
    }
    async function chooseAndFocus(i) {
        await choose(i);
        if(!panel.hidden && (!root.activeElement || root.activeElement===toggle) &&
            (document.activeElement===document.body || document.activeElement===host))
            place.focus?.({preventScroll:true});
    }
    async function choose(i) {
        if(busy||picking||!sameContext())return;
        if(!slots[i])return pick(i);
        const dir=slots[i],rev=revision;
        picking=true;draw();
        try {
            await permission(dir);
            if(rev===revision&&sameContext())await activate(i);
        } catch {
            if(rev===revision){selected=i;lostPermission(i)}
        } finally {picking=false;draw()}
    }
    grant.onclick=async e=>{
        if(!e.isTrusted||busy||picking||selected<0||!sameContext())return;
        const i=selected,dir=slots[i],rev=revision;
        if(!dir.requestPermission)return pick(i);
        picking=true;draw();
        try {
            if(await dir.requestPermission({mode:'readwrite'})!=='granted')throw Error();
            if(rev===revision&&sameContext())await activate(i);
        } catch {if(rev===revision)lostPermission(i)}
        finally {picking=false;draw()}
    };
    async function pick(i) {
        if(accountChanged||!sameContext())return status('请刷新后再连接文件夹。',true);
        const before=identity(),rev=revision;
        picking=true;draw();
        try {
            const dir=await getDirectoryPicker()({mode:'readwrite',id:'cgpt-folder-'+i});
            if(!dir)return;
            await permission(dir);
            let index=i;
            for(let j=0;j<slots.length;j++){
                if(slots[j]&&await dir.isSameEntry?.(slots[j])){index=j;break}
            }
            if(before!==identity()||rev!==revision)return status('页面已变化，请重新选择目录。',true);
            context=before;
            slots[index]=dir;
            await activate(index,true);
        } catch(err) {
            if(err.name!=='AbortError')status('无法授权。请在桌面 Chrome 或 Edge 中选择可读写的专用文件夹。',true);
        } finally {picking=false;draw()}
    }
    function current() {
        if(isTemporaryChat()||isSharePage()||!/^\/(?:g\/[\w-]+\/)?c\/[\da-f-]{36}\/?$/i.test(location.pathname))return null;
        return getChatIdFromUrl();
    }
    function lastVisible(selector) {
        const nodes=document.querySelectorAll(selector);
        for(let i=nodes.length-1;i>=0;i--){
            const node=nodes[i];
            if(node.getClientRects().length&&!node.closest('[hidden],[inert],[aria-hidden="true"]'))return node;
        }
        return null;
    }
    function streaming() {
        return !!lastVisible('[data-testid="stop-button"],[data-testid="stop-generating-button"],main .result-streaming,main [data-is-streaming="true"],main button[aria-label="Stop generating"],main button[aria-label="停止生成"]');
    }

    function lastReply() {
        const node=lastVisible('main [data-message-author-role="assistant"], main [data-message-author-role="user"], main [data-turn="assistant"], main [data-turn="user"], main [data-chatgpt-search-message-ids]');
        if(!node||node.closest('[data-message-author-role="user"],[data-turn="user"]'))return {key:'',id:''};
        const role=node.closest('[data-message-author-role="assistant"]');
        const direct=node.getAttribute('data-message-id')||role?.getAttribute('data-message-id');
        const visible=direct?[]:Array.from(node.querySelectorAll?.('[data-message-author-role="assistant"][data-message-id]')||[])
            .filter(el=>el.getClientRects().length&&!el.closest('[hidden],[inert],[aria-hidden="true"]'));
        const last=direct||visible.at(-1)?.getAttribute('data-message-id');
        const ids=last?[last]:(node.getAttribute('data-chatgpt-search-message-ids')||'').split(/\s+/)
            .filter(key=>/^[\w.-]{1,150}$/.test(key));
        const t=node.textContent||'';
        return {key:ids.join(' ')+'|'+t.length+'|'+t.slice(-70),id:ids.at(-1)||'',ids};
    }

    // @include sync.js
    // @include history.js
    // @include archive.js
    // @include incremental.js

    async function run(automatic,expected,index=selected) {
        if(busy||picking||!slots[index]||!sameContext())return;
        const id=current(),dir=slots[index],rev=revision,origin=context,format=type.value;
        if(!id)return status('请打开已保存的普通对话。临时会话、分享页与空白页不会写入。',true);
        if(streaming())return status('仍在生成，请稍后保存。',true);
        if(!expected.id)return status('找不到当前回答编号，请等回答显示后重试。',true);
        // A new answer may finish while the user reads the batch pause notice.
        if(!automatic)clearBatch();
        busy=true;status('正在核对回答和当前分支…');
        try {
            const {written,output}=await saveSnapshot({id,dir,origin,format,expected,automatic},()=>{
                if(!sameContext()||origin!==context||rev!==revision||slots[index]!==dir||current()!==id||
                    (automatic&&(!auto.checked||selected!==index))||streaming()||lastReply().key!==expected.key)
                    throw new Cancelled();
            });
            if(rev===revision)status(new Date().toLocaleTimeString()+(written.unchanged?' 内容未变':' 已保存')+
                ' · '+output.assets.size+' 张图片\n'+nameOf(index)+'/'+written.name+
                (selected!==index?'\n下次仍保存到 '+nameOf(selected):''),false,true);
        } catch(e) {
            if(e instanceof ScopeError){accountChanged=true;disconnect(e.message)}
            else if(rev!==revision)return;
            else if(e instanceof Cancelled)status('对话、分支或生成状态已变化，本次保存已取消。',true);
            else if(['SecurityError','NotAllowedError'].includes(e.name))lostPermission(index);
            else if(e.name==='QuotaExceededError')status('磁盘空间不足，旧存档已保留。请释放空间后重试。',true);
            else if(e.name==='NotFoundError'){
                if(index===selected){auto.checked=false;revision++;watch=null;bound=null}
                status('找不到目录或文件，请检查保存位置并点“更换”。',true);
            }
            else if(e.name==='RateLimitError')status('请求受限，请至少等待 '+Math.ceil(e.retryAfterMs/1000)+' 秒再试。',true);
            else status('未完成保存。'+(/^[\u4e00-\u9fff]/.test(e.message)?e.message:'请检查网络、磁盘或目录权限，并手动重试。'),true);
        } finally {busy=false;draw()}
    }

    async function saveSnapshot({id,dir,origin,format,expected,automatic,minStamp,validateRange},validate) {
        const started=Date.now();
        let expired=false;
        const check=()=>{
            if(expired)throw new Cancelled();
            validate();
            if(Date.now()-started>60000)throw Error('等待超时，已取消。请稍后重试。');
        };
        let deadline;
        try {
            if(!navigator.locks?.request)throw Error('浏览器无法协调多标签写入，已暂停。请使用桌面 Chrome 或 Edge。');
            const prepare=async()=>{
                await permission(dir);check();
                const owner=await ownerFor(origin,id);
                const item=await synced(id,expected,automatic,check,expected?.newSince);
                check();
                if(minStamp && item.stamp < minStamp)throw Error('会话列表比详情更新，请稍后重试。');
                validateRange?.(item);
                const output=await renderBranch(item,owner,check,format);
                check();
                return {owner,item,output};
            };
            const timeout=new Promise((_,reject)=>{
                deadline=setTimeout(()=>{
                    expired=true;
                    reject(Error('等待同步超时，旧存档已保留。请稍后重试。'));
                },60000);
            });
            const {owner,item,output}=await Promise.race([prepare(),timeout]);
            check();
            // The timeout can cancel work queued behind another tab. Once the write
            // starts, wait for close/abort so a late close cannot be reported as failure.
            const pending=navigator.locks.request('chat-folder-'+id,async()=>{
                check();
                if(await ownerFor(origin,id,true)!==owner)throw new ScopeError('账号或工作区已变化，请刷新。');
                check();
                return navigator.locks.request('chat-folder-v2-files',()=>{
                    check();clearTimeout(deadline);
                    return commit(dir,item,owner,output,automatic,check,()=>permission(dir));
                });
            });
            const written=await Promise.race([pending,timeout]);
            return {written,output};
        } finally {clearTimeout(deadline)}
    }



    function resetWatch() {
        const reply=lastReply();
        watch={id:current(),key:reply.key,armed:false,due:0,sent:0,baseline:reply.id};
    }
    save.onclick=e=>{if(e.isTrusted)run(false,lastReply())};
    auto.onchange=e=>{
        if(!e.isTrusted||selected<0||!grant.hidden||!sameContext()){auto.checked=false;draw();return}
        clearBatch();
        revision++;resetWatch();
        bound=auto.checked&&scope.value==='chat'?current():null;
        if(auto.checked&&scope.value==='chat'&&!bound){
            auto.checked=false;status('请先打开普通对话，或选择本标签页范围。',true);return;
        }
        status(auto.checked?'已开启。新回答同步后将存入 '+nameOf(selected)+'。':'已关闭自动保存。');
    };
    // A local input gesture covers short answers that finish between samples.
    function sent(e) {
        if(!auto.checked||!e.isTrusted||!watch||!(e.target instanceof Element))return;
        if(e.type==='keydown'&&(e.key!=='Enter'||e.shiftKey||e.isComposing||!e.target.closest('#prompt-textarea,main textarea,main [contenteditable="true"]')))return;
        if(e.type==='click'&&!e.target.closest('[data-testid="send-button"],[data-testid="composer-submit-button"]'))return;
        if(isSharePage()||isTemporaryChat()||isDotPage()||!sameContext())return;
        if(watch.id!==current()&&!bound)resetWatch();
        watch.sent=Date.now();watch.baseline=lastReply().id;watch.due=0;watch.armed=false;watch.newSince=0;
    }
    document.addEventListener('keydown',sent,true); document.addEventListener('click',sent,true);
    window.addEventListener?.('pagehide',()=>{leaving=true;disconnect('页面已离开。')});
    window.addEventListener?.('pageshow',e=>{
        if(!e.persisted)return;
        leaving=false;
        loadAliases().then(restoreHistory).catch(()=>{});
    });
    setInterval(()=>{
        if(context&&!sameContext())return;
        if(!batchBox.hidden && (!sameContext() || (preview && location.pathname!==preview.route))) {
            clearBatch();draw();
        }
        if(!auto.checked||!watch||picking||!sameContext())return;
        const id=current(),now=Date.now();
        if((bound&&bound!==id)||isTemporaryChat()||isSharePage()||isDotPage()){
            revision++;auto.checked=false;bound=null;watch=null;
            status('已离开保存范围，自动保存已停止。');return;
        }
        if(watch.id!==id){
            const fromNew=!watch.id&&id&&watch.sent&&now-watch.sent<60000?watch.sent:0;
            revision++;resetWatch();
            if(fromNew){watch.armed=true;watch.baseline='';watch.newSince=fromNew}
            else if(busy)status('已切换对话，旧任务已取消。');
        }
        if(!id)return;
        if(streaming()){
            watch.armed=true;watch.due=0;return;
        }
        if(watch.sent&&now-watch.sent>=60000)watch.sent=0;
        if(!watch.armed&&!watch.sent)return;
        const reply=lastReply();
        if(watch.sent&&reply.id&&reply.id!==watch.baseline)watch.armed=true;
        if(!watch.armed)return;
        if(!watch.due||watch.key!==reply.key){watch.due=now+3000;watch.key=reply.key;return}
        if(busy||now<watch.due)return;
        watch.armed=false;watch.sent=0;watch.due=0;
        if(!reply.id||reply.id===watch.baseline){
            status('尚未确认新的回答编号，已跳过。请核对后手动保存。',true);return;
        }
        watch.baseline=reply.id;
        reply.newSince=watch.newSince;watch.newSince=0;
        run(true,reply);
    },700);
    status('先选择一个专用文件夹，用来保存对话。');
    loadAliases().then(restoreHistory).catch(()=>{});
})();
