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
 function rankedFamily(model,horses,id){
  const {byId,offspring}=model.breedingGraph(horses);
  if(!byId.has(id))throw Error('対象馬が見つかりません');
  const descendants=model.familyFrom(id,key=>offspring.get(key));
  const family=new Set(descendants);
  // Include the other sources of the displayed offspring and their ancestors.
  for(const key of family){
   for(const source of byId.get(key).配合元)if(byId.has(source))family.add(source);
  }
  const remaining=new Map(), ordered=[];
  for(const key of family){
   const count=byId.get(key).配合元.filter(source=>family.has(source)).length;
   remaining.set(key,count);
   if(!count)ordered.push(key);
  }
  for(const key of ordered){
   for(const child of offspring.get(key)){
    if(!remaining.has(child))continue;
    const count=remaining.get(child)-1;
    remaining.set(child,count);
    if(count===0)ordered.push(child);
   }
  }
  if(ordered.length!==family.size)throw Error('配合元の関係が循環しています');
  const ranks=new Map([[id,0]]);
  for(const key of ordered){
   if(!ranks.has(key))continue;
   for(const child of offspring.get(key)){
    ranks.set(child,Math.max(ranks.get(child)??0,ranks.get(key)+1));
   }
  }
  for(let i=ordered.length-1;i>=0;i--){
   const key=ordered[i], rank=ranks.get(key);
   for(const source of byId.get(key).配合元){
    if(family.has(source))ranks.set(source,Math.min(ranks.get(source)??Infinity,rank-1));
   }
  }
  return {byId,offspring,ranks};
 }
 function compareHorses(a,b){
  return (sexOrder[a.性別]??2)-(sexOrder[b.性別]??2)||
   a.馬名.localeCompare(b.馬名,'ja')||a.id.localeCompare(b.id);
 }
 function placeTree(rows,nodes){
  // Each branch owns a contiguous range of leaf columns. Keeping every ancestor
  // group in its own range allows exact centers even at unequal branch depths.
  const pending=[rows.at(-1).nodes[0]], visited=[];
  let nextColumn=0;
  while(pending.length){
   const node=pending.pop();
   const sources=node.horse.配合元.map(id=>nodes.get(id)).filter(Boolean);
   sources.sort((a,b)=>compareHorses(a.horse,b.horse));
   visited.push({node,sources});
   if(!sources.length){
    node.x=nextColumn;
    nextColumn+=columnStep;
   }
   for(let index=sources.length-1;index>=0;index--)pending.push(sources[index]);
  }
  for(let index=visited.length-1;index>=0;index--){
   const {node,sources}=visited[index];
   if(sources.length)node.x=(sources[0].x+sources.at(-1).x)/2;
  }
  for(const row of rows)row.nodes.sort((a,b)=>a.x-b.x);
 }
 function centerRow(row,nodes,target){
  const placements=row.nodes.map(node=>{
   const sources=node.horse.配合元.map(id=>nodes.get(id)?.x).filter(x=>x!==undefined);
   const linked=sources.length>0;
   const preferred=linked?(Math.min(...sources)+Math.max(...sources))/2:node.x;
   return {node,linked,preferred};
  });
  placements.sort((a,b)=>a.preferred-b.preferred||a.node.x-b.node.x);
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
 function layout(horses,id,viewport){
  const model=typeof module==='undefined'?root.SH4:require('./model.js');
  const {byId,offspring,ranks}=rankedFamily(model,horses,id);
  const nodes=new Map(), grouped=new Map();
  for(const [key,rank] of ranks){
   const node={horse:byId.get(key),rank,x:0,y:0};
   nodes.set(key,node);
   if(!grouped.has(rank))grouped.set(rank,{rank,nodes:[],incoming:[]});
   grouped.get(rank).nodes.push(node);
  }
  const rows=[...grouped.values()].sort((a,b)=>a.rank-b.rank);
  const target=nodes.get(id);
  const hasSharedSources=[...nodes.keys()].some(id=>offspring.get(id).filter(child=>nodes.has(child)).length>1);
  if(hasSharedSources)placeSharedGraph(rows,nodes,offspring,target);
  else placeTree(rows,nodes);
  const center=target.x;
  let left=Infinity, right=-Infinity;
  for(const {nodes:rowNodes} of rows){
   for(const node of rowNodes)node.x-=center;
   left=Math.min(left,rowNodes[0].x-cardWidth/2);
   right=Math.max(right,rowNodes.at(-1).x+cardWidth/2);
  }

  const vertical=[], horizontal=[], dots=[], joints=[], edges=[], exits=new Map();
  const directTrunks=new Map(), railTrunks=new Map();
  for(const child of nodes.values()){
   for(const id of child.horse.配合元){
    const source=nodes.get(id);
    if(!source)continue;
    const edge={source,child};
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
   minimumGap=Math.round(Math.max(70,Math.min(280,(heightBudget-40-rows.length*cardHeight)/(rows.length-1))));
  }
  let y=0;
  for(const row of rows){
   const lanes=allocateLanes(row.incoming);
   if(row!==rows[0]){
    const gap=Math.max(minimumGap,lanes*10+46);
    const firstTrack=y+(gap-(lanes-1)*10)/2;
    for(const track of row.incoming){
     const trackY=firstTrack+track.lane*10;
     if(track.exit)track.exit.y=trackY;
     else track.child.busY=trackY;
    }
    y+=gap;
   }
   row.y=y;
   for(const node of row.nodes)node.y=y;
   y+=cardHeight;
  }
  const v=(x,y1,y2,color)=>{if(y1!==y2)vertical.push({at:x,from:Math.min(y1,y2),to:Math.max(y1,y2),color});};
  const h=(y,x1,x2,color)=>{if(x1!==x2)horizontal.push({at:y,from:Math.min(x1,x2),to:Math.max(x1,x2),color});};
  for(const exit of exits.values()){
   const color=sexColor[exit.source.horse.性別]??lineColor;
   directTrunks.set(exit.source,exit.y);
   h(exit.y,exit.source.x,exit.x,color);
   joints.push({x:exit.source.x,y:exit.y,direction:-1,color},{x:exit.x,y:exit.y,direction:1,color});
  }
  for(const child of nodes.values()){
   if(!child.sources)continue;
   const positions=[child.x];
   const busY=child.busY;
   for(const {source,exit} of child.sources){
    const x=exit?.x??source.x;
    positions.push(x);
    const color=sexColor[source.horse.性別]??lineColor;
    const trunks=exit?railTrunks:directTrunks, trunk=exit??source;
    trunks.set(trunk,Math.max(trunks.get(trunk)??-Infinity,busY));
    joints.push({x,y:busY,direction:-1,color});
   }
   h(busY,Math.min(...positions),Math.max(...positions),lineColor);
   v(child.x,busY,child.y,lineColor);
   joints.push({x:child.x,y:busY,direction:1,color:lineColor});
   if(child.sources.length>1)dots.push({x:child.x,y:busY});
   // Track connectivity by ID independently of the connector geometry.
   delete child.sources;
  }
  // Shared sources branch from one continuous stem, so their lines aren't
  // painted on top of each other in the same generation gap or along a side rail.
  for(const [source,end] of directTrunks){
   v(source.x,source.y+cardHeight,end,sexColor[source.horse.性別]??lineColor);
  }
  for(const [rail,end] of railTrunks){
   v(rail.x,rail.y,end,sexColor[rail.source.horse.性別]??lineColor);
  }
  vertical.sort((a,b)=>a.at-b.at);
  horizontal.sort((a,b)=>a.at-b.at);
  dots.sort((a,b)=>a.y-b.y);
  joints.sort((a,b)=>a.y-b.y);
  return {target,nodes,rows,vertical,horizontal,dots,joints,edges,
   bounds:{left:minX-14,top:-30,right:maxX+14,bottom:y+10}};
 }
 function lowerBound(items,value,key){
  let left=0,right=items.length;
  while(left<right){
   const middle=Math.floor((left+right)/2);
   if(items[middle][key]<value)left=middle+1;
   else right=middle;
  }
  return left;
 }

 const api={layout,lowerBound,cardWidth,cardHeight};
 if(typeof module!=='undefined')module.exports=api;
 else root.SH4PedigreeLayout=api;
})(globalThis);
