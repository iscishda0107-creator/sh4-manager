(function(root){
 'use strict';

 const integers=['世代数','馬体重','獲得賞金','ベスト馬体重','出走回数','勝利数','詳細戦績'];

 function fieldProblem(field,value,validators){
  const text=String(value??'').trim();
  if(field==='馬名')return validators.name(text)?'':'正しい馬名を入力してください。';
  if(field==='状態')return validators.states.includes(text)?'':'登録する状態を選択してください。';
  if(!text)return '';
  if(text.includes('要確認'))return '候補や「要確認」の表示を修正してください。';
  if(integers.includes(field)&&(!/^\d+$/.test(text)||!Number.isSafeInteger(Number(text))))
   return field+'は整数で入力してください。';
  if(['勝率','連対率'].includes(field)&&(!/^\d+(\.\d{1,2})?$/.test(text)||Number(text)>100))
   return field+'は0〜100の数値で入力してください。';
  if(field==='性別'&&!['牡','牝','騸'].includes(text))return '性別は牡・牝・騸から確認してください。';
  if(field==='脚質'&&!validators.style(text))return '正しい脚質を選択してください。';
  if(field==='距離'&&!validators.distance(text))return '距離の範囲を確認してください。';
  if(validators.ranks.includes(field)&&!validators.rank(text,field))return field+'のランクを確認してください。';
  return '';
 }

 function areaMap(regions,width,height,fields){
  return Object.fromEntries(Object.entries(fields).flatMap(([field,key])=>{
   const region=regions[key];
   if(!region)return [];
   const [x,y,w,h]=region;
   if(x<0||y<0||w<=0||h<=0||x+w>width||y+h>height)return [];
   return [[field,[x/width,y/height,w/width,h/height]]];
  }));
 }

 function sequence(checks,first){
  const index=Math.max(0,checks.findIndex(item=>item.field===first));
  return [...checks.slice(index),...checks.slice(0,index)].map(item=>item.field);
 }

 function historyFlow(onPop){
  const history=root.history, key='sh4ImportView';
  const instance=root.crypto.randomUUID();
  let active=[], waiting=false, uponReturn;

  function push(stage){
   if(waiting)return false;
   history.scrollRestoration='manual';
   const entry={instance,depth:active.length+1};
   history.pushState({...history.state,[key]:entry},'');
   active.push(stage);
   return true;
  }
  function back(callback,all=false){
   if(waiting||!active.length)return false;
   waiting=true;
   uponReturn=callback;
   history.go(all?-active.length:-1);
   return true;
  }

  root.addEventListener('popstate',event=>{
   if(!active.length)return;
   const entry=event.state?.[key];
   const depth=entry?.instance===instance?entry.depth:0;
   if(depth>=active.length)return;
   waiting=false;
   const closed=active.splice(depth).reverse();
   for(const stage of closed)onPop(stage);
   const callback=uponReturn;
   uponReturn=undefined;
   callback?.();
  });

  // Remove abandoned overlay entries on a reload. The recognized draft is restored separately.
  const initialDepth=history.state?.[key]?.depth;
  if(initialDepth===1||initialDepth===2){
   const state={...history.state};
   delete state[key];
   history.replaceState(state,'');
   history.go(-initialDepth);
  }

  return {push,back,get active(){return active.length>0;},get waiting(){return waiting;}};
 }

 const api={fieldProblem,areaMap,sequence,historyFlow};
 if(typeof module!=='undefined')module.exports=api;
 else root.SH4ImportReview=api;
})(globalThis);
