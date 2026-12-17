// UI Studio reference. Native controls inside the original closed shadow root.
const preference = window.matchMedia?.('(prefers-color-scheme: dark)');
function syncTheme() {
    const classes = document.documentElement.classList;
    const dark = classes?.contains('dark') || (!classes?.contains('light') && preference?.matches);
    host.setAttribute('data-theme', dark ? 'dark' : 'light');
}
syncTheme();
preference?.addEventListener('change', syncTheme);
new MutationObserver(syncTheme).observe(document.documentElement, {attributes:true, attributeFilter:['class']});

make('style',root,`/* @include panel.css */`);
function icon(parent, d) {
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    for(const [key,value] of Object.entries({viewBox:'0 0 20 20',fill:'none',stroke:'currentColor',
        'stroke-width':'1.55','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))
        svg.setAttribute(key,value);
    path.setAttribute('d',d);svg.append(path);parent.append(svg);
}
const folderIcon='M2 6V4.5Q2 3 3.5 3H7L9 5H16.5Q18 5 18 6.5V15Q18 17 16 17H4Q2 17 2 15Z M2 8H18';
const part=(tag,parent,cls,text='')=>{
    const el=make(tag,parent,text);el.className=cls;return el;
};
const panel=make('section',root);
panel.id='archive-panel';panel.hidden=true;
panel.setAttribute('aria-label','对话存档');
const head=make('header',panel);
icon(head,'M2 3H18V7H2Z M3.5 7V16Q3.5 17 4.5 17H15.5Q16.5 17 16.5 16V7 M8 10.5H12');
make('span',head,'对话存档');
make('small',head,'2.44.0.7');
const close=make('button',head);
icon(close,'M5 5L15 15M15 5L5 15');
close.title='收起（Esc）';close.setAttribute('aria-label','收起');
const tabs=part('div',panel,'tabs');
tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','保存方式');
function tab(id,name,subtitle,path){
    const btn=make('button',tabs);
    btn.id=id+'-tab';btn.setAttribute('role','tab');btn.setAttribute('aria-label',name);
    btn.setAttribute('aria-controls',id);
    icon(btn,path);
    make('strong',btn,name);
    const desc=make('small',btn,subtitle);
    desc.id=id+'-detail';btn.setAttribute('aria-describedby',desc.id);
    return btn;
}
const single=tab('one','当前对话','保存这条会话的多轮问答','M3 4Q3 2.5 4.5 2.5H15.5Q17 2.5 17 4V12Q17 13.5 15.5 13.5H9L4 17V13.5Q3 13.5 3 12Z M6.5 6.5H13.5 M6.5 9.5H11');
const batch=tab('many','批量导出','按项目、日期筛选','M2 6L10 2L18 6L10 10Z M2 10L10 14L18 10 M2 14L10 18L18 14');
const pair=part('div',panel,'pair');
const dest=part('div',pair,'unit');
make('span',dest,'保存到');
const place=part('button',dest,'place');
icon(place,folderIcon);
const placeName=make('span',place),placeAction=make('small',place);
place.setAttribute('aria-controls','locations');
const typeLabel=part('label',pair,'unit','文件格式');
const type=make('select',typeLabel);
type.setAttribute('aria-label','导出格式');
for(const [value,text] of [['md','笔记 (Markdown)'],['html','网页 (HTML)'],['json','数据 (JSON)']])make('option',type,text).value=value;
type.value='md';
const manage=part('div',panel,'manage');
manage.id='locations';manage.hidden=true;
const meta=part('div',manage,'meta');
make('b',meta,'常用文件夹');make('kbd',meta,'Alt + 1–4 快速切换');
const list=part('div',manage,'list');
const tools=part('div',manage,'line');
const memory=part('button',tools,'memory','记住目录');
memory.title='只选专用文件夹。同源网页脚本可能访问已授权的目录。';
const done=part('button',tools,'textbtn','收起列表');
const grant=part('button',panel,'grant','重新授权');grant.hidden=true;
const singleBox=part('div',panel,'singleBox');
singleBox.id='one';singleBox.setAttribute('role','tabpanel');singleBox.setAttribute('aria-labelledby',single.id);
const save=part('button',singleBox,'primary');
icon(save,'M10 2V12M6 8L10 12L14 8M3 12V15Q3 17 5 17H15Q17 17 17 15V12');
make('span',save,'保存当前对话');
const bar=part('div',singleBox,'bar');
const label=part('label',bar,'autohead');
const autoLabel=make('span',label,'有新回答时自动保存');
const stateText=make('small',label);
stateText.setAttribute('aria-hidden','true');
const auto=make('input',label);auto.type='checkbox';auto.setAttribute('role','switch');
auto.setAttribute('aria-label','有新回答时自动保存');
const scopeLine=part('label',bar,'line','自动保存范围');
const scope=make('select',scopeLine);scope.setAttribute('aria-label','自动保存范围');
make('option',scope,'仅当前对话').value='chat';
make('option',scope,'本标签页打开的对话').value='tab';
scope.value=current()?'chat':'tab';
const hint=make('p',bar);hint.id='scope-hint';auto.setAttribute('aria-describedby',hint.id);
const batchBox=part('div',panel,'batchBox');
batchBox.id='many';batchBox.hidden=true;
batchBox.setAttribute('role','tabpanel');batchBox.setAttribute('aria-labelledby',batch.id);
const pauseBox=part('div',batchBox,'pauseBox');
make('b',pauseBox,'自动保存正在运行');
make('p',pauseBox,'批量导出前请先关闭自动保存。完成后，可在“当前对话”里重新开启。');
const pause=make('button',pauseBox,'关闭自动保存并继续');
const filterBar=part('div',batchBox,'filters');
function field(title,id){
    const box=part('div',filterBar,'field');
    const heading=part('span',box,'legend',title);heading.id=id;
    const group=part('div',box,'choices');
    group.setAttribute('role','group');group.setAttribute('aria-labelledby',id);
    return {box,group};
}
const originField=field('从哪里查找？','source-label');
const source=originField.group;source.value='main';
const sourceButtons=[make('button',source,'普通对话'),make('button',source,'指定项目')];
const project=make('select',originField.box);
project.setAttribute('aria-label','选择项目');project.hidden=true;
const period=field('最后更新时间','date-label');
const ranges=period.group;ranges.className='choices ranges';
const dateChoices=['不限日期','近 7 天','近 30 天','自定义'].map(text=>make('button',ranges,text));
const dates=part('div',period.box,'dates');dates.hidden=true;
function dateInput(name){
    const field=make('input',make('label',dates,name));
    field.type='date';field.value='';field.setAttribute('aria-label',name);return field;
}
const startDate=dateInput('开始日期'),endDate=dateInput('结束日期');
const dateHint=make('p',period.box,'按本地时间计算，包含开始和结束当天。');
dateHint.hidden=true;
const deltaLabel=part('label',filterBar,'switch');
const delta=make('input',deltaLabel);delta.type='checkbox';delta.checked=true;
delta.setAttribute('aria-label','只保存新增或改过的对话');
const deltaCopy=make('span',deltaLabel,'只保存新增或改过的对话');
const deltaHint=make('small',deltaCopy);
const scan=part('button',batchBox,'scan','查找对话');
const results=part('div',batchBox,'results');results.hidden=true;
const topLine=part('div',results,'line');
const resultTitle=make('b',topLine,'选择要保存的对话');resultTitle.tabIndex=-1;
const refine=part('button',topLine,'textbtn','修改筛选');
const rangeInfo=make('p',results);
const batchInfo=make('p',results);
const listHead=part('div',results,'listHead');
const selectedCount=make('span',listHead);
const markPage=part('button',listHead,'textbtn','全选已列出');
const batchItems=part('div',results,'batchItems');
const actions=part('div',results,'actions');
const more=part('button',actions,'textbtn','加载更多');
const submit=part('button',results,'submit','请选择对话');
const dismiss=part('button',batchBox,'textbtn','停止');dismiss.hidden=true;
const note=part('p',panel,'note');
note.setAttribute('role','status');note.setAttribute('aria-atomic','true');
const toggle=part('button',root,'toggle');
toggle.setAttribute('aria-controls',panel.id);
icon(toggle,folderIcon);
const toggleText=make('span',toggle);
document.body.append(host);
