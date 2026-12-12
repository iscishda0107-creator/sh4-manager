(function(root){
 'use strict';

 const model=root.SH4??(typeof module!=='undefined'?require('./model.js'):null);
 const newHorse='new';
 const existingHorse=id=>'horse:'+id;
 const draftKey=model.storageKeys.draft+':review';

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

 const api={newHorse,existingHorse,choiceIndex,editState,destination,register,sourceSignature,readDraft,writeDraft,withImportLock};
 if(typeof module!=='undefined')module.exports=api;
 else root.SH4ImportRegistration=api;
})(globalThis);
