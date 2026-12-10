/* Bridge from browser OCR line polygons to the SH4 TSV interface. */
(function(root){
'use strict';
const base=new URL('.',typeof document==='undefined'?'file:///':document.currentScript.src);
function lineData(result){
 if(!result||!Array.isArray(result.items))throw Error('PaddleOCRの結果形式が不明です');
 const rows=[];
 for(const item of result.items){
  const text=String(item.text??'').replace(/[\t\r\n]+/g,' ').trim();
  const p=item.poly;
  if(!text||!Array.isArray(p)||p.length<4||!p.every(a=>Array.isArray(a)&&a.length>=2&&Number.isFinite(a[0])&&Number.isFinite(a[1])))continue;
  const xs=p.map(a=>a[0]),ys=p.map(a=>a[1]);const x=Math.floor(Math.min(...xs)),y=Math.floor(Math.min(...ys)),w=Math.max(1,Math.ceil(Math.max(...xs))-x),h=Math.max(1,Math.ceil(Math.max(...ys))-y);
  rows.push({text,x,y,w,h,score:Number.isFinite(item.score)?item.score:null});
 }
 rows.sort((a,b)=>a.y+a.h/2-(b.y+b.h/2)||a.x-b.x);
 const groups=[];
 for(const r of rows){const cy=r.y+r.h/2;let g=groups.at(-1);if(!g||Math.abs(cy-g.cy)>Math.max(5,Math.min(r.h,g.h)*.35)){g={cy,h:r.h,rows:[]};groups.push(g);}g.rows.push(r);}
 for(const g of groups)g.rows.sort((a,b)=>a.x-b.x);
 const header='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
 const tsv=[header,...groups.flatMap((g,i)=>g.rows.map((r,j)=>[5,1,1,1,i+1,j+1,r.x,r.y,r.w,r.h,r.score===null?-1:Math.round(100*r.score),r.text].join('\t')))].join('\n');
 return {text:groups.map(g=>g.rows.map(r=>r.text).join(' ')).join('\n'),tsv,lines:rows,metrics:result.metrics??null,runtime:result.runtime??null};
}
// PaddleOCR resizes detector input only and crops recognition from the original canvas.
function detectionSideLimit({width,height}, fast) {
 return fast && width*height>650000 ? 960 : 1280;
}
function consistentStats(items, summary) {
 const compact=value=>String(value??'').normalize('NFKC').replace(/\s+/g,'');
 const aggregate=compact(summary).match(/^(?:総合戦績)?(\d{1,4})戦(\d{1,4})勝$/);
 if(!aggregate||items.length!==10||items.some(item=>!Number.isFinite(item.score)||item.score<.90))return null;
 const texts=items.map(item=>compact(item.text));
 const rates=texts.slice(0,2);
 if(!rates.every(text=>/^\d{1,3}\.\d{2}%?$/.test(text)))return null;
 const totals=[0,0,0,0];
 for(const row of texts.slice(2)){
  if(!/^\d{1,3}(?:[-‐‑–—−]\d{1,3}){3}$/.test(row))return null;
  row.match(/\d+/g).forEach((n,i)=>{totals[i]+=Number(n);});
 }
 const starts=totals.reduce((a,b)=>a+b,0),wins=totals[0],seconds=totals[1];
 const rate=n=>(starts?Math.floor(n*10000/starts)/100:0).toFixed(2);
 if(starts!==Number(aggregate[1])||wins!==Number(aggregate[2])||
   Number(rates[0].replace('%',''))!==Number(rate(wins))||
   Number(rates[1].replace('%',''))!==Number(rate(wins+seconds)))return null;
 return texts;
}
function wasmThreads(isolated, cores){
 return isolated&&cores>=2?2:1;
}
async function fallbackToWasm(attempt, eligible, fallback) {
 try{return await attempt();}
 catch(error){if(!eligible())throw error;return fallback(error);}
}
async function create(version,onResult=()=>{},onInitialization=()=>{},options={}){
 const started=performance.now();
 const {PaddleOCR}=await import(new URL('vendor/paddleocr.mjs?v=2',base).href);
 if(!PaddleOCR?.create)throw Error('PaddleOCR SDKをロードできません');
 if(version!=='PP-OCRv6-medium')throw Error('未対応モデル');
 const importMs=Math.round(performance.now()-started);
 const numThreads=wasmThreads(root.crossOriginIsolated,root.navigator?.hardwareConcurrency);
 const batchSize=options.batchSize??1;
 const asset=n=>({url:new URL('models/'+n+'.tar',base).href});
 let disposed=false;
 let fastDetection=false, directRegions=null, fallbackReason='';
 async function launch(backend,from){
  const worker=new Worker(new URL('vendor/profiled-worker.mjs?v=6',base),{type:'module'});
  let instance;
  try {
   instance=await PaddleOCR.create({
    textDetectionModelName:'PP-OCRv6_medium_det',textDetectionModelAsset:asset('PP-OCRv6_medium_det'),
    textRecognitionModelName:'PP-OCRv6_medium_rec',textRecognitionModelAsset:asset('PP-OCRv6_medium_rec'),
    worker:{createWorker:()=>worker},textRecognitionBatchSize:batchSize,
    ortOptions:{backend,numThreads,wasmPaths:new URL('vendor/',base).href},
   });
   if(disposed)throw Error('PaddleOCRは停止済みです');
  } catch(error) {worker.terminate();throw error;}
  const summary=instance.getInitializationSummary?.();
  const profile={
   importMs,totalMs:Math.round(performance.now()-from),backend,
   detProvider:summary?.detProvider,recProvider:summary?.recProvider,
   batchSize,wasmThreadsRequested:numThreads,crossOriginIsolated:root.crossOriginIsolated===true,
  };
  if(fallbackReason)profile.fallbackReason=fallbackReason;
  if(Number.isFinite(summary?.elapsedMs))profile.workerInitializationMs=Math.round(summary.elapsedMs);
  const receiveProfile=({data})=>{
   if(data?.kind!=='sh4-init-profile')return;
   worker.removeEventListener('message',receiveProfile);
   profile.resources=data.resources;
   profile.modelCache=data.modelCache;
   profile.runtimeCache=data.runtimeCache;
   profile.workerCrossOriginIsolated=data.workerCrossOriginIsolated;
  };
  worker.addEventListener('message',receiveProfile);
  worker.postMessage({kind:'sh4-init-profile-request'});
  onInitialization(profile);
  return {instance,worker,usesGpu:[summary?.detProvider,summary?.recProvider].includes('webgpu')};
 }
 const preferredBackend=options.backend??'auto';
 let active=await fallbackToWasm(()=>launch(preferredBackend,started),
  ()=>preferredBackend!=='wasm'&&!!root.navigator?.gpu,error=>{
   fallbackReason='initialization: '+error.message;
   return launch('wasm',started);
  });
 return {
  async setParameters(params){
   fastDetection=params.fastDetection===true;
   directRegions=params.directRegions??null;
  },
  async recognize(c){
   if(disposed)throw Error('PaddleOCRは停止済みです');
   const sideLimit=detectionSideLimit(c,fastDetection);
   const params={textDetLimitSideLen:sideLimit,textDetLimitType:'max',textDetMaxSideLimit:1920,textRecScoreThresh:0};
   const predict=()=>directRegions
    ? active.instance.predict(directRegions,{sh4DirectRegions:true})
    : active.instance.predict(c,params);
   const result=await fallbackToWasm(predict,()=>active.usesGpu&&!disposed,async error=>{
    fallbackReason='inference: '+error.message;
    active.worker.terminate();
    active=await launch('wasm',performance.now());
    return predict();
   });
   const data=lineData(result[0]);
   if(directRegions){
    data.directRegions=result.map(r=>r.items[0]??{text:'',score:0});
    data.metrics={...data.metrics,recognizedCount:result.filter(r=>r.items.length).length};
   }
   data.runtime={...data.runtime,detectionSideLimit:directRegions?null:sideLimit,batchSize,wasmThreadsRequested:numThreads};
   if(fallbackReason)data.runtime.fallbackReason=fallbackReason;
   onResult(data);
   return {data};
  },
  async terminate(){if(!disposed){disposed=true;active.worker.terminate();}}
 };
}
const api={create,lineData,detectionSideLimit,wasmThreads,fallbackToWasm,consistentStats};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SH4Paddle=api;
})(typeof globalThis!=='undefined'?globalThis:this);
