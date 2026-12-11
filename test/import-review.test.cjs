const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {fieldProblem,areaMap,sequence}=require('../site/import-review.js');

const validators={
 name:value=>/^[\p{Script=Katakana}]{2,}$/u.test(value),states:['現役馬','殿堂馬'],
 style:value=>value==='先行',distance:value=>value==='1200m～2000m',ranks:['芝'],
 rank:value=>value==='A+'
};

test('individual review may confirm optional blanks but requires valid identity and entered values',()=>{
 assert.equal(fieldProblem('特性','',validators),'');
 assert.equal(fieldProblem('出走回数','',validators),'');
 assert.match(fieldProblem('馬名','',validators),/正しい馬名/);
 assert.match(fieldProblem('状態','',validators),/状態/);
 assert.match(fieldProblem('世代数','13代',validators),/整数/);
 assert.match(fieldProblem('勝率','100.01',validators),/0〜100/);
 assert.match(fieldProblem('脚質','先（要確認）',validators),/修正/);
 assert.match(fieldProblem('脚質','不明',validators),/正しい脚質/);
 assert.match(fieldProblem('芝','特殊値',validators),/ランク/);
 assert.equal(fieldProblem('芝','A+',validators),'');
});

test('image highlights use existing normalized OCR regions and omit unknown or cropped locations',()=>{
 const fields={馬名:'name',特性:'traits',脚質:'style',世代数:'basic'};
 assert.deepEqual(areaMap({
  name:[100,200,300,40],basic:[100,250,660,40],style:[200,100,30,20]
 },700,1400,fields),{馬名:[1/7,1/7,3/7,1/35],脚質:[2/7,1/14,3/70,1/70]});
 assert.deepEqual(sequence([{field:'特性'},{field:'勝利数'},{field:'世代数'}],'勝利数'),['勝利数','世代数','特性']);
});

test('review and image occupy separate back steps while repeated closing waits for popstate',()=>{
 const closed=[];
 const listeners={};
 const entries=[{external:true},{page:'import'}];
 let index=1, pending, calls=0;
 const backHistory={
  get state(){return entries[index];},
  pushState(state){entries.splice(++index,Infinity,state);},
  go(offset){calls++;pending=offset;}
 };
 const js=fs.readFileSync(require.resolve('../site/import-review.js'),'utf8');
 const context={
  history:backHistory,crypto:{randomUUID:()=> 'test-flow'},
  addEventListener(name,callback){listeners[name]=callback;}
 };
 vm.runInNewContext(js,context);
 const flow=context.SH4ImportReview.historyFlow(stage=>closed.push(stage));
 function pop(offset=pending){
  index+=offset;
  listeners.popstate({state:entries[index]});
 }
 flow.push('review');
 flow.push('image');
 assert.equal(entries[index].page,'import');
 assert.equal(flow.back(),true);
 assert.equal(flow.back(),false);
 assert.equal(calls,1);
 pop();
 assert.deepEqual(closed,['image']);
 assert.equal(flow.active,true);
 pop(-1);
 assert.deepEqual(closed,['image','review']);
 assert.equal(flow.active,false);
 assert.equal(backHistory.state.sh4ImportView,undefined);
 pop(-1);
 assert.equal(backHistory.state.external,true);
});
