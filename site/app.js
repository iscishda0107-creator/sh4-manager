'use strict';
if(!SH4Release.allowed){document.body.textContent='この版は配信用のURLで開いてください。';throw Error('Unexpected SH4 deployment path');}
const $=x=>document.getElementById(x),M=SH4,root=$('screen'),msg=$('message');let horses=[],tab='active',pending=[],current=null;let storageOK=false,loadedRaw=null,loadedLegacyRaw=null,legacyDigest=null,storageConflict=false,migration=null;const treeViews=new Map();
const E=(tag,text,cls)=>{let e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};const B=(text,fn,cls)=>{let b=E('button',text,cls);b.type='button';b.onclick=fn;return b;};const panel=()=>E('section',undefined,'panel');const note=t=>E('p',t,'muted');const say=(s,err=false)=>{msg.textContent=s;msg.className=err?'warn':'';};const keys=M.storageKeys;
const samples=SH4Release.channel==='development'?globalThis.SH4Samples:null;
const quickRegistrationLabel='＋ 簡易登録';
const listModes={
 active:{title:'現役馬一覧',major:'active',includes:horse=>horse.状態!=='殿堂馬'},
 runners:{title:'現役馬一覧',major:'active',includes:horse=>horse.状態==='現役馬'},
 breeding:{title:'種牡馬・繁殖牝馬一覧',major:'active',includes:horse=>['種牡馬','繁殖牝馬'].includes(horse.状態)},
 hall:{title:'殿堂馬一覧',major:'hall',includes:horse=>horse.状態==='殿堂馬'},
 all:{title:'全所有馬一覧',major:null,includes:()=>true},
};
const listStateKey=keys.legacyHorses+':list-view';
const listStates=Object.fromEntries(Object.keys(listModes).map(key=>[key,{query:'',sort:'updated',top:0}]));
const reviewIds=new WeakMap(), editEntries=new Map();
let view='',unsavedEdit=null,captureView=null,treeViewer=null,pendingRaw=null;
try{
 const saved=JSON.parse(sessionStorage.getItem(listStateKey));
 for(const [key,state] of Object.entries(listStates)){
  const previous=saved?.[key];
  if(typeof previous?.query==='string')state.query=previous.query;
  if(['updated','name','generation','prize'].includes(previous?.sort))state.sort=previous.sort;
  if(Number.isFinite(previous?.top)&&previous.top>=0)state.top=previous.top;
 }
}catch{}
function rememberList(){
 if(view!=='list')return;
 listStates[tab].top=window.scrollY;
 try{sessionStorage.setItem(listStateKey,JSON.stringify(listStates));}catch{}
}
function canLeaveEdit(){
 return !unsavedEdit?.()||confirm('未保存の編集内容があります。破棄して移動しますか？');
}
const viewHistory=SH4ViewHistory.create({capture:()=>captureView?.()??null,render:renderHistory,canLeave:canLeaveEdit});
window.addEventListener('beforeunload',event=>{
 if(!unsavedEdit?.())return;
 event.preventDefault();
 event.returnValue='';
});
window.addEventListener('pagehide',rememberList);
function startView(next,major,title,route={kind:next},hash='settings'){
 viewHistory.visit(route,'#'+hash);
 rememberList();
 closeViewer();
 view=next;
 unsavedEdit=null;
 captureView=null;
 chrome.select(major);
 chrome.setTitle(title);
 root.replaceChildren();
 window.scrollTo(0,0);
}
function parentLinks(...links){
 const box=E('div',undefined,'page-parent');
 for(const [label,target] of links)box.append(B(label,target));
 return box;
}
const chrome=SH4Nav.mount({active:'top',title:'トップページ',onSelect(key,event){
 if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 if(!canLeaveEdit()){event.preventDefault();return;}
 rememberList();
 unsavedEdit=null;
 if(key==='import')return;
 event.preventDefault();
 say('');
 if(key==='top')dashboard();
 else if(key==='settings')settings();
 else home(key);
}});
function currentBackupRaw(){
 return localStorage.getItem(keys.horses)??localStorage.getItem(keys.legacyHorses);
}
async function load(){
 try{
  loadedRaw=localStorage.getItem(keys.horses);
  loadedLegacyRaw=localStorage.getItem(keys.legacyHorses);
  legacyDigest=loadedLegacyRaw===null?null:await snapshotDigest(loadedLegacyRaw);
  if(loadedRaw!==null){
   const saved=JSON.parse(loadedRaw);
   if(saved.schema!==M.schema||!(saved.legacyDigest===null||/^[a-f0-9]{64}$/.test(saved.legacyDigest)))
    throw Error('新形式の保存データを確認できません');
   horses=M.checkBackup(saved);
   storageConflict=saved.legacyDigest!==legacyDigest;
  }else{
   horses=loadedLegacyRaw===null?[]:M.checkBackup(JSON.parse(loadedLegacyRaw));
   storageConflict=false;
  }
  storageOK=true;
  if(storageConflict)say('旧版で保存データが変更されました。「バックアップ・復元」で確認してください。',true);
 }catch(e){
  horses=[];storageOK=false;say('保存データを読み込めません。上書きしません：'+e.message,true);
 }
}
function assertStorageUnchanged(acceptLegacyChange=false){
 if(!storageOK)throw Error('保存データを読み込めないため上書き禁止');
 if(localStorage.getItem(keys.horses)!==loadedRaw||localStorage.getItem(keys.legacyHorses)!==loadedLegacyRaw){
  throw Error('別の画面で保存データが更新されました。入力内容を控え、ページを再読み込みしてからやり直してください。');
 }
 if(storageConflict&&!acceptLegacyChange)throw Error('「バックアップ・復元」で旧版の変更を確認してください。');
}
function persist(next,acceptLegacyChange=false){
 M.checkBackup({schema:M.schema,horses:next});
 assertStorageUnchanged(acceptLegacyChange);
 const raw=JSON.stringify({schema:M.schema,horses:next,legacyDigest});
 localStorage.setItem(keys.horses,raw);
 loadedRaw=raw;
 horses=next;
 storageConflict=false;
}
function takePending(){try{pendingRaw=sessionStorage.getItem(keys.draft);pending=JSON.parse(pendingRaw||'[]');if(!Array.isArray(pending))pending=[];}catch{pending=[];}}
function savePending(){try{const raw=JSON.stringify(pending);sessionStorage.setItem(keys.draft,raw);pendingRaw=raw;}catch{say('認識候補の一時保存に失敗しました',true);}}
function field(label,value,options,change,wide=false,multi=false){let l=E('label',label,wide?'wide':undefined),i=E(options?'select':multi?'textarea':'input');if(options){for(const o of options){let a=E('option',typeof o==='string'?o||'未指定':o.label);a.value=typeof o==='string'?o:o.value;i.append(a);}if(value&&!Array.from(i.options).some(o=>o.value===value)){let a=E('option',value+'（要確認）');a.value=value;i.append(a);}}i.value=value??'';i.oninput=()=>change(i.value);l.append(i);return l;}
function nameOf(id){return horses.find(h=>h.id===id)?.馬名||'未登録';}
function home(destination=tab,previous){
 if(migration){showMigration(destination);return;}
 const state=listStates[destination],mode=listModes[destination];
 startView('list',mode.major,mode.title,{kind:'list',tab:destination},destination);
 if(previous)Object.assign(state,previous);
 tab=destination;
 captureView=()=>({...state,top:window.scrollY});
 current=null;
 const actions=E('div',undefined,'row');
 if(tab==='active'||tab==='runners')actions.append(B(quickRegistrationLabel,()=>edit(M.blank(),{quickFrom:'list'}),'primary'));
 actions.append(B('＋ 手入力で登録',()=>edit(M.blank())));
 if(samples&&storageOK&&!horses.length)actions.append(B('サンプル馬を登録',addDemoHorses));
 const reminder=note('');
 reminder.id='backup-reminder';
 reminder.hidden=true;
 root.append(actions,reminder);
 if(tab==='runners')root.append(note('現役馬のみ表示中'));
 refreshBackupReminder();
 if(pending.length){
  const p=panel();
  p.append(E('h2',`認識候補 ${pending.length}件`),note('候補を選んで内容を確認し、個別に登録します。自動保存・自動統合はしません。'));
  pending.forEach((c,i)=>p.append(B((c.馬名||'馬名未認識')+`（${c.要確認?.length||0}件 要確認）`+(c.画面区分?' '+c.画面区分:''),()=>review(i))));
  p.append(E('hr'),B('候補を破棄',()=>{if(confirm('未登録の候補をすべて破棄しますか？')){pending=[];savePending();home();}}));
  root.append(p);
 }
 const filters=E('div',undefined,'fields'), host=E('div',undefined,'horse-list');
 host.id='list';
 filters.append(field('馬名検索',state.query,null,value=>{state.query=value;list();rememberList();}),
  field('並び順',state.sort,[{value:'updated',label:'更新順'},{value:'name',label:'馬名'},
   {value:'generation',label:'世代（降順）'},{value:'prize',label:'賞金（降順）'}],value=>{state.sort=value;list();rememberList();}));
 root.append(filters,host,parentLinks(['トップページへ',dashboard]));
 list();
 if(state.top)requestAnimationFrame(()=>{if(view==='list'&&tab===destination)window.scrollTo(0,state.top);});
}
function dashboardSection(title,english){
 const section=E('section',undefined,'dashboard-section');
 const heading=E('h2',title,'dashboard-heading');
 heading.append(E('small',english));
 section.append(heading);
 return section;
}
function latestHorses(){
 return horses.map(horse=>{
  const dates=[horse.updatedAt,horse.createdAt]
   .filter(value=>/^\d{4}-\d{2}-\d{2}T/.test(value??''))
   .map(value=>Date.parse(value)).filter(Number.isFinite);
  return {horse,time:Math.max(...dates)};
 }).filter(({time})=>Number.isFinite(time)).sort((a,b)=>b.time-a.time).slice(0,2);
}
function dashboard(){
 if(migration){showMigration('top');return;}
 startView('top','top','トップページ',{kind:'top'},'top');
 const page=E('div',undefined,'dashboard');
 const stable=dashboardSection('厩舎情報','STABLE DATA'), stats=E('div',undefined,'dashboard-grid');
 for(const [key,label,icon] of [
  ['runners','現役馬','active'],['breeding','種牡馬・繁殖牝馬','breeding'],
  ['hall','殿堂馬','hall'],['all','全所有馬','all'],
 ]){
  const card=B('',()=>home(key),'dashboard-card stable-card stable-'+key);
  const name=E('span',undefined,'stable-label');
  name.append(SH4Nav.icon(icon),E('span',label));
  const count=storageOK?horses.filter(listModes[key].includes).length.toLocaleString('ja-JP'):'—';
  card.append(name,E('strong',count,'stable-tally'),E('small','頭'));
  stats.append(card);
 }
 stable.append(stats);
 if(samples&&storageOK&&!horses.length)stable.append(B('サンプル馬を登録',addDemoHorses));
 const recent=dashboardSection('最近更新した馬','RECENT'), records=E('div',undefined,'dashboard-stack');
 for(const {horse} of latestHorses()){
  const card=B('',()=>detail(horse.id),'dashboard-card recent-card');
  const heading=E('span',undefined,'recent-heading');
  heading.append(E('strong',horse.馬名),horseState(horse.状態));
  card.append(heading);
  const meta=horseAttributes(horse);
  if(meta.length)card.append(E('span',meta.join(' ・ '),'horse-card-meta'));
  if(horse.強さコメント||horse.獲得賞金){
   const foot=E('span',undefined,'recent-foot');
   if(horse.強さコメント)foot.append(E('span',horse.強さコメント,'horse-card-strength'));
   if(horse.獲得賞金)foot.append(E('span',Number(horse.獲得賞金).toLocaleString('ja-JP')+'枚','recent-prize'));
   card.append(foot);
  }
  records.append(card);
 }
 if(!records.children.length){
  const message=!storageOK?'保存データを確認できません。':horses.length?'更新日時の記録がある馬はまだありません。':'登録済みの馬はまだいません。';
  records.append(E('p',message,'dashboard-empty'));
 }
 recent.append(records);

 const quick=dashboardSection('クイックメニュー','MENU'), menu=E('div',undefined,'dashboard-stack');
 for(const [label,description,icon,destination] of [
  [quickRegistrationLabel,'馬名だけでも登録できます','active',()=>edit(M.blank(),{quickFrom:'top'})],
  ['全所有馬一覧へ','すべての登録馬を確認','all',()=>home('all')],
  ['スクショ取り込みへ','画像から馬の情報を自動認識','scan','import.html'],
  ['バックアップ・復元へ','育成データを保護','backup',backup],
 ]){
  const classes='dashboard-card menu-card';
  const entry=typeof destination==='string'?E('a',undefined,classes):B('',destination,classes);
  if(typeof destination==='string')entry.href=destination;
  if(label===quickRegistrationLabel)entry.setAttribute('aria-label',label);
  const text=E('span');
  text.append(E('strong',label),E('small',description));
  entry.append(SH4Nav.icon(icon),text);
  menu.append(entry);
 }
 if(pending.length)menu.append(B(`未登録の認識候補（${pending.length}件）へ`,()=>home('active')));
 quick.append(menu);

 const protection=dashboardSection('バックアップ状況','BACKUP');
 const backupCard=E('div',undefined,'dashboard-card dashboard-backup');
 const headline=E('p',undefined,'dashboard-backup-title'), status=E('strong');
 status.id='backup-status-title';
 headline.append(SH4Nav.icon('backup'),status);
 const dateBox=E('p','最終書き出し日時','dashboard-backup-date'), date=E('time');
 dateBox.hidden=true;
 date.id='backup-status-date';
 dateBox.append(date);
 const reminder=E('p',undefined,'warn');
 reminder.id='backup-reminder';
 reminder.setAttribute('role','status');
 reminder.hidden=true;
 backupCard.append(headline,dateBox,reminder);
 protection.append(backupCard);
 page.append(stable,recent,quick,protection);
 root.append(page);
 refreshBackupReminder();
}
function settings(){
 startView('settings','settings','設定');
 const p=panel(), actions=E('div',undefined,'row'), guide=E('a','利用ガイド','action');
 guide.href='about.html';
 actions.append(B('バックアップ・復元',backup),B('更新履歴',versionHistory),guide);
 p.append(actions);
 root.append(p);
 if(samples){
  const panelSamples=panel();
  panelSamples.append(E('h2','系統樹のテスト'),B('サンプル馬をまとめて追加',sampleSettings));
  root.append(panelSamples);
 }
 const reset=panel();
 reset.append(E('h2','データ管理'),B('初期化（登録馬の全削除）',resetSettings,'danger'));
 root.append(reset,parentLinks(['トップページへ',dashboard]));
}
function sampleSettings(){
 if(!samples)return settings();
 startView('sample','settings','サンプル馬をまとめて追加');
 say('');
 const p=panel(), result=E('div'), back=parentLinks(['設定へ',settings]);
 if(!storageOK||migration||storageConflict){
  p.append(note('保存データを確定してからサンプル馬を追加できます。'),B('バックアップ・復元へ',backup));
  root.append(p,back);
  return;
 }
 result.setAttribute('aria-live','polite');
 let count=100;
 const size=field('追加する頭数',String(count),samples.batchSizes.map(size=>({value:String(size),label:size+'頭'})),
  value=>{count=Number(value);});
 size.lastElementChild.setAttribute('aria-label','追加する頭数');
 p.append(note('既存の馬を残したまま、複数世代のサンプル馬を追加します。基準馬には8頭の配合元と複数の産駒があります。'),
  size,
  B('選んだ頭数を追加',()=>{
   say('');
   try{
    assertStorageUnchanged();
    const batch=samples.makeBatch(count,crypto.randomUUID(),new Date().toISOString());
    persist([...horses,...batch.horses]);
    const showReference=()=>detail(batch.reference.id);
    result.replaceChildren(E('p',`${count}頭を追加しました。登録馬は合計${horses.length}頭です。`),
     B('追加した基準馬の系統樹を開く',()=>tree(batch.reference.id)),
     B('追加した基準馬の詳細を開く',showReference));
   }catch(e){say('追加失敗：'+e.message,true);}
  },'primary'),result);
 root.append(p,back);
}
function resetSettings(){
 startView('reset','settings','初期化（登録馬の全削除）');
 say('');
 const p=panel();
 if(!storageOK||migration||storageConflict){
  p.append(note('保存データを確定してから初期化できます。'),B('バックアップ・復元へ',backup));
 }else if(!horses.length){
  p.append(note('削除する登録馬はありません。'));
 }else{
  const count=horses.length;
  p.append(E('p',`このブラウザの${SH4Release.label}で利用中の登録馬${count}頭と配合関係が削除されます。`,'warn'),
   note('未登録の認識候補と旧版に残っているデータは保持します。'));
  const check=E('input');
  check.type='checkbox';
  check.disabled=true;
  const label=E('label','バックアップの保存先を確認しました','inline-check');
  label.prepend(check);
  const remove=B(`${count}頭を全削除する`,()=>{
   if(!check.checked)return;
   try{
    persist([]);
    treeViews.clear();
    resetSettings();
    say(`登録馬${count}頭を削除しました。`);
   }catch(e){say('初期化失敗：'+e.message,true);}
  },'danger');
  remove.disabled=true;
  check.onchange=()=>{remove.disabled=!check.checked;};
  const saveFile=B('削除前のバックアップを書き出す',async()=>{
   try{
    assertStorageUnchanged();
    const raw=currentBackupRaw();
    downloadBackup(backupFile(raw,'SH4_before_reset'));
    check.disabled=false;
    await recordBackup(raw);
    if(p.isConnected)say('ダウンロードを開始しました。保存先でファイルを確認してください。');
   }catch(e){say('書き出し失敗：'+e.message,true);}
  });
  const actions=E('div',undefined,'row');
  actions.append(remove,B('キャンセル',settings));
  p.append(saveFile,label,actions);
 }
 root.append(p,parentLinks(['設定へ',settings]));
}
function versionHistory(){
 startView('updates','settings','更新履歴');
 const p=panel(), list=E('ul'), full=E('a','GitHubで更新履歴を確認');
 const branch=SH4Release.channel==='development'?'develop':'main';
 full.href=`https://github.com/iscishda0107-creator/sh4-manager/blob/${branch}/CHANGELOG.md`;
 for(const item of ['トップと現役馬一覧から簡易登録。配合元を変更すると世代数を自動計算。',
  '設定から、バックアップを書き出したうえで登録馬を全削除。',
  '配合元を最大8頭まで登録し、全画面の系統樹で表示。',
  'トップページに厩舎の頭数、最近更新した馬、バックアップ状況を表示。',
  '全画面共通のヘッダーと、トップページに戻る固定ナビゲーションを追加。',
  '獲得タイトルを4列に整理し、適性ランクを色で見分けられるように変更。'])list.append(E('li',item));
 p.append(list,full);
 root.append(p,parentLinks(['設定へ',settings]));
}
function list(){
 const host=$('list');
 if(!host)return;
 const {query,sort}=listStates[tab];
 const entries=horses.filter(horse=>listModes[tab].includes(horse)&&horse.馬名.includes(query));
 entries.sort((x,y)=>sort==='name'?x.馬名.localeCompare(y.馬名,'ja'):sort==='generation'?(+y.世代数||0)-(+x.世代数||0):sort==='prize'?(+y.獲得賞金||0)-(+x.獲得賞金||0):String(y.updatedAt).localeCompare(String(x.updatedAt)));
 host.replaceChildren(note(`${entries.length}頭 / 全${horses.length}頭`));
 if(!entries.length)host.append(note('この条件の馬がいません。'));
 for(const horse of entries){
  const card=B('',()=>detail(horse.id),'horse horse-card');
  const heading=E('span',undefined,'horse-card-heading');
  heading.append(E('strong',horse.馬名),horseState(horse.状態));
  card.append(heading);
  const meta=horseAttributes(horse);
  if(meta.length)card.append(E('span',meta.join(' ・ '),'horse-card-meta'));
  if(horse.強さコメント)card.append(E('span',horse.強さコメント,'horse-card-strength'));
  host.append(card);
 }
}
function horseAttributes(horse){
 return [horse.性別,horse.世代数&&horse.世代数+'代',horse.年齢区分,horse.毛色,horse.馬体重&&horse.馬体重+'kg'].filter(Boolean);
}
function horseState(state){
 const chip=E('span',state||'状態未登録','pill horse-state');
 chip.dataset.state=state||'';
 return chip;
}
function addDemoHorses(){
 if(!samples||horses.length||!confirm('開発版に確認用のサンプル馬3頭を登録しますか？'))return;
 const returnTo=view==='top'?dashboard:()=>home();
 try{persist(samples.makeDemo(new Date().toISOString()));returnTo();say('開発版にサンプル馬を登録しました。');}catch(error){say(error.message,true);}
}
function review(i,previous,destination=tab){
 const c=pending[i];
 if(!c)return;
 if(!reviewIds.has(c))reviewIds.set(c,crypto.randomUUID());
 startView('review',listModes[destination].major,'認識候補',{kind:'review',id:reviewIds.get(c),tab:destination},destination);
 tab=destination;
 const p=panel(),preview=E('div'),resolution=E('div'),choices=new Map(previous?.choices);
 const candidate=()=>M.chooseOcrValues(c,choices);
 p.append(E('h2',c.馬名||'認識候補'));
 if(c.画面区分)p.append(note(`取り込み元の画面　${c.画面区分}`));
 if(Array.isArray(c.画像)&&c.画像.length)p.append(E('p',c.画像.join(' / '),'muted ocr-source'));
 p.append(note('登録先を選択してください。未認識の項目は既存値を保持します。'));
 const warnings=E('details');
 if(c.要確認?.length)warnings.append(E('summary',`認識時の確認事項（${c.要確認.length}件）`),
  ...c.要確認.map(w=>E('p',w,'warn')));
 if(c.矛盾?.length)resolution.append(E('h3','画像によって異なる項目'),
  note('反映する値を選べます。未選択の項目は登録時に空欄、更新時に保存済みの値になります。'));
 for(const {項目,候補} of c.矛盾??[]){
  const options=[{value:'',label:'反映しない'},...候補.map(({値,出典},j)=>({
   value:String(j),label:`${j+1}. ${項目==='戦績'?出典.join('・'):値||'なし'}`,
  }))];
  resolution.append(field(項目,String(choices.get(項目)??''),options,value=>{
   if(value==='')choices.delete(項目);
   else choices.set(項目,Number(value));
   renderPreview();
  }));
  const details=E('details');
  details.append(E('summary',`${項目}の値と出典`));
  for(const [j,{値,出典}] of 候補.entries()){
   details.append(E('p',`${j+1}. ${出典.join('・')}`));
   if(項目==='戦績'){
    for(const [key,value] of Object.entries(値)){
     if(key!=='詳細戦績')details.append(note(`${key} ${value}`));
     else for(const row of value)details.append(note(`${row.グレード} ${M.counts.map(k=>row[k]||'―').join(' / ')}`));
    }
   }else details.append(note(値||'なし'));
  }
  resolution.append(details);
 }
 const matches=[],others=[];
 let sameName=false;
 for(const h of horses){
  const differences=M.ocrIdentityDifferences(c,h);
  if(!differences.includes('馬名'))sameName=true;
  const info=[h.世代数?h.世代数+'代':'',h.性別,h.毛色,h.状態,
   h.馬体重?h.馬体重+'kg':'',h.獲得賞金?h.獲得賞金+'枚':''];
  const option={value:h.id,label:`${h.馬名}（${info.filter(Boolean).join(' / ')}）`};
  (differences.length?others:matches).push(option);
 }
 let newRecord='new';
 while(horses.some(h=>h.id===newRecord))newRecord+='-';
 let target=previous?.target??(sameName?'':newRecord);
 let confirmMismatch;
 const proceed=B('内容を確認する',()=>{
  const selected=candidate();
  if(target===newRecord){edit(M.fromOCR(selected),{idx:i,warnings:c.要確認||[]});return;}
  const old=horses.find(h=>h.id===target);
  if(!old||proceed.disabled)return;
  const editWarnings=[...(c.要確認||[])];
  if(confirmMismatch)editWarnings.push('登録先の馬を保存前にもう一度確認してください。');
  edit(M.fromOCR(selected,old),{idx:i,warnings:editWarnings});
 },'primary');
 function renderPreview(){
  preview.replaceChildren();
  confirmMismatch=null;
  proceed.disabled=!target;
  const old=horses.find(h=>h.id===target);
  if(!old)return;
  const selected=candidate();
  const differences=M.ocrIdentityDifferences(selected,old);
  if(differences.length||matches.length>1){
   proceed.disabled=true;
   if(differences.length)preview.append(E('p',`登録先とOCR候補で${differences.join('・')}が異なります。`,'warn'));
   if(matches.length>1)preview.append(E('p','同名の登録馬が複数あります。元画像と登録先を照合してください。','warn'));
   const label=E('label','元画像を確認し、この馬を更新します');
   confirmMismatch=E('input');
   confirmMismatch.type='checkbox';
   confirmMismatch.onchange=()=>{proceed.disabled=!confirmMismatch.checked;};
   label.className='inline-check';
   label.prepend(confirmMismatch);
   preview.append(label);
  }
  if(old.配合元.length)preview.append(note('登録済みの配合元　'+old.配合元.map(nameOf).join(' ／ ')));
  const changes=M.ocrChanges(selected,old);
  if(!changes.length){preview.append(note('OCRによる変更候補はありません。'));return;}
  const diff=E('dl',undefined,'ocr-diff');
  for(const {field,before,after} of changes){
   diff.append(E('dt',field),E('dd',`${before||'未登録'} → ${after}`));
  }
  preview.append(E('h3','OCRによる変更候補'),diff);
 }
 const options=[{value:'',label:'登録先を選択'},{value:newRecord,label:'新しい馬として登録'},...matches,...others];
 if(!options.some(option=>option.value===target))target='';
 const targetField=field('登録先',target,options,v=>{target=v;renderPreview();});
 targetField.lastElementChild.setAttribute('aria-label','登録先');
 p.append(targetField,resolution,preview);
 if(warnings.childNodes.length)p.append(warnings);
 p.append(proceed);
 renderPreview();
 root.append(p,parentLinks([listModes[tab].title+'へ',()=>home()]));
 captureView=()=>({choices:[...choices],target,top:window.scrollY});
 restoreScroll(previous?.top);
}
function breedingEditor(horse,onChange){
 const {byId,offspring}=M.breedingGraph(horses);
 const excluded=M.familyFrom(horse.id,id=>offspring.get(id)??[]);
 const choices=horses.filter(source=>M.sourceSexes.includes(source.性別)&&!excluded.has(source.id));
 choices.sort((a,b)=>a.馬名.localeCompare(b.馬名,'ja')||a.id.localeCompare(b.id));
 const nameTotals=new Map(), nameOrdinals=new Map();
 for(const source of choices)nameTotals.set(source.馬名,(nameTotals.get(source.馬名)??0)+1);
 const labels=new Map(choices.map(source=>{
  const number=(nameOrdinals.get(source.馬名)??0)+1;
  nameOrdinals.set(source.馬名,number);
  const identifier=nameTotals.get(source.馬名)>1?`（同名 ${number}）`:'';
  return [source.id,[source.馬名+identifier,source.性別,source.世代数&&source.世代数+'代',source.状態].filter(Boolean).join(' ・ ')];
 }));
 const form=E('div',undefined,'breeding-editor'), summary=E('p',undefined,'muted');
 summary.setAttribute('role','status');
 const chosen=E('ul',undefined,'breeding-selected'), query=field('配合元を馬名で検索','',null,renderOptions);
 const search=query.lastElementChild;
 search.type='search';
 const label=E('label','追加する配合元'), select=E('select');
 select.setAttribute('aria-label','追加する配合元');
 label.append(select);
 function sourcesChanged(){
  onChange(horse.配合元.map(id=>byId.get(id)));
  render();
 }
 const add=B('追加',()=>{
  if(!select.value)return;
  horse.配合元.push(select.value);
  search.value='';
  sourcesChanged();
 });
 select.onchange=()=>{add.disabled=!select.value;};
 function renderOptions(){
  const searchTerm=search.value.normalize('NFKC').trim().toLowerCase();
  const selected=new Set(horse.配合元);
  const used=sex=>horse.配合元.filter(id=>byId.get(id)?.性別===sex).length;
  const matches=choices.filter(source=>!selected.has(source.id)&&used(source.性別)<M.sourceLimit&&
   source.馬名.normalize('NFKC').toLowerCase().includes(searchTerm));
  const placeholder=E('option',matches.length?'登録済みの馬を選択':'追加できる馬がいません');
  placeholder.value='';
  select.replaceChildren(placeholder,...matches.map(source=>{
   const option=E('option',labels.get(source.id));
   option.value=source.id;
   return option;
  }));
  select.disabled=!matches.length;
  add.disabled=true;
 }
 function render(){
  const male=horse.配合元.filter(id=>byId.get(id)?.性別==='牡').length;
  const female=horse.配合元.length-male;
  summary.textContent=`${horse.配合元.length} / 8頭（牡 ${male} / 4・牝 ${female} / 4）`;
  chosen.replaceChildren(...horse.配合元.map(id=>{
   const source=byId.get(id);
   const item=E('li',undefined,source?.性別==='牡'?'breeding-male':'breeding-female');
   const name=labels.get(id)??(source?`${source.馬名} ・ ${source.性別}`:'参照先が見つかりません');
   const remove=B('解除',()=>{
    horse.配合元=horse.配合元.filter(value=>value!==id);
    sourcesChanged();
    search.focus();
   });
   remove.setAttribute('aria-label',name+'を解除');
   item.append(E('span',name),remove);
   return item;
  }));
  renderOptions();
 }
 const selector=E('div',undefined,'breeding-selector');
 selector.append(label,add);
 form.append(summary,chosen,query,selector);
 render();
 return form;
}
function edit(record,{idx=null,warnings=[],route,quickFrom}={}){
 const h=JSON.parse(JSON.stringify(record));
 h.id=h.id||crypto.randomUUID();
 const orig=horses.find(x=>x.id===h.id), isNew=!orig;
 route??={kind:'edit',id:h.id,tab:quickFrom==='top'?'active':tab,draft:crypto.randomUUID(),existing:!isNew,ocr:idx!==null,quickFrom};
 const quick=Boolean(route.quickFrom);
 const title=quick?'簡易登録':isNew?'新規登録':'馬情報編集';
 startView('edit',h.状態==='殿堂馬'?'hall':'active',title,route,route.quickFrom==='top'?'top':route.tab);
 tab=route.tab;
 if(idx!==null&&!editEntries.has(route.draft))editEntries.set(route.draft,{record,source:pending[idx],warnings});
 const p=panel(), feedback=E('p',undefined,'edit-feedback'), inputs=new Map();
 p.classList.add('horse-editor');
 feedback.setAttribute('role','status');
 const generationHint=E('small','配合元を変更すると再計算します。');
 generationHint.id='generation-hint';
 generationHint.setAttribute('role','status');
 let autoGeneration=false;
 function updateGeneration(sources){
  const {value,unknown,outOfRange}=M.offspringGeneration(sources);
  if(value||autoGeneration){
   h.世代数=value;
   inputs.get('世代数').value=value;
  }
  autoGeneration=Boolean(value);
  if(value)generationHint.textContent=unknown?'自動計算（暫定・不明な配合元あり）':'自動計算。手動で修正できます。';
  else if(outOfRange)generationHint.textContent='計算できる範囲を超えています。';
  else if(sources.length)generationHint.textContent='配合元の世代は未確認です。';
  else generationHint.textContent='配合元が未登録です。手動で入力できます。';
  generationHint.classList.toggle('warn',unknown>0||outOfRange);
 }
 const report=(text,error=false)=>{
  feedback.textContent=text;
  feedback.classList.toggle('warn',error);
 };
 if(orig)p.append(E('h2',orig.馬名));
 if(idx!==null)p.append(note('登録する項目を確認して保存してください。'));
 if(warnings.length){
  const flags=E('details',undefined,'edit-section');
  flags.append(E('summary',`認識時の確認事項（${warnings.length}件）`),
   ...warnings.map(warning=>E('p',warning,'warn')));
  p.append(flags);
 }
 const choices={
  状態:['',...M.states],性別:['','牡','牝','騸'],'強さコメント':['',...M.strength],
 };
 const aptitude=['','SS+','SS','S+','S','A+','A','B+','B','C+','C','D+','D','E','F'];
 const multiline=new Set(['特性','獲得タイトル','戴冠情報','主な勝鞍']);
 const integers=new Set(['世代数','馬体重','獲得賞金','ベスト馬体重','出走回数','勝利数']);
 function editorFields(keys){
  const grid=E('div',undefined,'fields');
  for(const key of keys){
   const options=choices[key]??(M.apt.includes(key)?aptitude:null);
   const row=field(key,h[key],options,value=>{
    h[key]=value;
    if(key==='世代数'){
     autoGeneration=false;
     generationHint.textContent='手入力。配合元を変更すると再計算します。';
     generationHint.classList.remove('warn');
    }
    const requiredSex=key==='状態'&&M.sexForState[value];
    if(requiredSex){
     h.性別=requiredSex;
     inputs.get('性別').value=requiredSex;
    }
   },key==='馬名'||multiline.has(key),multiline.has(key));
   const input=row.lastElementChild;
   if(integers.has(key))input.inputMode='numeric';
   if(key==='勝率'||key==='連対率')input.inputMode='decimal';
   inputs.set(key,input);
   if(key==='世代数'){
    input.setAttribute('aria-describedby',generationHint.id);
    const group=E('div');
    group.append(row,generationHint);
    grid.append(group);
   }else grid.append(row);
   if(key==='脚質'&&window.SH4RunningStyle?.createPicker)grid.append(window.SH4RunningStyle.createPicker(input));
  }
  return grid;
 }
 function section(title,...content){
  const group=E('details',undefined,'edit-section');
  group.append(E('summary',title),...content);
  p.append(group);
  return group;
 }
 const basic=quick?['馬名','世代数','性別','強さコメント','特性']:
  ['馬名','状態','性別','世代数','年齢区分','毛色','馬体重','獲得賞金','強さコメント','脚質'];
 p.append(editorFields(basic));
 let race, confirmation;
 if(!quick){
  section('適性・特性',editorFields(['距離',...M.apt,'気性','ベスト馬体重','特性']));
  section('タイトル・戴冠',editorFields(['獲得タイトル','戴冠情報','主な勝鞍']));

  const raceFields=editorFields(['出走回数','勝利数','勝率','連対率']);
  const scroll=E('div',undefined,'scroll'),table=E('table'),head=E('tr');
  for(const key of ['グレード',...M.counts])head.append(E('th',key));
  table.append(head);
  for(const row of h.詳細戦績){
   const tr=E('tr');
   tr.append(E('td',row.グレード));
   for(const key of M.counts){
    const cell=E('td'), input=E('input');
    input.inputMode='numeric';
    input.setAttribute('aria-label',row.グレード+' '+key);
    input.value=row[key];
    input.oninput=()=>row[key]=input.value;
    cell.append(input);
    tr.append(cell);
   }
   table.append(tr);
  }
  scroll.append(table);
  race=section('戦績',raceFields,E('h3','詳細戦績'),scroll,
   B('詳細戦績から総合成績を計算',()=>{
    const total=M.totals(h.詳細戦績);
    if(!total){report('8グレードすべての数字を入力してください。',true);return;}
    Object.assign(h,total);
    for(const [key,value] of Object.entries(total))inputs.get(key).value=value;
    if(confirmation)confirmation.checked=false;
    report('計算値を反映しました。保存前に確認してください。');
   }));
 }
 const sources=breedingEditor(h,updateGeneration);
 const pedigree=quick?E('section',undefined,'edit-section edit-section-open'):section('配合元',sources);
 if(quick){
  pedigree.append(E('h2','配合元','edit-section-title'),sources);
  p.append(pedigree);
 }else pedigree.open=h.配合元.length>0;
 if(isNew)pedigree.append(note('新規登録時は、確認のうえ登録した配合元を殿堂馬に変更します。'));
 if(idx!==null){
  const label=E('label','認識結果・警告・登録先を確認しました','inline-check');
  confirmation=E('input');
  confirmation.type='checkbox';
  label.prepend(confirmation);
  p.append(label);
 }
 const actions=E('div',undefined,'row edit-actions');
 actions.append(B('保存',()=>{
  try{
   if(confirmation&&!confirmation.checked)throw Error('確認欄にチェックしてください');
   if(isNew&&horses.some(x=>x.馬名===h.馬名)&&!confirm('同名馬がいます。別の馬として新規登録しますか？'))return;
   const retire=isNew&&h.配合元.length>0;
   if(retire&&horses.some(x=>h.配合元.includes(x.id)&&x.状態!=='殿堂馬')&&
      !confirm('指定した配合元を殿堂馬に変更して保存しますか？'))return;
   persist(M.save(horses,h,{retireSources:retire}));
   if(idx!==null){pending.splice(idx,1);savePending();}
   say('保存しました');
   detail(h.id,null,true);
  }catch(e){
   report(e.message,true);
   if(race&&/^(?:詳細戦績|出走回数|勝利数|勝率|連対率)/.test(e.message))race.open=true;
   if(!quick&&/^配合元/.test(e.message))pedigree.open=true;
   for(const [key,input] of inputs){
    if(e.message.startsWith(key)&&input.closest('details'))input.closest('details').open=true;
   }
   feedback.scrollIntoView({block:'nearest'});
  }
 },'primary'));
 p.addEventListener('input',()=>report(''));
 p.append(feedback,actions);
 if(orig)p.append(B('この馬を削除',()=>removeHorse(orig,report),'danger edit-actions'));
 const previous=JSON.stringify(h);
 unsavedEdit=()=>JSON.stringify(h)!==previous;
 const goBack=()=>{
  if(!canLeaveEdit())return;
  if(orig)detail(orig.id);else if(idx!==null)review(idx);else if(route.quickFrom==='top')dashboard();else home();
 };
 const backLabel=orig?'所有馬詳細へ':idx!==null?'認識候補へ':route.quickFrom==='top'?'トップページへ':listModes[tab].title+'へ';
 root.append(p,parentLinks([backLabel,goBack]));
}
function removeHorse(horse,report){
 try{
  if(horses.some(item=>item.配合元.includes(horse.id)))throw Error('産駒の配合元として登録されているため削除できません');
  if(confirm(horse.馬名+'を削除しますか？')){
   persist(horses.filter(item=>item.id!==horse.id));
   home();
   say('削除しました');
  }
 }catch(error){report(error.message,true);}
}
function valueList(items,className){
 const list=E('dl',undefined,className);
 for(const [label,value] of items){
  const row=E('div');
  row.append(E('dt',label),E('dd',value||'—'));
  list.append(row);
 }
 return list;
}
function horseStyle(value){
 const marks={
  逃げ:['red',[0]],先行:['red',[1]],差し:['red',[2]],追込:['red',[3]],
  大逃げ:['green',[0]],まくり:['green',[2]],自在:['green',[0,1,2,3]],
 };
 const style=E('div',undefined,'horse-style');
 const pattern=Object.hasOwn(marks,value)?marks[value]:null;
 if(pattern){
  const [color,positions]=pattern;
  const symbols=E('span',undefined,'style-marks');
  symbols.setAttribute('aria-hidden','true');
  for(let i=0;i<4;i++)symbols.append(E('span','◀',positions.includes(i)?color:''));
  style.append(symbols);
 }
 style.append(E('span',value||'—'));
 return style;
}
function horseHeader(horse){
 const header=E('div',undefined,'horse-profile panel');
 const heading=E('div',undefined,'horse-card-heading');
 heading.append(E('h2',horse.馬名),horseState(horse.状態));
 header.append(heading);
 const meta=horseAttributes(horse);
 if(meta.length)header.append(E('p',meta.join(' ・ '),'horse-card-meta'));
 const info=valueList([
  ['獲得賞金',horse.獲得賞金?Number(horse.獲得賞金).toLocaleString('ja-JP')+'枚':''],
  ['強さコメント',horse.強さコメント],['脚質',''],
 ],'horse-profile-values');
 info.lastChild.querySelector('dd').replaceChildren(horseStyle(horse.脚質));
 header.append(info);
 return header;
}
function horseStats(horse){
 const view=E('section',undefined,'panel detail-view');
 const totals=E('div',undefined,'race-totals'), overall=E('div',undefined,'race-overall');
 overall.append(E('h3','総合戦績'),E('strong',`${horse.出走回数||'—'}戦 ${horse.勝利数||'—'}勝`));
 const percent=value=>value===''||value==null?'':String(value).endsWith('%')?String(value):value+'%';
 totals.append(overall,valueList([['勝率',percent(horse.勝率)],['連対率',percent(horse.連対率)]],'race-percent'));
 const table=E('table',undefined,'race-table'),thead=E('thead'),tr=E('tr'),tbody=E('tbody');
 for(const label of ['グレード',...M.counts,'勝率','連対率'])tr.append(E('th',label));
 thead.append(tr);
 for(const [index,row] of horse.詳細戦績.entries()){
  const tr=E('tr'),grade=E('th',row.グレード,'race-grade');
  grade.scope='row';
  grade.dataset.grade=String(index);
  tr.append(grade);
  for(const field of M.counts)tr.append(E('td',row[field]||'—'));
  const complete=M.counts.every(field=>row[field]!==''), total=M.counts.reduce((sum,field)=>sum+Number(row[field]),0);
  const pct=count=>complete?`${(total?Math.floor(count*10000/total)/100:0).toFixed(2)}%`:'—';
  tr.append(E('td',pct(Number(row['1着']))),E('td',pct(Number(row['1着'])+Number(row['2着']))));
  tbody.append(tr);
 }
 table.append(thead,tbody);
 view.append(totals,E('h3','グレード別戦績'),table);
 return view;
}
function horseTitles(horse){
 const view=E('section',undefined,'panel detail-view');
 const canonical=value=>value.normalize('NFKC').replace(/\s+/g,'');
 const recorded=new Map(), uncertain=[];
 for(const line of String(horse.獲得タイトル||'').split('\n').map(value=>value.trim()).filter(Boolean)){
  if(line.includes('要確認'))uncertain.push(line);
  else recorded.set(canonical(line),line);
 }
 view.append(E('h3','獲得タイトル'),note(`登録済み ${recorded.size}件。薄い枠は獲得状況が未確認です。`));
 const known=new Set();
 for(const group of SH4Titles.groups){
  const tiles=E('ul',undefined,'title-tiles');
  for(const title of group.titles){
   const key=canonical(title), acquired=recorded.has(key);
   known.add(key);
   const tile=E('li',title,acquired?'title-earned':'');
   tile.setAttribute('aria-label',title+' '+(acquired?'獲得済み':'獲得状況未確認'));
   tiles.append(tile);
  }
  view.append(E('h4',group.name),tiles);
 }
 const other=[...recorded].filter(([key])=>!known.has(key)).map(([,value])=>value);
 if(other.length)view.append(E('h4','その他の登録タイトル'),E('p',other.join('\n'),'multiline'));
 if(uncertain.length)view.append(E('h4','要確認'),E('p',uncertain.join('\n'),'warn multiline'));
 for(const field of ['戴冠情報','主な勝鞍']){
  view.append(E('h3',field),E('p',horse[field]||'未登録','multiline'));
 }
 return view;
}
function aptitudeRank(value){
 switch(value.normalize('NFKC').trim()){
  case 'SS+':case 'SS':case 'S+':return 'apt-rank-high';
  case 'S':case 'S-':return 'apt-rank-gold';
  case 'A+':return 'apt-rank-blue';
  case 'A':case 'A-':return 'apt-rank-white';
  case 'B+':case 'B':case 'B-':return 'apt-rank-light';
  default:return 'apt-rank-muted';
 }
}
function horseAptitude(horse){
 const view=E('section',undefined,'panel detail-view');
 const table=E('table',undefined,'apt-table'),body=E('tbody');
 const pairs=[...M.apt,'気性','ベスト馬体重'];
 for(let i=0;i<pairs.length;i+=2){
  const tr=E('tr');
  for(const field of pairs.slice(i,i+2)){
   const label=E('th',field),value=horse[field];
   label.scope='row';
   const unit=field==='ベスト馬体重'&&value?'kg':'';
   tr.append(label,E('td',value?value+unit:'—',M.apt.includes(field)?aptitudeRank(value??''):undefined));
  }
  body.append(tr);
 }
 table.append(body);
 view.append(E('h3','適性'),valueList([['距離',horse.距離]],'ability-distance'),table,
  E('h3','特性'),E('p',horse.特性||'未登録','multiline'));
 return view;
}
function restoreScroll(top){
 if(Number.isFinite(top)&&top>0)window.scrollTo(0,top);
}
function detail(id,backToTree=null,recentlySaved=false,previous,destination=tab){
 const horse=horses.find(item=>item.id===id);
 if(!horse){home(destination);return;}
 current=id;
 const category=horse.状態==='殿堂馬'?'hall':'active';
 const hadViewer=Boolean(treeViewer);
 startView('detail',category,category==='hall'?'殿堂馬詳細':'現役馬詳細',
  {kind:'detail',id,backToTree,recentlySaved,tab:destination},destination);
 tab=destination;
 const actions=E('div',undefined,'row detail-actions'), profile=horseHeader(horse);
 const openTree=B('系統樹',()=>tree(id,{id,tab:destination,selectedTab,top:window.scrollY,recentlySaved},true));
 openTree.dataset.treeToggle='';
 actions.append(B('編集',()=>edit(horse),'primary'),openTree);
 if(backToTree)actions.append(B('元の系統樹へ',()=>tree(backToTree.id,backToTree.origin)));
 if(recentlySaved)actions.append(B('バックアップを開く',backup));
 profile.append(actions);
 const tabs=E('div',undefined,'tabs detail-tabs'),content=E('div');
 tabs.setAttribute('role','group');
 tabs.setAttribute('aria-label','所有馬詳細の表示項目');
 const options=[['戦績',horseStats],['タイトル',horseTitles],['適性',horseAptitude]];
 let selectedTab=0;
 function show(index){
  selectedTab=index;
  [...tabs.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
  content.replaceChildren(options[index][1](horse));
 }
 options.forEach(([label],index)=>tabs.append(B(label,()=>show(index))));
 show(options[previous?.selectedTab]?previous.selectedTab:0);
 root.append(profile,tabs,content,parentLinks([listModes[category].title+'へ',()=>home(category)],
  [listModes.all.title+'へ',()=>home('all')]));
 captureView=()=>({selectedTab,top:window.scrollY});
 restoreScroll(previous?.top);
 if(hadViewer)openTree.focus({preventScroll:true});
}
function closeViewer(){
 if(!treeViewer)return;
 treeViews.set(treeViewer.id,treeViewer.handle.getCamera());
 treeViewer.handle.dismiss();
 treeViewer=null;
}
function tree(id,origin={id,tab},closeWithBack=false,previous,destination=tab){
 const showOrigin=()=>detail(origin.id,null,origin.recentlySaved,origin,origin.tab);
 if(!horses.some(horse=>horse.id===id)){showOrigin();return;}
 viewHistory.visit({kind:'tree',id,origin,closeWithBack,tab:destination},location.hash);
 rememberList();
 closeViewer();
 view='tree';
 tab=destination;
 unsavedEdit=null;
 const handle=SH4PedigreeViewer.open({
  layout:SH4PedigreeLayout.layout(horses,id,{width:window.innerWidth,height:window.innerHeight}),
  camera:previous?.camera??treeViews.get(id),
  onClose:camera=>{
   treeViews.set(id,camera);
   if(closeWithBack)history.back();
   else showOrigin();
  },
  onHorse:(horseId,camera)=>{
   treeViews.set(id,camera);
   detail(horseId,{id,origin});
  },
 });
 treeViewer={id,handle};
 captureView=()=>({camera:handle.getCamera()});
}
async function inheritLegacy(source){
 M.copyLegacyRecords(localStorage,source);
 // Drafts and timestamps are optional. Keep the copied horse data if they cannot be recorded.
 try{
  const date=localStorage.getItem(keys.backupDate+':'+source.id);
  if(Number.isFinite(Date.parse(date))&&localStorage.getItem(keys.backupDate)===null)localStorage.setItem(keys.backupDate,date);
 }catch{}
 try{
  const draft=sessionStorage.getItem(keys.draft+':'+source.id);
  if(Array.isArray(JSON.parse(draft))&&sessionStorage.getItem(keys.draft)===null)sessionStorage.setItem(keys.draft,draft);
 }catch{}
 await load();
}
function showMigration(destination='top'){
 const fromTop=destination==='top';
 const returnTo=fromTop?dashboard:()=>home();
 startView('migration',fromTop?'top':listModes[destination].major,'旧版データの引き継ぎ',{kind:'migration',destination},destination);
 if(!fromTop)tab=destination;
 const p=panel();
 p.append(note('このブラウザで使うデータを選んでください。元のデータは残ります。'));
 for(const source of migration){
  if(source.count===null){
   p.append(note(`旧「${source.label}」は内容を読み込めませんでした。`));
   continue;
  }
  const row=E('div',undefined,'row migration-option');
  row.append(B(`旧「${source.label}」を使う（${source.count}頭）`,async()=>{
   try{
    await inheritLegacy(source);
    migration=null;
    takePending();
    say('旧版データを引き継ぎました');
    returnTo();
   }catch(e){say('引き継ぎ失敗：'+e.message,true);}
  },'primary'));
  p.append(row);
 }
 if(migration.every(source=>source.count===null)){
  p.append(B('新しいデータで始める',()=>{
   if(!confirm('旧版のデータを残したまま、空のデータで始めますか？'))return;
   try{persist([]);migration=null;returnTo();}
   catch(e){say('保存失敗：'+e.message,true);}
  }));
 }
 p.append(B('バックアップを開く',backup));
 root.append(p,parentLinks(['設定へ',settings]));
}
function renderHistory(route,previous){
 const destination=Object.hasOwn(listModes,route?.tab)?route.tab:tab;
 const pages={settings,sample:sampleSettings,reset:resetSettings,updates:versionHistory,backup};
 if(Object.hasOwn(pages,route?.kind))return pages[route.kind]();
 switch(route?.kind){
 case 'top':return dashboard();
 case 'list':return home(destination,previous);
 case 'detail':return detail(route.id,route.backToTree,route.recentlySaved,previous,destination);
 case 'tree':return tree(route.id,route.origin,route.closeWithBack,previous,destination);
 case 'migration':return route.destination==='top'?dashboard():home(route.destination);
 case 'review':{
  const index=pending.findIndex(candidate=>reviewIds.get(candidate)===route.id);
  return index<0?home(destination):review(index,previous,destination);
 }
 case 'edit':{
  const horse=horses.find(item=>item.id===route.id);
  if(route.ocr){
   const entry=editEntries.get(route.draft);
   const index=entry?pending.indexOf(entry.source):-1;
   if(index>=0)return edit(entry.record,{idx:index,warnings:entry.warnings,route});
   return horse?detail(horse.id,null,false,undefined,destination):home(destination);
  }
  if(route.existing&&!horse)return home(destination);
  if(route.quickFrom&&horse)return detail(horse.id,null,false,undefined,destination);
  return edit(horse??{...M.blank(),id:route.id},{route});
 }
 default:{
  const requested=location.hash.slice(1);
  if(requested==='settings')return settings();
  return Object.hasOwn(listModes,requested)?home(requested):dashboard();
 }
 }
}
async function start(){
 await load();
 if(storageOK&&loadedRaw===null&&loadedLegacyRaw===null){
  try{
   const records=M.legacyRecords(localStorage);
   const selection=M.legacySelection(records);
   if(selection.needsChoice)migration=records;
   else if(selection.source){
    migration=records;
    await inheritLegacy(selection.source);
    migration=null;
   }
  }catch(e){say('引き継ぎ失敗：'+e.message,true);}
 }
 takePending();
 viewHistory.start();
}
const backupInterval=30*24*60*60*1000;
const backupSnapshotKey=keys.backupSnapshot;
function lastBackup(){
 try{
  const time=Date.parse(localStorage.getItem(keys.backupDate));
  return Number.isFinite(time)?new Date(time):null;
 }catch{return null;}
}
async function snapshotDigest(raw){
 const result=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw??''));
 return Array.from(new Uint8Array(result),byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function recordBackup(raw){
 const date=new Date().toISOString();
 let dateRecorded=false;
 try{
  localStorage.setItem(keys.backupDate,date);
  dateRecorded=true;
  const digest=await snapshotDigest(raw);
  if(localStorage.getItem(keys.backupDate)===date)localStorage.setItem(backupSnapshotKey,JSON.stringify({date,digest}));
 }catch{}
 refreshBackupReminder();
 return dateRecorded;
}
async function refreshBackupReminder(){
 const target=$('backup-reminder');
 if(!target)return;
 const date=lastBackup(), status=$('backup-status-title'), timestamp=$('backup-status-date');
 if(status)status.textContent=date?'書き出し記録あり':'バックアップ未作成';
 if(timestamp){
  timestamp.parentElement.hidden=!date;
  timestamp.dateTime=date?.toISOString()??'';
  timestamp.textContent=date?.toLocaleString('ja-JP')??'';
 }
 const ageWarning=date&&Date.now()-date.getTime()>=backupInterval?'前回の書き出しから30日以上たっています。':'';
 const show=text=>{
  target.textContent=[ageWarning,text].filter(Boolean).join(' ');
  target.hidden=!target.textContent;
 };
 if(!date){show(horses.length?'この端末にバックアップの書き出し記録がありません。':'');return;}
 if(!storageOK){show('現在の馬データを確認できません。');return;}
 const unverified='現在のデータの書き出し記録を確認できません。';
 try{
  const record=JSON.parse(localStorage.getItem(backupSnapshotKey));
  if(record?.date!==date.toISOString()||!/^[0-9a-f]{64}$/.test(record.digest)){
   show(unverified);
   return;
  }
  const raw=currentBackupRaw();
  const digest=await snapshotDigest(raw);
  if(target.isConnected&&currentBackupRaw()===raw&&lastBackup()?.getTime()===date.getTime()){
   show(digest===record.digest?'':'前回の書き出し後に、馬データが変わっています。');
  }
 }catch{show(unverified);}
}
function backupFile(raw,name='SH4_backup',keepLegacyFormat=false){
 const records=raw===null?[]:M.checkBackup(JSON.parse(raw));
 const stamp=new Date().toISOString().slice(0,19).replace(/:/g,'-')+'Z';
 const content=keepLegacyFormat?raw:JSON.stringify({schema:M.schema,horses:records},null,2);
 return new File([content],
  `${name}_${stamp}.json`,{type:'application/json'});
}
function downloadBackup(file){
 const url=URL.createObjectURL(file), a=E('a');
 a.href=url;
 a.download=file.name;
 a.hidden=true;
 try{
  document.body.append(a);
  a.click();
 }finally{
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
}
function canShareBackup(file){
 try{return typeof navigator.share==='function'&&navigator.canShare?.({files:[file]})===true;}
 catch{return false;}
}
function legacyExports(){
 let records;
 try{records=M.legacyRecords(localStorage);}
 catch{return null;}
 if(!records.length)return null;
 const archives=E('details',undefined,'edit-section');
 archives.append(E('summary','旧版データを書き出す'),
  note('旧版に残っている内容を保存できます。'));
 for(const source of records){
  if(source.count===null){
   archives.append(note(`旧「${source.label}」は内容を読み込めませんでした。`));
   continue;
  }
  archives.append(B(`旧「${source.label}」のJSON（${source.count}頭）`,()=>{
   try{
    const raw=localStorage.getItem(source.key);
    if(raw===null)throw Error('保存データが見つかりません。');
    downloadBackup(backupFile(raw,`SH4_legacy_${source.id}_backup`,true));
    say('旧版JSONのダウンロードを開始しました。');
   }catch(e){say('書き出し失敗：'+e.message,true);}
  }));
 }
 return archives;
}
function backup(){
 startView('backup','settings','バックアップ・復元');
 const p=panel(), recent=note('');
 function showDate(){
  const date=lastBackup();
  recent.textContent=date?`最終バックアップ書き出し ${date.toLocaleString('ja-JP')}`:
   'この端末にバックアップの書き出し記録がありません。';
 }
 async function finish(message,raw){
  const dateRecorded=await recordBackup(raw);
  if(p.isConnected){
   showDate();
   say(message+(dateRecorded?'':' 書き出し日時は記録できませんでした。'),!dateRecorded);
  }
 }
 function downloadCurrent(){
  try{
   const raw=currentBackupRaw();
   downloadBackup(backupFile(raw));
   finish('ダウンロードを開始しました。保存先でファイルを確認してください。',raw);
  }catch(e){say('書き出し失敗：'+e.message,true);}
 }
 if(!migration){
  const actions=E('div',undefined,'row');
  if(canShareBackup(new File(['{}'],'SH4_backup.json',{type:'application/json'}))){
   const share=B('ファイルを共有・保存',async()=>{
    share.disabled=true;
    say('');
    try{
     const raw=currentBackupRaw();
     const file=backupFile(raw);
     if(!canShareBackup(file))throw Error('JSONを書き出すボタンをお使いください。');
     await navigator.share({files:[file]});
     await finish('共有操作を行いました。保存先でファイルを確認してください。',raw);
    }catch(e){
     if(!p.isConnected)return;
     if(e.name==='AbortError')say('共有を完了できませんでした。必要に応じて「JSONを書き出す」をお使いください。');
     else say('共有失敗：'+e.message,true);
    }finally{
     share.disabled=false;
    }
   },'primary');
   actions.append(share);
  }
  actions.append(B('JSONを書き出す',downloadCurrent));
  showDate();
  p.append(note('全所有馬とすべての配合元を書き出します。'),recent,actions,
   note('iCloud DriveやGoogleドライブなどに保管する場合は、共有メニューかファイルアプリで保存先を選んでください。'));
 }
 if(loadedLegacyRaw!==null){
  p.append(B('旧形式のデータを書き出す',()=>{
   try{
    const raw=localStorage.getItem(keys.legacyHorses);
    if(raw===null)throw Error('旧形式のデータが見つかりません');
    downloadBackup(backupFile(raw,'SH4_v1_backup',true));
    say('旧形式のJSONのダウンロードを開始しました。');
   }catch(e){say('書き出し失敗：'+e.message,true);}
  }));
 }
 if(storageConflict){
  p.append(E('p','旧版での変更と新形式のデータは両方残っています。必要に応じて、それぞれのJSONを書き出してください。','warn'),
   B('新形式のデータで続ける',()=>{
    if(!confirm('新形式のデータで作業を再開しますか？ 旧形式のデータは残ります。'))return;
    try{persist(horses,true);backup();say('新形式のデータで作業を再開しました。');}
    catch(e){say(e.message,true);}
   }));
 }
 p.append(E('h3','復元'),note('旧形式と新形式のJSONに対応しています。選択したファイルの内容を確認してから復元してください。'));
 const inp=E('input');
 const preview=E('div',undefined,'restore-preview');
 preview.hidden=true;
 inp.type='file';
 inp.className='restore-file';
 inp.accept='.json,application/json';
 inp.setAttribute('aria-label','復元するバックアップJSON');
 inp.onchange=async()=>{
  preview.hidden=true;
  preview.replaceChildren();
  const file=inp.files[0];
  if(!file)return;
  say('');
  try{
   const next=M.checkBackup(JSON.parse(await file.text()));
   if(!inp.isConnected||inp.files[0]!==file)return;
   assertStorageUnchanged();
   const title=E('h4','復元内容を確認');
   title.tabIndex=-1;
   const actions=E('div',undefined,'row');
   if(horses.length)actions.append(B('現在のデータを書き出す',downloadCurrent));
   actions.append(B('全データを置き換えて復元',()=>{
    try{
     persist(next);
     migration=null;
     treeViews.clear();
     say('復元しました');
     home();
    }catch(e){
     preview.hidden=true;
     preview.replaceChildren();
     inp.focus();
     say('復元失敗：'+e.message,true);
    }
   },'danger'),B('キャンセル',()=>{
    preview.hidden=true;
    preview.replaceChildren();
    inp.focus();
   }));
   preview.append(title,E('p',file.name,'restore-filename'),
    E('p',`現在の${horses.length}頭を、ファイルの${next.length}頭で置き換えます。`),actions);
   preview.hidden=false;
   title.focus();
  }catch(e){if(inp.isConnected&&inp.files[0]===file)say('復元失敗：'+e.message,true);}
  finally{if(inp.files[0]===file)inp.value='';}
 };
 p.append(inp,preview);
 const archives=legacyExports();
 if(archives)p.append(archives);
 root.append(p,parentLinks(['設定へ',settings]));
}

window.addEventListener('storage',event=>{
 if([keys.horses,keys.legacyHorses,keys.backupDate,backupSnapshotKey].includes(event.key))refreshBackupReminder();
});
window.addEventListener('pageshow',async event=>{
 if(!event.persisted||unsavedEdit?.())return;
 const changed=localStorage.getItem(keys.horses)!==loadedRaw||localStorage.getItem(keys.legacyHorses)!==loadedLegacyRaw;
 const newPending=sessionStorage.getItem(keys.draft)!==pendingRaw;
 if(!changed&&!newPending)return;
 if(changed)await load();
 if(newPending)takePending();
 viewHistory.refresh();
});
start();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
