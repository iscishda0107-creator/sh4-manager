const test=require('node:test');
const assert=require('node:assert/strict');
const {inspect,resolve,styles}=require('../site/running-style.js');
const {blank,fromOCR}=require('../site/model.js');

const colors={background:[39,39,39],gray:[94,94,94],darkGray:[23,23,23],red:[204,48,44],green:[45,145,65],blue:[45,89,169],white:[238,238,238]};
const triangleCases=[
 ['逃げ',['red','gray','gray','gray']],['先行',['gray','red','gray','gray']],
 ['差し',['gray','gray','red','gray']],['追込',['gray','gray','gray','red']],
 ['大逃げ',['green','gray','gray','gray']],['まくり',['gray','gray','green','gray']],
 ['自在',['green','green','green','green']],
];
const textCases=['優馬の逃げ','慧眼自在','暴走','スズカ大逃げ','ディープまくり','直線一気'];

function sample(scale,paint){
 return inspect([20,40,Math.round(192*scale),Math.round(40*scale)],
  (x,y)=>paint((x-20+.5)/scale,(y-40+.5)/scale));
}
function triangles(palette,{positions=[101,121,141,161],right=false,rectangle=false,muted=false,dark=false}={}){
 return (x,y)=>{
  for(const [i,center] of positions.entries()){
   const dx=(x-center)/6,dy=(y-20)/7;
   if(Math.abs(dx)>1||Math.abs(dy)>1||(!rectangle&&(right?(1-dx)/2:(1+dx)/2)<Math.abs(dy)))continue;
   const color=palette[i];
   if(color==='green'&&muted)return [69,112,80];
   if(color==='red'&&muted)return [135,79,72];
   return colors[color==='gray'&&dark?'darkGray':color];
  }
  return colors.background;
 };
}
const plain=sample(1,()=>colors.background);
const clipped=sample(1,(x,y)=>x>=185&&y>=15&&y<20?colors.white:colors.background);

test('four left-facing triangles resolve all seven official red and green patterns',()=>{
 assert.deepEqual(styles.basic,triangleCases.slice(0,4).map(([label])=>label));
 assert.equal(styles.special.length,9);
 assert.deepEqual(new Set(styles.special),new Set([...triangleCases.slice(4).map(([label])=>label),...textCases]));
 for(const [label,palette] of triangleCases){
  for(const scale of [.47,1,1.54,2]){
   for(const [muted,dark] of [[false,false],[true,true]]){
    const result=resolve(sample(scale,triangles(palette,{muted,dark})));
    assert.equal(result.value,label,`${label}, scale ${scale}, muted ${muted}`);
    assert.equal(result.confidence,'high');
    assert.equal(result.method,'triangle-image');
    assert.deepEqual(result.triangles.map(({position,color,direction})=>[position,color,direction]),
     palette.map((color,i)=>[i+1,color,'left']));
    assert.ok(result.triangles.every(t=>t.shapeScore>=.54&&t.relativeX>0&&t.relativeX<1));
   }
  }
 }
});

test('unsupported colors, orientation, geometry and clipped triangles require review',()=>{
 const palette=triangleCases[2][1];
 const cases=[
  [palette,{right:true}], [palette,{rectangle:true}],[palette,{positions:[58,95,142,161]}],
  [palette,{positions:[79,103,128]}],[palette,{positions:[1,21,41,61]}],
  [['red','red','gray','gray']], [['red','gray','green','gray']], [['gray','green','gray','gray']],
  [['green','green','green','gray']], [['gray','gray','gray','green']], [['blue','red','gray','gray']],
 ];
 for(const [colors,settings] of cases){
  const result=resolve(sample(1,triangles(colors,settings)),{text:'直線一気',score:.99});
  assert.equal(result.method,'triangle-review');
  assert.equal(result.value,'');
  assert.equal(result.confidence,'review');
 }
 assert.equal(resolve(sample(1,triangles(['gray','gray','gray','gray']))).value,'');
});

test('the six text-only styles are accepted as exact OCR matches',()=>{
 for(const name of textCases){
  const raw=`脚 質：${name}`;
  const result=resolve(plain,{text:raw,score:.99});
  assert.equal(result.value,name);
  assert.equal(result.method,'ocr-exact');
  assert.equal(result.ocrRaw,raw);
  assert.equal(result.ocrConfidence,.99);
 }
 for(const text of ['逃げ','先行','差し','追い込み','大逃げ','自在','まくり','捲り','脚質：暴層','直線一気ほか','脚質']){
  assert.equal(resolve(plain,{text,score:1}).value,'');
 }
 assert.equal(resolve(plain,{text:'暴走',score:.63}).method,'text-review');
 assert.equal(resolve(plain,{text:'暴走',lines:'暴走\n慧眼自在',score:1}).value,'');
});

test('unique prefixes need strong OCR and a visible or documented cutoff',()=>{
 for(const [ocr,name] of [['優馬','優馬の逃げ'],['慧眼','慧眼自在'],['スズカ','スズカ大逃げ'],['ディープ','ディープまくり'],['直線一','直線一気']]){
  assert.equal(resolve(plain,{text:ocr,score:.99}).value,'');
  const result=resolve(clipped,{text:ocr,score:.99});
  assert.equal(result.value,name);
  assert.equal(result.method,'ocr-prefix');
  assert.deepEqual(result.completion,{prefix:ocr,fullName:name,evidence:'right-edge',accepted:true});
 }
 const known=resolve(plain,{text:'脚 ディープま',score:.99});
 assert.equal(known.value,'ディープまくり');
 assert.equal(known.completion.evidence,'known-display-prefix');
 for(const score of [null,.83,.94])assert.equal(resolve(plain,{text:'ディープま',score}).value,'');
 for(const text of ['暴','ディープマ','直繊一','ススカ','優'])assert.equal(resolve(clipped,{text,score:.99}).value,'');
 const border=sample(1,(x,y)=>x>=188||y<2?colors.white:colors.background);
 assert.equal(resolve(border,{text:'直線一',score:.99}).value,'');
});

test('conflicting or missing running style never replaces a saved value',()=>{
 const detected=sample(1,triangles(triangleCases[2][1]));
 const conflict=resolve(detected,{text:'直線一気',score:1});
 assert.equal(conflict.method,'conflict');
 assert.equal(conflict.triangleCandidate,'差し');
 assert.equal(conflict.textCandidate,'直線一気');
 const horse={...blank(),脚質:'逃げ'};
 for(const result of [conflict,resolve(plain),resolve(clipped,{text:'暴',score:1})]){
  assert.equal(fromOCR({情報:{脚質:result.value}},horse).脚質,'逃げ');
 }
 assert.equal(fromOCR({情報:{脚質:resolve(detected).value}},horse).脚質,'差し');
});

test('solid isolated red marks do not block reliable text, while plausible or partial rows stay unresolved',()=>{
 const noise=sample(1,(x,y)=>x>=139&&x<149&&y>=17&&y<27?colors.red:colors.background);
 assert.equal(noise.arrow.isolatedNonTriangleColor,true);
 const recovered=resolve(noise,{text:'脚 ディープま',score:.99});
 assert.equal(recovered.value,'ディープまくり');
 assert.equal(recovered.method,'ocr-prefix');
 assert.equal(recovered.isolatedNonTriangleColor,true);
 assert.equal(resolve(noise,{text:'直線一気',score:.99}).value,'直線一気');
 assert.equal(resolve(noise,{text:'ディープま',score:.97}).value,'');
 assert.equal(resolve(noise,{text:'ディープま',score:1,lines:'ディープま\n先行'}).value,'');
 assert.equal(resolve(noise,{text:'ディープ',score:1}).value,'');
 const incomplete=sample(1,triangles(['red'],{positions:[143]}));
 assert.equal(resolve(incomplete,{text:'脚 ディープま',score:1}).value,'');
 const conflict=sample(1,triangles(['gray','gray','red','gray']));
 assert.equal(resolve(conflict,{text:'脚 ディープま',score:1}).method,'conflict');
});
