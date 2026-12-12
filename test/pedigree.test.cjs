const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../site/model.js');
const { layout, pedigreeView, cardWidth, cardHeight } = require('../site/pedigree-layout.js');
const { batchSizes, makeBatch } = require('../site/sample-horses.js');

const make = (id, 性別='', 配合元=[], 馬名=id) => ({...M.blank(), id, 馬名, 性別, 配合元});
const validate = horses => M.checkBackup({schema:2,horses});

test('offspring generation uses the maximum across all known breeding sources', () => {
 for(const [values,value,unknown] of [
  [['10','10'],'11',0],
  [['10','15'],'16',0],
  [['15','18','20'],'21',0],
  [['12','16'],'17',0],
  [['9','20','10','15','18','19','14','16'],'21',0],
  [['','15','','12'],'16',2],
  [['',''],'',2],
  [[],'',0],
 ]){
  const sources=values.map((世代数,index)=>({...make(String(index),index<4?'牡':'牝'),世代数}));
  assert.deepEqual(M.offspringGeneration(sources),{value,unknown,outOfRange:false});
 }
 assert.deepEqual(M.offspringGeneration([{世代数:String(Number.MAX_SAFE_INTEGER)}]),
  {value:'',unknown:0,outOfRange:true});
});

test('minimal records remain compatible with editing, OCR and backup without cascading generation changes', () => {
 const source={...make('source','牡'),世代数:'15'};
 const foal={...make('foal','',['source']),世代数:M.offspringGeneration([source]).value};
 const saved=M.save([source],foal,{retireSources:true});
 assert.equal(saved[0].状態,'殿堂馬');
 for(const key of ['獲得賞金','芝','獲得タイトル','出走回数'])assert.equal(saved[1][key],'');
 const edited=M.fromOCR({馬名:'foal',情報:{獲得賞金:'1200',芝:'A',配合元:[]}},saved[1]);
 const updated=M.save(M.save(saved,edited),{...saved[0],世代数:'20'});
 const restored=validate(updated).find(horse=>horse.id==='foal');
 assert.equal(restored.世代数,'16');
 assert.equal(restored.獲得賞金,'1200');
 assert.equal(restored.芝,'A');
 assert.deepEqual(restored.配合元,['source']);
});

test('registered sources may be empty, partial, same sex, mixed or up to four of each', () => {
 const sources=['牡','牝'].flatMap((sex,n)=>Array.from({length:4},(_,i)=>make(`${n}-${i}`,sex)));
 const ids=sources.map(source=>source.id);
 for(const selection of [[],[ids[0]],[ids[0],ids[4]],ids.slice(0,2),ids.slice(4,6),ids.slice(1,4),ids]){
  const foal=make('child','牡',selection);
  assert.deepEqual(validate([...sources,foal]).at(-1).配合元,selection);
  const saved=M.save(sources,foal,{retireSources:true});
  assert.deepEqual(saved.filter(horse=>horse.状態==='殿堂馬').map(horse=>horse.id),selection);
 }
});

test('duplicate, missing, self, cycles, invalid sex and limits are rejected without modifying records', () => {
 const source=make('source','牡');
 const child=make('child','牝',['source']);
 const grand=make('grand','牡',['child']);
 const records=[source,child,grand];
 const frozen=JSON.stringify(records);
 for(const [edited,message] of [
  [{...child,配合元:['source','source']},/重複/],
  [{...child,配合元:['missing']},/登録されていません/],
  [{...child,配合元:['child']},/自分自身/],
  [{...source,配合元:['grand']},/循環/],
  [{...source,性別:'騸'},/牡馬か牝馬/],
 ]){
  assert.throws(()=>M.save(records,edited),message);
  assert.equal(JSON.stringify(records),frozen);
 }
 const males=Array.from({length:9},(_,i)=>make('sire'+i,'牡'));
 assert.throws(()=>validate([...males,make('over','',males.slice(0,5).map(horse=>horse.id))]),/4頭/);
 assert.throws(()=>validate([...males,make('over','',males.map(horse=>horse.id))]),/8頭/);
 assert.throws(()=>validate([source,{...child,配合元:'source'}]),/形式/);
 assert.throws(()=>validate([child]),/登録されていません/);
});

test('v1 restore preserves parent identities, timestamps and all horse fields across v2 round trips', () => {
 const records=[make('sire','牡',[],'同名馬'),make('dam','牝',[],'同名馬'),make('child','牡')];
 const legacy=records.map(({配合元,...horse})=>({...horse,父:'',母:''}));
 Object.assign(legacy[2],{父:'sire',母:'dam',強さコメント:'怪物上・上',createdAt:'2020-01-03T12:00:00Z'});
 const old=M.checkBackup({schema:1,horses:legacy});
 assert.deepEqual(old[2].配合元,['sire','dam']);
 assert.equal(old[2].createdAt,legacy[2].createdAt);
 assert.equal(old[2].強さコメント,legacy[2].強さコメント);
 assert.equal(Object.hasOwn(old[2],'父'),false);
 assert.deepEqual(validate(old),old);
 assert.deepEqual(M.checkBackup({schema:1,horses:legacy}),old);
});

test('connected layout keeps one node per ID and includes co-sources and only real edges', () => {
 const horses=[
  make('old','牡'),make('older','牝'),make('a','牡',['old'],'同名馬'),make('b','牝',['old'],'同名馬'),
  make('focus','牡',['b','a']),make('other','牝',['older']),make('childA','牝',['focus','other']),
  make('childB','牡',['focus','a']),make('grand','牝',['childA','childB','focus']),make('unrelated','牝'),
 ];
 const tree=layout(validate(horses),'focus');
 assert.equal(tree.nodes.size,9);
 assert.equal(tree.nodes.has('unrelated'),false);
 assert.equal(tree.target.rank,0);
 assert.equal(tree.nodes.get('other').rank,0);
 assert.equal(tree.nodes.get('old').rank,-2);
 assert.equal(tree.nodes.get('grand').rank,2);
 assert.ok(tree.nodes.get('a').x<tree.nodes.get('b').x);
 assert.deepEqual(tree.edges.map(({source,child})=>[source.horse.id,child.horse.id]).sort(),
  horses.flatMap(horse=>horse.配合元.map(id=>[id,horse.id])).sort());
 for(const {source,child} of tree.edges)assert.ok(source.y<child.y);
 for(const row of tree.rows){
  row.nodes.slice(1).forEach((node,i)=>assert.ok(node.x-row.nodes[i].x>cardWidth));
 }
});

function crossingCount(graph){
 const junctions=new Set(graph.joints.map(({x,y})=>x+':'+y));
 return graph.horizontal.reduce((total,horizontal)=>total+graph.vertical.filter(vertical=>
  vertical.at>horizontal.from&&vertical.at<horizontal.to&&horizontal.at>vertical.from&&horizontal.at<vertical.to&&
  !junctions.has(vertical.at+':'+horizontal.at)).length,0);
}

function verifyUnsharedGeometry(graph){
 assert.equal(crossingCount(graph),0);
 for(const {horse,x,y} of graph.nodes.values()){
  const sources=horse.配合元.map(id=>graph.nodes.get(id).x);
  if(sources.length)assert.equal(x,(Math.min(...sources)+Math.max(...sources))/2);
  assert.ok(!graph.vertical.some(line=>line.at>x-cardWidth/2&&line.at<x+cardWidth/2&&line.from<y+cardHeight&&line.to>y));
  assert.ok(!graph.horizontal.some(line=>line.at>y&&line.at<y+cardHeight&&line.from<x+cardWidth/2&&line.to>x-cardWidth/2));
 }
 for(const lines of [graph.horizontal,graph.vertical]){
  for(let index=1;index<lines.length;index++){
   const a=lines[index-1], b=lines[index];
   if(a.at===b.at)assert.ok(a.to<=b.from);
  }
 }
}

test('binary ancestry centers each child and routes disjoint groups through straight midpoint stems',()=>{
 const horses=Array.from({length:15},(_,index)=>make(String(index),index%2?'牡':'牝',
  index<7?[String(index*2+1),String(index*2+2)]:[],'ナガイナマエノサンプル'+index));
 const source=JSON.stringify(horses);
 const graph=layout(horses,'0',{width:320,height:650});
 assert.deepEqual(graph.rows.map(row=>row.nodes.length),[8,4,2,1]);
 verifyUnsharedGeometry(graph);
 assert.ok(graph.bounds.bottom-graph.bounds.top<900);
 const {horizontal,vertical,dots,nodes}=graph;
 assert.equal(horizontal.length,7);
 assert.equal(dots.length,7);
 for(const [index,row] of graph.rows.entries()){
  const previous=graph.rows[index-1];
  const buses=previous?horizontal.filter(line=>line.at<row.y&&line.at>previous.y+cardHeight).sort((a,b)=>a.from-b.from):[];
  assert.ok(new Set(buses.map(line=>line.at)).size<=1);
  for(let i=1;i<buses.length;i++)assert.ok(buses[i-1].to<buses[i].from);
  for(const child of row.nodes){
   const parents=child.horse.配合元.map(id=>nodes.get(id)).sort((a,b)=>a.x-b.x);
   if(!parents.length)continue;
   const [left,right]=parents;
   assert.equal(child.x,(left.x+right.x)/2);
   assert.equal(left.horse.性別,'牡');
   const bus=horizontal.find(line=>line.from===left.x&&line.to===right.x&&line.at>left.y&&line.at<child.y);
   assert.ok(bus);
   for(const parent of parents)
    assert.ok(vertical.some(line=>line.at===parent.x&&line.from===parent.y+cardHeight&&line.to===bus.at));
   assert.ok(vertical.some(line=>line.at===child.x&&line.from===bus.at&&line.to===child.y));
  }
 }
 assert.equal(JSON.stringify(horses),source);
});

test('single, same-sex and uneven source generations keep group centers and their real connections',()=>{
 const mother=make('mother','牝');
 const first=make('first','牡',['mother']);
 const second=make('second','牡');
 const third=make('third','牝');
 const child=make('child','牝',['first','second','third']);
 const descendant=make('descendant','牡',['child']);
 const horses=validate([mother,first,second,third,child,descendant]);
 const graph=layout(horses,'child');
 const {nodes,edges,vertical,horizontal}=graph;
 const positions=child.配合元.map(id=>nodes.get(id).x);
 assert.equal(nodes.get(first.id).x,nodes.get(mother.id).x);
 assert.equal(nodes.get(child.id).x,(Math.min(...positions)+Math.max(...positions))/2);
 assert.equal(nodes.get(child.id).x,nodes.get(descendant.id).x);
 assert.equal(edges.length,5);
 assert.equal(horizontal.length,1);
 assert.ok(vertical.some(line=>line.at===nodes.get(descendant.id).x&&line.to===nodes.get(descendant.id).y));
 const pair=make('pair','',['first','second']);
 const two=layout(validate([mother,first,second,pair]),pair.id);
 assert.equal(two.target.x,(two.nodes.get(first.id).x+two.nodes.get(second.id).x)/2);
});

test('shared and cross-generation ancestry keeps separate child buses and single source stems',()=>{
 const oldest=make('oldest','牡');
 const left=make('left','牝',['oldest']);
 const right=make('right','牡',['oldest']);
 const focus=make('focus','牝',['left','right']);
 const close=make('close','牡',['focus','left']);
 const far=make('far','牡',['close','oldest']);
 const horses=validate([oldest,left,right,focus,close,far]);
 const original=JSON.stringify(horses);
 const graph=layout(horses,focus.id);
 assert.equal(JSON.stringify(horses),original);
 assert.deepEqual(graph.edges.map(({source,child})=>[source.horse.id,child.horse.id]).sort(),
  horses.flatMap(horse=>horse.配合元.map(id=>[id,horse.id])).sort());
 for(const row of graph.rows){
  row.nodes.slice(1).forEach((node,index)=>assert.ok(node.x-row.nodes[index].x>=cardWidth));
  for(const node of row.nodes){
   assert.ok(node.x-cardWidth/2>=graph.bounds.left&&node.x+cardWidth/2<=graph.bounds.right);
   assert.equal(graph.vertical.filter(line=>line.at===node.x&&line.from===node.y+cardHeight).length,
    Number(graph.edges.some(edge=>edge.source===node)));
   if(node.horse.配合元.length)
    assert.ok(graph.vertical.some(line=>line.at===node.x&&line.from===node.busY&&line.to===node.y));
  }
 }
 for(const line of graph.vertical)assert.ok(line.at>=graph.bounds.left&&line.at<=graph.bounds.right);
 for(const line of graph.horizontal)assert.ok(line.from>=graph.bounds.left&&line.to<=graph.bounds.right);
});

test('eight sources occupy one row with males left of females and no empty slots', () => {
 const sources=Array.from({length:8},(_,i)=>make(String(i),i%2?'牡':'牝'));
 const graph=layout(validate([...sources,make('focus','',sources.map(horse=>horse.id))]),'focus');
 assert.deepEqual(graph.rows[0].nodes.map(node=>node.horse.性別),['牡','牡','牡','牡','牝','牝','牝','牝']);
 assert.equal(graph.edges.length,8);
 assert.equal(layout([make('solo')],'solo').nodes.size,1);
});

test('ten thousand horses and relations are processed iteratively', () => {
 const horses=Array.from({length:10000},(_,index)=>make(String(index),'牡',index?[String(index-1)]:[]));
 const graph=layout(validate(horses),'5000');
 assert.equal(graph.nodes.size,10000);
 assert.equal(graph.edges.length,9999);
 assert.equal(graph.rows[0].rank,-5000);
 assert.equal(graph.rows.at(-1).rank,4999);
});

test('new batches supply independent, connected examples without spending any source twice',()=>{
 const now='2026-12-10T00:00:00.000Z';
 const batches=batchSizes.map((size,i)=>makeBatch(size,'0000000'+i,now));
 const all=batches.flatMap(batch=>batch.horses);
 validate(all);
 const spent=all.flatMap(horse=>horse.配合元);
 assert.equal(new Set(spent).size,spent.length);
 const byId=new Map(all.map(horse=>[horse.id,horse]));
 const used=M.breedingUsage(all);
 for(const horse of all){
  const sources=horse.配合元.map(id=>byId.get(id));
  assert.equal(horse.世代数,M.offspringGeneration(sources).value||'1');
  assert.equal(horse.状態,used.has(horse.id)?'殿堂馬':'現役馬');
 }
 for(const [i,batch] of batches.entries()){
  assert.equal(batch.horses.length,batchSizes[i]);
  assert.equal(batch.reference.配合元.length,2);
  const graph=layout(all,batch.reference.id,{width:320,height:680});
  assert.deepEqual(graph.rows.map(row=>row.nodes.length),[8,4,2,1,2,1]);
  verifyUnsharedGeometry(graph);
  assert.equal(batch.multiSource.配合元.length,8);
  const multiSource=layout(all,batch.multiSource.id);
  assert.deepEqual(multiSource.rows.map(row=>row.nodes.length),[8,1]);
  verifyUnsharedGeometry(multiSource);
 }
 assert.throws(()=>makeBatch(999,'invalid',now),/頭数/);
});

const legacyKey=(generation,slot)=>`shared-${generation}-${slot}`;
function legacySample(){
 const groups=[[0,1,2,3,4,5,6,7],[0,8,9],[0,1],[0,2],[1,3],[0,5],[0,6,7],[0,2,9],[0,3],[0,9]];
 return Array.from({length:30},(_,index)=>{
  const row=Math.floor(index/10), slot=index%10;
  const parents=row===2&&slot===4?[0,1,3]:groups[slot];
  return make(legacyKey(row,slot),slot%2?'牝':'牡',row?parents.map(parent=>legacyKey(row-1,parent)):[],
   'サンプル馬 '+(row+1)+'-'+slot);
 });
}
test('saved shared sample relations keep all edges while shortening and uncrossing the upper wiring',()=>{
 const horses=legacySample();
 validate(horses);
 const original=JSON.stringify(horses);
 const graph=layout(horses,legacyKey(1,0),{width:320,height:680});
 assert.equal(graph.nodes.size,30);
 assert.deepEqual(graph.edges.map(({source,child})=>[source.horse.id,child.horse.id]).sort(),
  horses.flatMap(horse=>horse.配合元.map(id=>[id,horse.id])).sort());
 assert.ok(crossingCount(graph)<=70);
 assert.ok(graph.horizontal.reduce((sum,line)=>sum+line.to-line.from,0)<16000);
 assert.equal(JSON.stringify(horses),original);
});

test('the two legacy focus views share the actual source but preserve different family ranges',()=>{
 const horses=validate(legacySample());
 const father=legacyKey(1,0), mother=legacyKey(1,9), focal=legacyKey(2,9), shared=legacyKey(0,0);
 const viewport={width:380,height:725};
 const first=layout(horses,focal,viewport), second=layout(horses,father,viewport);
 assert.deepEqual(first.rows.map(row=>row.nodes.length),[9,2,1]);
 assert.deepEqual(second.rows.map(row=>row.nodes.length),[10,10,10]);
 assert.equal(first.edges.length,12);
 assert.equal(second.edges.length,59);
 assert.equal(first.branches.length,1);
 const node=first.nodes.get(shared);
 assert.equal(node.sharedSource,true);
 const outgoing=first.edges.filter(edge=>edge.source===node);
 assert.deepEqual(outgoing.map(edge=>edge.child.horse.id).sort(),[father,mother]);
 const feeds=outgoing.map(edge=>edge.child.busY).sort((a,b)=>a-b);
 assert.ok(feeds[1]-feeds[0]>=17);
 assert.deepEqual(first.branches,[{x:node.x,y:feeds[0]}]);
 assert.ok(first.edges.every(edge=>second.edges.some(link=>
  link.source.horse.id===edge.source.horse.id&&link.child.horse.id===edge.child.horse.id)));
 for(const graph of [first,second]){
  const groups=new Set([graph.target,...graph.edges.filter(edge=>edge.source===graph.target).map(edge=>edge.child)]);
  for(const edge of graph.edges)assert.equal(edge.highlight,groups.has(edge.child));
  assert.ok(graph.vertical.some(line=>line.highlight));
  assert.ok(graph.vertical.some(line=>!line.highlight));
 }
});

test('different parents with identical names have independent cards and no shared connectors',()=>{
 const sources=Array.from({length:4},(_,i)=>make('source-'+i,i%2?'牝':'牡',[],'同名の配合元'));
 const father=make('father','牡',['source-0','source-1']);
 const mother=make('mother','牝',['source-2','source-3']);
 const child=make('child','',['father','mother']);
 const graph=layout(validate([...sources,father,mother,child]),child.id,{width:320,height:720});
 assert.equal(graph.shared,false);
 assert.deepEqual(graph.branches,[]);
 assert.deepEqual(graph.rows[0].nodes.map(node=>node.horse.id),sources.map(source=>source.id));
 assert.ok(graph.rows[0].nodes[2].x-graph.rows[0].nodes[1].x-cardWidth>=40);
 assert.ok(graph.edges.every(edge=>!edge.highlight&&!edge.source.sharedSource));
 verifyUnsharedGeometry(graph);
});

test('the two-generation view repacks visible branches and selectively opens deeper ancestors',()=>{
 const horses=Array.from({length:15},(_,i)=>make(String(i),i%2?'牡':'牝',i<7?[String(i*2+1),String(i*2+2)]:[]));
 horses.push(make('mate','牝'),make('child','牡',['0','mate']));
 const original=JSON.stringify(horses);
 const view=pedigreeView(validate(horses),'0',{width:320,height:680});
 const full=view();
 const initial=view({depth:2});
 assert.deepEqual(initial.rows.map(row=>row.nodes.length),[4,2,2,1]);
 assert.equal(initial.nodes.get('3').hiddenSources,true);
 assert.equal(initial.nodes.has('7'),false);
 assert.ok(initial.bounds.right-initial.bounds.left<full.bounds.right-full.bounds.left);
 const left=view({depth:2,folds:new Map([['3',false]])});
 assert.ok(left.nodes.has('7'));
 assert.ok(!left.nodes.has('9'));
 const compact=view({depth:2,folds:new Map([['1',true],['2',true]])});
 assert.deepEqual([...compact.nodes.keys()].sort(),['0','1','2','child','mate']);
 assert.ok(compact.nodes.get('1').hiddenSources&&compact.nodes.get('2').hiddenSources);
 assert.ok(compact.bounds.bottom-compact.bounds.top<initial.bounds.bottom-initial.bounds.top);
 const targetFold=view({folds:new Map([['0',true]])});
 assert.deepEqual([...targetFold.nodes.keys()].sort(),['0','child','mate']);
 const descendFold=view({folds:new Map([['child',true]])});
 assert.equal(descendFold.nodes.has('mate'),false);
 assert.deepEqual(descendFold.nodes.get('child').sourceIds,['0']);
 assert.ok(descendFold.nodes.get('child').hiddenSources);
 assert.equal(view().edges.length,full.edges.length);
 assert.equal(JSON.stringify(horses),original);
});

test('folding one shared route retains the same horse and links required by the other route',()=>{
 const horses=validate([
  make('older','牡'),make('shared','牡',['older']),make('left','牝'),make('right','牝'),
  make('father','牡',['shared','left']),make('mother','牝',['shared','right']),
  make('focus','牡',['father','mother']),make('child','牝',['focus']),
 ]);
 const view=pedigreeView(horses,'focus');
 const links=graph=>graph.edges.map(({source,child})=>source.horse.id+'>'+child.horse.id).sort();
 const preview=view({depth:2});
 assert.equal(preview.nodes.has('older'),false);
 assert.equal(preview.nodes.get('shared').sharedSource,true);
 const partial=view({folds:new Map([['father',true]])});
 assert.equal(partial.nodes.has('left'),false);
 assert.equal(partial.nodes.get('father').hiddenSources,true);
 assert.deepEqual(links(partial),['father>focus','focus>child','mother>focus','older>shared','right>mother','shared>mother']);
 assert.equal(partial.nodes.get('shared').sharedSource,false);
 assert.equal(partial.nodes.get('child').canToggle,false);
 const restored=view();
 assert.equal(restored.nodes.get('shared').sharedSource,true);
 assert.equal(restored.branches.length,1);
});

const usageFixture=()=>new class {
 values=new Map();
 getItem(key){return this.values.get(key)??null;}
 setItem(key,value){this.values.set(key,value);}
};

test('source usage follows stable IDs, preserves historical duplicates, and requires explicit correction',async()=>{
 const storage=usageFixture();
 const source=make('source','牡',[],'同名馬'), namesake=make('namesake','牡',[],'同名馬');
 const first=make('first','牝',['source']), second=make('second','牡',['source']);
 const initial=[source,namesake,first,second];
 const legacy=JSON.stringify({schema:1,horses:initial.map(({配合元,...record})=>({...record,父:配合元[0]??''}))});
 storage.setItem(M.storageKeys.legacyHorses,legacy);
 const migrated=await M.readHorseStorage(storage);
 assert.deepEqual(migrated.usedSources,['source']);
 assert.deepEqual(migrated.horses,initial);
 assert.deepEqual(M.save(initial,{...first,世代数:'10'}).at(-1).配合元,['source']);
 assert.throws(()=>M.save(initial,make('third','牡',['source'])),/使用済み/);
 assert.doesNotThrow(()=>M.save(initial,make('third','牡',['namesake'])));
 assert.throws(()=>M.writeHorseStorage(storage,migrated,initial,{releaseSource:'source'}),/現存する産駒/);
 assert.equal(storage.getItem(M.storageKeys.horses),null);
 const detached=M.save(initial,{...first,配合元:[]}).filter(horse=>horse.id!==second.id);
 let saved=M.writeHorseStorage(storage,migrated,detached);
 assert.equal(storage.getItem(M.storageKeys.legacyHorses),legacy);
 assert.throws(()=>M.writeHorseStorage(storage,migrated,initial),/別の画面/);
 const backup=M.breedingBackup(storage,saved.raw);
 assert.deepEqual(backup.usedSources,['source']);
 assert.deepEqual(backup.horses,saved.horses);
 const older=JSON.parse(saved.raw);
 delete older.usedSources;
 storage.setItem(M.storageKeys.horses,JSON.stringify(older));
 saved=await M.readHorseStorage(storage);
 assert.deepEqual(saved.usedSources,['source']);
 const fresh=usageFixture(), blank=await M.readHorseStorage(fresh);
 const restored=M.writeHorseStorage(fresh,blank,M.checkBackup(backup),{restoredUsage:backup.usedSources});
 assert.throws(()=>M.save(restored.horses,make('third','牡',['source']),{usedSources:restored.usedSources}),/使用済み/);
 const corrected=M.writeHorseStorage(storage,saved,saved.horses,{releaseSource:'source'});
 assert.deepEqual(corrected.usedSources,[]);
 assert.doesNotThrow(()=>M.save(corrected.horses,make('third','牡',['source']),{usedSources:corrected.usedSources}));
});

test('failure after preparing rollback metadata does not use up the source or save the offspring',async()=>{
 const storage=usageFixture();
 const source=make('source','牡'), first=make('first','牝',[source.id]);
 const initial=M.writeHorseStorage(storage,await M.readHorseStorage(storage),[source]);
 const set=storage.setItem.bind(storage);
 storage.setItem=(key,value)=>{
  if(key===M.storageKeys.horses)throw Error('quota');
  set(key,value);
 };
 assert.throws(()=>M.writeHorseStorage(storage,initial,M.save(initial.horses,first)),/quota/);
 const reopened=await M.readHorseStorage(storage);
 assert.equal(reopened.raw,initial.raw);
 assert.deepEqual(reopened.usedSources,[]);
 assert.deepEqual(reopened.horses,initial.horses);
 storage.setItem=set;
 const committed=M.writeHorseStorage(storage,reopened,M.save(reopened.horses,first));
 assert.deepEqual(committed.usedSources,[source.id]);
});
