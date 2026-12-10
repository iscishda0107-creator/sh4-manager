const test = require('node:test');
const assert = require('node:assert/strict');

const version = 'sh4-import-medium-v01';

test('OCR scoring uses the original OCR values and preserves review and omission distinctions', async () => {
  const {checkOcr}=await import('../scripts/check-ocr.mjs');
  const diagnostic={version,pipeline:'v19',timing:{elapsedSeconds:8,initializationSeconds:2},results:[{
    file:'private-file.png',type:'titles',elapsedSeconds:6,ocrCalls:1,
    diagnostics:{width:691,height:2000,sourceWidth:327,sourceHeight:947},
    ocrEntries:[{馬名:'画像の馬',馬体重:'４５２',戴冠情報:'',獲得タイトル:'凱旋門賞\n大阪杯 [位置候補・要確認]'}],
    entries:[{馬名:'検証馬'}],
  }]};
  const checks=[
    {path:['馬名'],expected:'検証馬'},
    {path:['馬体重'],expected:'452'},
    {path:['獲得タイトル',1],expected:'大阪杯'},
    {path:['戴冠情報'],expected:''},
    {path:['世代数'],expected:''},
  ];
  const result=checkOcr(diagnostic,{images:[{index:1,type:'titles',checks}]});
  assert.deepEqual(result.results[0].originalSize,{width:327,height:947});
  assert.deepEqual(result.totals,{exact:2,review:1,missing:1,different:1});
  assert.equal(result.initialSeconds,2);
  assert.equal(result.results[0].source,'ocr');
  assert.doesNotMatch(JSON.stringify(result),/private-file|画像の馬|検証馬/);
});

test('OCR reports legacy source, observed screen and missing results separately', async () => {
  const {checkOcr}=await import('../scripts/check-ocr.mjs');
  const result=checkOcr({version,results:[{type:'titles',entries:[{馬名:'検証馬'}]}]},
    {images:[
      {index:1,type:'detail',checks:[{path:['馬名'],expected:'検証馬'}]},
      {index:2,type:'hallApt',checks:[{path:['芝'],expected:'S'}]},
    ]});
  assert.deepEqual(result.results.map(r=>[r.expectedType,r.type,r.source,r.originalSize]),[
    ['detail','titles','legacy',null],['hallApt',null,null,null],
  ]);
  assert.equal(result.imageCount,1);
  assert.equal(result.totals.missing,1);
  assert.equal(result.byType.detail.exact,1);
  assert.equal(result.byType.hallApt.missing,1);
  assert.deepEqual(result.screens,{exact:0,different:1,missing:1});
});

test('OCR compares results per image to spot missing and unexpected rows alongside correct field values', async () => {
  const {checkOcr}=await import('../scripts/check-ocr.mjs');
  const diagnostic={version,results:[
    {type:'list',ocrEntries:[{馬名:'テストホース'},{}],entries:[]},
    {type:'detail',entries:[]},
    {type:'list',ocrEntries:[]},
  ]};
  const result=checkOcr(diagnostic,{images:[
    {index:1,type:'list',entryCount:1,checks:[{path:['馬名'],expected:'テストホース'}]},
    {index:2,type:'detail',entryCount:1,checks:[]},
    {index:3,type:'list',entryCount:0,checks:[]},
    {index:4,type:'hallApt',entryCount:1,checks:[]},
  ]});
  assert.equal(result.totals.exact,1);
  assert.deepEqual(result.screens,{exact:3,different:0,missing:1});
  assert.deepEqual(result.entryCounts,{exact:1,short:1,extra:1,missing:1,missingRows:2,extraRows:1});
  assert.deepEqual(result.results.map(r=>r.observedEntryCount),[2,0,0,null]);
  assert.throws(()=>checkOcr(diagnostic,{images:[
    {index:1,type:'list',entryCount:0,checks:[{path:['馬名'],expected:'検証馬'}]},
  ]}),/照合項目が不正/);
});

test('OCR reference refuses duplicate fields so the same value cannot inflate a score', async () => {
  const {checkOcr}=await import('../scripts/check-ocr.mjs');
  assert.throws(()=>checkOcr({version,results:[]},{
    images:[{index:1,type:'list',checks:[
      {path:['馬名'],expected:'検証馬'}, {entry:1,path:['馬名'],expected:'テストホース'},
    ]}],
  }),/同じ照合項目/);
});

test('batch counts important fields per screen and keeps flagged matches separate', async () => {
  const {checkOcrBatch}=await import('../scripts/check-ocr.mjs');
  const diagnostic={version,results:[
    {type:'list',notes:['一覧2 馬名：合成馬 / 合成別馬（候補・要確認）'],ocrEntries:[
      {馬名:'別の合成馬'}, {馬名:'合成馬',状態:'種牡馬（候補・要確認）'},
    ]},
    {type:'detail',notes:[
      '馬名：合成馬 / 合成別馬（候補・要確認）',
      '獲得賞金：補助認識値（要確認）',
      '詳細戦績から補完（画像の総合値は未認識・要確認）：出走回数、勝率',
    ],ocrEntries:[
      {馬名:'合成馬',獲得賞金:'2500',脚質:'不明',出走回数:'12',勝利数:'4',詳細戦績:[{'1着':'1','2着':''}],追加欄:'42'},
    ]},
  ]};
  const reference={images:[
    {index:1,type:'list',checks:[
      {path:['馬名'],expected:'別の合成馬'}, {entry:2,path:['馬名'],expected:'合成馬'},
      {entry:2,path:['状態'],expected:'種牡馬'},
    ]},
    {index:2,type:'detail',checks:[
      {path:['馬名'],expected:'異なる合成馬'}, {path:['獲得賞金'],expected:'2500'},
      {path:['脚質'],expected:'追込'}, {path:['出走回数'],expected:'12'}, {path:['勝利数'],expected:'4'},
      {path:['詳細戦績',0,'1着'],expected:'1'}, {path:['詳細戦績',0,'2着'],expected:'0'}, {path:['追加欄'],expected:'42'},
    ]},
  ]};
  const [group]=checkOcrBatch([{diagnostic,reference,captureIds:{1:'mock-list',2:'mock-detail'}}]).groups;
  const [list,detail]=group.coverage.map(x=>x.identified.criticalFields);
  assert.deepEqual(list,{
    馬名:{exact:1,review:1,missing:0,different:0}, 状態:{exact:0,review:1,missing:0,different:0},
  });
  assert.deepEqual(detail,{
    馬名:{exact:0,review:0,missing:0,different:1}, 獲得賞金:{exact:0,review:1,missing:0,different:0},
    脚質:{exact:0,review:0,missing:0,different:1}, 戦績:{exact:2,review:1,missing:1,different:0},
  });
  assert.doesNotMatch(JSON.stringify(group),/合成馬|2500|mock-|追加欄/);
});

test('batch keeps platform and mode separate and replaces duplicate references in manifest order', async () => {
  const {checkOcrBatch}=await import('../scripts/check-ocr.mjs');
  const result=(type,value,elapsedSeconds,mode='fast',cached=false)=>({
    type,mode,elapsedSeconds,ocrCalls:1,file:'private-screen.png',
    diagnostics:{sourceWidth:691,sourceHeight:1300,cacheHit:cached},
    ocrEntries:[{馬名:value}],entries:[{馬名:'manually-edited'}],
  });
  const diagnostic=(results,timing={})=>({version,pipeline:'v33',engine:'medium',results,timing});
  const reference=index=>({images:[{index,type:'apt',entryCount:1,checks:[{path:['馬名'],expected:'実画像の検証馬'}]}]});
  const report=checkOcrBatch([
    {platform:'android',diagnostic:diagnostic([result('apt','実画像の検証馬',6)],{initializationSeconds:2}),reference:reference(1),captureIds:{1:'private-capture'}},
    {platform:'android',diagnostic:diagnostic([
      result('apt','実画像の検証馬',200),result('apt','',8),result('apt','実画像の検証馬',.01,'fast',true),
    ],{retry:true,resultIndices:[2,3],initializationSeconds:0}),reference:reference(2),captureIds:{1:'old-capture',2:'private-capture'}},
    {platform:'android',diagnostic:diagnostic([result('apt','実画像の検証馬',14,'precision')]),reference:reference(1),captureIds:{1:'private-capture'}},
    {platform:'iphone',diagnostic:diagnostic([result('apt','実画像の検証馬',12)]),reference:reference(1),captureIds:{1:'private-capture'}},
  ]);
  const [android,iphone]=report.groups;
  assert.equal(report.runs,4);
  assert.deepEqual(android.initializationSeconds,{count:2,min:0,median:1,p95:2,max:2});
  assert.equal(android.duplicateReferences,1);
  const fast=android.performance.find(x=>x.mode==='fast');
  assert.deepEqual(fast.imageSeconds,{count:2,min:6,median:7,p95:8,max:8});
  assert.equal(fast.reused,1);
  assert.deepEqual(fast.originalWidths,[691]);
  assert.equal(fast.knownCaptures,1);
  assert.equal(fast.unknownCaptureObservations,1);
  assert.deepEqual(android.coverage.map(x=>[x.mode,x.identified.images,x.identified.fields]),[
    ['fast',1,{exact:0,review:0,missing:1,different:0}],
    ['precision',1,{exact:1,review:0,missing:0,different:0}],
  ]);
  assert.equal(iphone.coverage[0].identified.fields.exact,1);
  assert.doesNotMatch(JSON.stringify(report),/private|実画像の検証馬|manually-edited/);
});

test('batch separates unidentified comparisons and rejects invalid capture indexes', async () => {
  const {checkOcrBatch}=await import('../scripts/check-ocr.mjs');
  const diagnostic={version,results:[{type:'apt',entries:[]}]};
  const reference={images:[{index:1,type:'detail',entryCount:1,checks:[]},{index:2,type:'apt',entryCount:1,checks:[]}]};
  const [group]=checkOcrBatch([{diagnostic,reference}]).groups;
  assert.equal(group.platform,'unknown');
  assert.equal(group.pipeline,null);
  assert.equal(group.performance[0].mode,'unknown');
  assert.equal(group.coverage[0].identified.images,0);
  assert.equal(group.coverage[0].unidentified.screens.different,1);
  assert.equal(group.coverage[0].unidentified.rows.short,1);
  assert.equal(group.coverage[1].unidentified.rows.missing,1);
  assert.throws(()=>checkOcrBatch([{diagnostic,reference,captureIds:{3:'synthetic'}}]),/画像番号/);
});

test('batch compares actual detection and recognition providers and keeps cache hits out of inference timings', async () => {
  const {checkOcrBatch}=await import('../scripts/check-ocr.mjs');
  const gpu={detProvider:'webgpu',recProvider:'webgpu',requestedBackend:'auto'};
  const wasm={detProvider:'wasm',recProvider:'wasm',requestedBackend:'auto'};
  const direct={detProvider:'',recProvider:'wasm',directRecognition:true};
  const image=(elapsedSeconds,runtimes,cacheHit=false)=>({
    type:'detail',mode:'fast',elapsedSeconds,ocrCalls:runtimes.length,
    diagnostics:{cacheHit},profile:{paddle:runtimes.map(runtime=>({runtime}))},
  });
  const [group]=checkOcrBatch([{diagnostic:{version,results:[
    image(2,[gpu]),image(8,[wasm,direct]),image(5,[gpu,wasm]),
    image(3,[direct]),image(.01,[gpu],true),image(9,[{recProvider:'private-provider'}]),
  ]}}]).groups;
  const [screen]=group.performance;
  assert.equal(screen.reused,1);
  assert.deepEqual(screen.byProvider.map(x=>[x.detectionProvider,x.recognitionProvider,x.imageSeconds.median,x.imageSeconds.count]),[
    ['webgpu','webgpu',2,1], ['wasm','wasm',8,1], ['mixed','mixed',5,1],
    ['none','wasm',3,1], ['unknown','unknown',9,1],
  ]);
  assert.doesNotMatch(JSON.stringify(group),/private-provider/);
});

test('batch measures single-image elapsed time independently from init and separates cache states', async () => {
  const {checkOcrBatch}=await import('../scripts/check-ocr.mjs');
  const recognized={type:'apt',elapsedSeconds:6,ocrCalls:2};
  const init={modelCache:[{source:'model-cache'},{source:'model-cache'}],runtimeCache:[{source:'fetch'}]};
  const run=(timing,results=[recognized])=>({diagnostic:{version,results,timing:{mode:'fast',...timing}}});
  const [group]=checkOcrBatch([
    run({initializationSeconds:4,elapsedSeconds:10,initializations:[init]}),
    run({initializationSeconds:5,elapsedSeconds:17,requestedImages:2,initializations:[init]},[recognized,recognized]),
    run({initializationSeconds:3,elapsedSeconds:9,initializations:[{...init,runtimeCache:[{source:'runtime-cache'}]}]}),
    run({initializationSeconds:0,elapsedSeconds:6,workerReused:true,ocrCalls:2,requestedImages:1,retry:true,resultIndices:[2]},[recognized,recognized]),
    run({initializationSeconds:0,elapsedSeconds:.02,workerReused:true,ocrCalls:0,requestedImages:1},[
      {...recognized,ocrCalls:0,diagnostics:{cacheHit:true}},
    ]),
    run({initializationSeconds:0,elapsedSeconds:7,workerReused:true,ocrCalls:2,requestedImages:1,retry:true,resultIndices:[]}),
  ]).groups;
  assert.deepEqual(group.timingByCache.map(x=>[
    x.worker,x.mode,x.models,x.wasm,x.initializationSeconds.count,x.singleImageElapsedSeconds.median,
  ]),[
    ['initialized','fast','cache-storage','fetch',2,10],
    ['initialized','fast','cache-storage','cache-storage',1,9],
    ['reused','fast','unknown','unknown',2,6],
    ['no-ocr','fast','unknown','unknown',1,null],
  ]);
});
