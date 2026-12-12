(function(root){
 'use strict';

 const cardWidth=144, cardHeight=82, columnStep=164;
 const sexOrder={'牡':0,'牝':1};
 const sexColor={'牡':'#79add8','牝':'#d096c0'};
 const lineColor='#9ab1c9';

 // Assign the lowest available range of independent connector lanes.
 function allocateLanes(items){
  items.sort((a,b)=>a.from-b.from||a.to-b.to);
  const heap=[];
  let count=0;
  for(const item of items){
   if(heap.length&&heap[0].to<item.from){
    item.lane=heap[0].lane;
    heap[0]=item;
    let index=0;
    while(index*2+1<heap.length){
     const left=index*2+1, right=left+1;
     const child=right<heap.length&&heap[right].to<heap[left].to?right:left;
     if(heap[child].to>=item.to)break;
     heap[index]=heap[child];
     index=child;
    }
    heap[index]=item;
   }else{
    item.lane=count++;
    let index=heap.length;
    while(index&&heap[Math.floor((index-1)/2)].to>item.to){
     heap[index]=heap[Math.floor((index-1)/2)];
     index=Math.floor((index-1)/2);
    }
    heap[index]=item;
   }
  }
  return count;
 }
 function rankFamily(id,sources){
  const offspring=new Map(), remaining=new Map(), ordered=[];
  for(const [key,parents] of sources){
   offspring.set(key,[]);
   remaining.set(key,parents.length);
   if(!parents.length)ordered.push(key);
  }
  for(const [child,parents] of sources){
   for(const parent of parents)offspring.get(parent).push(child);
  }
  for(const key of ordered){
   for(const child of offspring.get(key)){
    const count=remaining.get(child)-1;
    remaining.set(child,count);
    if(count===0)ordered.push(child);
   }
  }
  if(ordered.length!==sources.size)throw Error('配合元の関係が循環しています');
  const ranks=new Map([[id,0]]);
  for(const key of ordered){
   if(!ranks.has(key))continue;
   for(const child of offspring.get(key)){
    ranks.set(child,Math.max(ranks.get(child)??0,ranks.get(key)+1));
   }
  }
  for(let i=ordered.length-1;i>=0;i--){
   const key=ordered[i], rank=ranks.get(key);
   for(const source of sources.get(key)){
    ranks.set(source,Math.min(ranks.get(source)??Infinity,rank-1));
   }
  }
  return {offspring,ranks};
 }
 function pedigreeView(horses,id,viewport){
  const model=typeof module==='undefined'?root.SH4:require('./model.js');
  const {byId,offspring}=model.breedingGraph(horses);
  if(!byId.has(id))throw Error('対象馬が見つかりません');
  const descendants=model.familyFrom(id,key=>offspring.get(key));
  const family=new Set(descendants), sources=new Map();
  // Include the other sources of visible offspring along with their ancestors.
  for(const key of family){
   const parents=byId.get(key).配合元.filter(parent=>byId.has(parent));
   sources.set(key,parents);
   for(const parent of parents)family.add(parent);
  }
  const full=rankFamily(id,sources);
  const protectedEdge=(parent,child)=>descendants.has(parent)&&descendants.has(child);
  const toggleable=new Set([...sources].filter(([child,parents])=>parents.some(parent=>!protectedEdge(parent,child)))
   .map(([child])=>child));
  return ({depth=Infinity,folds=new Map()}={})=>{
   if(depth===Infinity&&!folds.size)return arrange(byId,id,sources,sources,full,toggleable,viewport);
   const visible=new Map(), access=new Map(), pending=[];
   function visit(key,unlimited){
    if(access.has(key)&&(!unlimited||access.get(key)))return;
    access.set(key,unlimited);
    pending.push(key);
   }
   for(const key of descendants)visit(key,depth===Infinity);
   for(const child of pending){
    const folded=folds.get(child);
    const unlimited=access.get(child)||folded===false;
    const parents=sources.get(child).filter(parent=>protectedEdge(parent,child)||
     folded!==true&&(unlimited||full.ranks.get(parent)>=-depth));
    visible.set(child,parents);
    for(const parent of parents)visit(parent,unlimited&&!protectedEdge(parent,child));
   }
   return arrange(byId,id,visible,sources,rankFamily(id,visible),toggleable,viewport);
  };
 }
 function layout(horses,id,viewport,options){
  return pedigreeView(horses,id,viewport)(options);
 }
 function compareHorses(a,b){
  return (sexOrder[a.性別]??2)-(sexOrder[b.性別]??2)||
   a.馬名.localeCompare(b.馬名,'ja')||a.id.localeCompare(b.id);
 }
 function placeTree(rows,nodes){
  // Each branch owns a contiguous range of leaf columns. Keeping every ancestor
  // group in its own range allows exact centers even at unequal branch depths.
  const pending=[{node:rows.at(-1).nodes[0],gap:0}], visited=[];
  let nextColumn=0;
  while(pending.length){
   const {node,gap}=pending.pop();
   nextColumn+=gap;
   const sources=node.sourceIds.map(id=>nodes.get(id)).filter(Boolean);
   sources.sort((a,b)=>compareHorses(a.horse,b.horse));
   visited.push({node,sources});
   if(!sources.length){
    node.x=nextColumn;
    nextColumn+=columnStep;
   }
   for(let index=sources.length-1;index>=0;index--){
    const source=sources[index], previous=sources[index-1];
    const gap=previous&&(previous.sourceIds.length||source.sourceIds.length)?32:0;
    pending.push({node:source,gap});
   }
  }
  for(let index=visited.length-1;index>=0;index--){
   const {node,sources}=visited[index];
   if(sources.length)node.x=(sources[0].x+sources.at(-1).x)/2;
  }
  for(const row of rows)row.nodes.sort((a,b)=>a.x-b.x);
 }
 function centerRow(row,nodes,target,keepOrder=false){
  const placements=row.nodes.map(node=>{
   const sources=node.sourceIds.map(id=>nodes.get(id)?.x).filter(x=>x!==undefined);
   const linked=sources.length>0;
   const preferred=linked?(Math.min(...sources)+Math.max(...sources))/2:node.x;
   return {node,linked,preferred};
  });
  if(!keepOrder)placements.sort((a,b)=>a.preferred-b.preferred||a.node.x-b.node.x);
  // Remove the mandatory spacing before fitting centers in order. Merge neighboring
  // blocks only when their desired centers would put cards too close together.
  const blocks=[];
  placements.forEach(({linked,node,preferred},index)=>{
   const desired=preferred-index*columnStep;
   const block={first:index,last:index,sum:desired,linkedTotal:linked?desired:0,linkedCount:Number(linked),
    targetCenter:node===target&&linked?desired:undefined,center:desired};
   while(blocks.length&&blocks.at(-1).center>block.center){
    const previous=blocks.pop();
    block.first=previous.first;
    block.sum+=previous.sum;
    block.linkedTotal+=previous.linkedTotal;
    block.linkedCount+=previous.linkedCount;
    block.targetCenter??=previous.targetCenter;
    const average=block.linkedCount?block.linkedTotal/block.linkedCount:block.sum/(index-block.first+1);
    block.center=block.targetCenter??average;
   }
   blocks.push(block);
  });
  for(const {first,last,center} of blocks){
   for(let index=first;index<=last;index++)placements[index].node.x=center+index*columnStep;
  }
  row.nodes=placements.map(({node})=>node);
 }
 function placeSharedGraph(rows,nodes,offspring,target){
  const primaryChild=new Map();
  // Start with the youngest row and keep sources of a common child together.
  for(let i=rows.length-1;i>=0;i--){
   const row=rows[i];
   for(const node of row.nodes){
    let nearest;
    for(const id of offspring.get(node.horse.id)){
     const child=nodes.get(id);
     if(child&&(!nearest||child.rank<nearest.rank||(child.rank===nearest.rank&&child.x<nearest.x)))nearest=child;
    }
    primaryChild.set(node,nearest);
   }
   row.nodes.sort((a,b)=>{
    const aChild=primaryChild.get(a), bChild=primaryChild.get(b);
    return (aChild?.x??0)-(bChild?.x??0)||
     (aChild?.rank??0)-(bChild?.rank??0)||
     (aChild?.horse.id??'').localeCompare(bChild?.horse.id??'')||
     compareHorses(a.horse,b.horse);
   });
   row.nodes.forEach((node,index)=>{node.x=(index-(row.nodes.length-1)/2)*columnStep;});
  }
  for(const row of rows)centerRow(row,nodes,target);
 }
 function alignSharedRows(rows,nodes,offspring,target){
  const parents=node=>node.sourceIds.map(id=>nodes.get(id)).filter(Boolean);
  const children=node=>offspring.get(node.horse.id).map(id=>nodes.get(id)).filter(Boolean);
  function sweep(order,neighbors){
   for(const row of order){
    const positions=new Map(row.nodes.map(node=>{
     const connected=neighbors(node);
     const direct=connected.filter(other=>Math.abs(other.rank-node.rank)===1);
     const links=direct.length?direct:connected;
     const x=links.length?links.reduce((sum,other)=>sum+other.x,0)/links.length:node.x;
     return [node,x];
    }));
    row.nodes.sort((a,b)=>positions.get(a)-positions.get(b)||a.x-b.x);
    const center=(row.nodes[0].x+row.nodes.at(-1).x)/2;
    row.nodes.forEach((node,index)=>{node.x=center+(index-(row.nodes.length-1)/2)*columnStep;});
   }
  }
  const reversed=[...rows].reverse();
  for(let pass=0;pass<2;pass++){
   sweep(rows,parents);
   sweep(reversed,children);
  }
  sweep(rows,parents);
  for(const row of rows)centerRow(row,nodes,target,true);
 }
 function sharedLength(lines){
  let coordinate, end=-Infinity, length=0;
  for(const line of lines){
   if(line.at!==coordinate){
    coordinate=line.at;
    end=line.to;
    continue;
   }
   if(line.from<end)length+=Math.min(line.to,end)-line.from;
   end=Math.max(end,line.to);
  }
  return length;
 }
 function wiringScore({horizontal,vertical}){
  // Count transverse interior intersections with a sweep over the horizontal
  // tracks. Removing end points before each query leaves elbows out of the score.
  const heights=[...new Set(horizontal.map(line=>line.at))];
  const tree=new Int32Array(heights.length+1);
  const events=[];
  let span=0, crossings=0;
  for(const line of horizontal){
   const level=lowerBound(heights,line.at)+1;
   events.push({x:line.from,kind:1,level},{x:line.to,kind:-1,level});
   span+=line.to-line.from;
  }
  for(const line of vertical)events.push({x:line.at,kind:0,line});
  events.sort((a,b)=>a.x-b.x||a.kind-b.kind);
  function prefix(count){
   let sum=0;
   for(let i=count;i>0;i-=i&-i)sum+=tree[i];
   return sum;
  }
  for(const {kind,level,line} of events){
   if(kind){
    for(let i=level;i<tree.length;i+=i&-i)tree[i]+=kind;
   }else{
    const lower=lowerBound(heights,line.from);
    const first=heights[lower]===line.from?lower+1:lower;
    const last=lowerBound(heights,line.to);
    crossings+=prefix(last)-prefix(first);
   }
  }
  return {crossings,span,overlap:sharedLength(horizontal)+sharedLength(vertical)};
 }
 function arrange(byId,id,sources,allSources,{offspring,ranks},toggleable,viewport){
  const nodes=new Map(), grouped=new Map();
  for(const [key,rank] of ranks){
   const sourceIds=sources.get(key);
   const node={horse:byId.get(key),sourceIds,rank,x:0,y:0,
    canToggle:toggleable.has(key),hiddenSources:sourceIds.length<allSources.get(key).length};
   nodes.set(key,node);
   if(!grouped.has(rank))grouped.set(rank,{rank,nodes:[],incoming:[]});
   grouped.get(rank).nodes.push(node);
  }
  const rows=[...grouped.values()].sort((a,b)=>a.rank-b.rank);
  const target=nodes.get(id);
  const hasSharedSources=[...nodes.keys()].some(id=>offspring.get(id).filter(child=>nodes.has(child)).length>1);
  if(!hasSharedSources){
   placeTree(rows,nodes);
   return route(rows,nodes,grouped,target,viewport,false);
  }
  placeSharedGraph(rows,nodes,offspring,target);
  const baseline=wiringScore(route(rows,nodes,grouped,target,viewport,true));
  const columns=new Map([...nodes.values()].map(node=>[node,node.x]));
  alignSharedRows(rows,nodes,offspring,target);
  const alternative=route(rows,nodes,grouped,target,viewport,true);
  const candidate=wiringScore(alternative);
  if(candidate.crossings<=baseline.crossings&&candidate.span<=baseline.span&&candidate.overlap<=baseline.overlap)
   return alternative;
  for(const [node,x] of columns)node.x=x;
  for(const row of rows)row.nodes.sort((a,b)=>a.x-b.x);
  return route(rows,nodes,grouped,target,viewport,true);
 }
 function route(rows,nodes,grouped,target,viewport,shared){
  const center=target.x;
  let left=Infinity, right=-Infinity;
  for(const row of rows){
   row.incoming=[];
   const rowNodes=row.nodes;
   for(const node of rowNodes)node.x-=center;
   left=Math.min(left,rowNodes[0].x-cardWidth/2);
   right=Math.max(right,rowNodes.at(-1).x+cardWidth/2);
  }

  const vertical=[], horizontal=[], dots=[], joints=[], branches=[], edges=[], exits=new Map();
  const directTrunks=new Map(), railTrunks=new Map(), sourceUses=new Map();
  // Highlight whole breeding groups touching the current subject, including the
  // other sources of its immediate offspring.
  const highlightedChildren=new Set([target]);
  for(const node of nodes.values()){
   if(node.sourceIds.includes(target.horse.id))highlightedChildren.add(node);
   node.sharedSource=false;
  }
  for(const child of nodes.values()){
   for(const id of child.sourceIds){
    const source=nodes.get(id);
    if(!source)continue;
    const edge={source,child,highlight:shared&&highlightedChildren.has(child)};
    const uses=(sourceUses.get(source)??0)+1;
    sourceUses.set(source,uses);
    source.sharedSource=uses>1;
    edges.push(edge);
    if(!child.sources)child.sources=[];
    child.sources.push(edge);
    if(child.rank-source.rank>1){
     let exit=exits.get(source);
     if(!exit){
      exit={source,side:source.x<(left+right)/2?-1:1,from:source.rank,to:child.rank};
      exits.set(source,exit);
     }
     exit.to=Math.max(exit.to,child.rank);
     if(edge.highlight)exit.highlight=true;
     edge.exit=exit;
    }
   }
  }
  let minX=left, maxX=right;
  for(const side of [-1,1]){
   const rails=[...exits.values()].filter(exit=>exit.side===side);
   allocateLanes(rails);
   for(const rail of rails){
    rail.x=(side<0?left:right)+side*(32+rail.lane*11);
    minX=Math.min(minX,rail.x);
    maxX=Math.max(maxX,rail.x);
    grouped.get(rail.source.rank+1).incoming.push({...rail,from:Math.min(rail.x,rail.source.x),
     to:Math.max(rail.x,rail.source.x),exit:rail});
   }
  }
  for(const child of nodes.values()){
   if(!child.sources)continue;
   const positions=[child.x,...child.sources.map(edge=>edge.exit?.x??edge.source.x)];
   grouped.get(child.rank).incoming.push({child,from:Math.min(...positions),to:Math.max(...positions)});
  }
  let minimumGap=70;
  if(viewport&&rows.length>1&&rows.length<=8){
   const widthScale=Math.min(1,Math.max(1,viewport.width-20)/(maxX-minX+28));
   const heightBudget=Math.max(0,viewport.height-150)*.65/widthScale;
   minimumGap=Math.round(Math.max(70,Math.min(150,(heightBudget-40-rows.length*cardHeight)/(rows.length-1))));
  }
  // Leave space for a visible break or junction even in a phone-sized overview.
  const laneStep=shared?17:10;
  let y=0;
  for(const row of rows){
   const lanes=allocateLanes(row.incoming);
   if(row!==rows[0]){
    const gap=Math.max(minimumGap,lanes*laneStep+46);
    const firstTrack=y+(gap-(lanes-1)*laneStep)/2;
    for(const track of row.incoming){
     const trackY=firstTrack+track.lane*laneStep;
     if(track.exit)track.exit.y=trackY;
     else track.child.busY=trackY;
    }
    y+=gap;
   }
   row.y=y;
   for(const node of row.nodes)node.y=y;
   y+=cardHeight;
  }
  const v=(x,from,to,color,highlight)=>{if(from<to)vertical.push({at:x,from,to,color,highlight});};
  const h=(y,from,to,color,highlight)=>{if(from<to)horizontal.push({at:y,from,to,color,highlight});};
  function connect(trunks,key,y,highlight){
   if(!trunks.has(key))trunks.set(key,{end:y,highlightEnd:-Infinity,connections:[]});
   const trunk=trunks.get(key);
   trunk.end=Math.max(trunk.end,y);
   if(highlight)trunk.highlightEnd=Math.max(trunk.highlightEnd,y);
   if(shared)trunk.connections.push(y);
  }
  for(const exit of exits.values()){
   const {source,x,y,highlight}=exit;
   const color=sexColor[source.horse.性別]??lineColor;
   connect(directTrunks,source,y,highlight);
   h(y,Math.min(source.x,x),Math.max(source.x,x),color,highlight);
   joints.push({x:source.x,y,direction:-1,color,highlight},{x,y,direction:1,color,highlight});
  }
  for(const child of nodes.values()){
   if(!child.sources)continue;
   const positions=[child.x];
   const busY=child.busY, highlight=shared&&highlightedChildren.has(child);
   for(const {source,exit} of child.sources){
    const x=exit?.x??source.x;
    positions.push(x);
    const color=sexColor[source.horse.性別]??lineColor;
    connect(exit?railTrunks:directTrunks,exit??source,busY,highlight);
    joints.push({x,y:busY,direction:-1,color,highlight});
   }
   h(busY,Math.min(...positions),Math.max(...positions),lineColor,highlight);
   v(child.x,busY,child.y,lineColor,highlight);
   joints.push({x:child.x,y:busY,direction:1,color:lineColor,highlight});
   if(child.sources.length>1)dots.push({x:child.x,y:busY});
   delete child.sources;
  }
  // A shared stem is continuous until its last branch. Only the portion that
  // reaches a highlighted group is emphasized.
  function drawTrunk(source,x,start,{end,highlightEnd,connections}){
   const color=sexColor[source.horse.性別]??lineColor;
   const split=Math.max(start,highlightEnd);
   v(x,start,split,color,true);
   v(x,split,end,color,false);
   for(const y of connections){
    if(y<end)branches.push({x,y});
   }
  }
  for(const [source,trunk] of directTrunks)drawTrunk(source,source.x,source.y+cardHeight,trunk);
  for(const [rail,trunk] of railTrunks)drawTrunk(rail.source,rail.x,rail.y,trunk);
  vertical.sort((a,b)=>a.at-b.at||a.from-b.from);
  horizontal.sort((a,b)=>a.at-b.at||a.from-b.from);
  dots.sort((a,b)=>a.y-b.y);
  joints.sort((a,b)=>a.y-b.y);
  branches.sort((a,b)=>a.y-b.y);
  return {target,nodes,rows,vertical,horizontal,dots,joints,branches,edges,shared,
   bounds:{left:minX-14,top:-30,right:maxX+14,bottom:y+10}};
 }
 function lowerBound(items,value,key){
  let left=0,right=items.length;
  while(left<right){
   const middle=Math.floor((left+right)/2);
   if((key===undefined?items[middle]:items[middle][key])<value)left=middle+1;
   else right=middle;
  }
  return left;
 }

 const api={layout,pedigreeView,lowerBound,cardWidth,cardHeight};
 if(typeof module!=='undefined')module.exports=api;
 else root.SH4PedigreeLayout=api;
})(globalThis);
