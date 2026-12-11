const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../site/model.js');
const I=require('../site/import-registration.js');

const horse=(id,馬名,more={})=>({...M.blank(),id,馬名,...more});
const storageFixture=()=>new class {
 values=new Map();
 getItem(key){return this.values.get(key)??null;}
 setItem(key,value){this.values.set(key,value);}
 removeItem(key){this.values.delete(key);}
};
const candidate={馬名:'同名試験馬',画面区分:'所有馬',情報:{
 状態:'現役馬',性別:'牝',世代数:'12',獲得賞金:'1500',芝:'',強さコメント:'潜在・下',配合元:[]
}};
const parent=horse('p','配合元試験馬',{性別:'牡'});
const target=horse('a',candidate.馬名,{性別:'牝',世代数:'12',芝:'S',強さコメント:'怪物上・上',配合元:[parent.id]});
const other=horse('b',candidate.馬名,{性別:'牡',世代数:'6'});
const horses=[parent,target,other];

test('direct OCR requires an explicit and verified destination for horses with the same name',()=>{
 assert.throws(()=>I.register(candidate,{},horses,'receipt'),/更新先/);
 assert.throws(()=>I.register(candidate,{target:I.newHorse},horses,'receipt'),/登録先を確認/);
 const state={target:I.existingHorse(target.id)};
 assert.throws(()=>I.register(candidate,state,horses,'receipt'),/登録先を確認/);
 state.verified=I.destination(candidate,state,horses).verification;
 const saved=I.register(candidate,state,horses,'receipt').horses;
 assert.deepEqual(saved.find(h=>h.id===other.id),other);
 const updated=saved.find(h=>h.id===target.id);
 assert.equal(updated.獲得賞金,'1500');
 assert.equal(updated.芝,'S');
 assert.equal(updated.強さコメント,'怪物上・上');
 assert.deepEqual(updated.配合元,[parent.id]);
 assert.throws(()=>I.register(candidate,state,saved,'receipt'),/登録先を確認/);
});

test('same-name groups, missing mandatory values and changed identity cannot bypass direct validation',()=>{
 const info={馬名:'新規試験馬',情報:{状態:'現役馬'}};
 assert.throws(()=>I.register(info,{},[],'receipt',true),/更新先/);
 assert.throws(()=>I.register({...info,馬名:''},{},[],'receipt'),/馬名/);
 assert.throws(()=>I.register({...info,情報:{}},{},[],'receipt'),/状態/);
 const state={target:I.existingHorse(target.id)};
 const changed={...candidate,情報:{...candidate.情報,状態:'殿堂馬'}};
 assert.ok(I.destination(changed,state,horses).differences.includes('状態'));
 assert.throws(()=>I.register(changed,state,horses,'receipt'),/登録先を確認/);
});

test('an OCR receipt and its data are written together, and an outdated snapshot cannot overwrite another tab',async()=>{
 const storage=storageFixture();
 const snapshot=await M.readHorseStorage(storage);
 const saved=M.writeHorseStorage(storage,snapshot,horses,{receipts:['receipt']});
 const reopened=await M.readHorseStorage(storage);
 assert.deepEqual(reopened.horses,horses);
 assert.deepEqual(reopened.receipts,['receipt']);
 assert.throws(()=>M.writeHorseStorage(storage,snapshot,[],{receipts:['second']}),/別の画面/);
 const rawBefore=storage.getItem(M.storageKeys.horses);
 storage.setItem=()=>{throw Error('capacity');};
 assert.throws(()=>M.writeHorseStorage(storage,saved,horses,{receipts:['failed']}),/capacity/);
 assert.equal(storage.getItem(M.storageKeys.horses),rawBefore);
 assert.deepEqual((await M.readHorseStorage(storage)).receipts,['receipt']);
});

test('direct writes retain the backup schema and respect a changed legacy source',async()=>{
 const storage=storageFixture();
 const legacy={schema:1,horses:horses.map(({配合元,...record})=>({...record,父:配合元[0]??''}))};
 storage.setItem(M.storageKeys.legacyHorses,JSON.stringify(legacy));
 const snapshot=await M.readHorseStorage(storage);
 M.writeHorseStorage(storage,snapshot,snapshot.horses,{receipts:['receipt']});
 storage.setItem(M.storageKeys.legacyHorses,JSON.stringify({...legacy,horses:[legacy.horses[0]]}));
 const current=await M.readHorseStorage(storage);
 assert.equal(current.conflict,true);
 assert.throws(()=>M.writeHorseStorage(storage,current,horses),/旧版の変更/);
 const raw=JSON.parse(storage.getItem(M.storageKeys.horses));
 assert.equal(raw.schema,2);
 assert.deepEqual(M.checkBackup({schema:raw.schema,horses:raw.horses}).find(h=>h.id==='a').配合元,['p']);
});

test('reload restores edited recognition and the registration receipt without storing object URLs',()=>{
 const storage=storageFixture();
 const result={id:'img',file:'test.png',type:'apt',url:'blob:private',notes:[],
  entries:[{馬名:'修正済みの試験馬'}],ocrEntries:[{馬名:'認識時の試験馬'}]};
 const forms=new Map([['img/0',{receipt:'operation',choices:{},acknowledged:{}}]]);
 I.writeDraft(storage,[result],forms);
 const saved=I.readDraft(storage);
 assert.equal(saved.results[0].url,undefined);
 assert.deepEqual(saved.results[0].entries,result.entries);
 assert.deepEqual(saved.results[0].ocrEntries,result.ocrEntries);
 assert.deepEqual(saved.forms,forms);
});

test('traits conflict only on observed values, including explicit absence',()=>{
 const source={info:{特性:'京都巧者'},source:'一枚目'};
 const combined=M.combineOcrSources([{info:{特性:''},traitState:'not-shown',source:'二枚目'},source]);
 assert.equal(combined.info.特性,'京都巧者');
 assert.deepEqual(combined.conflicts,[]);
 const conflict=M.combineOcrSources([{info:{特性:''},traitState:'none',source:'二枚目'},source]);
 assert.deepEqual(conflict.conflicts[0].候補.map(option=>option.値),['','京都巧者']);
});

test('a chosen OCR value is retained by value when an additional image changes option order',()=>{
 const first={値:'800',出典:['画像1']}, second={値:'900',出典:['画像2']};
 const state={choices:{獲得賞金:JSON.stringify(second.値)}};
 const record=values=>({馬名:'確認用の合成馬',情報:{},矛盾:[{項目:'獲得賞金',候補:values}]});
 assert.equal(I.editState(record([first,second]),state).情報.獲得賞金,'900');
 assert.equal(I.editState(record([second,first]),state).情報.獲得賞金,'900');
 assert.equal(I.editState(record([first]),state).情報.獲得賞金,undefined);
});
