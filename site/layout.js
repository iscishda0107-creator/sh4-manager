/* SH4 OCR v08: independent image-structure detector. No OCR, network or device identification. */
(function(root){'use strict';
function ranges(vals){let out=[],a=-1;for(let i=0;i<=vals.length;i++){if(vals[i]&&a<0)a=i;if(!vals[i]&&a>=0){out.push([a,i-1]);a=-1;}}return out;}
function tabCandidates(c,p,wide=false){let groups=[],height=Math.min(c.height-35,wide?Math.min(2200,c.height*.8):1050);for(let y=100;y<height;y++){let xs=[];for(let x=2;x<689;x+=3){let [r,g,b]=p(x,y);if(r>85&&r-g>Math.max(20,r*.18)&&r-b>Math.max(20,r*.18))xs.push(x);}if(xs.length<23||xs.length>72||xs.at(-1)-xs[0]>195)continue;let h={y,n:xs.length,center:(xs[0]+xs.at(-1))/2,width:xs.at(-1)-xs[0]+3};let a=groups.at(-1);if(a&&y-a.at(-1).y<=2)a.push(h);else groups.push([h]);}
let out=[];for(let g of groups){if(g.length<12||g.length>85)continue;let max=Math.max(...g.map(h=>h.n)),strong=g.filter(h=>h.n>=max*.85),center=strong.reduce((a,h)=>a+h.center,0)/strong.length,width=strong.reduce((a,h)=>a+h.width,0)/strong.length;let hall=width>145,step=hall?172.75:115.16,idx=Math.floor(center/step),y=g[0].y,ht=g.at(-1).y-y+1;let align=Math.abs(center-(idx+.5)*step);if(align>step*.23||width<step*.65||width>step*1.13)continue;
// Neighbor tabs must be predominantly neutral gray, excluding red section headings and trait badges.
let neutral=0,n=0;for(let yy=y+Math.floor(ht*.25);yy<=y+Math.floor(ht*.75);yy+=3){for(let x=5;x<686;x+=8){if(Math.abs(x-center)<step*.6)continue;let [r,g,b]=p(x,yy);n++;if(Math.max(r,g,b)-Math.min(r,g,b)<30&&r>=24&&r<=185)neutral++;}}let frac=neutral/Math.max(1,n);if(frac<.72)continue;
let type=(hall?['hallApt','hallStats','other','other']:['detail','titles','other','apt','other','other'])[idx]||'other';let score=frac*30+g.length*.6-align*.4-Math.abs(width-step)*.3;out.push({y,hall,idx,width,height:ht,type,score:Math.round(score*100)/100});}
return out.sort((a,b)=>a.y-b.y);}
function pickTab(candidates){let a=[...candidates];if(!a.length)return null; // Strongest tab strip; later red tabs may belong to traits.
a.sort((a,b)=>b.score-a.score);let best=a[0];return {...best,ambiguous:a.some((x,i)=>i>0&&x.type!==best.type&&best.score-x.score<4)};}
function tabLayout(c,p){return pickTab(tabCandidates(c,p));}
function ruleLines(c,p,threshold=105){
  const hits=[];
  const rule=(r,g,b)=>Math.min(r,g,b)>threshold&&Math.max(r,g,b)-Math.min(r,g,b)<38;
  for(let y=0;y<c.height;y++)hits.push(rowHasPixels(p,y,38,653,6,68,rule));
  return ranges(hits).map(([a,b])=>Math.round((a+b)/2));
}
function gridLines(c,p,y,count,threshold=105){const lines=ruleLines(c,p,threshold);let best=null,offset=count===17?421:159,anchor=y-offset;let candidates=lines.filter(v=>v>anchor+offset*.68&&v<anchor+offset*1.42);let steps=[61.8];for(let i=0;i<lines.length-1;i++){let d=lines[i+1]-lines[i];if(d>=42&&d<=87)steps.push(d);}
for(let step of new Set(steps)){let expected=anchor+offset*step/61.8;let starts=candidates.filter(v=>Math.abs(v-expected)<step*.58);if(count===17)for(let v of candidates.filter(v=>Math.abs(v-step-expected)<step*.58))starts.push(v-step);for(let a of starts){let found=[];for(let i=0;i<count;i++){let target=a+i*step, near=lines.filter(v=>Math.abs(v-target)<Math.max(8,step*.14)).sort((u,v)=>Math.abs(u-target)-Math.abs(v-target))[0];found.push(near??null);}let num=found.filter(v=>v!==null).length, interior=found.slice(1,-1).every(v=>v!==null);if(num!==count&&!(count===17&&num>=15&&interior))continue;let score=num*100-Math.abs(a-expected)*3-Math.abs(step-61.8)*.35-found.reduce((s,v,i)=>s+(v===null?0:Math.abs(v-a-i*step)*.5),0);if(!best||score>best.score)best={found,score,step};}}
if(!best)return threshold>70?gridLines(c,p,y,count,threshold===105?90:threshold===90?80:70):null;let a=best.found;if(a[0]===null)a[0]=Math.round(a[1]-best.step);if(a.at(-1)===null)a[a.length-1]=Math.round(a.at(-2)+best.step);if(a[0]<0||a.at(-1)>=c.height||a.some((v,i)=>i&&v<=a[i-1]))return null;return a;}
function rowHasPixels(pixel,y,start,end,step,needed,accept){
  let missesAllowed=Math.ceil((end-start)/step)-needed;
  // Once either limit is reached, the remaining pixels cannot change the result.
  for(let x=start;x<end;x+=step){
    const [r,g,b]=pixel(x,y);
    if(accept(r,g,b)){
      if(--needed===0)return true;
    }else if(--missesAllowed<0)return false;
  }
  return false;
}
const cardBorder=(r,g,b)=>r>130&&g>130&&b>130&&Math.max(r,g,b)-Math.min(r,g,b)<38;
const yellowTitle=(r,g,b)=>r>190&&g>115&&g<222&&b<145&&r>g+24&&g>b+28;
function listRows(c,p,knownTab){
  const tab=knownTab===undefined?tabLayout(c,p):knownTab;
  if(tab&&(tab.type!=='hallApt'||tab.idx!==0))return [];
  const hits=[];
  for(let y=0;y<c.height;y++)hits.push(rowHasPixels(p,y,40,650,5,108,cardBorder));
  const lines=ranges(hits).map(([a,b])=>Math.round((a+b)/2)),out=[];
  for(let i=0;i<lines.length-1;i++){
    const a=lines[i],b=lines[i+1],h=b-a;
    if(h<115||h>175)continue;
    let blue=0,pink=0;
    for(let yy=a+Math.round(h*.17);yy<a+Math.round(h*.35);yy+=2)for(let x=52;x<65;x+=2){
      const [r,g,b]=p(x,yy);
      if(b>r+15&&g>r+5)blue++;
      if(r>g+15&&b>g+10)pink++;
    }
    if(blue+pink>12)out.push({y:a,h});
  }
  if(!tab)return out;
  const belowTab=out.filter(a=>a.y>tab.y);
  return belowTab.length&&belowTab[0].y-tab.y>135?[]:belowTab;
}
function yellowTitleBoxes(c, pixel) {
  const boxes = [];
  for (const [x1, x2] of [[33,184],[190,342],[348,499],[506,657]]) {
    const hits = [];
    for(let y=0;y<c.height;y++)hits.push(rowHasPixels(pixel,y,x1+8,x2-5,1,65,yellowTitle));
    const bands = [];
    for (const [start, end] of ranges(hits)) {
      const previous = bands.at(-1);
      if (previous && start - previous[1] <= 8) previous[1] = end;
      else bands.push([start, end]);
    }
    // Rows with wrapped labels can be taller than single-line rows.
    for (const [y1, y2] of bands) {
      const height = y2 - y1 + 1;
      if (height >= 25 && height <= 104) boxes.push({ x1, x2, y1, y2 });
    }
  }
  return boxes.sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1);
}
function pickTitleTab(candidates, measureGrid, findBoxes) {
  const titles = candidates.filter(tab => tab.type === 'titles' && !tab.hall)
    .map(tab => ({ tab, grid: measureGrid(tab.y) }));
  const verified = titles.filter(({ grid }) => grid.verified);
  if (verified.length === 1) return { ...verified[0].tab, ambiguous: false, evidence: 'titleGrid' };
  if (verified.length || !findBoxes) return null;
  const near = titles.filter(({ tab, grid }) =>
    grid.total === 64 && grid.matched === 63 && !grid.ambiguousColor && findBoxes(tab.y));
  return near.length === 1 ? { ...near[0].tab, ambiguous: false, evidence: 'titleGridNear' } : null;
}
function titleTile(pixel, x, y, expected) {
  function count(rows) {
    const hits = { yellow:0, gray:0, warm:0 };
    for (const offset of rows) {
      for (let xx=x+12; xx<x+140; xx+=8) {
        const [r,g,b]=pixel(Math.round(xx),y+offset);
        if(r>190&&g>115&&g<222&&b<145&&r>g+24&&g>b+28)hits.yellow++;
        else if(r>=57&&r<=115&&Math.max(r,g,b)-Math.min(r,g,b)<18)hits.gray++;
        else if(r>110&&r-g>20&&g-b>15)hits.warm++;
      }
    }
    return hits;
  }
  const center=count([-10,-5,0,5,10]),upper=count([-20,-16]),lower=count([16,20]);
  const yellow=upper.yellow+lower.yellow,gray=upper.gray+lower.gray,warm=upper.warm+lower.warm;
  const active=expected&&yellow>=46&&warm<=3;
  // JPEG mixing around dark glyphs can add orange pixels to a yellow button.
  // Permit that only if the center and both separate background bands agree on yellow.
  const yellowBackground=active&&center.yellow>=52&&upper.yellow>=23&&lower.yellow>=23;
  return {
    present:center.gray+center.yellow>=52,
    active,
    certain:active||(yellow<=3&&warm<=3&&(!expected||gray>=46)),
    ambiguous:center.warm>=20&&!yellowBackground,
  };
}
// The list button has a light border on all four sides, a dark interior,
// and a light arrow near the right edge. Only accept it after a blank gap.
function titleNavigationAfter(c, pixel, start) {
  const bright = (x, y) => {
    const [r, g, b] = pixel(x, y);
    return Math.min(r, g, b) >= 145 && Math.max(r, g, b) - Math.min(r, g, b) < 42;
  };
  function horizontal(y) {
    let n = 0;
    for (let x = 47; x <= 643; x += 6) if (bright(x, y)) n++;
    return n >= 90;
  }
  function side(x, y) {
    for (let dx = 0; dx < 19; dx++) if (bright(x + dx, y)) return 1;
    return 0;
  }
  function isButton(top, bottom) {
    let left = 0, right = 0, dark = 0, arrow = 0;
    for (let n = 1; n <= 5; n++) {
      const y = Math.round(top + (bottom - top) * n / 6);
      left += side(26, y);
      right += side(646, y);
      for (let x = 250; x < 550; x += 10) {
        if (Math.max(...pixel(x, y)) < 95) dark++;
      }
      for (let x = 608; x <= 642; x += 2) if (bright(x, y)) arrow++;
    }
    return left >= 4 && right >= 4 && dark >= 140 && arrow >= 12;
  }
  function hasContent(top) {
    for (let y = start; y < top - 3; y++) {
      let ink = 0;
      for (let x = 34; x <= 657; x++) {
        const [r, g, b] = pixel(x, y);
        if (Math.max(r, g, b) >= 115 && ++ink >= 5) return true;
      }
    }
    return false;
  }
  for (let top = start + 14; top <= start + 118 && top + 55 < c.height; top++) {
    if (!horizontal(top)) continue;
    for (let bottom = top + 55; bottom <= top + 77 && bottom < c.height; bottom++) {
      if (horizontal(bottom) && isButton(top, bottom) && !hasContent(top)) return top;
    }
  }
  return null;
}
function directTitleLabels(grid, labels) {
  if (!grid.verified || grid.ambiguousColor || !grid.colorCertain ||
      labels.some(label => !label) || new Set(labels).size !== labels.length ||
      grid.activeTitles.length !== labels.length ||
      !labels.every(label => grid.activeTitles.includes(label))) return null;
  return labels;
}
root.SH4Layout={tabCandidates,tabLayout,pickTab,ruleLines,gridLines,listRows,yellowTitleBoxes,pickTitleTab,titleTile,titleNavigationAfter,directTitleLabels};if(typeof module!=='undefined')module.exports=root.SH4Layout;
})(typeof globalThis!=='undefined'?globalThis:this);
