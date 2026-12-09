const test = require('node:test');
const assert = require('node:assert/strict');
const {inspect,resolve}=require('../site/running-style.js');

const colors={dark:[39,39,39],gray:[94,94,94],red:[213,35,34],white:[238,238,238]};

function sample(scale, paint){
 const w=192*scale,h=40*scale;
 return inspect([0,0,w,h],(x,y)=>paint((x+.5)/scale,(y+.5)/scale));
}

function arrows({positions=[104,123,142,161],active=[2],direction='left',rectangle=false}={}){
 return (x,y)=>{
  for(const [i,center] of positions.entries()){
   const dx=(x-center)/6,dy=(y-20)/7;
   if(Math.abs(dx)>1||Math.abs(dy)>1)continue;
   const slope=direction==='left'?(dx+1)/2:(1-dx)/2;
   if(rectangle||slope>=Math.abs(dy))return colors[active.includes(i)?'red':'gray'];
  }
  return colors.dark;
 };
}

test('arrow matching normalizes size and preserves red position, count and direction',()=>{
 for(const scale of [.5,1,2]){
  const found=sample(scale,arrows());
  assert.equal(found.arrow.redCount,1);
  assert.deepEqual(found.arrow.pattern,{count:4,position:3,direction:'left'});
  assert.ok(Math.abs(found.arrow.relativeX-142/192)<.02);
 }
 const right=sample(2,arrows({direction:'right',active:[0]}));
 assert.deepEqual(right.arrow.pattern,{count:4,position:1,direction:'right'});
});

test('arrow matching refuses a solid red patch, multiple red arrows and irregular patterns',()=>{
 for(const shape of [{rectangle:true},{active:[1,2]},{positions:[67,103,142,161]},{positions:[142],active:[0]}]){
  assert.equal(sample(1,arrows(shape)).arrow.pattern,null);
 }
 assert.equal(sample(1,arrows({active:[1,2]})).arrow.redCount,2);
});

test('a recognized arrow shape needs a separately verified, matching screen layout and position',()=>{
 const found=sample(1,arrows());
 const verified={arrows:[{layout:'owner',count:4,position:3,direction:'left',style:'差し'}],texts:[]};
 assert.deepEqual(resolve(found,'owner',''),{value:'',method:'unverified-arrow'});
 assert.deepEqual(resolve(found,'hall','',verified),{value:'',method:'unverified-arrow'});
 assert.deepEqual(resolve(found,'owner','',verified),{value:'差し',method:'arrow-image'});
 assert.deepEqual(resolve(found,'owner','差し',verified),{value:'差し',method:'arrow-image'});
 assert.deepEqual(resolve(found,'owner','先行',verified),
  {value:'',method:'conflict',alternatives:['差し','先行']});
});

function lettering(x,y){
 if(y<12||y>=27)return colors.dark;
 if((x>=98&&x<103)||(x>=114&&x<119)||(x>=140&&x<146)||(y>=17&&y<22&&x>=100&&x<=145))return colors.white;
 return colors.dark;
}

test('special style matching uses visual similarity, handles ambiguity and retains exact OCR',()=>{
 const source=sample(1,lettering), same=sample(2,lettering);
 assert.ok(source.text);
 const exact={layout:'owner',...source.text,style:'直線一気'};
 const config={arrows:[],texts:[exact]};
 assert.deepEqual(resolve(same,'owner','',config),{value:'直線一気',method:'text-image'});
 assert.deepEqual(resolve(same,'hall','',config),{value:'',method:'unknown'});
 const competing={arrows:[],texts:[exact,{...exact,style:'ディープまくり'}]};
 assert.deepEqual(resolve(same,'owner','',competing),{value:'',method:'unknown'});
 assert.deepEqual(resolve(same,'owner','直線一気'),{value:'直線一気',method:'ocr'});
 assert.equal(resolve(same,'owner','ディープまくり',config).method,'conflict');
 const badge=sample(1,(_,y)=>y>10&&y<23?colors.white:colors.dark);
 assert.equal(badge.text,null);
});
