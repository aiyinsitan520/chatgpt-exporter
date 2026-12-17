// User-triggered scans only. Both sources use the pinned upstream pagination APIs.
let preview=null,preset=0;
function resetResults(){
    preview?.controller?.abort();
    preview=null;
    batchItems.textContent=batchInfo.textContent='';
    markPage.hidden=submit.hidden=more.hidden=true;
    results.hidden=true;rangeInfo.textContent='';
}
function clearBatch(){
    resetResults();
    batchBox.hidden=true;
    source.value='main';project.hidden=true;project.textContent='';project.value='';
    startDate.value=endDate.value='';delta.checked=true;preset=0;
}
function filterNotice(text=''){
    if(!grant.hidden || accountChanged){draw();return}
    status(selected<0?'请先选择保存文件夹。':text);
}
type.onchange=()=>{
    const hadResults=!results.hidden;
    resetResults();
    filterNotice(hadResults?'格式已更改，请重新查找。其他格式的文件会保留。':'不同格式分别保存，其他格式的文件会保留。');
};
function shortDate(date){
    return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function applyPeriod(i){
    preset=i;
    if(!i)startDate.value=endDate.value='';
    if(i===1||i===2){
        const d=new Date(Date.now());
        endDate.value=shortDate(d);
        d.setDate(d.getDate()-(i===1?6:29));
        startDate.value=shortDate(d);
    }
}
function scopeSummary(){
    const where=source.value==='project'?(project.selectedOptions?.[0]?.textContent||'指定项目'):'普通对话';
    const time=(startDate.value||endDate.value)?
        (startDate.value||'最早')+' 至 '+(endDate.value||'现在'):'不限日期';
    return [where,time,delta.checked?'只看新增或改过的':'全部符合条件的对话'].join(' · ');
}
function filterKey(){
    return JSON.stringify([source.value,project.value,startDate.value,endDate.value,delta.checked]);
}
function dayBoundary(field,after=false){
    if(field.validity?.badInput)throw Error('请填写有效的日期。');
    if(!field.value)return after?Infinity:-Infinity;
    const date=new Date(field.value+'T00:00:00');
    if(!Number.isFinite(date.getTime()))throw Error('请填写有效的日期。');
    if(after)date.setDate(date.getDate()+1); // Next local midnight, including DST changes.
    return date.getTime();
}
function inRange(job,stamp){
    return !job.dated || (stamp>0 && stamp>=job.from && stamp<job.until);
}
function projectMatches(item,projectId){
    if(!projectId)return true;
    const explicit=item.project_id ?? item.gizmo_id;
    return explicit==null || explicit===projectId;
}
function checkPreview(job){
    if(!sameContext() || batchBox.hidden || preview!==job || job.failure || job.controller.signal.aborted ||
        selected!==job.index || slots[selected]!==job.dir || context!==job.origin || revision!==job.rev ||
        type.value!==job.format || filterKey()!==job.filters || auto.checked ||
        location.pathname!==job.route || isTemporaryChat() || isSharePage() || isDotPage())throw new Cancelled();
}
function batchFailure(err,job){
    if(err instanceof ScopeError){accountChanged=true;disconnect(err.message);return}
    if(preview!==job)return;
    clearBatch();
    if(['NotAllowedError','SecurityError'].includes(err.name))return lostPermission(job.index);
    if(err.name==='QuotaExceededError')return status('磁盘空间不足，已停止批量导出。',true);
    if(err.name==='RateLimitError')return status('请求受限，已停止。请等待 '+Math.ceil(err.retryAfterMs/1000)+' 秒。',true);
    if(job.timedOut)return status('读取列表超时，请稍后再试。',true);
    status(err instanceof Cancelled?'页面或目标变化，已停止批量导出。':
        /^[\u4e00-\u9fff]/.test(err.message)?err.message:'批量导出中断，请检查网络和文件夹权限，再重新查找。',true);
}
function updateBatchControls(job){
    const count=job.rows.filter(row=>row.box?.checked).length;
    markPage.hidden=submit.hidden=!job.rows.length;
    markPage.disabled=busy||!job.rows.length;
    markPage.textContent=count && count===job.rows.length?'取消全选':'全选已列出';
    submit.disabled=busy||count===0;
    selectedCount.textContent='已选 '+count+' / '+job.rows.length+' 条';
    submit.textContent=count?'保存 '+count+' 条到「'+slotLabel(job.index)+'」':'请先勾选要保存的对话';
    listHead.hidden=!job.rows.length;refine.disabled=busy;
    resultTitle.textContent=job.rows.length?'找到 '+job.rows.length+' 条对话':'没有符合条件的对话';
    more.hidden=!job.hasMore;more.disabled=busy;
    dismiss.hidden=!busy;
    for(const row of job.rows)if(row.box)row.box.disabled=busy;
}
// A failure invalidates other workers before they can commit. Drain them before
// enabling the controls again, even if a request is already in flight.
async function pool(job,items,limit,task){
    let next=0;
    async function worker(){
        try{
            while(next<items.length){
                checkPreview(job);
                await task(items[next++]);
            }
        }catch(err){
            job.failure??=err;
            job.controller.abort();
        }
    }
    await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));
    if(job.failure)throw job.failure;
}
function beginJob(){
    resetResults();
    return preview={dir:slots[selected],index:selected,format:type.value,origin:context,
        route:location.pathname,rev:revision,filters:filterKey(),controller:new AbortController(),
        rows:[],seen:new Set(),cursors:new Set(),cursor:null,offset:0,hasMore:false,
        unchanged:0,protectedFiles:0,unknownDate:0,outside:0,incremental:delta.checked};
}
async function requestList(job,load){
    checkPreview(job);
    const timer=setTimeout(()=>{job.timedOut=true;job.controller.abort()},30000);
    try{
        const result=await load(job.controller.signal);
        checkPreview(job);
        return result;
    }finally{clearTimeout(timer)}
}
async function loadProjects(){
    if(selected<0||!grant.hidden||batchBox.hidden||!context)return;
    const job=beginJob();
    busy=true;updateBatchControls(job);status('正在读取项目列表…');
    try{
        const entries=await requestList(job,async signal=>{
            await principal(job.origin,true);checkPreview(job);
            const projects=await fetchProjects(signal);
            await principal(job.origin,true);
            return projects;
        });
        const available=entries.filter(p=>typeof p?.id==='string' && /^[\w-]{1,160}$/.test(p.id));
        make('option',project,available.length?'请选择项目':'没有可选项目').value='';
        const names=available.map(p=>p.display?.name||p.id);
        available.forEach((p,i)=>{
            const name=names[i];
            make('option',project,names.indexOf(name)===names.lastIndexOf(name)?name:name+' · '+p.id).value=p.id;
        });
        project.value='';
        resetResults();
        status(available.length?'请选择一个项目。':'没有可选项目，请检查当前工作区。');
    }catch(err){batchFailure(err,job)}
    finally{busy=false;draw()}
}
async function inspectArchive(job,row){
    const owner=await digest(JSON.stringify([...job.scope,row.id]));
    const stem='ChatGPT-'+row.id,ext='.'+job.format;
    let text=await readText(job.dir,stem+'--'+owner.slice(0,16)+ext);
    if(text===null)text=await readText(job.dir,stem+ext);
    if(text===null){row.tag='新增';return}
    let record;
    try{record=await parseRecord(text,job.format)}
    catch{job.protectedFiles++;return}
    if(!record.owner){job.protectedFiles++;return}
    if(record.owner!==owner){row.tag='新增';return}
    const same=row.stamp && record.stamp>=row.stamp && (!row.tip || row.tip===record.tip);
    if(same && job.incremental){job.unchanged++;return}
    row.tag=same?'复核':'更新';
}
async function scanPage(job){
    const page=await requestList(job,signal=>job.projectId?
        fetchProjectConversationsPage(job.projectId,job.cursor,50,signal):
        fetchConversationsPage(job.offset,100,signal));
    if(job.projectId){
        if(page.cursor!==null && job.cursors.has(page.cursor))throw Error('项目列表分页重复，请重新查找。');
        job.cursor=page.cursor;job.cursors.add(page.cursor);
        job.hasMore=page.cursor!==null;
    }else job.hasMore=page.hasMore;
    job.offset+=page.items.length;
    const rows=[];
    for(const c of page.items){
        if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(c.id)||job.seen.has(c.id)||
            c.is_archived||c.is_temporary||c.is_deleted||!projectMatches(c,job.projectId))continue;
        job.seen.add(c.id);
        const stamp=milliseconds(c.update_time);
        if(!inRange(job,stamp)){
            if(!stamp)job.unknownDate++;else job.outside++;
            continue;
        }
        rows.push({id:c.id,stamp,tip:typeof c.current_node==='string'?c.current_node:null,title:c.title||'无标题'});
    }
    await pool(job,rows,4,row=>inspectArchive(job,row));
    checkPreview(job);
    for(const row of rows){
        if(!row.tag)continue;
        const label=make('label',batchItems);
        row.box=make('input',label);row.box.type='checkbox';row.box.disabled=true;
        row.box.onchange=()=>updateBatchControls(job);
        const date=row.stamp?new Date(row.stamp).toLocaleDateString():'日期未知';
        const text=make('b',label,row.title);
        text.title=row.title;
        make('em',label,({新增:'新对话',更新:'有更新',复核:'已保存'})[row.tag]);
        make('time',label,date);
        job.rows.push(row);
    }
}
async function previewRange(continuing=false){
    if(busy||picking||auto.checked||selected<0||!sameContext()||batchBox.hidden||!grant.hidden)return;
    if(isTemporaryChat()||isSharePage()||isDotPage())return status('请在普通对话或首页查找。',true);
    if(source.value==='project'&&!project.value)return status('请先选择项目。',true);
    if(!continuing&&(preset===1||preset===2))applyPeriod(preset);
    let from,until;
    try{
        from=dayBoundary(startDate);until=dayBoundary(endDate,true);
        if(from>=until)throw Error('开始日期不能晚于结束日期。');
    }catch(err){resetResults();return status(err.message,true)}
    const job=continuing?preview:beginJob();
    if(!job || (continuing&&!job.hasMore))return;
    if(!continuing)Object.assign(job,{from,until,dated:!!(startDate.value||endDate.value),
        projectId:source.value==='project'?project.value:null});
    busy=true;updateBatchControls(job);status('正在核对文件夹和账号…');
    try{
        checkPreview(job);
        await permission(job.dir);
        const scope=await principal(job.origin,true);
        if(job.scope && JSON.stringify(scope)!==JSON.stringify(job.scope))throw new ScopeError('账号已变化，请刷新。');
        job.scope=scope;
        // A single preview scans at most five pages. Loading more preserves selections.
        for(let i=0;i<5;i++){
            status('正在筛选 · 已读 '+job.offset+' 条…');
            await scanPage(job);
            if(!job.hasMore)break;
        }
        await principal(job.origin,true);
        checkPreview(job);
        results.hidden=false;
        rangeInfo.textContent=scopeSummary();
        batchInfo.textContent=['已检查 '+job.offset+' 条',job.outside?'日期范围外 '+job.outside+' 条':'',
            job.unchanged?'跳过未变 '+job.unchanged+' 条':'',
            job.protectedFiles?'已保护 '+job.protectedFiles+' 个旧文件或手改文件':'',
            job.unknownDate?'缺日期 '+job.unknownDate+' 条':'',job.hasMore?'还有更多对话':''].filter(Boolean).join(' · ');
        status(job.hasMore?'点“加载更多”可以继续查找，已勾选的对话会保留。':
            job.rows.length?'':job.unchanged?'这些对话都保存过了。可以修改筛选，查看已保存的对话。':'可以换个项目或扩大日期范围。');
    }catch(err){batchFailure(err,job)}
    finally{
        busy=false;
        if(preview===job)updateBatchControls(job);
        draw();
        if(!continuing&&preview===job&&!panel.hidden&&!results.hidden&&
            (!root.activeElement||root.activeElement===scan)&&
            (document.activeElement===document.body||document.activeElement===host))resultTitle.focus?.();
    }
}
async function exportSelected(){
    const job=preview;
    if(!job||busy||picking||batchBox.hidden||results.hidden)return;
    const chosen=job.rows.filter(r=>r.box.checked);
    if(!chosen.length)return;
    job.saving=true;
    busy=true;updateBatchControls(job);
    let saved=0,unchanged=0,failed=0,reason='';
    const label='批量';
    const progress=()=>status(label+'导出 '+(saved+unchanged+failed)+' / '+chosen.length+'…');
    try{
        progress();
        await pool(job,chosen,2,async row=>{
            const live=current()===row.id;
            const expected=live?lastReply():null;
            try{
                if(live&&(streaming()||!expected.id))throw Error('当前对话还未完成');
                const validateRange=item=>{
                    if(!inRange(job,item.stamp)||!projectMatches(item.raw,job.projectId)||
                        item.raw.is_archived||item.raw.is_temporary||item.raw.is_deleted)
                        throw Error('详情已超出筛选范围，请重新查找。');
                };
                const {written}=await saveSnapshot({id:row.id,dir:job.dir,origin:job.origin,format:job.format,
                    expected,automatic:true,minStamp:row.stamp,validateRange},()=>{
                    checkPreview(job);
                    if(live&&(streaming()||lastReply().key!==expected.key))throw new Cancelled();
                });
                if(written.unchanged)unchanged++;else saved++;
            }catch(err){
                if(err instanceof ScopeError||err instanceof Cancelled||err.name!=='Error')throw err;
                failed++;reason=/^[\u4e00-\u9fff]/.test(err.message)?err.message:'详情读取失败';
            }
            checkPreview(job);progress();
        });
        checkPreview(job);
        resetResults();
        status('批量保存完成。已保存 '+saved+' 条到「'+slotLabel(job.index)+'」，未变 '+unchanged+' 条，跳过 '+failed+' 条。'+
            (failed?'\n'+reason:''),!!failed,true);
    }catch(err){batchFailure(err,job)}
    finally{busy=false;draw()}
}
function switchMode(many,e){
    if(!e.isTrusted||busy||picking||!sameContext()||many===!batchBox.hidden)return;
    if(many&&(isTemporaryChat()||isSharePage()||isDotPage()))return status('请在普通对话或首页查找。',true);
    manage.hidden=true;
    resetResults();batchBox.hidden=!many;
    if(!grant.hidden||warning){draw();return}
    status(selected<0?'先选择一个专用文件夹，用来保存对话。':'');
}
single.onclick=e=>switchMode(false,e);
batch.onclick=e=>switchMode(true,e);
pause.onclick=e=>{
    if(!e.isTrusted||busy||picking||batchBox.hidden||!auto.checked||!sameContext())return;
    auto.checked=false;auto.onchange(e);
    batchBox.hidden=false;status('已关闭自动保存。批量导出后如需继续，请手动开启。');
    sourceButtons[0].focus?.();
};
refine.onclick=e=>{
    if(!e.isTrusted||busy||picking||results.hidden||!sameContext())return;
    resetResults();filterNotice();sourceButtons[source.value==='project'?1:0].focus?.();
};
sourceButtons.forEach((button,i)=>button.onclick=e=>{
    if(!e.isTrusted||busy||picking||auto.checked||!sameContext())return;
    if(batchBox.hidden||!results.hidden||(i&&(selected<0||!grant.hidden)))return;
    const next=i?'project':'main';
    if(source.value===next && (!i||project.value))return;
    source.value=next;
    return source.onchange(e);
});
dateChoices.forEach((button,i)=>button.onclick=e=>{
    if(!e.isTrusted||busy||picking||auto.checked||!sameContext())return;
    if(batchBox.hidden||!results.hidden)return;
    resetResults();applyPeriod(i);filterNotice();
});
source.onchange=e=>{
    if(!e.isTrusted||busy||picking||auto.checked||!sameContext())return;
    resetResults();project.value='';project.textContent='';
    project.hidden=source.value!=='project';
    if(!project.hidden)return loadProjects();
    filterNotice();
};
for(const field of [project,startDate,endDate,delta]){
    field.oninput=field.onchange=()=>{
        if(busy||picking||auto.checked||!sameContext())return;
        resetResults();
        filterNotice();
    };
}
scan.onclick=e=>{if(e.isTrusted)return previewRange()};
more.onclick=e=>{if(e.isTrusted)return previewRange(true)};
markPage.onclick=e=>{
    if(!e.isTrusted||!preview||busy)return;
    const checked=preview.rows.some(r=>!r.box.checked);
    for(const row of preview.rows)row.box.checked=checked;
    updateBatchControls(preview);
};
submit.onclick=e=>{if(e.isTrusted)return exportSelected()};
dismiss.onclick=e=>{
    if(!e.isTrusted)return;
    resetResults();
    status(busy?'已请求停止，已完成的文件保留。':'已清空本次选择。');
};
