(function(root){'use strict';
const grades=['SWBC','WBC','海外GⅠ','国内GⅠ','GⅡ','GⅢ','L/OP','条件戦'],apt=['芝','スタート','ダート','右回り','道悪','左回り','坂','小回り','体質','遠征','勝負根性','瞬発力'],states=['現役馬','種牡馬','繁殖牝馬','殿堂馬'],strength=['潜在','Sコメ','サラコメ','怪物下','怪物中','怪物上'].flatMap(x=>['下','中','上'].map(y=>x+'・'+y)),counts=['1着','2着','3着','着外'];
const fields=['馬名','性別','世代数','年齢区分','毛色','馬体重','獲得賞金','状態','脚質','強さコメント','距離',...apt,'気性','ベスト馬体重','特性','獲得タイトル','戴冠情報','主な勝鞍','出走回数','勝利数','勝率','連対率'];
const clone=x=>JSON.parse(JSON.stringify(x));
function blank(){return {...Object.fromEntries(fields.map(k=>[k,''])),状態:'現役馬',父:'',母:'',詳細戦績:grades.map(g=>({グレード:g,...Object.fromEntries(counts.map(k=>[k,'']))}))};}
function ocrRunningStyle(value){
 const text=String(value??'').normalize('NFKC').replace(/\s+/g,'').replace(/^脚質?[:：]?/,'');
 return /^(?:直線一気|ディープまくり|逃げ|先行|差し|追込|追い込み|自在|まくり|捲り)$/.test(text)?text:'';
}
function fromOCR(candidate,existing){let b=existing?clone(existing):blank();if(!existing)b.状態='';let info=candidate.情報||{};for(const k of fields){if(k==='強さコメント')continue;let v=k==='馬名'?candidate.馬名:info[k];if(typeof v==='string'&&v.trim()&&(k!=='状態'||states.includes(v)))b[k]=v.trim();}if(Array.isArray(info.詳細戦績)){for(const row of b.詳細戦績){const src=info.詳細戦績.find(x=>x.グレード===row.グレード);if(src)for(const k of counts)if(typeof src[k]==='string'&&src[k]!=='' )row[k]=src[k];}}return b;}
function ocrIdentityDifferences(candidate, horse) {
 const normalized = value => String(value ?? '').normalize('NFKC').replace(/\s+/g,'');
 const source = { ...candidate.情報, 馬名:candidate.馬名 };
 const differences=['馬名','性別','世代数','毛色'].filter(k => {
  const previous=normalized(horse[k]), next=normalized(source[k]);
  return previous && next && previous!==next;
 });
 const stage=candidate.画面区分||(source.状態==='殿堂馬'?'殿堂馬':'');
 if(stage&&horse.状態&&(stage==='殿堂馬')!==(horse.状態==='殿堂馬'))differences.push('状態');
 return differences;
}
function ocrChanges(candidate, horse) {
 const next=fromOCR(candidate,horse);
 const changes=fields.flatMap(field=>horse[field]===next[field]?[]:[
  {field,before:horse[field],after:next[field]}
 ]);
 for(let i=0;i<next.詳細戦績.length;i++){
  const previous=horse.詳細戦績[i],row=next.詳細戦績[i];
  for(const key of counts)if(previous[key]!==row[key]){
   changes.push({field:row.グレード+' '+key,before:previous[key],after:row[key]});
  }
 }
 return changes;
}
const raceFields=['出走回数','勝利数','勝率','連対率','詳細戦績'];
function ocrGroups(entries) {
 const byName=new Map();
 for(const entry of entries){
  if(!byName.has(entry.name))byName.set(entry.name,[]);
  byName.get(entry.name).push(entry);
 }
 return [...byName.values()].flatMap(group=>{
  const repeatedImage=new Set(group.map(entry=>entry.imageIndex)).size<group.length;
  const differentIdentity=['性別','世代数','毛色'].some(key=>
   new Set(group.map(entry=>entry.info[key]).filter(Boolean)).size>1);
  if(repeatedImage||differentIdentity)return group.map(entry=>[entry]);
  if(new Set(group.map(entry=>entry.stage).filter(Boolean)).size<2)return [group];
  const stages=new Map();
  for(const entry of group){
   // An undated or partial image could belong to either stage.
   const key=entry.stage||entry;
   if(!stages.has(key))stages.set(key,[]);
   stages.get(key).push(entry);
  }
  return [...stages.values()];
 });
}
function combineOcrSources(sources) {
 const values=new Map(), races=[];
 for(const {info,source} of sources){
  const race={};
  for(const [key,value] of Object.entries(info)){
   const confirmedNoTitles=key==='獲得タイトル'&&info.獲得タイトル件数==='0';
   if(key==='馬名'||value==null||(value===''&&!confirmedNoTitles))continue;
   if(raceFields.includes(key)){race[key]=value;continue;}
   if(!values.has(key))values.set(key,new Map());
   const byValue=values.get(key);
   if(!byValue.has(value))byValue.set(value,[]);
   byValue.get(value).push(source);
  }
  if(Object.keys(race).length)races.push({値:race,出典:[source]});
 }
 const info={}, conflicts=[];
 for(const [key,byValue] of values){
  const options=[...byValue].map(([値,出典])=>({値,出典}));
  if(options.length===1)info[key]=options[0].値;
  else if(fields.includes(key))conflicts.push({項目:key,候補:options});
 }
 const summary={}, rows=new Map();
 function addRaceValue(where,key,value){
  if(typeof value!=='string'||value==='')return true;
  if(where[key]!==undefined&&where[key]!==value)return false;
  where[key]=value;
  return true;
 }
 let same=true;
 for(const {値:race} of races){
  for(const key of raceFields.slice(0,-1))same=addRaceValue(summary,key,race[key])&&same;
  for(const row of race.詳細戦績??[]){
   const grade=row.グレード;
   if(!rows.has(grade))rows.set(grade,{グレード:grade});
   for(const key of [...counts,'勝率','連対率'])same=addRaceValue(rows.get(grade),key,row[key])&&same;
  }
 }
 if(same){
  Object.assign(info,summary);
  if(rows.size)info.詳細戦績=[...rows.values()];
 }else conflicts.push({項目:'戦績',候補:races});
 return {info,conflicts};
}
function chooseOcrValues(candidate, choices) {
 const info={...candidate.情報};
 for(const {項目,候補} of candidate.矛盾??[]){
  const selection=候補[choices.get(項目)];
  if(!selection)continue;
  if(項目==='戦績')Object.assign(info,selection.値);
  else info[項目]=selection.値;
 }
 return {...candidate,情報:info};
}
function pedigree(horses, id) {
 const byId=new Map(horses.map(horse=>[horse.id,horse]));
 const childrenById=new Map();
 for(const horse of horses)for(const parent of new Set([horse.父,horse.母])){
  if(!parent)continue;
  if(!childrenById.has(parent))childrenById.set(parent,[]);
  childrenById.get(parent).push(horse.id);
 }
 function generations(next){
  const seen=new Set([id]),rows=[];
  let frontier=[id];
  while(frontier.length){
   const row=[];
   for(const from of frontier)for(const to of next(byId.get(from))){
    if(!byId.has(to)||seen.has(to))continue;
    seen.add(to);
    row.push(to);
   }
   if(row.length)rows.push(row.map(to=>byId.get(to)));
   frontier=row;
  }
  return rows;
 }
 if(!byId.has(id))return {ancestors:[],descendants:[]};
 return {
  ancestors:generations(horse=>[horse.父,horse.母]),
  descendants:generations(horse=>childrenById.get(horse.id)??[]),
 };
}
function totals(rows){if(!Array.isArray(rows)||rows.length!==8||!rows.every(r=>counts.every(k=>/^\d+$/.test(r[k])&&Number.isSafeInteger(+r[k]))))return null;let a=rows.reduce((s,r)=>s.map((v,i)=>v+Number(r[counts[i]])),[0,0,0,0]),n=a.reduce((s,v)=>s+v,0),pct=x=>n?(Math.floor(x*10000/n)/100).toFixed(2):'0.00';return {出走回数:String(n),勝利数:String(a[0]),勝率:pct(a[0]),連対率:pct(a[0]+a[1])};}
function validate(h,all){if(!h.馬名?.trim())throw Error('馬名を入力してください');if(!states.includes(h.状態))throw Error('状態を選択してください');if(!['','牡','牝','騸'].includes(h.性別))throw Error('性別を確認してください');if((h.状態==='種牡馬'&&h.性別!=='牡')||(h.状態==='繁殖牝馬'&&h.性別!=='牝'))throw Error('性別と状態が一致しません');for(const k of ['世代数','馬体重','獲得賞金','ベスト馬体重','出走回数','勝利数'])if(h[k]!==''&&(!/^\d+$/.test(h[k])||!Number.isSafeInteger(+h[k])))throw Error(k+'は整数で入力してください');for(const k of ['勝率','連対率'])if(h[k]!==''&&(!/^\d+(\.\d{1,2})?$/.test(h[k])||+h[k]>100))throw Error(k+'を確認してください');if(h.強さコメント&&!strength.includes(h.強さコメント))throw Error('強さコメントを確認してください');for(const r of h.詳細戦績)for(const k of counts)if(r[k]!==''&&(!/^\d+$/.test(r[k])||!Number.isSafeInteger(+r[k])))throw Error('詳細戦績の数値を確認してください');const seen=new Set();function walk(id){if(!id||seen.has(id))return;if(id===h.id)throw Error('血統が循環しています');seen.add(id);const p=all.find(x=>x.id===id);if(!p)throw Error('親の登録がありません');walk(p.父);walk(p.母);}for(const [k,sex] of [['父','牡'],['母','牝']]){const id=h[k];if(id){let p=all.find(x=>x.id===id);if(!p||p.性別!==sex)throw Error(k+'の性別を確認してください');walk(id);}}if(h.父&&h.父===h.母)throw Error('同じ馬を父母にできません');let t=totals(h.詳細戦績);if(t)for(const k of Object.keys(t))if(h[k]!==''&&Number(h[k])!==Number(t[k]))throw Error(k+'が詳細戦績と一致しません。計算値 '+t[k]);if(h.出走回数!==''&&h.勝利数!==''&&+h.勝利数>+h.出走回数)throw Error('勝利数が出走回数を超えています');return true;}
function save(all,h,{retireParents=false}={}){validate(h,all);let old=all.find(x=>x.id===h.id);if(old&&old.状態==='殿堂馬'&&h.状態!=='殿堂馬')throw Error('殿堂馬を現役に戻すことはできません');let now=new Date().toISOString(),next=all.filter(x=>x.id!==h.id).map(x=>retireParents&&[h.父,h.母].includes(x.id)?{...x,状態:'殿堂馬',updatedAt:now}:x);next.push({...clone(h),createdAt:old?.createdAt||now,updatedAt:now});return next;}
function checkBackup(obj){if(obj?.schema!==1||!Array.isArray(obj.horses)||obj.horses.length>10000)throw Error('対応するバックアップではありません');const hs=obj.horses.map(h=>{if(!h||typeof h.id!=='string'||!h.id||!Array.isArray(h.詳細戦績)||h.詳細戦績.length!==8)throw Error('馬データ形式が不正です');let b=blank();for(const k of [...fields,'父','母','id','createdAt','updatedAt'])if(typeof h[k]==='string')b[k]=h[k];b.詳細戦績=grades.map(g=>{let row=h.詳細戦績.find(r=>r.グレード===g);if(!row)throw Error('戦績形式が不正です');return {グレード:g,...Object.fromEntries(counts.map(k=>[k,typeof row[k]==='string'?row[k]:'']))};});return b;});if(new Set(hs.map(h=>h.id)).size!==hs.length)throw Error('IDが重複しています');hs.forEach(h=>validate(h,hs));return hs;}
const storagePrefix=root.SH4Release?.channel==='development'?'sh4-dev-':'sh4-';
const storageKeys={horses:storagePrefix+'manager-v1',draft:storagePrefix+'import-draft-v1',backupDate:storagePrefix+'last-backup-v1',backupSnapshot:storagePrefix+'backup-snapshot-v1'};
function legacyRecords(storage){
 return [['me','自分'],['sister','妹']].flatMap(([id,label])=>{
  const key=storageKeys.horses+':'+id,raw=storage.getItem(key);
  if(raw===null)return [];
  try{return [{id,label,key,raw,count:checkBackup(JSON.parse(raw)).length}];}
  catch{return [{id,label,key,raw,count:null}];}
 });
}
function legacySelection(records){
 const populated=records.filter(record=>record.count>0);
 if(populated.length>1||records.some(record=>record.count===null))return {needsChoice:true};
 return {source:populated[0]??(records.length===1?records[0]:null)};
}
function copyLegacyRecords(storage,source){
 checkBackup(JSON.parse(source.raw));
 if(storage.getItem(source.key)!==source.raw||storage.getItem(storageKeys.horses)!==null){
  throw Error('別の画面でデータが更新されました。ページを再読み込みしてください。');
 }
 storage.setItem(storageKeys.horses,source.raw);
}
const api={grades,apt,states,strength,counts,fields,blank,fromOCR,ocrRunningStyle,ocrIdentityDifferences,ocrChanges,ocrGroups,combineOcrSources,chooseOcrValues,pedigree,totals,validate,save,checkBackup,storageKeys,legacyRecords,legacySelection,copyLegacyRecords};if(typeof module!=='undefined')module.exports=api;else root.SH4=api;
})(globalThis);
