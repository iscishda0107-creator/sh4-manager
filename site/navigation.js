(function(root){
 'use strict';
 const pages={
  active:['現役馬','index.html#active','M3 17l5-5 4 3 7-9M14 6h5v5'],
  hall:['殿堂馬','index.html#hall','M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8'],
  all:['全所有馬','index.html#all','M4 6h16M4 12h16M4 18h16'],
  import:['取り込み','import.html','M4 7v12h16V7M12 3v10m-4-4 4 4 4-4'],
  settings:['設定','index.html#settings','M5 6h14M5 12h14M5 18h14M9 4v4m6 2v4m-6 2v4'],
 };
 function mount(active,onSelect){
  if(!root.SH4Release.allowed)return null;
  const nav=document.createElement('nav');
  nav.className='main-navigation';
  nav.setAttribute('aria-label','主要ナビゲーション');
  const grid=document.createElement('div');
  grid.className='main-navigation-grid';
  const links=new Map();
  for(const [key,[label,href,path]] of Object.entries(pages)){
   const link=document.createElement('a');
   link.href=href;
   const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
   icon.setAttribute('viewBox','0 0 24 24');
   icon.setAttribute('aria-hidden','true');
   const shape=document.createElementNS('http://www.w3.org/2000/svg','path');
   shape.setAttribute('d',path);
   icon.append(shape);
   const text=document.createElement('span');
   text.textContent=label;
   link.append(icon,text);
   link.addEventListener('click',event=>onSelect?.(key,event));
   links.set(key,link);
   grid.append(link);
  }
  nav.append(grid);
  document.body.append(nav);
  document.body.classList.add('with-navigation');
  function select(key){
   for(const [name,link] of links){
    if(name===key)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
   }
  }
  select(active);
  return select;
 }
 root.SH4Nav={mount};
})(globalThis);
