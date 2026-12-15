(function(root){
 'use strict';

 const model=root.SH4??(typeof module!=='undefined'?require('./model.js'):null);
 const newHorse='new';
 const existingHorse=id=>'horse:'+id;
 const draftKey=model.storageKeys.draft+':review';
 const identityFields=['馬名','状態','性別','世代数','毛色'];
 const optionalLists=['特性','獲得タイトル','戴冠情報','主な勝鞍'];
 const annotation=/\s*(?:\[([^\[\]\n]*要確認)\]|（([^（）\n]*要確認)）|\(([^()\n]*要確認)\))\s*$/;

 function readableValue(value,requiresCandidate=false){
  if(typeof value!=='string')return '';
  const suffix=value.match(annotation);
  const text=(suffix?value.slice(0,suffix.index):value).trim();
  if(!text||text==='未認識'||/[\[（(][^\n]*要確認/.test(text))return '';
  if(suffix){
   const note=suffix.slice(1).find(Boolean);
   if(note.includes('不一致')||note.includes('未認識')||requiresCandidate&&!note.includes('候補'))return '';
  }
  return text;
 }

 function candidateProblem(field,message){return Object.assign(new Error(message),{field});}

 function prepare(candidate,state,problem,manual=new Set(),overrides=new Set()){
  const selected=editState(candidate,state), info={...selected.情報}, omitted=new Set();
  let blocked;
  function block(field,message){blocked??=candidateProblem(field,message);}
  if(problem('馬名',selected.馬名))block('馬名','正しい馬名を入力してください。');
  for(const conflict of candidate.矛盾??[]){
   const field=conflict.項目;
   const index=choiceIndex(conflict,state);
   if(overrides.has(field)||index>=0)continue;
   if(index===-1){omitted.add(field);continue;}
   if(identityFields.includes(field))block(field,`${field}が画像間で異なります。反映する値を選んでください。`);
   else omitted.add(field);
  }
  function valueFor(field,value){
   if(value==null||value==='')return '';
   const text=readableValue(value);
   if(text&&!problem(field,text))return text;
   if(manual.has(field)||field==='状態'&&text)block(field,problem(field,value)||`${field}の値を確認してください。`);
   else omitted.add(field);
   return '';
  }
  for(const field of model.fields){
   if(field==='馬名'||(!Object.hasOwn(info,field)))continue;
   if(optionalLists.includes(field)&&typeof info[field]==='string'){
    const lines=info[field].split('\n').flatMap(line=>{
     const value=readableValue(line,true);
     const warning=value?problem(field,value):'';
     if(value&&!warning)return [value];
     if(warning&&manual.has(field))block(field,warning);
     else if(line.trim())omitted.add(field);
     return [];
    });
    info[field]=[...new Set(lines)].join('\n');
   }else info[field]=valueFor(field,info[field]);
  }
  if(Array.isArray(info.詳細戦績))info.詳細戦績=info.詳細戦績.map(row=>({グレード:row.グレード,
   ...Object.fromEntries(model.counts.map(key=>[key,valueFor('詳細戦績',row[key])]))}));
  if(info.勝率&&info.連対率&&Number(info.勝率)>Number(info.連対率))block('勝率','勝率が連対率を超えています。');
  return {selected:{...selected,情報:info},omitted,blocked};
 }

 function choiceIndex(conflict,state){
  const value=state.choices?.[conflict.項目];
  if(value===null)return -1;
  if(typeof value!=='string')return undefined;
  const index=conflict.候補.findIndex(option=>JSON.stringify(option.値)===value);
  return index<0?undefined:index;
 }

 function editState(candidate,state){
  const choices=new Map((candidate.矛盾??[]).map(conflict=>[conflict.項目,choiceIndex(conflict,state)]));
  const selected=model.chooseOcrValues(candidate,choices);
  if(state.status)selected.情報.状態=state.status;
  if(state.quick){
   const {name,values={},generation,strength}=state.quick;
   if(name!==undefined)selected.馬名=name;
   for(const field of ['世代数','性別','状態']){
    if(Object.hasOwn(values,field))selected.情報[field]=values[field];
   }
   if(generation?.value&&!state.quick.manualGeneration)selected.情報.世代数=generation.value;
   if(strength)selected.情報.強さコメント=strength;
  }
  return selected;
 }

 function destination(candidate,state,horses,hasSameCandidate=false){
  const activeQuick=candidate.取り込み区分==='quick'&&candidate.情報.状態==='現役馬';
  const name=String(candidate.馬名??'').normalize('NFKC').replace(/\s+/g,'');
  const isPastNamesake=horse=>activeQuick&&['種牡馬','繁殖牝馬','殿堂馬'].includes(horse.状態)&&
   horse.馬名.normalize('NFKC').replace(/\s+/g,'')===name;
  const {matches,others,sameName}=model.ocrDestinations(candidate,activeQuick?horses.filter(horse=>!isPastNamesake(horse)):horses);
  const superseded=activeQuick&&state.target?.startsWith('horse:')&&
   horses.some(horse=>existingHorse(horse.id)===state.target&&isPastNamesake(horse));
  const target=(superseded?undefined:state.target)??(sameName.length||hasSameCandidate?'':newHorse);
  const previous=target.startsWith('horse:')?horses.find(horse=>existingHorse(horse.id)===target):undefined;
  const differences=previous?model.ocrIdentityDifferences(candidate,previous):[];
  if(previous&&candidate.情報.状態&&candidate.情報.状態!==previous.状態&&!differences.includes('状態'))differences.push('状態');
  const needsVerification=previous?differences.length>0||sameName.length>1||hasSameCandidate:
   target===newHorse&&(sameName.length>0||hasSameCandidate);
  const verification=needsVerification?JSON.stringify([target,previous??null,candidate.馬名,candidate.画面区分,
   ...['性別','世代数','毛色','状態'].map(field=>candidate.情報[field])]):null;
  return {target,previous,matches,others,differences,verification};
 }

 function register(candidate,state,horses,receipt,hasSameCandidate,usedSources=[]){
  const choice=destination(candidate,state,horses,hasSameCandidate);
  if(!choice.target)throw Error('新規登録か更新先の馬を選んでください。');
  if(choice.target!==newHorse&&!choice.previous)throw Error('選んだ登録先が見つかりません。登録先を選び直してください。');
  if(choice.verification&&state.verified!==choice.verification)
   throw Error('元画像を確認し、登録先を確認してください。');
  if(!choice.previous&&horses.some(horse=>horse.id===receipt))throw Error('この候補の登録結果を確認してください。');
  if(!candidate.情報.状態&&!choice.previous)throw candidateProblem('状態','登録する状態を選択してください。');
  const payload=candidate.取り込み区分==='quick'?{...candidate,
   情報:Object.fromEntries(['世代数','性別','状態'].map(field=>[field,candidate.情報[field]]))}:candidate;
  const record=model.fromOCR(payload,choice.previous);
  record.id=choice.previous?.id??receipt;
  let retireSources=false;
  if(state.quick){
   if(state.quick.strength)record.強さコメント=state.quick.strength;
   const sources=state.quick.sources;
   if(sources?.length){
    record.配合元=[...sources];
    retireSources=!choice.previous;
    if(retireSources&&horses.some(horse=>sources.includes(horse.id)&&horse.状態!=='殿堂馬')&&
       state.quick.retireApproval!==sourceSignature(sources))
     throw Error('配合元を殿堂馬へ変更することを確認してください。');
   }
  }
  return {horses:model.save(horses,record,{retireSources,usedSources}),id:record.id};
 }

 function plan(groups,horses,usedSources){
  const targets=new Map();
  for(const {selected,state,sameCandidate} of groups){
   const {previous}=destination(selected,state,horses,sameCandidate);
   if(previous)targets.set(previous.id,(targets.get(previous.id)??0)+1);
  }
  const ready=[], failed=[];
  let next=horses;
  for(const group of groups){
   const {selected,state,sameCandidate,blocked}=group;
   try{
    if(blocked)throw blocked;
    const {previous}=destination(selected,state,horses,sameCandidate);
    if(targets.get(previous?.id)>1)
     throw candidateProblem('登録先','同じ馬への更新が複数あります。登録内容を確認して個別に更新してください。');
    next=register(selected,state,next,state.receipt,sameCandidate,usedSources).horses;
    ready.push(group);
   }catch(error){failed.push({group,error});}
  }
  return {ready,failed,horses:next};
 }

 function sourceSignature(ids){return JSON.stringify([...ids].sort());}

 function readDraft(storage,kind){
  try{
   const draft=JSON.parse(storage.getItem(kind==='quick'?draftKey+':quick':draftKey)||'null');
   if(Array.isArray(draft?.results)&&Array.isArray(draft?.forms))
    return {
     results:draft.results.filter(result=>typeof result?.file==='string'&&typeof result.type==='string'&&
      Array.isArray(result.entries)&&result.entries.every(entry=>entry&&typeof entry==='object')),
     forms:new Map(draft.forms.filter(entry=>Array.isArray(entry)&&typeof entry[0]==='string'&&
      typeof entry[1]?.receipt==='string'&&entry[1].choices&&entry[1].acknowledged))
    };
  }catch{}
  return {results:[],forms:new Map()};
 }

 function writeDraft(storage,results,forms,kind){
  const key=kind==='quick'?draftKey+':quick':draftKey;
  // Object URLs are document-scoped. Retain recognized and edited fields without keeping image blobs.
  const restorable=results.map(({id,file,type,entries,ocrEntries,notes,diagnostics,manualFields})=>({
   id,file,type,entries,ocrEntries,notes,manualFields,
   diagnostics:{traitObservation:diagnostics?.traitObservation,titleTail:diagnostics?.titleTail}
  }));
  if(!restorable.length){storage.removeItem(key);return;}
  storage.setItem(key,JSON.stringify({results:restorable,forms:[...forms]}));
 }

 const withImportLock=model.withHorseStorageLock;

 const api={newHorse,existingHorse,choiceIndex,editState,prepare,readableValue,destination,register,plan,sourceSignature,readDraft,writeDraft,withImportLock};
 if(typeof module!=='undefined')module.exports=api;
 else root.SH4ImportRegistration=api;
})(globalThis);
