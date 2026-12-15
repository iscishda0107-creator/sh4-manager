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

test('quick intake updates only the allowed OCR fields and keeps omitted manual values',()=>{
 const basic={...candidate,取り込み区分:'quick',情報:{...candidate.情報,芝:'D',特性:'架空のOCR値'}};
 const state={target:I.existingHorse(target.id),quick:{values:{世代数:'14'},sources:[]}};
 const selected=I.editState(basic,state);
 state.verified=I.destination(selected,state,horses).verification;
 const updated=I.register(selected,state,horses,'receipt').horses.find(horse=>horse.id===target.id);
 assert.equal(updated.世代数,'14');
 assert.equal(updated.獲得賞金,target.獲得賞金);
 assert.equal(updated.芝,target.芝);
 assert.equal(updated.特性,target.特性);
 assert.equal(updated.強さコメント,target.強さコメント);
 assert.deepEqual(updated.配合元,target.配合元);
});

test('quick intake binds explicit retirement approval to the chosen breeding sources',()=>{
 const basic={馬名:'新規試験馬',取り込み区分:'quick',情報:{状態:'現役馬',性別:'牡'}};
 const state={quick:{sources:[parent.id],strength:'潜在・下'}};
 assert.throws(()=>I.register(basic,state,[parent],'receipt'),/殿堂馬へ変更/);
 state.quick.retireApproval=I.sourceSignature(state.quick.sources);
 const result=I.register(basic,state,[parent],'receipt');
 assert.equal(result.horses.find(horse=>horse.id===parent.id).状態,'殿堂馬');
 const offspring=result.horses.find(horse=>horse.id===result.id);
 assert.equal(offspring.強さコメント,'潜在・下');
 assert.deepEqual(offspring.配合元,[parent.id]);
 assert.throws(()=>I.register(basic,{quick:{sources:['receipt']}},[],'receipt'),/自分自身/);
});

test('quick and normal intake drafts are isolated in a browser tab',()=>{
 const storage=storageFixture();
 const result=name=>({id:name,file:'same.jpg',type:'apt',entries:[{馬名:name}]});
 const form={receipt:'quick-registration',choices:{},acknowledged:{},quick:{name:'手入力馬',values:{世代数:'20'}}};
 const normal=result('通常馬'), quick=result('簡易馬');
 I.writeDraft(storage,[normal],new Map());
 I.writeDraft(storage,[quick],new Map([['簡易馬/0',form]]),'quick');
 assert.equal(I.readDraft(storage).results[0].entries[0].馬名,'通常馬');
 assert.deepEqual(I.readDraft(storage,'quick').forms.get('簡易馬/0'),form);
 I.writeDraft(storage,[],new Map(),'quick');
 assert.equal(I.readDraft(storage,'quick').results.length,0);
 assert.equal(I.readDraft(storage).results.length,1);
});

test('a manual generation can override a calculation without erasing its source result',()=>{
 const basic={馬名:'試験馬',情報:{世代数:'12'}};
 const generation=M.offspringGeneration([{世代数:'18'},{世代数:''}]);
 const state={quick:{values:{世代数:'15'},generation}};
 assert.equal(I.editState(basic,state).情報.世代数,'19');
 state.quick.manualGeneration=true;
 assert.equal(I.editState(basic,state).情報.世代数,'15');
 assert.deepEqual(state.quick.generation,{value:'19',unknown:1,outOfRange:false});
 assert.equal(basic.情報.世代数,'12');
});

test('a quick active candidate does not update or need verification for past namesakes',()=>{
 const basic={馬名:'同名試験馬',取り込み区分:'quick',情報:{状態:'現役馬',性別:'牡',世代数:'12'}};
 const past=[
  horse('sire','同名 試験馬',{状態:'種牡馬',性別:'牡'}),
  horse('dam',basic.馬名,{状態:'繁殖牝馬',性別:'牝'}),
  horse('hall',basic.馬名,{状態:'殿堂馬',性別:'牡'}),
 ];
 const manual={target:I.existingHorse('hall'),quick:{values:{状態:'現役馬'}}};
 for(const state of [{},manual]){
  const choice=I.destination(basic,state,past);
  assert.equal(choice.target,I.newHorse);
  assert.equal(choice.verification,null);
  const saved=I.register(basic,state,past,'receipt');
  assert.deepEqual(saved.horses.slice(0,-1),past);
  assert.equal(saved.horses.at(-1).状態,'現役馬');
 }
 assert.equal(I.destination(basic,{},[...past,target]).target,'');
 assert.equal(I.destination(basic,{},past,true).target,'');
 assert.equal(I.destination({...basic,取り込み区分:undefined},{},past).target,'');
 assert.equal(I.destination({...basic,情報:{...basic.情報,状態:''}},{},past).target,'');
});

const review=require('../site/import-review.js');
const fieldProblem=(field,value)=>review.fieldProblem(field,value,{
 name:text=>/^[ァ-ヶ一-龥]{2,24}$/.test(text),states:M.states,style:M.ocrRunningStyle,
 distance:text=>/^\d+m～\d+m$/.test(text),ranks:M.apt,rank:text=>/^[A-S][+-]?$/.test(text)
});

test('usable OCR candidates are saved cleanly and uncertain or malformed values are omitted',()=>{
 const input={馬名:'試験馬',情報:{状態:'種牡馬（候補・要確認）',性別:'牡',世代数:'14 [候補・要確認]',
  馬体重:'8x kg',勝率:'42.00 [候補・要確認]',芝:'値が不明',特性:'京都巧者 [候補・要確認]\n[未認識・要確認]',
  獲得タイトル:'皐月賞 [位置候補・要確認]\n桜花賞 [位置と不一致・要確認]\n不明 [要確認]',
  詳細戦績:[{グレード:'SWBC','1着':'2 [候補・要確認]','2着':'？'}]}};
 const {selected,omitted,blocked}=I.prepare(input,{},fieldProblem);
 assert.equal(blocked,undefined);
 assert.deepEqual([...omitted],['馬体重','芝','特性','獲得タイトル','詳細戦績']);
 const stored=I.register(selected,{},[],'id').horses[0];
 assert.equal(stored.状態,'種牡馬');
 assert.equal(stored.世代数,'14');
 assert.equal(stored.勝率,'42.00');
 assert.equal(stored.特性,'京都巧者');
 assert.equal(stored.獲得タイトル,'皐月賞');
 assert.equal(stored.詳細戦績[0]['1着'],'2');
 assert.equal(stored.詳細戦績[0]['2着'],'');
 assert.match(input.情報.状態,/要確認/);
 assert.doesNotMatch(JSON.stringify(stored),/要確認/);
});

test('unselected optional conflicts and invalid optional OCR leave the existing values unchanged',()=>{
 const input={...candidate,情報:{...candidate.情報,獲得賞金:'読めない'},矛盾:[{項目:'芝',候補:[{値:'A'},{値:'B'}]}]};
 const state={target:I.existingHorse(target.id)};
 const {selected,omitted,blocked}=I.prepare(input,state,fieldProblem);
 assert.equal(blocked,undefined);
 assert.deepEqual([...omitted],['芝','獲得賞金']);
 state.verified=I.destination(selected,state,horses).verification;
 const updated=I.register(selected,state,horses,'id').horses.find(horse=>horse.id===target.id);
 assert.equal(updated.芝,target.芝);
 assert.equal(updated.獲得賞金,target.獲得賞金);
 assert.equal(updated.強さコメント,target.強さコメント);
 assert.deepEqual(updated.配合元,target.配合元);
 assert.equal(I.prepare(input,state,fieldProblem,new Set(['獲得賞金'])).blocked.field,'獲得賞金');
});

test('batch preparation stops ambiguous identities, inconsistent results and multiple updates to one horse',()=>{
 const input={馬名:'新規試験馬',情報:{状態:'現役馬'}};
 const ambiguous={...input,矛盾:[{項目:'状態',候補:[{値:'現役馬'},{値:'種牡馬'}]}]};
 assert.equal(I.prepare(ambiguous,{},fieldProblem).blocked.field,'状態');
 const conflictingStats={...input,情報:{状態:'現役馬',出走回数:'4',勝利数:'5'}};
 const planGroup=(candidate,state={})=>({...I.prepare(candidate,state,fieldProblem),state});
 const update={target:I.existingHorse(target.id)};
 update.verified=I.destination(candidate,update,horses).verification;
 const group=(data,id,extra)=>planGroup(data,{receipt:id,...extra});
 const plan=I.plan([group(candidate,'one',update),group(candidate,'two',update),
  group(ambiguous,'three'),group(conflictingStats,'four'),group(input,'good')],horses,[]);
 assert.equal(plan.ready.length,1);
 assert.equal(plan.failed.length,4);
 assert.deepEqual(plan.failed.slice(0,2).map(item=>item.error.field),['登録先','登録先']);
 assert.match(plan.failed[3].error.message,/勝利数/);
 assert.deepEqual(plan.horses.slice(0,-1),horses);
 assert.equal(plan.horses.at(-1).id,'good');
});
