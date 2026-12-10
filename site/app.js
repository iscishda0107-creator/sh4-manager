'use strict';
if(!SH4Release.allowed){document.body.textContent='この版は配信用のURLで開いてください。';throw Error('Unexpected SH4 deployment path');}
const $=x=>document.getElementById(x),M=SH4,root=$('screen'),msg=$('message');let horses=[],tab='active',pending=[],current=null;let storageOK=true,loadedRaw=null,migration=null;const treeViews=new Map();
const E=(tag,text,cls)=>{let e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};const B=(text,fn,cls)=>{let b=E('button',text,cls);b.type='button';b.onclick=fn;return b;};const panel=()=>E('section',undefined,'panel');const note=t=>E('p',t,'muted');const say=(s,err=false)=>{msg.textContent=s;msg.className=err?'warn':'';};const keys=M.storageKeys;
const listModes={
 active:{title:'現役馬一覧',major:'active',includes:horse=>horse.状態!=='殿堂馬'},
 runners:{title:'現役馬一覧',major:'active',includes:horse=>horse.状態==='現役馬'},
 breeding:{title:'種牡馬・繁殖牝馬一覧',major:'active',includes:horse=>['種牡馬','繁殖牝馬'].includes(horse.状態)},
 hall:{title:'殿堂馬一覧',major:'hall',includes:horse=>horse.状態==='殿堂馬'},
 all:{title:'全所有馬一覧',major:null,includes:()=>true},
};
const listStateKey=keys.horses+':list-view';
const listStates=Object.fromEntries(Object.keys(listModes).map(key=>[key,{query:'',sort:'updated',top:0}]));
let view='',unsavedEdit=null;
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
window.addEventListener('beforeunload',event=>{
 if(!unsavedEdit?.())return;
 event.preventDefault();
 event.returnValue='';
});
window.addEventListener('pagehide',rememberList);
function startView(next,major,title){
 rememberList();
 view=next;
 unsavedEdit=null;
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
function routeMajor(key){
 if(location.hash!=='#'+key)history.replaceState(null,'','#'+key);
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
function load(){
 try{
  const raw=localStorage.getItem(keys.horses);
  horses=raw===null?[]:M.checkBackup(JSON.parse(raw));
  loadedRaw=raw;
  storageOK=true;
 }catch(e){
  horses=[];storageOK=false;say('保存データを読み込めません。上書きしません：'+e.message,true);
 }
}
function assertStorageUnchanged(){
 if(!storageOK)throw Error('保存データを読み込めないため上書き禁止');
 if(localStorage.getItem(keys.horses)!==loadedRaw){
  throw Error('別の画面で保存データが更新されました。入力内容を控え、ページを再読み込みしてからやり直してください。');
 }
}
function persist(next){
 M.checkBackup({schema:1,horses:next});
 assertStorageUnchanged();
 const raw=JSON.stringify({schema:1,horses:next});
 localStorage.setItem(keys.horses,raw);
 loadedRaw=raw;
 horses=next;
}
function takePending(){try{pending=JSON.parse(sessionStorage.getItem(keys.draft)||'[]');if(!Array.isArray(pending))pending=[];}catch{pending=[];}}
function savePending(){try{sessionStorage.setItem(keys.draft,JSON.stringify(pending));}catch{say('認識候補の一時保存に失敗しました',true);}}
function field(label,value,options,change,wide=false,multi=false){let l=E('label',label,wide?'wide':undefined),i=E(options?'select':multi?'textarea':'input');if(options){for(const o of options){let a=E('option',typeof o==='string'?o||'未指定':o.label);a.value=typeof o==='string'?o:o.value;i.append(a);}if(value&&!Array.from(i.options).some(o=>o.value===value)){let a=E('option',value+'（要確認）');a.value=value;i.append(a);}}i.value=value??'';i.oninput=()=>change(i.value);l.append(i);return l;}
function nameOf(id){return horses.find(h=>h.id===id)?.馬名||'未登録';}
function home(destination=tab){
 routeMajor(destination);
 if(migration){tab=destination;showMigration();return;}
 const state=listStates[destination],mode=listModes[destination];
 startView('list',mode.major,mode.title);
 tab=destination;
 current=null;
 const actions=E('div',undefined,'row');
 actions.append(B('＋ 手入力で登録',()=>edit(M.blank())));
 if(SH4Release.channel==='development'&&storageOK&&!horses.length)actions.append(B('サンプル馬を登録',addDemoHorses));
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
 routeMajor('top');
 if(migration){showMigration();return;}
 startView('top','top','トップページ');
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
 if(SH4Release.channel==='development'&&storageOK&&!horses.length)stable.append(B('サンプル馬を登録',addDemoHorses));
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
  ['全所有馬一覧へ','すべての登録馬を確認','all',()=>home('all')],
  ['スクショ取り込みへ','画像から馬の情報を自動認識','scan','import.html'],
  ['バックアップ・復元へ','育成データを保護','backup',backup],
 ]){
  const classes='dashboard-card menu-card';
  const entry=typeof destination==='string'?E('a',undefined,classes):B('',destination,classes);
  if(typeof destination==='string')entry.href=destination;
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
 routeMajor('settings');
 startView('settings','settings','設定');
 const p=panel(), actions=E('div',undefined,'row'), guide=E('a','利用ガイド','action');
 guide.href='about.html';
 actions.append(B('バックアップ・復元',backup),B('更新履歴',versionHistory),guide);
 p.append(actions);
 root.append(p,parentLinks(['トップページへ',dashboard]));
}
function versionHistory(){
 startView('updates','settings','更新履歴');
 const p=panel(), list=E('ul'), full=E('a','GitHubで更新履歴を確認');
 const branch=SH4Release.channel==='development'?'develop':'main';
 full.href=`https://github.com/iscishda0107-creator/sh4-manager/blob/${branch}/CHANGELOG.md`;
 for(const item of ['トップページに厩舎の頭数、最近更新した馬、バックアップ状況を表示。',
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
 const sample=[
  {...M.blank(),id:'demo-wave',馬名:'アオナミブリーズ',性別:'牡',世代数:'12',年齢区分:'古馬',毛色:'鹿毛',馬体重:'478',獲得賞金:'98200',脚質:'差し',強さコメント:'怪物中・上',距離:'1600m～3200m超',芝:'S+',スタート:'A',ダート:'B+',右回り:'A',道悪:'B+',左回り:'A+',坂:'A',小回り:'A',体質:'A+',遠征:'A',勝負根性:'A+',瞬発力:'S+',気性:'普通',ベスト馬体重:'478',特性:'外枠巧者',獲得タイトル:'凱旋門賞\n宝塚記念\n有馬記念\nジャパンカップ [要確認]',戴冠情報:'クラシック3冠',出走回数:'14',勝利数:'7',勝率:'50',連対率:'78.57',父:'demo-sire'},
  {...M.blank(),id:'demo-mare',馬名:'ミナトノヒカリ',性別:'牝',世代数:'8',年齢区分:'3歳',毛色:'芦毛',馬体重:'444',獲得賞金:'18200',脚質:'直線一気',強さコメント:'サラコメ・上'},
  {...M.blank(),id:'demo-sire',馬名:'ルリノソラ',性別:'牡',世代数:'11',年齢区分:'古馬',毛色:'青鹿毛',馬体重:'492',状態:'殿堂馬',獲得賞金:'150000',脚質:'大逃げ'},
 ];
 const example=[[0,0,0,0],[0,1,0,0],[2,1,0,1],[3,1,1,1],[1,0,0,0],[0,0,0,0],[0,1,0,0],[1,0,0,0]];
 sample[0].詳細戦績.forEach((row,i)=>M.counts.forEach((key,j)=>row[key]=String(example[i][j])));
 if(horses.length||!confirm('開発版に確認用のサンプル馬3頭を登録しますか？'))return;
 const now=new Date().toISOString();
 sample.forEach(horse=>{horse.createdAt=now;horse.updatedAt=now;});
 const returnTo=view==='top'?dashboard:()=>home();
 try{persist(sample);returnTo();say('開発版にサンプル馬を登録しました。');}catch(error){say(error.message,true);}
}
function review(i){
 const c=pending[i];
 if(!c)return;
 startView('review',listModes[tab].major,'認識候補');
 const p=panel(),preview=E('div'),resolution=E('div'),choices=new Map();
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
  resolution.append(field(項目,'',options,value=>{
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
 let target=sameName?'':newRecord;
 let confirmMismatch;
 const proceed=B('内容を確認する',()=>{
  const selected=candidate();
  if(target===newRecord){edit(M.fromOCR(selected),i,c.要確認||[]);return;}
  const old=horses.find(h=>h.id===target);
  if(!old||proceed.disabled)return;
  const editWarnings=[...(c.要確認||[])];
  if(confirmMismatch)editWarnings.push('登録先の馬を保存前にもう一度確認してください。');
  edit(M.fromOCR(selected,old),i,editWarnings);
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
  if(old.父||old.母)preview.append(note(`登録済みの血統　父 ${nameOf(old.父)} ／ 母 ${nameOf(old.母)}`));
  const changes=M.ocrChanges(selected,old);
  if(!changes.length){preview.append(note('OCRによる変更候補はありません。'));return;}
  const diff=E('dl',undefined,'ocr-diff');
  for(const {field,before,after} of changes){
   diff.append(E('dt',field),E('dd',`${before||'未登録'} → ${after}`));
  }
  preview.append(E('h3','OCRによる変更候補'),diff);
 }
 const options=[{value:'',label:'登録先を選択'},{value:newRecord,label:'新しい馬として登録'},...matches,...others];
 const targetField=field('登録先',target,options,v=>{target=v;renderPreview();});
 targetField.lastElementChild.setAttribute('aria-label','登録先');
 p.append(targetField,resolution,preview);
 if(warnings.childNodes.length)p.append(warnings);
 p.append(proceed);
 renderPreview();
 root.append(p,parentLinks([listModes[tab].title+'へ',()=>home()]));
}
function edit(record,idx=null,warnings=[]){
 const h=JSON.parse(JSON.stringify(record));
 h.id=h.id||crypto.randomUUID();
 const orig=horses.find(x=>x.id===h.id), isNew=!orig;
 startView('edit',h.状態==='殿堂馬'?'hall':'active',isNew?'新規登録':'馬情報編集');
 const p=panel(), feedback=E('p',undefined,'edit-feedback'), inputs=new Map();
 p.classList.add('horse-editor');
 feedback.setAttribute('role','status');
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
   const row=field(key,h[key],options,value=>h[key]=value,key==='馬名'||multiline.has(key),multiline.has(key));
   const input=row.lastElementChild;
   if(integers.has(key))input.inputMode='numeric';
   if(key==='勝率'||key==='連対率')input.inputMode='decimal';
   inputs.set(key,input);
   grid.append(row);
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
 const basic=['馬名','状態','性別','世代数','年齢区分','毛色','馬体重','獲得賞金','強さコメント','脚質'];
 p.append(editorFields(basic));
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
 let confirmation;
 const race=section('戦績',raceFields,E('h3','詳細戦績'),scroll,
  B('詳細戦績から総合成績を計算',()=>{
   const total=M.totals(h.詳細戦績);
   if(!total){report('8グレードすべての数字を入力してください。',true);return;}
   Object.assign(h,total);
   for(const [key,value] of Object.entries(total))inputs.get(key).value=value;
   if(confirmation)confirmation.checked=false;
   report('計算値を反映しました。保存前に確認してください。');
  }));
 const parents=E('div',undefined,'fields');
 for(const [key,sex] of [['父','牡'],['母','牝']]){
  const options=[{value:'',label:'未指定'},...horses.filter(x=>x.id!==h.id&&x.性別===sex)
   .map(x=>({value:x.id,label:x.馬名+' / '+x.状態}))];
  parents.append(field(key,h[key],options,value=>h[key]=value));
 }
 const pedigree=section('血統',parents);
 if(isNew)pedigree.append(note('新規登録時、指定した父母は確認のうえ殿堂馬に変更します。'));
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
   const retire=isNew&&!!(h.父||h.母);
   if(retire&&horses.some(x=>[h.父,h.母].includes(x.id)&&x.状態!=='殿堂馬')&&
      !confirm('指定した父母を殿堂馬に変更して保存しますか？'))return;
   persist(M.save(horses,h,{retireParents:retire}));
   if(idx!==null){pending.splice(idx,1);savePending();}
   say('保存しました');
   detail(h.id,null,true);
  }catch(e){
   report(e.message,true);
   if(/^(?:詳細戦績|出走回数|勝利数|勝率|連対率)/.test(e.message))race.open=true;
   if(/^(?:父|母|親|血統|同じ馬)/.test(e.message))pedigree.open=true;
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
  if(orig)detail(orig.id);else if(idx!==null)review(idx);else home();
 };
 const backLabel=orig?'所有馬詳細へ':idx!==null?'認識候補へ':listModes[tab].title+'へ';
 root.append(p,parentLinks([backLabel,goBack]));
}
function removeHorse(horse,report){
 try{
  if(horses.some(item=>item.父===horse.id||item.母===horse.id))throw Error('子孫に登録されているため削除できません');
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
function detail(id,backToTree,recentlySaved=false){
 const horse=horses.find(item=>item.id===id);
 if(!horse){home();return;}
 current=id;
 const category=horse.状態==='殿堂馬'?'hall':'active';
 startView('detail',category,category==='hall'?'殿堂馬詳細':'現役馬詳細');
 const actions=E('div',undefined,'row detail-actions'), profile=horseHeader(horse);
 actions.append(B('編集',()=>edit(horse),'primary'),B('系統樹',()=>tree(id)));
 if(backToTree)actions.append(B('元の系統樹へ',backToTree));
 if(recentlySaved)actions.append(B('バックアップを開く',backup));
 profile.append(actions);
 const tabs=E('div',undefined,'tabs detail-tabs'),content=E('div');
 tabs.setAttribute('role','group');
 tabs.setAttribute('aria-label','所有馬詳細の表示項目');
 const options=[['戦績',horseStats],['タイトル',horseTitles],['適性',horseAptitude]];
 function show(index){
  [...tabs.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
  content.replaceChildren(options[index][1](horse));
 }
 options.forEach(([label],index)=>tabs.append(B(label,()=>show(index))));
 show(0);
 root.append(profile,tabs,content,parentLinks([listModes[category].title+'へ',()=>home(category)],
  [listModes.all.title+'へ',()=>home('all')]));
}
function tree(id){
 const byId=new Map(horses.map(horse=>[horse.id,horse]));
 const h=byId.get(id);
 if(!h)return;
 const {ancestors,descendants}=M.pedigree(horses,id);
 const state=treeViews.get(id)??{size:100,up:2,down:1,mode:'all',scroll:{}};
 treeViews.set(id,state);
 startView('tree',h.状態==='殿堂馬'?'hall':'active','系統樹');
 const p=panel(), controls=E('div',undefined,'row'), modes=E('div',undefined,'tabs');
 modes.setAttribute('role','group');
 modes.setAttribute('aria-label','系統樹の表示範囲');
 p.append(note(h.馬名+'の祖先と子孫。馬名をタップすると詳細を開けます。'));
 const viewport=E('div',undefined,'scroll pedigree-scroll');
 viewport.tabIndex=0;
 viewport.setAttribute('aria-label','系統樹をスクロール');
 const grid=E('div',undefined,'pedigree');
 const nodes=new Map();
 viewport.append(grid);
 function rememberPosition(){
  state.scroll[state.mode]={left:viewport.scrollLeft,top:viewport.scrollTop};
 }
 function restorePosition(){
  const position=state.scroll[state.mode];
  viewport.scrollLeft=position?.left??0;
  viewport.scrollTop=position?.top??0;
 }
 viewport.onscroll=()=>{if(viewport.isConnected)rememberPosition();};
 const modeButtons=new Map();
 for(const [mode,label] of [['all','全体'],['ancestors','祖先'],['descendants','子孫']]){
  const button=B(label,()=>{
   if(mode===state.mode)return;
   rememberPosition();
   state.mode=mode;
   render();
   restorePosition();
  });
  modeButtons.set(mode,button);
  modes.append(button);
 }
 const sizeLabel=E('output');
 const minus=B('縮小',()=>zoom(-10));
 const plus=B('拡大',()=>zoom(10));
 function zoomAnchor(){
  const area=viewport.getBoundingClientRect();
  const centerX=(area.left+area.right)/2,centerY=(area.top+area.bottom)/2;
  let nearest=null, closest=Infinity;
  for(const node of grid.querySelectorAll('.node')){
   const rect=node.getBoundingClientRect();
   if(rect.right<=area.left||rect.left>=area.right||rect.bottom<=area.top||rect.top>=area.bottom)continue;
   const distance=Math.hypot((rect.left+rect.right)/2-centerX,(rect.top+rect.bottom)/2-centerY);
   if(distance<closest){nearest=node;closest=distance;}
  }
  return nearest;
 }
 function zoom(delta){
  const anchor=delta?zoomAnchor():null,before=anchor?.getBoundingClientRect();
  state.size=Math.max(70,Math.min(150,state.size+delta));
  grid.style.setProperty('--pedigree-unit',state.size/100+'rem');
  sizeLabel.textContent=state.size+'%';
  minus.disabled=state.size===70;
  plus.disabled=state.size===150;
  if(before){
   const after=anchor.getBoundingClientRect();
   viewport.scrollLeft+=(after.left+after.right-before.left-before.right)/2;
   viewport.scrollTop+=(after.top+after.bottom-before.top-before.bottom)/2;
   rememberPosition();
  }
 }
 function jumpToHorse(horseId){
  const node=nodes.get(horseId);
  if(!node)return;
  const target=node.getBoundingClientRect(), area=viewport.getBoundingClientRect();
  viewport.scrollLeft+=target.left-area.left-8;
  viewport.scrollTop+=target.top-area.top-12;
  node.focus({preventScroll:true});
  rememberPosition();
 }
 controls.append(minus,sizeLabel,plus,B('100%に戻す',()=>zoom(100-state.size)),
  B('対象馬へ',()=>jumpToHorse(id)));
 p.append(modes,controls);
 function generationLabel(branch,depth){
  if(branch==='ancestors')return `祖先 ${depth}世代前`;
  if(branch==='descendants')return depth===1?'産駒':`子孫 ${depth}世代後`;
  return '対象馬';
 }
 function parentsOf(horse){
  return [['父',horse.父],['母',horse.母]].filter(([,parent])=>byId.has(parent))
   .map(([role,parent])=>role+' '+byId.get(parent).馬名);
 }
 if(ancestors.length||descendants.length){
  const find=E('details',undefined,'edit-section pedigree-find');
  const matches=E('div',undefined,'pedigree-matches');
  const normalize=value=>value.normalize('NFKC').trim().toLowerCase();
  const index=[{horse:h,branch:'all',depth:0}];
  for(const [branch,rows] of [['ancestors',ancestors],['descendants',descendants]]){
   rows.forEach((row,i)=>row.forEach(horse=>index.push({horse,branch,depth:i+1})));
  }
  let limit=12;
  function search(){
   matches.replaceChildren();
   const query=normalize(state.query??'');
   if(!query)return;
   const found=index.filter(({horse})=>normalize(horse.馬名).includes(query));
   if(!found.length){matches.append(note('系統樹に一致する馬がありません。'));return;}
   for(const {horse,branch,depth} of found.slice(0,limit)){
    const button=B(`${horse.馬名}（${generationLabel(branch,depth)} ／ ${horse.状態}）`,()=>{
     rememberPosition();
     if(branch==='ancestors')state.up=Math.max(state.up,depth);
     if(branch==='descendants')state.down=Math.max(state.down,depth);
     if(branch!=='all'&&state.mode!=='all')state.mode=branch;
     render();
     viewport.scrollIntoView({block:'nearest'});
     jumpToHorse(horse.id);
    });
    const parents=parentsOf(horse);
    if(parents.length)button.append(E('small',parents.join(' ／ ')));
    matches.append(button);
   }
   if(found.length>limit)matches.append(B(`さらに表示（残り${found.length-limit}頭）`,()=>{
    const next=limit;
    limit+=12;
    search();
    matches.children[next]?.focus();
   }));
  }
  const searchField=field('系統樹内の馬名',state.query??'',null,value=>{
   state.query=value;
   limit=12;
   search();
  });
  searchField.lastElementChild.type='search';
  find.open=state.findOpen??false;
  find.ontoggle=()=>{state.findOpen=find.open;};
  find.append(E('summary','系統樹内を検索'),searchField,note('検索結果をタップすると系統樹の馬に移動します。'),matches);
  search();
  p.append(find);
 }
 p.append(viewport);
 function render(){
  for(const [mode,button] of modeButtons)button.setAttribute('aria-pressed',String(mode===state.mode));
  grid.replaceChildren();
  nodes.clear();
  const generationRow=(label,group)=>{
   grid.append(E('h3',label));
   const row=E('div',undefined,'generation');
   for(const horse of group){
    const node=B(horse.馬名,()=>{
     rememberPosition();
     detail(horse.id,()=>tree(id));
    },horse.id===id?'node pedigree-subject':'node');
    nodes.set(horse.id,node);
    node.append(E('small',`${horse.世代数||'?'}代 ${horse.強さコメント||''}`));
    const parentNames=parentsOf(horse);
    if(parentNames.length)node.append(E('small',parentNames.join(' ／ ')));
    row.append(node);
   }
   grid.append(row);
  };
  if(state.mode!=='descendants'){
   if(state.up<ancestors.length)grid.append(B(
    `さらに祖先を表示（${ancestors.length-state.up}世代）`,()=>{state.up+=3;render();}));
   if(!ancestors.length)grid.append(note('登録済みの祖先なし'));
   for(let i=Math.min(state.up,ancestors.length)-1;i>=0;i--)generationRow(generationLabel('ancestors',i+1),ancestors[i]);
  }
  generationRow(generationLabel('all',0),[h]);
  if(state.mode!=='ancestors'){
   for(let i=0;i<Math.min(state.down,descendants.length);i++)generationRow(generationLabel('descendants',i+1),descendants[i]);
   if(!descendants.length)grid.append(note('登録済みの子孫なし'));
   if(state.down<descendants.length)grid.append(B(
    `さらに子孫を表示（${descendants.length-state.down}世代）`,()=>{state.down+=3;render();}));
  }
 }
 zoom(0);
 render();
 root.append(p,parentLinks(['所有馬詳細へ',()=>{rememberPosition();detail(id);}]));
 restorePosition();
}
function inheritLegacy(source){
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
 load();
}
function showMigration(){
 const fromTop=location.hash==='#top';
 const returnTo=fromTop?dashboard:()=>home();
 startView('migration',fromTop?'top':listModes[tab].major,'旧版データの引き継ぎ');
 const p=panel();
 p.append(note('このブラウザで使うデータを選んでください。元のデータは残ります。'));
 for(const source of migration){
  if(source.count===null){
   p.append(note(`旧「${source.label}」は内容を読み込めませんでした。`));
   continue;
  }
  const row=E('div',undefined,'row migration-option');
  row.append(B(`旧「${source.label}」を使う（${source.count}頭）`,()=>{
   try{
    inheritLegacy(source);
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
function start(){
 load();
 if(storageOK&&loadedRaw===null){
  try{
   const records=M.legacyRecords(localStorage);
   const selection=M.legacySelection(records);
   if(selection.needsChoice)migration=records;
   else if(selection.source){
    migration=records;
    inheritLegacy(selection.source);
    migration=null;
   }
  }catch(e){say('引き継ぎ失敗：'+e.message,true);}
 }
 takePending();
 const requested=location.hash.slice(1);
 if(requested==='settings')settings();
 else if(Object.hasOwn(listModes,requested))home(requested);
 else dashboard();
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
  const raw=localStorage.getItem(keys.horses);
  const digest=await snapshotDigest(raw);
  if(target.isConnected&&localStorage.getItem(keys.horses)===raw&&lastBackup()?.getTime()===date.getTime()){
   show(digest===record.digest?'':'前回の書き出し後に、馬データが変わっています。');
  }
 }catch{show(unverified);}
}
function backupFile(raw,name='SH4_backup'){
 const records=raw===null?[]:M.checkBackup(JSON.parse(raw));
 const stamp=new Date().toISOString().slice(0,19).replace(/:/g,'-')+'Z';
 return new File([JSON.stringify({schema:1,horses:records},null,2)],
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
    downloadBackup(backupFile(raw,`SH4_legacy_${source.id}_backup`));
    say('旧版JSONのダウンロードを開始しました。');
   }catch(e){say('書き出し失敗：'+e.message,true);}
  }));
 }
 return archives;
}
function backup(){
 routeMajor('settings');
 startView('backup','settings','バックアップ・復元');
 const p=panel(), recent=note('');
 function showDate(){
  const date=lastBackup();
  recent.textContent=date?`最終バックアップ書き出し ${date.toLocaleString('ja-JP')}`:
   'この端末にバックアップの書き出し記録がありません。';
 }
 async function finish(message,raw){
  const date=new Date().toISOString();
  let dateRecorded=false;
  try{
   localStorage.setItem(keys.backupDate,date);
   dateRecorded=true;
   const digest=await snapshotDigest(raw);
   if(localStorage.getItem(keys.backupDate)===date)localStorage.setItem(backupSnapshotKey,JSON.stringify({date,digest}));
  }catch{}
  refreshBackupReminder();
  if(p.isConnected){
   showDate();
   say(message+(dateRecorded?'':' 書き出し日時は記録できませんでした。'),!dateRecorded);
  }
 }
 function downloadCurrent(){
  try{
   const raw=localStorage.getItem(keys.horses);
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
     const raw=localStorage.getItem(keys.horses);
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
  p.append(note('全所有馬と血統を書き出します。'),recent,actions,
   note('iCloud DriveやGoogleドライブなどに保管する場合は、共有メニューかファイルアプリで保存先を選んでください。'));
 }
 p.append(E('h3','復元'),note('保存したJSONを選んで、復元する内容を確認してください。'));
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
 if([keys.horses,keys.backupDate,backupSnapshotKey].includes(event.key))refreshBackupReminder();
});
start();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
