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

 function makeDemo(now){
  const sample=[
   {...model.blank(),id:'demo-wave',馬名:'アオナミブリーズ',性別:'牡',世代数:'12',年齢区分:'古馬',毛色:'鹿毛',馬体重:'478',獲得賞金:'98200',脚質:'差し',強さコメント:'怪物中・上',距離:'1600m～3200m超',芝:'S+',スタート:'A',ダート:'B+',右回り:'A',道悪:'B+',左回り:'A+',坂:'A',小回り:'A',体質:'A+',遠征:'A',勝負根性:'A+',瞬発力:'S+',気性:'普通',ベスト馬体重:'478',特性:'外枠巧者',獲得タイトル:'凱旋門賞\n宝塚記念\n有馬記念\nジャパンカップ [要確認]',戴冠情報:'クラシック3冠',出走回数:'14',勝利数:'7',勝率:'50',連対率:'78.57',配合元:['demo-sire']},
   {...model.blank(),id:'demo-mare',馬名:'ミナトノヒカリ',性別:'牝',世代数:'8',年齢区分:'3歳',毛色:'芦毛',馬体重:'444',獲得賞金:'18200',脚質:'直線一気',強さコメント:'サラコメ・上'},
   {...model.blank(),id:'demo-sire',馬名:'ルリノソラ',性別:'牡',世代数:'11',年齢区分:'古馬',毛色:'青鹿毛',馬体重:'492',状態:'殿堂馬',獲得賞金:'150000',脚質:'大逃げ'},
  ];
  const example=[[0,0,0,0],[0,1,0,0],[2,1,0,1],[3,1,1,1],[1,0,0,0],[0,0,0,0],[0,1,0,0],[1,0,0,0]];
  sample[0].詳細戦績.forEach((row,i)=>model.counts.forEach((key,j)=>row[key]=String(example[i][j])));
  return sample.map(horse=>({...horse,createdAt:now,updatedAt:now}));
 }

 const api={batchSizes,makeBatch,makeDemo};
 if(typeof module!=='undefined')module.exports=api;
 else root.SH4Samples=api;
})(globalThis);
