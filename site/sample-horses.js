(function(root){
 'use strict';
 const model=typeof module==='undefined'?root.SH4:require('./model.js');
 const batchSizes=[30,100,300];
 const width=10;
 const sourcePatterns=[
  [0,1,2,3,4,5,6,7], [0,8,9], [0,1], [0,2], [1,3],
  [0,5], [0,6,7], [0,2,9], [0,3], [0,9],
 ];

 function makeBatch(size,batchId,now){
  if(!batchSizes.includes(size))throw Error('追加するサンプル馬の頭数を選んでください。');
  const generations=size/width;
  const referenceGeneration=Math.floor(generations/2);
  const id=(generation,slot)=>'sample-'+batchId+'-'+generation+'-'+slot;
  const suffix=batchId.slice(0,8).toUpperCase();
  const horses=Array.from({length:size},(_,index)=>{
   const generation=Math.floor(index/width), slot=index%width;
   const number=String(generation+1).padStart(2,'0')+'-'+String(slot+1).padStart(2,'0');
   const reference=generation===referenceGeneration&&slot===0;
   const name=reference?'サンプル基準馬':`サンプル馬 ${number}`;
   const sex=slot%2===0?'牡':'牝';
   const state=reference?'現役馬':generation<generations-1?'殿堂馬':
    (slot<2?(sex==='牡'?'種牡馬':'繁殖牝馬'):'現役馬');
   const sources=generation===referenceGeneration+1&&slot===4?[0,1,3]:sourcePatterns[slot];
   return {...model.blank(),id:id(generation,slot),馬名:name+' '+suffix,
    性別:sex,世代数:String(generation+1),状態:state,
    強さコメント:model.strength[(generation+slot)%model.strength.length],
    配合元:generation?sources.map(source=>id(generation-1,source)):[],createdAt:now,updatedAt:now};
  });
  return {horses,reference:horses[referenceGeneration*width]};
 }

 const api={batchSizes,makeBatch};
 if(typeof module!=='undefined')module.exports=api;
 else root.SH4Samples=api;
})(globalThis);
