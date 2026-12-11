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
  return selected;
 }

 function destination(candidate,state,horses,hasSameCandidate=false){
  const {matches,others,sameName}=model.ocrDestinations(candidate,horses);
  const target=state.target??(sameName.length||hasSameCandidate?'':newHorse);
  const previous=target.startsWith('horse:')?horses.find(horse=>existingHorse(horse.id)===target):undefined;
  const differences=previous?model.ocrIdentityDifferences(candidate,previous):[];
  if(previous&&candidate.情報.状態&&candidate.情報.状態!==previous.状態&&!differences.includes('状態'))differences.push('状態');
  const needsVerification=previous?differences.length>0||sameName.length>1||hasSameCandidate:
   target===newHorse&&(sameName.length>0||hasSameCandidate);
  const verification=needsVerification?JSON.stringify([target,previous??null,candidate.馬名,candidate.画面区分,
   ...['性別','世代数','毛色','状態'].map(field=>candidate.情報[field])]):null;
  return {target,previous,matches,others,differences,verification};
 }

 function register(candidate,state,horses,receipt,hasSameCandidate){
  const choice=destination(candidate,state,horses,hasSameCandidate);
  if(!choice.target)throw Error('新規登録か更新先の馬を選んでください。');
  if(choice.target!==newHorse&&!choice.previous)throw Error('選んだ登録先が見つかりません。登録先を選び直してください。');
  if(choice.verification&&state.verified!==choice.verification)
   throw Error('元画像を確認し、登録先を確認してください。');
  if(!choice.previous&&horses.some(horse=>horse.id===receipt))throw Error('この候補の登録結果を確認してください。');
  const record=model.fromOCR(candidate,choice.previous);
  record.id=choice.previous?.id??receipt;
  return {horses:model.save(horses,record),id:record.id};
 }

 function readDraft(storage){
  try{
   const draft=JSON.parse(storage.getItem(draftKey)||'null');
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

 function writeDraft(storage,results,forms){
  // Object URLs are document-scoped. Retain recognized and edited fields without keeping image blobs.
  const restorable=results.map(({id,file,type,entries,ocrEntries,notes,diagnostics,manualFields})=>({
   id,file,type,entries,ocrEntries,notes,manualFields,
   diagnostics:{traitObservation:diagnostics?.traitObservation,titleTail:diagnostics?.titleTail}
  }));
  if(!restorable.length){storage.removeItem(draftKey);return;}
  storage.setItem(draftKey,JSON.stringify({results:restorable,forms:[...forms]}));
 }

 function withImportLock(callback){
  return root.navigator?.locks?.request(model.storageKeys.horses,callback)??callback();
 }

 const api={newHorse,existingHorse,choiceIndex,editState,destination,register,readDraft,writeDraft,withImportLock};
 if(typeof module!=='undefined')module.exports=api;
 else root.SH4ImportRegistration=api;
})(globalThis);
