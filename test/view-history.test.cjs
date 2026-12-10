const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../site/view-history.js'),'utf8');

function browser(){
 const entries=[null,null];
 const listeners=new Map();
 let position=1, nextId=0;
 const history={
  get state(){return entries[position];},
  replaceState(state){entries[position]=structuredClone(state);},
  pushState(state){entries.splice(++position,Infinity,structuredClone(state));},
  go(delta){
   const target=position+delta;
   if(target===position||target<0||target>=entries.length)return;
   position=target;
   listeners.get('popstate')?.({state:history.state});
  },
 };
 const context=vm.createContext({history,crypto:{randomUUID:()=>String(++nextId)},
  addEventListener:(name,listener)=>listeners.set(name,listener)});
 vm.runInContext(source,context);
 return {history,entries,events:listeners,create:context.SH4ViewHistory.create};
}

test('the initial page and redraws reuse entries, with view state restored in either direction',()=>{
 const {history,entries,create}=browser();
 let shown={route:{kind:'top'},view:null};
 const navigation=create({
  capture:()=>shown.view,
  canLeave:()=>true,
  render(route=shown.route,view){
   shown={route,view};
   navigation.visit(route);
  },
 });
 navigation.start();
 assert.equal(entries.length,2);
 const firstId=history.state.sh4View.id;
 navigation.visit({kind:'top'});
 assert.equal(history.state.sh4View.id,firstId);
 navigation.visit({kind:'list',tab:'active'});
 shown={route:{kind:'list',tab:'active'},view:{query:'検証馬',top:188}};
 navigation.visit({kind:'detail',id:'horse'});
 shown={route:{kind:'detail',id:'horse'},view:{selectedTab:2}};
 assert.equal(entries.length,4);
 history.go(-1);
 assert.equal(shown.route.kind,'list');
 assert.deepEqual(shown.view,{query:'検証馬',top:188});
 history.go(1);
 assert.equal(shown.route.kind,'detail');
 assert.deepEqual(shown.view,{selectedTab:2});
 history.go(-2);
 assert.equal(shown.route.kind,'top');
 assert.equal(history.state.sh4View.index,0);
 assert.equal(entries.length,4);
});

test('a rejected traversal returns to the current entry without rendering or duplicating it',()=>{
 const {history,entries,create}=browser();
 let renders=0, dirty=false;
 const navigation=create({capture:()=>null,canLeave:()=>!dirty,render(route){
  renders++;
  navigation.visit(route??{kind:'list',tab:'active'});
 }});
 navigation.start();
 navigation.visit({kind:'edit',id:'horse'});
 const edit=history.state.sh4View.id;
 dirty=true;
 history.go(-1);
 assert.equal(history.state.sh4View.id,edit);
 assert.equal(entries.length,3);
 assert.equal(renders,1);
 dirty=false;
 history.go(-1);
 assert.equal(history.state.sh4View.route.kind,'list');
 assert.equal(renders,2);
});

test('a different route during restore replaces the stale entry without growing history',()=>{
 const {history,entries,create}=browser();
 const navigation=create({capture:()=>null,canLeave:()=>true,render(route){
  navigation.visit(!route||route.kind==='review'?{kind:'list',tab:'active'}:route);
 }});
 navigation.start();
 navigation.visit({kind:'review',id:'replaced-candidate'});
 navigation.visit({kind:'detail',id:'horse'});
 history.go(-1);
 assert.equal(history.state.sh4View.route.kind,'list');
 assert.equal(history.state.sh4View.index,1);
 assert.equal(entries.length,4);
});
