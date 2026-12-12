(function(root){
 'use strict';

 const {lowerBound,cardWidth,cardHeight}=root.SH4PedigreeLayout;
 const halfCard=cardWidth/2;
 const male='#224d76', female='#5e3d61', unknown='#394757';
 const gold='#edcd80', sharedMark='#90decf';
 const detailedScale=.34;
 const normalMinimum=.1;
 const maximum=2;
 const percent=new Intl.NumberFormat('ja-JP',{style:'percent'});
 const smallPercent=new Intl.NumberFormat('ja-JP',{style:'percent',maximumFractionDigits:2});

 function element(tag,className,text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text)node.textContent=text;
  return node;
 }
 function button(text,handler,label){
  const node=element('button',null,text);
  node.type='button';
  if(label)node.setAttribute('aria-label',label);
  node.onclick=handler;
  return node;
 }
 function tone(horse){
  return horse.性別==='牡'?'male':horse.性別==='牝'?'female':'unknown';
 }
 function describe(horse){
  return [horse.性別,horse.世代数&&horse.世代数+'代'].filter(Boolean).join(' ・ ');
 }
 function midpoint(a,b){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};}
 function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
 function scaleLabel(scale){
  return (scale<.1?smallPercent:percent).format(scale);
 }
 function open({makeLayout,camera:previous,onClose,onHorse}){
  let depth=2, selectedId=null;
  const folds=new Map();
  let layout=makeLayout({depth,folds});
  const viewer=element('section','pedigree-viewer');
  viewer.setAttribute('role','dialog');
  viewer.setAttribute('aria-modal','true');
  viewer.setAttribute('aria-label',layout.target.horse.馬名+'の血統図');
  const surface=element('div','pedigree-surface');
  surface.tabIndex=0;
  surface.setAttribute('aria-label','血統図。馬を選択して再度押すと祖先を切り替えます。矢印キーで移動できます');
  const canvas=element('canvas');
  canvas.setAttribute('aria-hidden','true');
  const layer=element('div','pedigree-layer');
  surface.append(canvas,layer);

  const top=element('div','pedigree-controls');
  const closeButton=button('×',()=>finish(onClose),'血統図を閉じる');
  closeButton.className='pedigree-close';
  const tools=element('div','pedigree-tools');
  tools.setAttribute('role','group');
  tools.setAttribute('aria-label','血統図の表示操作');
  const zoom=element('output');
  zoom.setAttribute('aria-label','現在の拡大率');
  const minus=button('−',()=>zoomAt(center,camera.scale/1.22),'縮小');
  const plus=button('＋',()=>zoomAt(center,camera.scale*1.22),'拡大');
  tools.append(minus,zoom,plus,button('全体表示',fit),button('対象馬',centerTarget));
  const cameraTools=element('div','pedigree-camera-controls');
  cameraTools.append(closeButton,tools);
  const ancestryTools=element('div','pedigree-ancestry-tools');
  ancestryTools.setAttribute('role','group');
  ancestryTools.setAttribute('aria-label','祖先の表示と馬の詳細');
  const details=button('詳細画面へ',()=>{if(selectedId)finish(state=>onHorse(selectedId,state));});
  details.disabled=true;
  ancestryTools.append(button('全展開',()=>setDepth(Infinity)),button('2代前まで',()=>setDepth(2)),details);
  top.append(cameraTools,ancestryTools);

  const foot=element('div','pedigree-footer');
  const legend=element('ul','pedigree-legend');
  let sharedLegend;
  for(const [key,label] of [['male','牡馬'],['female','牝馬'],['unknown','性別不明'],['target','対象馬'],['shared','共有配合元']]){
   const mark=element('span','pedigree-swatch '+key);
   mark.setAttribute('aria-hidden','true');
   const item=element('li');
   item.append(mark,element('span',null,label));
   legend.append(item);
   if(key==='shared')sharedLegend=item;
  }
  const sharedNote=element('p',null,'明るい線は対象馬に関わる配合');
  function updateLegend(){
   sharedLegend.hidden=sharedNote.hidden=!layout.shared;
  }
  foot.append(legend,sharedNote,element('p',null,'馬を選択して再タップで祖先を切替 ／ ピンチで拡大・縮小'));
  updateLegend();
  viewer.append(surface,top,foot);

  const scrollY=window.scrollY;
  document.documentElement.classList.add('pedigree-open');
  document.body.append(viewer);
  const context=canvas.getContext('2d');
  const cards=new Map(), pointers=new Map();
  const camera=previous?{...previous}:{x:0,y:0,scale:1,minimum:normalMinimum};
  let width=0,height=0,density=1,center={x:0,y:0},usableHeight=0,frame=0,press=null,dragged=false,tapCandidate;
  let focusCardId;
  const observer=new ResizeObserver(resize);
  observer.observe(viewer);
  observer.observe(top);
  observer.observe(foot);
  viewer.addEventListener('keydown',event=>{
   if(event.key==='Escape'){event.preventDefault();finish(onClose);}
  });
  resize();
  if(previous){
   if(Number.isFinite(previous.targetY))camera.y+=targetY()-previous.targetY;
   camera.minimum=Math.min(normalMinimum,fitScale()*.6);
   if(camera.scale<camera.minimum){
    fit();
    centerTarget();
   }else ensureVisible();
  }else if(fitScale()>=.40)fit();
  else {camera.scale=.72;centerTarget();}
  closeButton.focus({preventScroll:true});

  function finish(callback){
   if(!viewer.isConnected)return;
   observer.disconnect();
   cancelAnimationFrame(frame);
   viewer.remove();
   document.documentElement.classList.remove('pedigree-open');
   window.scrollTo(0,scrollY);
   callback(getCamera());
  }
  function targetY(){return layout.target.y+cardHeight/2;}
  function getCamera(){return {...camera,targetY:targetY()};}
  function resize(){
   const area=viewer.getBoundingClientRect();
   width=area.width;
   height=area.height;
   density=Math.min(window.devicePixelRatio||1,2);
   const canvasWidth=Math.round(width*density), canvasHeight=Math.round(height*density);
   if(canvas.width!==canvasWidth||canvas.height!==canvasHeight){
    canvas.width=canvasWidth;
    canvas.height=canvasHeight;
   }
   const topY=top.getBoundingClientRect().bottom-area.top;
   const bottomY=foot.getBoundingClientRect().top-area.top;
   usableHeight=Math.max(1,bottomY-topY);
   center={x:width/2,y:topY+usableHeight/2};
   requestRender();
  }
  function fitScale(){
   const box=layout.bounds;
   return Math.min(1,Math.max(1,width-20)/(box.right-box.left),
    Math.max(1,usableHeight-18)/(box.bottom-box.top));
  }
  function fit(){
   const box=layout.bounds;
   camera.scale=fitScale();
   camera.minimum=Math.min(normalMinimum,camera.scale*.6);
   camera.x=(box.left+box.right)/2;
   camera.y=(box.top+box.bottom)/2;
   requestRender();
  }
  function centerTarget(){
   camera.x=layout.target.x;
   camera.y=targetY();
   requestRender();
  }
  function ensureVisible(){
   const halfWidth=width/(2*camera.scale), halfHeight=usableHeight/(2*camera.scale);
   const left=camera.x-halfWidth,right=camera.x+halfWidth;
   const top=camera.y-halfHeight,bottom=camera.y+halfHeight;
   const rows=layout.rows;
   for(let i=lowerBound(rows,top-cardHeight,'y');i<rows.length&&rows[i].y<bottom;i++){
    const nodes=rows[i].nodes, node=nodes[lowerBound(nodes,left-halfCard,'x')];
    if(node&&node.x-halfCard<right)return;
   }
   centerTarget();
  }
  function redrawLayout(id){
   const before=layout.nodes.get(id)??layout.target;
   const oldCenter=center;
   focusCardId=document.activeElement?.dataset.horseId;
   layout=makeLayout({depth,folds});
   if(!layout.nodes.has(selectedId))selectedId=null;
   const after=layout.nodes.get(before.horse.id)??layout.target;
   details.disabled=!selectedId;
   updateLegend();
   if(focusCardId)surface.focus({preventScroll:true});
   layer.replaceChildren();
   cards.clear();
   resize();
   camera.x+=after.x-before.x+(center.x-oldCenter.x)/camera.scale;
   camera.y+=after.y-before.y+(center.y-oldCenter.y)/camera.scale;
   ensureVisible();
  }
  function setDepth(value){
   depth=value;
   folds.clear();
   redrawLayout(selectedId);
  }
  function selectHorse(id){
   const node=layout.nodes.get(id);
   if(!node)return;
   if(selectedId===id){
    if(!node.canToggle)return;
    folds.set(id,!node.hiddenSources);
    redrawLayout(id);
   }else{
    selectedId=id;
    details.disabled=false;
    requestRender();
   }
  }
  function zoomAt(point,value,destination=point){
   const before=camera.scale;
   const next=Math.max(camera.minimum,Math.min(maximum,value));
   camera.x+=(point.x-center.x)/before-(destination.x-center.x)/next;
   camera.y+=(point.y-center.y)/before-(destination.y-center.y)/next;
   camera.scale=next;
   requestRender();
  }
  function pan(dx,dy){
   camera.x-=dx/camera.scale;
   camera.y-=dy/camera.scale;
   requestRender();
  }
  function requestRender(){
   if(!frame)frame=requestAnimationFrame(render);
  }
  function card(node){
   const horse=node.horse;
   const target=node===layout.target;
   const entry=button('',event=>{if(event.detail===0)selectHorse(horse.id);});
   entry.className='pedigree-node '+tone(horse)+(target?' target':'');
   entry.dataset.horseId=horse.id;
   entry.style.left=(node.x-halfCard)+'px';
   entry.style.top=node.y+'px';
   const meta=describe(horse);
   const label=[horse.馬名,meta,horse.強さコメント,target&&'対象馬',node.sharedSource&&'共有配合元',node.hiddenSources&&'祖先を折りたたみ中'].filter(Boolean);
   entry.setAttribute('aria-label',label.join('、'));
   entry.title=label.join('／');
   entry.append(element('strong',null,horse.馬名));
   if(meta)entry.append(element('span',null,meta));
   if(horse.強さコメント)entry.append(element('span','pedigree-strength',horse.強さコメント));
   if(target)entry.append(element('span','pedigree-target-label','対象馬'));
   if(node.hiddenSources){
    const collapsed=element('span','pedigree-fold-marker','+');
    collapsed.setAttribute('aria-hidden','true');
    entry.append(collapsed);
   }
   if(node.sharedSource){
    const mark=element('span','pedigree-shared-marker');
    mark.setAttribute('aria-hidden','true');
    entry.append(mark);
   }
   return entry;
  }
  function stroke(vertical,at,from,to){
   context.beginPath();
   if(vertical){context.moveTo(at,from);context.lineTo(at,to);}
   else{context.moveTo(from,at);context.lineTo(to,at);}
   context.stroke();
  }
  function lineStyle(line,scale){
   const compact=scale<.24;
   const color=line.highlight?'#d5eaff':compact?'#90a6bc':line.color;
   const width=line.highlight?Math.max(2.1,.94/scale):Math.max(1.8,.60/scale);
   return {color,width};
  }
  function drawLines(items,vertical,first,last,from,to){
   const scale=camera.scale;
   for(let i=lowerBound(items,first,'at');i<items.length&&items[i].at<=last;i++){
    const line=items[i];
    if(line.to<from||line.from>to)continue;
    const begin=Math.max(line.from,from), end=Math.min(line.to,to);
    const {color,width}=lineStyle(line,scale);
    // The horizontal stroke bridges the vertical one at a crossing. Explicit
    // junctions are drawn immediately afterwards to reconnect only real branches.
    if(!vertical&&(layout.shared||scale>=.24)){
     context.strokeStyle='#101722';
     context.lineWidth=width+Math.min(7,1.15/scale);
     stroke(false,line.at,begin,end);
    }
    context.strokeStyle=color;
    context.lineWidth=width;
    stroke(vertical,line.at,begin,end);
   }
  }
  function drawMarkers(markers,color,radius,left,right,top,bottom){
   context.fillStyle=color;
   for(let i=lowerBound(markers,top,'y');i<markers.length&&markers[i].y<=bottom;i++){
    const {x,y}=markers[i];
    if(x<left||x>right)continue;
    context.beginPath();
    context.arc(x,y,radius,0,2*Math.PI);
    context.fill();
   }
  }
 function drawOverviewCard(node,scale){
  const kind=tone(node.horse), x=node.x-halfCard;
  context.fillStyle=kind==='male'?male:kind==='female'?female:unknown;
  context.beginPath();
  if(context.roundRect)context.roundRect(x,node.y,cardWidth,cardHeight,8);
  else context.rect(x,node.y,cardWidth,cardHeight);
  context.fill();
  if(node===layout.target){
   context.strokeStyle=gold;
   context.lineWidth=Math.max(3,2/scale);
   context.stroke();
  }
  if(node.horse.id===selectedId){
   const offset=2/scale;
   context.beginPath();
   if(context.roundRect)context.roundRect(x-offset,node.y-offset,cardWidth+offset*2,cardHeight+offset*2,8+offset);
   else context.rect(x-offset,node.y-offset,cardWidth+offset*2,cardHeight+offset*2);
   context.strokeStyle='#80d9ff';
   context.lineWidth=1.4/scale;
   context.stroke();
  }
  if(node.hiddenSources&&cardWidth*scale>=14){
   const size=7/scale, left=x+cardWidth-size/2, top=node.y+cardHeight-size/2;
   context.fillStyle='#132a40';
   context.fillRect(left,top,size,size);
   context.fillStyle='#b9eaff';
   context.fillRect(left+size*.42,top+size*.18,size*.16,size*.64);
   context.fillRect(left+size*.18,top+size*.42,size*.64,size*.16);
  }
  if(node.sharedSource&&cardWidth*scale>=14){
   context.beginPath();
   context.arc(x+cardWidth-4/scale,node.y+1/scale,1.7/scale,0,2*Math.PI);
   context.fillStyle='#101722';
   context.fill();
   context.lineWidth=1/scale;
   context.strokeStyle=sharedMark;
   context.stroke();
  }
  if(cardWidth*scale<23||cardHeight*scale<12)return;
  context.font=`700 ${8/scale}px system-ui,sans-serif`;
  const prefix=node.horse.馬名.slice(0,32);
  const glyphs=[...prefix];
  let name=prefix===node.horse.馬名?prefix:prefix+'…';
  while(glyphs.length&&context.measureText(name).width>cardWidth-5){
   glyphs.pop();
   name=glyphs.join('')+'…';
  }
  context.fillStyle='#f4f8ff';
  context.textAlign='center';
  context.fillText(name,node.x,node.y+cardHeight/2+3/scale);
  context.textAlign='start';
 }
  function render(){
   frame=0;
   const {scale,x,y}=camera;
   const offsetX=center.x-x*scale, offsetY=center.y-y*scale;
   const left=-offsetX/scale,right=(width-offsetX)/scale,top=-offsetY/scale,bottom=(height-offsetY)/scale;
   zoom.textContent=scaleLabel(scale);
   minus.disabled=scale<=camera.minimum;
   plus.disabled=scale>=maximum;
   const detailed=scale>=detailedScale;
   const visible=new Set();
   layer.style.transform=`translate(${offsetX}px,${offsetY}px) scale(${scale})`;
   if(context){
    context.resetTransform();
    context.clearRect(0,0,canvas.width,canvas.height);
    context.setTransform(density*scale,0,0,density*scale,density*offsetX,density*offsetY);
    context.lineCap='round';
    drawLines(layout.vertical,true,left-8,right+8,top-8,bottom+8);
    drawLines(layout.horizontal,false,top-8,bottom+8,left-8,right+8);
    if(layout.shared||scale>=.24){
     const repair=Math.min(14,1.35/scale+1);
     for(let i=lowerBound(layout.joints,top-repair,'y');i<layout.joints.length&&layout.joints[i].y<=bottom+repair;i++){
      const joint=layout.joints[i];
      if(joint.x<left||joint.x>right)continue;
      const {color,width}=lineStyle(joint,scale);
      context.strokeStyle=color;
      context.lineWidth=width;
      stroke(true,joint.x,joint.y,joint.y+repair*joint.direction);
     }
    }
    if(detailed)drawMarkers(layout.dots,'#bed1e4',3.1,left,right,top,bottom);
    if(layout.shared)drawMarkers(layout.branches,sharedMark,Math.min(10,Math.max(3.5,1.4/scale)),left,right,top,bottom);
   }
   const rows=layout.rows;
   for(let i=lowerBound(rows,top-cardHeight-12,'y');i<rows.length&&rows[i].y<=bottom+32;i++){
    const row=rows[i];
    if(detailed&&context&&row.rank){
     const name=row.rank<0?`${-row.rank}世代前`:row.rank===1?'産駒':`${row.rank}世代後`;
     context.fillStyle='#92a9be';
     context.font='13px system-ui, sans-serif';
     context.fillText(name,row.nodes[0].x-halfCard,row.y-12);
    }
    for(let j=lowerBound(row.nodes,left-halfCard,'x');j<row.nodes.length&&row.nodes[j].x<=right+halfCard;j++){
     const node=row.nodes[j],id=node.horse.id;
     if(detailed||!context){
      visible.add(id);
      if(!cards.has(id)){
       const entry=card(node);
       cards.set(id,entry);
       layer.append(entry);
      }
      const entry=cards.get(id), selected=id===selectedId;
      entry.classList.toggle('selected',selected);
      entry.setAttribute('aria-pressed',String(selected));
      if(id===focusCardId)entry.focus({preventScroll:true});
     }else drawOverviewCard(node,scale);
    }
   }
   focusCardId=undefined;
   for(const [id,entry] of cards){
    if(visible.has(id))continue;
    if(entry===document.activeElement)surface.focus({preventScroll:true});
    entry.remove();
    cards.delete(id);
   }
  }
  function point(event){
   const rect=surface.getBoundingClientRect();
   return {x:event.clientX-rect.left,y:event.clientY-rect.top};
  }
  function hit(at){
   const x=camera.x+(at.x-center.x)/camera.scale;
   const y=camera.y+(at.y-center.y)/camera.scale;
   const row=layout.rows[lowerBound(layout.rows,y-cardHeight,'y')];
   if(!row||y<row.y)return;
   const node=row.nodes[lowerBound(row.nodes,x-halfCard,'x')];
   if(node&&x>=node.x-halfCard)return node.horse.id;
  }
  surface.onpointerdown=event=>{
   if(event.button!==0||!event.isPrimary&&event.pointerType==='mouse')return;
   event.preventDefault();
   tapCandidate=undefined;
   const position=point(event);
   if(!pointers.size){
    press={position,id:hit(position)};
    dragged=false;
   }else dragged=true;
   pointers.set(event.pointerId,position);
   surface.setPointerCapture(event.pointerId);
  };
  surface.onpointermove=event=>{
   if(!pointers.has(event.pointerId))return;
   const before=[...pointers.values()];
   const position=point(event);
   pointers.set(event.pointerId,position);
   if(pointers.size>1){
    const after=[...pointers.values()];
    const start=distance(before[0],before[1]);
    if(start>0)zoomAt(midpoint(before[0],before[1]),camera.scale*distance(after[0],after[1])/start,midpoint(after[0],after[1]));
    return;
   }
   if(!dragged&&distance(press.position,position)<6)return;
   const prior=dragged?before[0]:press.position;
   dragged=true;
   pan(position.x-prior.x,position.y-prior.y);
  };
  function release(event,tap){
   if(!pointers.delete(event.pointerId))return;
   if(tap&&!dragged&&press?.id&&distance(press.position,point(event))<6&&hit(point(event))===press.id)tapCandidate=press.id;
  }
  surface.onpointerup=event=>release(event,true);
  surface.onpointercancel=event=>{dragged=true;release(event,false);};
  surface.onlostpointercapture=event=>{
   if(event.target===surface&&pointers.has(event.pointerId))surface.onpointercancel(event);
  };
  // Handle a card tap after the browser completes the pointer gesture.
  surface.onclick=event=>{
   if(!tapCandidate||event.detail===0)return;
   const id=tapCandidate;
   tapCandidate=undefined;
   selectHorse(id);
  };
  surface.addEventListener('wheel',event=>{
   event.preventDefault();
   if(pointers.size)dragged=true;
   tapCandidate=undefined;
   const delta=event.deltaY*(event.deltaMode===1?16:1);
   zoomAt(point(event),camera.scale*Math.exp(-delta*.0025));
  },{passive:false});
  surface.onkeydown=event=>{
   const direction={ArrowLeft:[48,0],ArrowRight:[-48,0],ArrowUp:[0,48],ArrowDown:[0,-48]}[event.key];
   if(!direction)return;
   event.preventDefault();
   pan(...direction);
  };
  return {getCamera,dismiss:()=>finish(()=>{})};
 }
 root.SH4PedigreeViewer={open};
})(globalThis);
