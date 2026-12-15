(function(root){'use strict';
const grades=['SWBC','WBC','海外GⅠ','国内GⅠ','GⅡ','GⅢ','L/OP','条件戦'],apt=['芝','スタート','ダート','右回り','道悪','左回り','坂','小回り','体質','遠征','勝負根性','瞬発力'],states=['現役馬','種牡馬','繁殖牝馬','殿堂馬'],strength=['潜在','Sコメ','サラコメ','怪物下','怪物中','怪物上'].flatMap(x=>['下','中','上'].map(y=>x+'・'+y)),counts=['1着','2着','3着','着外'];
const fields=['馬名','性別','世代数','年齢区分','毛色','馬体重','獲得賞金','状態','脚質','強さコメント','距離',...apt,'気性','ベスト馬体重','特性','獲得タイトル','戴冠情報','主な勝鞍','出走回数','勝利数','勝率','連対率'];
const clone=x=>JSON.parse(JSON.stringify(x));
function blank(){return {...Object.fromEntries(fields.map(k=>[k,''])),状態:'現役馬',配合元:[],詳細戦績:grades.map(g=>({グレード:g,...Object.fromEntries(counts.map(k=>[k,'']))}))};}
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
function ocrDestinations(candidate, horses) {
 const matches=[],others=[],sameName=[];
 for(const horse of horses){
  const differences=ocrIdentityDifferences(candidate,horse);
  if(!differences.includes('馬名'))sameName.push(horse);
  (differences.length?others:matches).push(horse);
 }
 return {matches,others,sameName};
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
 for(const {info,source,traitState} of sources){
  const race={};
  if(traitState==='none'&&!info.特性){
   if(!values.has('特性'))values.set('特性',new Map());
   const byValue=values.get('特性');
   if(!byValue.has(''))byValue.set('',[]);
   byValue.get('').push(source);
  }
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
const schema=2;
const sourceLimit=4;
const sourceSexes=['牡','牝'];
const sexForState=Object.freeze({種牡馬:'牡',繁殖牝馬:'牝'});
function offspringGeneration(sources){
 const known=sources.map(source=>source?.世代数).filter(value=>
  /^\d+$/.test(value??'')&&Number.isSafeInteger(Number(value)));
 const maximum=Math.max(...known.map(Number));
 const outOfRange=maximum===Number.MAX_SAFE_INTEGER;
 return {
  value:known.length&&!outOfRange?String(maximum+1):'',
  unknown:sources.length-known.length,
  outOfRange,
 };
}
function breedingGraph(horses){
 const byId=new Map(horses.map(horse=>[horse.id,horse]));
 const offspring=new Map(horses.map(horse=>[horse.id,[]]));
 for(const horse of horses){
  if(!Array.isArray(horse.配合元))throw Error('配合元データの形式が不正です');
  for(const source of horse.配合元)offspring.get(source)?.push(horse.id);
 }
 return {byId,offspring};
}
function familyFrom(id, adjacent){
 const visited=new Set([id]);
 const queue=[id];
 for(const from of queue){
  for(const to of adjacent(from)){
   if(visited.has(to))continue;
   visited.add(to);
   queue.push(to);
  }
 }
 return visited;
}
function checkRelations(horses){
 const {byId,offspring}=breedingGraph(horses);
 if(byId.size!==horses.length)throw Error('IDが重複しています');
 const remaining=new Map(), ready=[];
 for(const horse of horses){
  const ids=horse.配合元;
  if(ids.length>sourceLimit*sourceSexes.length)throw Error('配合元は合計8頭までです');
  if(new Set(ids).size!==ids.length)throw Error('配合元に同じ馬を重複登録できません');
  const count=new Map(sourceSexes.map(sex=>[sex,0]));
  for(const id of ids){
   if(id===horse.id)throw Error('配合元に自分自身を登録できません');
   const source=byId.get(id);
   if(!source)throw Error('配合元の馬が登録されていません');
   if(!count.has(source.性別))throw Error('配合元は牡馬か牝馬を選んでください');
   const total=count.get(source.性別)+1;
   if(total>sourceLimit)throw Error('配合元の牡馬・牝馬はそれぞれ4頭までです');
   count.set(source.性別,total);
  }
  remaining.set(horse.id,ids.length);
  if(!ids.length)ready.push(horse.id);
 }
 for(const id of ready){
  for(const child of offspring.get(id)){
   const count=remaining.get(child)-1;
   remaining.set(child,count);
   if(count===0)ready.push(child);
  }
 }
 if(ready.length!==horses.length)throw Error('配合元の関係が循環しています');
}
function totals(rows){if(!Array.isArray(rows)||rows.length!==8||!rows.every(r=>counts.every(k=>/^\d+$/.test(r[k])&&Number.isSafeInteger(+r[k]))))return null;let a=rows.reduce((s,r)=>s.map((v,i)=>v+Number(r[counts[i]])),[0,0,0,0]),n=a.reduce((s,v)=>s+v,0),pct=x=>n?(Math.floor(x*10000/n)/100).toFixed(2):'0.00';return {出走回数:String(n),勝利数:String(a[0]),勝率:pct(a[0]),連対率:pct(a[0]+a[1])};}
function validateHorse(horse){
 if(!horse.馬名?.trim())throw Error('馬名を入力してください');
 if(!states.includes(horse.状態))throw Error('状態を選択してください');
 if(!['','牡','牝','騸'].includes(horse.性別))throw Error('性別を確認してください');
 const requiredSex=sexForState[horse.状態];
 if(requiredSex&&horse.性別!==requiredSex)throw Error('性別と状態が一致しません');
 for(const key of ['世代数','馬体重','獲得賞金','ベスト馬体重','出走回数','勝利数']){
  if(horse[key]!==''&&(!/^\d+$/.test(horse[key])||!Number.isSafeInteger(+horse[key])))
   throw Error(key+'は整数で入力してください');
 }
 for(const key of ['勝率','連対率']){
  if(horse[key]!==''&&(!/^\d+(\.\d{1,2})?$/.test(horse[key])||+horse[key]>100))
   throw Error(key+'を確認してください');
 }
 if(horse.強さコメント&&!strength.includes(horse.強さコメント))throw Error('強さコメントを確認してください');
 for(const row of horse.詳細戦績){
  for(const key of counts){
   if(row[key]!==''&&(!/^\d+$/.test(row[key])||!Number.isSafeInteger(+row[key])))
    throw Error('詳細戦績の数値を確認してください');
  }
 }
 const total=totals(horse.詳細戦績);
 for(const [key,value] of Object.entries(total??{})){
  if(horse[key]!==''&&Number(horse[key])!==Number(value))
   throw Error(key+'が詳細戦績と一致しません。計算値 '+value);
 }
 if(horse.出走回数!==''&&horse.勝利数!==''&&+horse.勝利数>+horse.出走回数)
  throw Error('勝利数が出走回数を超えています');
}
function breedingUsage(horses,recorded=[]){
 return new Set([...recorded,...horses.flatMap(horse=>horse.配合元)]);
}
function usageList(value=[]){
 if(!Array.isArray(value)||value.some(id=>typeof id!=='string'||!id))
  throw Error('配合元の使用済み記録を確認できません');
 return [...new Set(value)].sort();
}
function save(all,h,{retireSources=false,usedSources=[]}={}){
 validateHorse(h);
 const old=all.find(horse=>horse.id===h.id);
 if(old?.状態==='殿堂馬'&&h.状態!=='殿堂馬')throw Error('殿堂馬を現役に戻すことはできません');
 const now=new Date().toISOString(), sources=new Set(h.配合元);
 const next=all.filter(horse=>horse.id!==h.id).map(horse=>
  !old&&retireSources&&sources.has(horse.id)&&horse.状態!=='殿堂馬'
   ?{...horse,状態:'殿堂馬',updatedAt:now}:horse);
 next.push({...clone(h),createdAt:old?.createdAt||now,updatedAt:now});
 checkRelations(next);
 const used=breedingUsage(all,usedSources), previous=new Set(old?.配合元??[]);
 for(const id of h.配合元){
  if(used.has(id)&&!previous.has(id)){
   const source=all.find(horse=>horse.id===id);
   throw Error('配合元「'+(source?.馬名??id)+'」は使用済みです。別の馬を選んでください。');
  }
 }
 return next;
}
function checkBackup(obj){
 if(![1,schema].includes(obj?.schema)||!Array.isArray(obj.horses)||obj.horses.length>10000)
  throw Error('対応するバックアップではありません');
 usageList(obj.usedSources);
 const legacy=obj.schema===1;
 const records=obj.horses.map(horse=>{
  if(!horse||typeof horse.id!=='string'||!horse.id||!Array.isArray(horse.詳細戦績)||horse.詳細戦績.length!==8)
   throw Error('馬データ形式が不正です');
  const record=blank();
  for(const key of [...fields,'id','createdAt','updatedAt']){
   if(typeof horse[key]==='string')record[key]=horse[key];
  }
  const ids=legacy?[horse.父,horse.母].filter(id=>typeof id==='string'&&id):horse.配合元;
  if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!id)
    ||(legacy&&horse.配合元?.length))throw Error('配合元データの形式が不正です');
  record.配合元=[...ids];
  record.詳細戦績=grades.map(grade=>{
   const row=horse.詳細戦績.find(item=>item?.グレード===grade);
   if(!row)throw Error('戦績形式が不正です');
   return {グレード:grade,...Object.fromEntries(counts.map(key=>[key,typeof row[key]==='string'?row[key]:'']))};
  });
  validateHorse(record);
  return record;
 });
 if(legacy){
  const byId=new Map(records.map(horse=>[horse.id,horse]));
  for(const horse of obj.horses){
   if((typeof horse.父==='string'&&horse.父&&byId.get(horse.父)?.性別!=='牡')||
      (typeof horse.母==='string'&&horse.母&&byId.get(horse.母)?.性別!=='牝'))
    throw Error('旧版の父母の参照を確認してください');
  }
 }
 checkRelations(records);
 return records;
}
const storagePrefix=root.SH4Release?.channel==='development'?'sh4-dev-':'sh4-';
const storageKeys={horses:storagePrefix+'manager-v2',legacyHorses:storagePrefix+'manager-v1',
 breedingRecovery:storagePrefix+'breeding-recovery-v1',draft:storagePrefix+'import-draft-v1',backupDate:storagePrefix+'last-backup-v1',backupSnapshot:storagePrefix+'backup-snapshot-v1',
 skipManualRegistrationConfirmation:storagePrefix+'skip-manual-registration-confirmation-v1'};
function legacyRecords(storage){
 return [['me','自分'],['sister','妹']].flatMap(([id,label])=>{
  const key=storageKeys.legacyHorses+':'+id,raw=storage.getItem(key);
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
 if(storage.getItem(source.key)!==source.raw||storage.getItem(storageKeys.horses)!==null||storage.getItem(storageKeys.legacyHorses)!==null){
  throw Error('別の画面でデータが更新されました。ページを再読み込みしてください。');
 }
 storage.setItem(storageKeys.legacyHorses,source.raw);
}
async function snapshotDigest(raw){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw??''));
 return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function readHorseStorage(storage){
 const raw=storage.getItem(storageKeys.horses), legacyRaw=storage.getItem(storageKeys.legacyHorses);
 const legacyDigest=legacyRaw===null?null:await snapshotDigest(legacyRaw);
 const saved=raw===null?null:JSON.parse(raw);
 if(raw!==null&&(saved?.schema!==schema||!(saved.legacyDigest===null||/^[a-f0-9]{64}$/.test(saved.legacyDigest))))
  throw Error('新形式の保存データを確認できません');
 const horses=saved?checkBackup(saved):legacyRaw===null?[]:checkBackup(JSON.parse(legacyRaw));
 const receipts=Array.isArray(saved?.importReceipts)?saved.importReceipts.filter(value=>typeof value==='string'):[];
 const usedSources=[...breedingUsage(horses,recordedBreedingUsage(storage,saved??(legacyRaw===null?null:JSON.parse(legacyRaw))))].sort();
 return {raw,legacyRaw,legacyDigest,horses,receipts,usedSources,conflict:saved!==null&&saved.legacyDigest!==legacyDigest};
}
function assertHorseStorage(storage,snapshot,acceptLegacyChange=false){
 if(!snapshot)throw Error('保存データを読み込めないため上書き禁止');
 if(storage.getItem(storageKeys.horses)!==snapshot.raw||storage.getItem(storageKeys.legacyHorses)!==snapshot.legacyRaw)
  throw Error('別の画面で保存データが更新されました。最新のデータを読み直してください。');
 if(snapshot.conflict&&!acceptLegacyChange)throw Error('「バックアップ・復元」で旧版の変更を確認してください。');
}
function recordedBreedingUsage(storage,saved){
 if(saved?.usedSources!==undefined)return usageList(saved.usedSources);
 const recovery=JSON.parse(storage.getItem(storageKeys.breedingRecovery)??'null');
 return usageList(recovery?.committed);
}
function breedingBackup(storage,raw){
 const saved=raw===null?null:JSON.parse(raw);
 const horses=saved?checkBackup(saved):[];
 const usedSources=[...breedingUsage(horses,recordedBreedingUsage(storage,saved))].sort();
 return {schema,horses,...(usedSources.length?{usedSources}:{})};
}
function withHorseStorageLock(callback){
 return root.navigator?.locks?.request(storageKeys.horses,callback)??callback();
}
function writeHorseStorage(storage,snapshot,horses,{acceptLegacyChange=false,receipts=[],restoredUsage=[],releaseSource}={}){
 checkBackup({schema,horses});
 assertHorseStorage(storage,snapshot,acceptLegacyChange);
 const allReceipts=[...new Set([...snapshot.receipts,...receipts])].slice(-10000);
 const previousUsage=snapshot.usedSources??[];
 const used=breedingUsage(horses,[...previousUsage,...usageList(restoredUsage)]);
 if(releaseSource){
  if(!used.has(releaseSource)||!horses.some(horse=>horse.id===releaseSource))
   throw Error('訂正する配合元の使用済み記録が見つかりません');
  if(horses.some(horse=>horse.配合元.includes(releaseSource)))
   throw Error('現存する産駒が参照しているため、使用済み記録を解除できません');
  used.delete(releaseSource);
 }
 const usedSources=[...used].sort();
 const data={schema,horses,legacyDigest:snapshot.legacyDigest};
 // Receipts and usage are committed with the horses in a single write.
 if(allReceipts.length)data.importReceipts=allReceipts;
 const keepRecovery=Boolean(usedSources.length||previousUsage.length||storage.getItem(storageKeys.breedingRecovery));
 if(keepRecovery){
  data.usedSources=usedSources;
  // Reserve space for the rollback copy while retaining the prior committed set.
  // Until the main record succeeds, only committed is used by a returning older install.
  storage.setItem(storageKeys.breedingRecovery,JSON.stringify({committed:previousUsage,pending:usedSources}));
 }
 const raw=JSON.stringify(data);
 storage.setItem(storageKeys.horses,raw);
 if(keepRecovery){
  try{storage.setItem(storageKeys.breedingRecovery,JSON.stringify({committed:usedSources}));}
  catch{/* The authoritative copy is already committed with the horses. */}
 }
 return {...snapshot,raw,horses,receipts:allReceipts,usedSources,conflict:false};
}
const api={schema,sourceLimit,sourceSexes,sexForState,offspringGeneration,breedingUsage,breedingGraph,familyFrom,grades,apt,states,strength,counts,fields,blank,fromOCR,ocrRunningStyle,ocrIdentityDifferences,ocrChanges,ocrDestinations,ocrGroups,combineOcrSources,chooseOcrValues,totals,save,checkBackup,storageKeys,legacyRecords,legacySelection,copyLegacyRecords,snapshotDigest,readHorseStorage,assertHorseStorage,writeHorseStorage,breedingBackup,withHorseStorageLock};if(typeof module!=='undefined')module.exports=api;else root.SH4=api;
})(globalThis);
