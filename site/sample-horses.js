(function(root){
 'use strict';
 const model=typeof module==='undefined'?root.SH4:require('./model.js');
 const batchSizes=[30,100,300];
 function makeBatch(size,batchId,now){
  if(!batchSizes.includes(size))throw Error('追加するサンプル馬の頭数を選んでください。');
  const horses=[], suffix=batchId.slice(0,8).toUpperCase();
  function add(sex,sources=[],label){
   const number=horses.length+1;
   const horse={...model.blank(),id:'sample-'+batchId+'-'+number,
    馬名:(label??String(number).padStart(3,'0')+'号 サンプル馬')+' '+suffix,
    性別:sex,世代数:model.offspringGeneration(sources).value||'1',
    強さコメント:model.strength[(number-1)%model.strength.length],
    配合元:sources.map(source=>source.id),createdAt:now,updatedAt:now};
   for(const source of sources)source.状態='殿堂馬';
   horses.push(horse);
   return horse;
  }
  function binaryFamily(founders,label){
   let row=Array.from({length:founders},(_,index)=>add(index%2?'牝':'牡'));
   // Pair each row once. A new row consists exclusively of the resulting offspring.
   while(row.length>1){
    const next=[];
    for(let index=0;index<row.length;index+=2)
     next.push(add(index%4?'牝':'牡',row.slice(index,index+2),row.length===2?label:undefined));
    row=next;
   }
   return row[0];
  }

  const reference=binaryFamily(8,'サンプル基準馬');
  const child=add('牡',[reference]);
  add('牝',[child,add('牝')]);
  const multiSource=add('牡',Array.from({length:8},(_,index)=>add(index<4?'牡':'牝')),'サンプル8頭配合馬');

  // Fill the remaining slots with independent trees. The larger batches also
  // contain a deep example without turning every horse into one shared graph.
  while(horses.length<size){
   const remaining=size-horses.length;
   const founders=2**(Math.floor(Math.log2(remaining+1))-1);
   binaryFamily(founders);
  }
  return {horses,reference,multiSource};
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
