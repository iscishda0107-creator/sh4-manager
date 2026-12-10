(function(root){
 'use strict';

 function create({capture,render,canLeave}){
  const history=root.history;
  const snapshots=new Map();
  let active=null, restoring=false;

  function entryOf(state){
   const entry=state?.sh4View;
   if(entry?.id&&entry.chain&&Number.isSafeInteger(entry.index)&&entry.route?.kind)return entry;
  }
  function write(method,entry,url){
   history[method]({...history.state,sh4View:entry},'',url);
  }
  function remember(updateEntry){
   if(!active)return;
   active={...active,view:capture()};
   snapshots.set(active.id,active.view);
   if(updateEntry&&entryOf(history.state)?.id===active.id)write('replaceState',active);
  }
  function visit(route,url){
   if(active&&JSON.stringify(route)===JSON.stringify(active.route))return;
   if(restoring&&active){
    active={...active,route,view:null};
    write('replaceState',active,url);
    return;
   }
   remember(true);
   const previous=active;
   active={
    chain:previous?.chain??root.crypto.randomUUID(),
    index:(previous?.index??-1)+1,
    id:root.crypto.randomUUID(),route
   };
   write(previous?'pushState':'replaceState',active,url);
  }
  function restore(entry){
   active=entry??null;
   restoring=true;
   try{render(active?.route,active?(snapshots.get(active.id)??active.view):undefined);}
   finally{restoring=false;}
  }
  function start(){
   history.scrollRestoration='manual';
   restore(entryOf(history.state));
   root.addEventListener('popstate',event=>{
    const next=entryOf(event.state);
    if(next?.id===active?.id)return;
    if(!canLeave()){
     if(next&&next.chain===active?.chain)history.go(active.index-next.index);
     else if(active)write('replaceState',active);
     return;
    }
    remember(false);
    restore(next);
   });
   root.addEventListener('pagehide',()=>remember(true));
  }
  function refresh(){
   remember(true);
   restore(active);
  }

  return {start,visit,refresh};
 }
 root.SH4ViewHistory={create};
})(globalThis);
