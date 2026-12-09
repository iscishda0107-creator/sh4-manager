(function(root){
'use strict';

const width=192, height=40, arrowSize=9, textWidth=64, textHeight=18;
// Entries belong here only after the pattern and the label agree on real captures.
const verified={arrows:[],texts:[]};

function masks(region,pixel){
 const [left,top,w,h]=region;
 const levels=new Uint8Array(width*height), neutral=new Uint8Array(levels.length);
 const red=new Uint8Array(levels.length), gray=new Uint8Array(levels.length), text=new Uint8Array(levels.length);
 const histogram=new Uint16Array(256);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const [r,g,b]=pixel(left+Math.floor((x+.5)*w/width),top+Math.floor((y+.5)*h/height));
  const i=y*width+x, level=Math.round(.299*r+.587*g+.114*b);
  levels[i]=level;
  neutral[i]=Math.max(r,g,b)-Math.min(r,g,b)<=28;
  histogram[level]++;
  red[i]=r>105&&r>g*1.5&&r>b*1.5&&r-g>45;
 }
 let index=0, pixels=0;
 while((pixels+=histogram[index])<levels.length/2)index++;
 for(let i=0;i<levels.length;i++)if(neutral[i]){
  gray[i]=levels[i]>=index+10&&levels[i]<=175;
  text[i]=levels[i]>=Math.max(130,index+52);
 }
 return {red,gray,text};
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
  if(area>=8)out.push({left,top,w:right-left+1,h:bottom-top+1,area});
 }
 return out;
}

function resample(mask,{left,top,w,h},outWidth,outHeight){
 const out=new Uint8Array(outWidth*outHeight);
 for(let y=0;y<outHeight;y++)for(let x=0;x<outWidth;x++){
  out[y*outWidth+x]=mask[(top+Math.floor((y+.5)*h/outHeight))*width+left+Math.floor((x+.5)*w/outWidth)];
 }
 return out;
}

function triangle(direction){
 return Uint8Array.from({length:arrowSize**2},(_,i)=>{
  const x=(i%arrowSize+.5)/arrowSize,y=(Math.floor(i/arrowSize)+.5)/arrowSize;
  return (direction==='left'?x:1-x)>=Math.abs(2*y-1);
 });
}
const triangles={left:triangle('left'),right:triangle('right')};

function overlap(a,b){
 let common=0, total=0;
 for(let i=0;i<a.length;i++){
  if(a[i]||b[i])total++;
  if(a[i]&&b[i])common++;
 }
 return total?common/total:0;
}

function arrowShape(mask,box){
 const {left,top,w,h,area}=box;
 if(left<1||top<1||left+w>=width||top+h>=height||
    w<4||w>29||h<5||h>29||w/h<.42||w/h>1.85||area/(w*h)<.26)return null;
 const shape=resample(mask,box,arrowSize,arrowSize);
 const l=overlap(shape,triangles.left), r=overlap(shape,triangles.right);
 const score=Math.max(l,r);
 if(score<.66||Math.abs(l-r)<.10)return null;
 return {...box,x:left+w/2,y:top+h/2,direction:l>r?'left':'right',score};
}

function arrowPattern(red,gray){
 const possibleRed=components(red).filter(box=>box.w>=3&&box.h>=3&&box.area>=10);
 if(possibleRed.length!==1)return {redCount:possibleRed.length,pattern:null};
 const box=possibleRed[0],anchor=arrowShape(red,box);
 const position={relativeX:(box.left+box.w/2)/width,relativeY:(box.top+box.h/2)/height,relativeWidth:box.w/width};
 if(!anchor)return {redCount:1,pattern:null,...position};
 const neighbors=components(gray).flatMap(box=>{
  const glyph=arrowShape(gray,box);
  return glyph&&glyph.direction===anchor.direction&&Math.abs(glyph.y-anchor.y)<=Math.max(2,anchor.h*.25)&&
   glyph.w/anchor.w>=.65&&glyph.w/anchor.w<=1.55&&glyph.h/anchor.h>=.65&&glyph.h/anchor.h<=1.55?[glyph]:[];
 });
 const row=[anchor,...neighbors].sort((a,b)=>a.x-b.x);
 const gaps=row.slice(1).map((glyph,i)=>glyph.x-row[i].x);
 const spacing=gaps.length?(row.at(-1).x-row[0].x)/gaps.length:0;
 const pattern=row.length>=3&&row.length<=6&&spacing>=anchor.w&&spacing<=anchor.w*3.4&&
  gaps.every(gap=>Math.abs(gap-spacing)<=Math.max(2,spacing*.2))
  ?{count:row.length,position:row.indexOf(anchor)+1,direction:anchor.direction}:null;
 return {redCount:1,pattern,...position,score:anchor.score};
}

function textShape(mask){
 let left=width,top=height,right=0,bottom=0,area=0;
 for(let i=0;i<mask.length;i++)if(mask[i]){
  const x=i%width,y=Math.floor(i/width);
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  area++;
 }
 const w=right-left+1,h=bottom-top+1;
 if(left<1||top<1||right>=width-1||bottom>=height-1||w<14||h<5||area<24)return null;
 return {aspect:w/h,mask:resample(mask,{left,top,w,h},textWidth,textHeight)};
}

function inspect(region,pixel){
 const m=masks(region,pixel);
 return {arrow:arrowPattern(m.red,m.gray),text:textShape(m.text)};
}

function matchText(shape,templates){
 if(!shape)return '';
 const byStyle=new Map();
 for(const template of templates){
  if(Math.abs(shape.aspect/template.aspect-1)>.19||template.mask.length!==shape.mask.length)continue;
  const score=overlap(shape.mask,template.mask);
  byStyle.set(template.style,Math.max(score,byStyle.get(template.style)??0));
 }
 const [best,other]=[...byStyle].sort((a,b)=>b[1]-a[1]);
 return best?.[1]>=.86&&best[1]-(other?.[1]??0)>=.08?best[0]:'';
}

function resolve(inspection,layout,ocr,templates=verified){
 const {pattern}=inspection.arrow;
 const arrows=pattern?templates.arrows.filter(entry=>
  entry.layout===layout&&entry.count===pattern.count&&entry.position===pattern.position&&entry.direction===pattern.direction
 ).map(entry=>entry.style):[];
 const text=matchText(inspection.text,templates.texts.filter(entry=>entry.layout===layout));
 const labels=new Set([...arrows,text,ocr].filter(Boolean));
 if(labels.size>1)return {value:'',method:'conflict',alternatives:[...labels]};
 const value=[...labels][0]??'';
 const method=text?'text-image':arrows.length?'arrow-image':ocr?'ocr':pattern?'unverified-arrow':'unknown';
 return {value,method};
}

const api={inspect,resolve};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SH4RunningStyle=api;
})(typeof globalThis!=='undefined'?globalThis:this);
