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
});

test('OCR reference refuses duplicate fields so the same value cannot inflate a score', async () => {
  const {checkOcr}=await import('../scripts/check-ocr.mjs');
  assert.throws(()=>checkOcr({version,results:[]},{
    images:[{index:1,type:'list',checks:[
      {path:['馬名'],expected:'検証馬'}, {entry:1,path:['馬名'],expected:'テストホース'},
    ]}],
  }),/同じ照合項目/);
});
