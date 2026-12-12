(function(root){
'use strict';
const M=root.SH4;
const E=(tag,text,cls)=>{
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 if(cls)node.className=cls;
 return node;
};
const B=(text,fn)=>{
 const button=E('button',text);
 button.type='button';
 button.onclick=fn;
 return button;
};
function create(horses,horse,onChange,usedSources=[]){
 const {byId,offspring}=M.breedingGraph(horses);
 const excluded=M.familyFrom(horse.id,id=>offspring.get(id)??[]);
 const usedIds=M.breedingUsage(horses,usedSources);
 const choices=horses.filter(source=>M.sourceSexes.includes(source.性別)&&!excluded.has(source.id)&&!usedIds.has(source.id));
 choices.sort((a,b)=>a.馬名.localeCompare(b.馬名,'ja')||a.id.localeCompare(b.id));
 const nameTotals=new Map(), nameOrdinals=new Map();
 for(const source of choices)nameTotals.set(source.馬名,(nameTotals.get(source.馬名)??0)+1);
 const labels=new Map(choices.map(source=>{
  const number=(nameOrdinals.get(source.馬名)??0)+1;
  nameOrdinals.set(source.馬名,number);
  const identifier=nameTotals.get(source.馬名)>1?`（同名 ${number}）`:'';
  return [source.id,[source.馬名+identifier,source.性別,source.世代数&&source.世代数+'代',source.状態].filter(Boolean).join(' ・ ')];
 }));
 const form=E('div',undefined,'breeding-editor'), summary=E('p',undefined,'muted');
 summary.setAttribute('role','status');
 const chosen=E('ul',undefined,'breeding-selected'), query=E('label','配合元を馬名で検索'), search=E('input');
 search.oninput=renderOptions;
 query.append(search);
 search.type='search';
 const label=E('label','追加する配合元'), select=E('select');
 select.setAttribute('aria-label','追加する配合元');
 label.append(select);
 function sourcesChanged(){
  onChange(horse.配合元.map(id=>byId.get(id)));
  render();
 }
 const add=B('追加',()=>{
  if(!select.value)return;
  horse.配合元.push(select.value);
  search.value='';
  sourcesChanged();
 });
 select.onchange=()=>{add.disabled=!select.value;};
 function renderOptions(){
  const searchTerm=search.value.normalize('NFKC').trim().toLowerCase();
  const selected=new Set(horse.配合元);
  const used=sex=>horse.配合元.filter(id=>byId.get(id)?.性別===sex).length;
  const matches=choices.filter(source=>!selected.has(source.id)&&used(source.性別)<M.sourceLimit&&
   source.馬名.normalize('NFKC').toLowerCase().includes(searchTerm));
  const placeholder=E('option',matches.length?'登録済みの馬を選択':'追加できる馬がいません');
  placeholder.value='';
  select.replaceChildren(placeholder,...matches.map(source=>{
   const option=E('option',labels.get(source.id));
   option.value=source.id;
   return option;
  }));
  select.disabled=!matches.length;
  add.disabled=true;
 }
 function render(){
  const male=horse.配合元.filter(id=>byId.get(id)?.性別==='牡').length;
  const female=horse.配合元.length-male;
  summary.textContent=`${horse.配合元.length} / 8頭（牡 ${male} / 4・牝 ${female} / 4）`;
  chosen.replaceChildren(...horse.配合元.map(id=>{
   const source=byId.get(id);
   const item=E('li',undefined,source?.性別==='牡'?'breeding-male':'breeding-female');
   const name=labels.get(id)??(source?`${source.馬名} ・ ${source.性別}`:'参照先が見つかりません');
   const remove=B('解除',()=>{
    horse.配合元=horse.配合元.filter(value=>value!==id);
    sourcesChanged();
    search.focus();
   });
   remove.setAttribute('aria-label',name+'を解除');
   item.append(E('span',name),remove);
   return item;
  }));
  renderOptions();
 }
 const selector=E('div',undefined,'breeding-selector');
 selector.append(label,add);
 form.append(summary,chosen,query,selector);
 render();
 return form;
}
root.SH4BreedingEditor={create};
})(globalThis);
