(function(root){
'use strict';

const width=192, height=40, triangleSize=9;
const redStyles=['逃げ','先行','差し','追込'];
const greenStyles=new Map([['1234','自在'],['1','大逃げ'],['3','まくり']]);
const textStyles=['優馬の逃げ','慧眼自在','暴走','スズカ大逃げ','ディープまくり','直線一気'];
const styles=Object.freeze({basic:Object.freeze(redStyles),special:Object.freeze([...greenStyles.values(),...textStyles])});
// This prefix is also an observed display form in both screen families.
const displayedPrefixes=new Set(['ディープま']);

function masks(region,pixel){
 const [left,top,w,h]=region;
 const levels=new Uint8Array(width*height), neutral=new Uint8Array(levels.length);
 const red=new Uint8Array(levels.length), green=new Uint8Array(levels.length);
 const histogram=new Uint16Array(256);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const [r,g,b]=pixel(left+Math.floor((x+.5)*w/width),top+Math.floor((y+.5)*h/height));
  const i=y*width+x, level=Math.round(.299*r+.587*g+.114*b);
  levels[i]=level;
  neutral[i]=Math.max(r,g,b)-Math.min(r,g,b)<=28;
  histogram[level]++;
  red[i]=r>=78&&r-g>=27&&r-b>=22&&r>=g*1.23&&r>=b*1.18;
  green[i]=g>=65&&g-r>=17&&g-b>=13&&g>=r*1.15&&g>=b*1.11;
 }
 let median=0,pixels=0;
 while((pixels+=histogram[median])<levels.length/2)median++;
 // A glyph cut by the right edge has several adjacent bright pixels in the text band.
 // A long rule at the boundary is not evidence of clipping.
 let edgeRows=0, adjacentRows=0;
 for(let y=5;y<height-5;y++){
  const i=y*width+width-1;
  const bright=j=>neutral[j]&&levels[j]>=Math.max(130,median+52);
  if(bright(i)||bright(i-1))edgeRows++;
  if(bright(i)&&bright(i-1)&&[2,3,4,5].some(dx=>bright(i-dx)))adjacentRows++;
 }
 return {red,green,levels,neutral,median,clippedRight:edgeRows<=18&&adjacentRows>=3};
}

function foreground({levels,neutral,median},lighter,darker){
 const light=new Uint8Array(levels.length),dark=new Uint8Array(levels.length);
 for(let i=0;i<levels.length;i++){
  light[i]=levels[i]>=median+lighter;
  dark[i]=neutral[i]&&levels[i]>=7&&levels[i]<=median-darker;
 }
 return [light,dark];
}

function components(mask){
 const seen=new Uint8Array(mask.length), out=[];
 for(let i=0;i<mask.length;i++){
  if(seen[i]||!mask[i])continue;
  const pending=[i];
  seen[i]=1;
  let left=width,right=0,top=height,bottom=0,area=0;
  while(pending.length){
   const j=pending.pop(),x=j%width,y=Math.floor(j/width);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   area++;
   for(let yy=Math.max(0,y-1);yy<=Math.min(height-1,y+1);yy++){
    for(let xx=Math.max(0,x-1);xx<=Math.min(width-1,x+1);xx++){
     const k=yy*width+xx;
     if(mask[k]&&!seen[k]){seen[k]=1;pending.push(k);}
    }
   }
  }
  if(area>=10&&right-left>=2&&bottom-top>=2)out.push({left,top,w:right-left+1,h:bottom-top+1,area});
 }
 return out;
}

function triangle(leftFacing){
 return Uint8Array.from({length:triangleSize**2},(_,i)=>{
  const x=(i%triangleSize+.5)/triangleSize,y=(Math.floor(i/triangleSize)+.5)/triangleSize;
  return (leftFacing?x:1-x)>=Math.abs(2*y-1);
 });
}
const leftTriangle=triangle(true), rightTriangle=triangle(false);

function overlap(a,b){
 let common=0,total=0;
 for(let i=0;i<a.length;i++){
  if(a[i]||b[i])total++;
  if(a[i]&&b[i])common++;
 }
 return common/total;
}

function detectShape(mask,{left,top,w,h,area}){
 if(left<1||top<1||left+w>=width||top+h>=height||
    w<4||w>31||h<5||h>30||w/h<.37||w/h>1.95||area/(w*h)<.26)return null;
 const shape=Uint8Array.from({length:triangleSize**2},(_,i)=>{
  const x=left+Math.floor((i%triangleSize+.5)*w/triangleSize);
  const y=top+Math.floor((Math.floor(i/triangleSize)+.5)*h/triangleSize);
  return mask[y*width+x];
 });
 const l=overlap(shape,leftTriangle),r=overlap(shape,rightTriangle);
 const score=Math.max(l,r);
 if(score<.54||Math.abs(l-r)<.15)return null;
 return {x:left+w/2,y:top+h/2,w,h,direction:l>r?'left':'right',score};
}

function describe(glyph,position){
 return {position,color:glyph.color,direction:glyph.direction??null,
  relativeX:+(glyph.x/width).toFixed(3),relativeY:+(glyph.y/height).toFixed(3),
  shapeScore:glyph.score===undefined?null:+glyph.score.toFixed(3)};
}

// Shape follows luminance, since JPEG reduces color resolution more than luminance resolution.
function glyphColor({left,top,w,h,area},shapeMask,{red,green,neutral}){
 let reds=0,greens=0,grays=0;
 for(let y=top;y<top+h;y++)for(let x=left;x<left+w;x++){
  const i=y*width+x;
  if(shapeMask[i]){reds+=red[i];greens+=green[i];grays+=neutral[i];}
 }
 if(reds/area>=.22&&greens/area<.10)return 'red';
 if(greens/area>=.22&&reds/area<.10)return 'green';
 return Math.max(reds,greens)/area<.14&&grays/area>=.62?'gray':'unknown';
}

function detectRow(masks,signals,lighter,darker){
 const foregrounds=foreground(masks,lighter,darker).map(mask=>({mask,boxes:components(mask)}));
 const glyphs=foregrounds.flatMap(({mask,boxes})=>boxes.flatMap(box=>{
  const shape=detectShape(mask,box);
  return shape?[{...shape,color:glyphColor(box,mask,masks)}]:[];
 }));
 const colored=glyphs.filter(glyph=>glyph.color==='red'||glyph.color==='green');
 const invalid=reason=>({triangles:signals.map(glyph=>describe(glyph,null)),candidate:'',reason,
  isolatedNonTriangleColor:reason==='shape'&&!colored.length&&isolatedColor(masks,signals,foregrounds)});
 if(!colored.length||colored.some(glyph=>glyph.direction!=='left'))return invalid('shape');
 if(signals.some(signal=>!colored.some(glyph=>glyph.color===signal.color&&
  Math.abs(glyph.x-signal.x)<=glyph.w*.6&&Math.abs(glyph.y-signal.y)<=glyph.h*.6)))return invalid('shape');
 const anchor=colored[0];
 const row=glyphs.filter(glyph=>Math.abs(glyph.y-anchor.y)<=Math.max(2,anchor.h*.25)&&
  glyph.w/anchor.w>=.60&&glyph.w/anchor.w<=1.65&&glyph.h/anchor.h>=.60&&glyph.h/anchor.h<=1.65
 ).sort((a,b)=>a.x-b.x);
 if(row.length!==4||colored.some(glyph=>!row.includes(glyph)))return invalid('row-count');
 if(row.some(glyph=>glyph.direction!=='left'||glyph.color==='unknown'))return invalid('shape-or-color');
 if(row.reduce((sum,glyph)=>sum+glyph.score,0)/row.length<.65)return invalid('row-shape');
 const gaps=row.slice(1).map((glyph,i)=>glyph.x-row[i].x);
 const spacing=(row[3].x-row[0].x)/3;
 if(spacing<anchor.w*.90||spacing>anchor.w*3.4||gaps.some(gap=>Math.abs(gap-spacing)>Math.max(2,spacing*.20))){
  return invalid('spacing');
 }
 const triangles=row.map((glyph,i)=>describe(glyph,i+1));
 const red=triangles.filter(glyph=>glyph.color==='red').map(glyph=>glyph.position);
 const green=triangles.filter(glyph=>glyph.color==='green').map(glyph=>glyph.position).join('');
 const candidate=red.length===1&&!green?redStyles[red[0]-1]:!red.length?greenStyles.get(green):'';
 return {triangles,candidate:candidate??'',reason:candidate?'matched':'color-pattern'};
}

function isolatedColor(masks,signals,foregrounds){
 if(signals.length!==1||signals[0].color!=='red')return false;
 const {box,x,y}=signals[0],{left,top,w,h,area}=box;
 // A small, solid patch inside the crop can be red without being an arrow.
 // Edge fragments and skewed, hollow or plausible triangle shapes stay unresolved.
 if(left<3||top<3||left+w>width-3||top+h>height-3||w>22||h>20||area/(w*h)<.78||detectShape(masks.red,box))return false;
 return foregrounds.every(({boxes})=>boxes.filter(other=>{
  const ox=other.left+other.w/2,oy=other.top+other.h/2;
  return Math.abs(oy-y)<=3&&Math.abs(ox-x)<=w*10&&other.w/w>=.65&&other.w/w<=1.55&&other.h/h>=.65&&other.h/h<=1.55;
 }).length<3);
}

function detectArrow(masks){
 const signals=['red','green'].flatMap(color=>components(masks[color]).map(box=>({
  x:box.left+box.w/2,y:box.top+box.h/2,color,box,
 }))).sort((a,b)=>a.x-b.x);
 if(!signals.length)return {triangles:[],candidate:'',reason:'no-color'};
 const primary=detectRow(masks,signals,12,9);
 if(!['shape','row-count','row-shape'].includes(primary.reason))return primary;
 const alternatives=[detectRow(masks,signals,9,6),detectRow(masks,signals,21,12)];
 const [first,second]=alternatives.filter(row=>row.candidate);
 if(!first||alternatives.some(row=>row.reason==='color-pattern')||second&&second.candidate!==first.candidate){
  return {...primary,isolatedNonTriangleColor:primary.isolatedNonTriangleColor&&alternatives.every(row=>row.isolatedNonTriangleColor)};
 }
 return {...first,reason:'contrast-match'};
}

function inspect(region,pixel){
 const found=masks(region,pixel);
 return {arrow:detectArrow(found),clippedRight:found.clippedRight};
}

function readText(ocrRaw,ocrConfidence,clippedRight){
 const text=ocrRaw.normalize('NFKC').replace(/\s+/g,'').replace(/^脚(?:質)?[:：]?/,'');
 if(textStyles.includes(text)){
  return {candidate:text,value:ocrConfidence==null||ocrConfidence>=.78?text:'',completion:null};
 }
 const matching=text.length>=2?textStyles.filter(style=>style.startsWith(text)):[];
 const candidate=matching.length===1?matching[0]:'';
 const evidence=clippedRight?'right-edge':displayedPrefixes.has(text)?'known-display-prefix':null;
 const value=candidate&&evidence&&ocrConfidence>=.95?candidate:'';
 return {candidate,value,completion:candidate?{prefix:text,fullName:candidate,evidence,accepted:Boolean(value)}:null};
}

function resolve(inspection,{text='',score=null,lines}={}){
 const {arrow,clippedRight}=inspection;
 const ocrConfidence=Number.isFinite(score)&&score>=0&&score<=1?score:null;
 const ocrRaw=text??'';
 const separateLines=(lines||ocrRaw).trim().split(/\r?\n/).length>1;
 const reading=readText(ocrRaw,ocrConfidence,clippedRight);
 const diagnostics={triangles:arrow.triangles,triangleReason:arrow.reason,triangleCandidate:arrow.candidate,
  isolatedNonTriangleColor:arrow.isolatedNonTriangleColor===true,
  ocrRaw,ocrConfidence,clippedRight,completion:reading.completion,textCandidate:reading.candidate};
 const outcome=(value,method,confidence)=>({value,method,confidence,...diagnostics});
 if(arrow.candidate){
  if(reading.candidate)return outcome('','conflict','review');
  return outcome(arrow.candidate,'triangle-image',arrow.reason==='matched'?'high':'medium');
 }
 if(arrow.reason!=='no-color'){
  const supportedText=reading.value&&(reading.completion===null||reading.completion.evidence==='known-display-prefix');
  if(!separateLines&&arrow.isolatedNonTriangleColor&&ocrConfidence>=.98&&supportedText){
   return outcome(reading.value,reading.completion?'ocr-prefix':'ocr-exact','medium');
  }
  return outcome('','triangle-review','review');
 }
 if(separateLines)return outcome('','text-review','review');
 if(reading.value)return outcome(reading.value,reading.completion?'ocr-prefix':'ocr-exact',
  reading.completion||ocrConfidence===null||ocrConfidence<.95?'medium':'high');
 return outcome('',reading.candidate||ocrRaw?'text-review':'unknown','review');
}

function createPicker(input){
 const doc=input.ownerDocument;
 const label=doc.createElement('label'),select=doc.createElement('select');
 label.textContent='一覧から選ぶ';
 label.className='field running-style-choice';
 input.classList.add('running-style-input');
 select.setAttribute('aria-label','脚質を一覧から選ぶ');
 const empty=doc.createElement('option');
 empty.textContent='脚質を選択';
 empty.value='';
 empty.disabled=true;
 select.append(empty);
 for(const [name,options] of [['基本脚質',styles.basic],['特殊脚質',styles.special]]){
  const group=doc.createElement('optgroup');
  group.label=name;
  for(const style of options){
   const option=doc.createElement('option');
   option.textContent=style;
   group.append(option);
  }
  select.append(group);
 }
 const sync=()=>{
  select.value=styles.basic.includes(input.value)||styles.special.includes(input.value)?input.value:'';
 };
 input.addEventListener('input',sync);
 select.onchange=()=>{
  input.value=select.value;
  input.dispatchEvent(new Event('input',{bubbles:true}));
 };
 sync();
 label.append(select);
 return label;
}

const api={inspect,resolve,styles,createPicker};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SH4RunningStyle=api;
})(typeof globalThis!=='undefined'?globalThis:this);
