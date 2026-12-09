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
async function create(version,onResult=()=>{},onInitialization=()=>{}){
 const started=performance.now();
 const {PaddleOCR}=await import(new URL('vendor/paddleocr.mjs',base).href);
 if(!PaddleOCR?.create)throw Error('PaddleOCR SDKをロードできません');
 if(version!=='PP-OCRv6-medium')throw Error('未対応モデル');
 const importMs=Math.round(performance.now()-started);
 const asset=n=>({url:new URL('models/'+n+'.tar',base).href});
 const worker=new Worker(new URL('vendor/profiled-worker.mjs?v=3',base),{type:'module'});
 let instance;
 try {
  instance=await PaddleOCR.create({textDetectionModelName:'PP-OCRv6_medium_det',textDetectionModelAsset:asset('PP-OCRv6_medium_det'),textRecognitionModelName:'PP-OCRv6_medium_rec',textRecognitionModelAsset:asset('PP-OCRv6_medium_rec'),worker:{createWorker:()=>worker},textRecognitionBatchSize:1,ortOptions:{backend:'wasm',numThreads:1,wasmPaths:new URL('vendor/',base).href}});
 } catch(error) {
  worker.terminate();
  throw error;
 }
 const elapsed=instance.getInitializationSummary?.()?.elapsedMs;
 const profile={importMs,totalMs:Math.round(performance.now()-started)};
 if(Number.isFinite(elapsed))profile.workerInitializationMs=Math.round(elapsed);
 const receiveProfile=({data})=>{
  if(data?.kind!=='sh4-init-profile')return;
  worker.removeEventListener('message',receiveProfile);
  profile.resources=data.resources;
  profile.modelCache=data.modelCache;
  profile.runtimeCache=data.runtimeCache;
 };
 worker.addEventListener('message',receiveProfile);
 worker.postMessage({kind:'sh4-init-profile-request'});
 onInitialization(profile);
 let disposed=false;
 let fastDetection=false;
 return {
  async setParameters(params){fastDetection=params.fastDetection===true;},
  async recognize(c){
   if(disposed)throw Error('PaddleOCRは停止済みです');
   const sideLimit=detectionSideLimit(c,fastDetection);
   const [result]=await instance.predict(c,{
    textDetLimitSideLen:sideLimit,textDetLimitType:'max',textDetMaxSideLimit:1920,textRecScoreThresh:0
   });
   const data=lineData(result);
   data.runtime={...data.runtime,detectionSideLimit:sideLimit};
   onResult(data);
   return {data};
  },
  async terminate(){if(!disposed){disposed=true;await instance.dispose();}}
 };
}
const api={create,lineData,detectionSideLimit};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SH4Paddle=api;
})(typeof globalThis!=='undefined'?globalThis:this);
