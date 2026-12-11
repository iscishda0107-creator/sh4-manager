(function(root){
 'use strict';
 const icons={
  active:'M5 21V4m0 1h14l-4 4 4 4H5',
  breeding:'M12 20l-7-7c-5-5 2-11 7-6 5-5 12 1 7 6z',
  hall:'M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8',
  all:'M5 8h14l2 4H3zM3 16h18M6 20h12',
  top:'M3 11l9-8 9 8M6 10v11h12V10m-8 11v-7h4v7',
  import:'M4 8v12h16V8M12 3v11m-4-4 4 4 4-4',
  'quick-import':'M13 2 4 14h7l-1 8 10-12h-7l1-8z',
  scan:'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M3 12h18',
  settings:'M5 6h14M5 12h14M5 18h14M9 4v4m6 2v4m-6 2v4',
  backup:'M6 7c0-4 12-4 12 0s-12 4-12 0v10c0 4 12 4 12 0V7M6 12c0 4 12 4 12 0',
 };
 const pages=[
  ['active','現役馬','index.html#active'],['hall','殿堂馬','index.html#hall'],
  ['top','トップ','index.html#top'],['import','取り込み','import.html'],['settings','設定','index.html#settings'],
 ];
 function element(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text)node.textContent=text;
  return node;
 }
 function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const shape=document.createElementNS('http://www.w3.org/2000/svg','path');
  shape.setAttribute('d',icons[name]);
  svg.append(shape);
  return svg;
 }
 function mount({active,title,onSelect}){
  if(!root.SH4Release.allowed)return null;
  const masthead=element('header','app-masthead'), inner=element('div','app-masthead-inner');
  const mark=element('img','brand-horse');
  mark.src='brand-horse.svg';
  mark.alt='';
  mark.width=70;
  mark.height=76;
  const brand=element('div','brand-text');
  brand.append(element('span','brand-wordmark','SH4 MANAGER'),element('span','brand-subtitle','育成管理システム'));
  inner.append(mark,brand);
  masthead.append(inner);
  const bar=element('div','screen-heading'), heading=element('h1',null,title);
  const version=element('small','screen-version',`${root.SH4Release.label} · Ver.${root.SH4Release.version}`);
  version.id='app-version';
  bar.append(heading,version);
  const main=document.querySelector('main');
  document.body.prepend(masthead);
  main.prepend(bar);

  const nav=element('nav','main-navigation');
  nav.setAttribute('aria-label','主要ナビゲーション');
  const grid=element('div','main-navigation-grid');
  const links=new Map();
  for(const [key,label,href] of pages){
   const link=element('a',key==='top'?'navigation-top':null);
   link.href=href;
   link.append(icon(key),element('span',null,label));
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
  return {select,setTitle:value=>{heading.textContent=value;}};
 }
 root.SH4Nav={mount,icon};
})(globalThis);
