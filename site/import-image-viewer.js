(function(root){
 'use strict';

 function create(dialog,onClose){
  const find=id=>dialog.querySelector('#original-'+id);
  const surface=find('surface'), layer=find('layer'), image=find('image'), mark=find('mark');
  const previous=find('previous'), next=find('next'), count=find('count'), fitButton=find('fit');
  const minus=find('minus'), plus=find('plus'), error=find('error');
  const pointers=new Map();
  let sources=[], index=0, scale=1, x=0, y=0, frame=0, loaded=false, opener, scrollY=0;
  const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

  function fitScale(){
   return Math.min(1,surface.clientWidth/image.naturalWidth,surface.clientHeight/image.naturalHeight);
  }
  function fit(){
   if(!loaded)return;
   scale=fitScale();
   x=(surface.clientWidth-image.naturalWidth*scale)/2;
   y=(surface.clientHeight-image.naturalHeight*scale)/2;
   render();
  }
  function focusArea(){
   fit();
   const region=sources[index]?.area;
   if(!region||region.length!==4||!region.every(Number.isFinite))return;
   const [left,top,width,height]=region;
   if(left<0||top<0||width<=0||height<=0||left+width>1.001||top+height>1.001)return;
   const w=image.naturalWidth,h=image.naturalHeight;
   const suggested=Math.min(surface.clientWidth/(w*width+Math.max(48,w*.2)),
    surface.clientHeight/(h*height+Math.max(55,w*.2)),Math.max(1.8,fitScale()));
   if(suggested<fitScale()*1.05)return;
   scale=suggested;
   x=surface.clientWidth/2-(left+width/2)*w*scale;
   y=surface.clientHeight/2-(top+height/2)*h*scale;
   Object.assign(mark.style,{left:left*100+'%',top:top*100+'%',width:width*100+'%',height:height*100+'%'});
   mark.hidden=false;
   render();
  }
  function render(){
   if(frame)return;
   frame=requestAnimationFrame(()=>{
    frame=0;
    if(!loaded)return;
    const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
    const limit=(offset,length,visible)=>length<=visible?(visible-length)/2:
     Math.max(visible-length,Math.min(0,offset));
    x=limit(x,w,surface.clientWidth);
    y=limit(y,h,surface.clientHeight);
    Object.assign(layer.style,{width:w+'px',height:h+'px',transform:`translate(${x}px,${y}px)`});
    minus.disabled=scale<=fitScale();
    plus.disabled=scale>=4;
   });
  }
  function zoom(point,value,destination=point){
   if(!loaded)return;
   const updated=Math.min(4,Math.max(fitScale(),value)), ratio=updated/scale;
   x=destination.x-(point.x-x)*ratio;
   y=destination.y-(point.y-y)*ratio;
   scale=updated;
   render();
  }
  function center(){return {x:surface.clientWidth/2,y:surface.clientHeight/2};}
  function point(event){
   const bounds=surface.getBoundingClientRect();
   return {x:event.clientX-bounds.left,y:event.clientY-bounds.top};
  }
  function pan(dx,dy){x+=dx;y+=dy;render();}
  function stop(event){pointers.delete(event.pointerId);}
  surface.addEventListener('pointerdown',event=>{
   if(!loaded||pointers.size>=2||event.button!==0)return;
   pointers.set(event.pointerId,point(event));
   surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener('pointermove',event=>{
   const prior=pointers.get(event.pointerId);
   if(!prior)return;
   const current=point(event);
   const other=[...pointers].find(([id])=>id!==event.pointerId)?.[1];
   pointers.set(event.pointerId,current);
   if(other){
    const length=distance(other,prior);
    if(length>1)zoom(midpoint(other,prior),scale*distance(other,current)/length,midpoint(other,current));
   }else pan(current.x-prior.x,current.y-prior.y);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(name,stop);
  surface.addEventListener('wheel',event=>{
   if(!loaded)return;
   event.preventDefault();
   zoom(point(event),scale*Math.exp(-event.deltaY*.002));
  },{passive:false});
  surface.addEventListener('keydown',event=>{
   const movement={ArrowLeft:[42,0],ArrowRight:[-42,0],ArrowUp:[0,42],ArrowDown:[0,-42]}[event.key];
   if(!movement||!loaded)return;
   event.preventDefault();
   pan(...movement);
  });
  function show(nextIndex){
   index=nextIndex;
   const source=sources[index];
   loaded=false;
   pointers.clear();
   mark.hidden=layer.hidden=true;
   error.hidden=Boolean(source.url);
   fitButton.disabled=minus.disabled=plus.disabled=true;
   previous.hidden=next.hidden=count.hidden=sources.length<2;
   previous.disabled=index===0;
   next.disabled=index===sources.length-1;
   count.textContent=`${index+1} / ${sources.length}枚`;
   find('filename').textContent=source.label;
   if(source.url)image.src=source.url;
   else image.removeAttribute('src');
  }
  image.onload=()=>{
   if(!dialog.open||image.getAttribute('src')!==sources[index]?.url)return;
   loaded=true;
   layer.hidden=false;
   error.hidden=true;
   fitButton.disabled=false;
   focusArea();
  };
  image.onerror=()=>{
   if(!dialog.open)return;
   loaded=false;
   layer.hidden=true;
   error.hidden=false;
   fitButton.disabled=minus.disabled=plus.disabled=true;
  };
  const resize=new ResizeObserver(()=>{if(dialog.open&&loaded)render();});
  resize.observe(surface);
  previous.onclick=()=>show(index-1);
  next.onclick=()=>show(index+1);
  fitButton.onclick=()=>{mark.hidden=true;fit();};
  minus.onclick=()=>zoom(center(),scale/1.35);
  plus.onclick=()=>zoom(center(),scale*1.35);
  find('close').onclick=onClose;
  dialog.oncancel=event=>{event.preventDefault();onClose();};

  function open(items,trigger){
   sources=items;
   opener=trigger;
   scrollY=root.scrollY;
   document.documentElement.classList.add('import-image-open');
   dialog.showModal();
   show(0);
  }
  function close(){
   if(!dialog.open)return;
   loaded=false;
   pointers.clear();
   dialog.close();
   image.removeAttribute('src');
   document.documentElement.classList.remove('import-image-open');
   root.scrollTo(0,scrollY);
   if(opener?.isConnected)opener.focus({preventScroll:true});
   sources=[];
  }
  return {open,close};
 }
 root.SH4ImportImageViewer={create};
})(globalThis);
