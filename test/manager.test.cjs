const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../site/model.js');
const { lineData } = require('../site/paddle-adapter.js');

test('OCR updates only populated fields and cannot overwrite parent links or strength', () => {
  const existing = {
    ...model.blank(), 馬名: '既存馬', 父: 'parent', 強さコメント: '怪物上・上', 獲得賞金: '250',
  };
  const result = model.fromOCR({
    馬名: '既存馬',
    情報: { 父: 'other', 強さコメント: '潜在・下', 獲得賞金: '', 馬体重: '460' },
  }, existing);
  assert.equal(result.父, 'parent');
  assert.equal(result.強さコメント, '怪物上・上');
  assert.equal(result.獲得賞金, '250');
  assert.equal(result.馬体重, '460');
  assert.equal(existing.馬体重, '');
});

test('OCR only accepts complete running style names', () => {
  assert.equal(model.ocrRunningStyle('脚 ディープま'),'');
  assert.equal(model.ocrRunningStyle('脚質'),'');
  assert.equal(model.ocrRunningStyle('別項目 先行値'),'');
  assert.equal(model.ocrRunningStyle('脚 質：ディープまくり'),'ディープまくり');
  assert.equal(model.ocrRunningStyle('脚 直線一気'),'直線一気');
  assert.equal(model.ocrRunningStyle('自在'),'自在');
  const horse={...model.blank(),脚質:'逃げ'};
  assert.equal(model.fromOCR({情報:{脚質:model.ocrRunningStyle('脚 ディープま')}},horse).脚質,'逃げ');
});

test('new foal retires its parent and cannot introduce an ancestry cycle', () => {
  const sire = { ...model.blank(), id: 'sire', 馬名: '父馬', 性別: '牡' };
  const foal = { ...model.blank(), id: 'foal', 馬名: '仔馬', 性別: '牡', 父: sire.id };
  const records = model.save([sire], foal, { retireParents: true });
  assert.equal(records[0].状態, '殿堂馬');
  assert.deepEqual(model.checkBackup({ schema: 1, horses: records }), records);
  assert.throws(() => model.save(records, { ...records[0], 父: foal.id }), /循環/);
});

test('OCR line geometry maps to the TSV used by screenshot field extraction', () => {
  const item = (text, x, y) => ({
    text, score: 0.9, poly: [[x, y], [x + 30, y], [x + 30, y + 20], [x, y + 20]],
  });
  const data = lineData({ items: [item('100', 70, 10), item('賞金', 10, 10), item('現役馬', 10, 45)] });
  assert.equal(data.text, '賞金 100\n現役馬');
  assert.match(data.tsv, /5\t1\t1\t1\t2\t1\t10\t45\t30\t20\t90\t現役馬/);
});

test('standard OCR limits detection on large images while precision keeps its original limit', () => {
  const { detectionSideLimit } = require('../site/paddle-adapter.js');
  assert.equal(detectionSideLimit({ width: 1282, height: 1132 }, true), 960);
  assert.equal(detectionSideLimit({ width: 1282, height: 1132 }, false), 1280);
  assert.equal(detectionSideLimit({ width: 337, height: 756 }, true), 1280);
});

test('yellow title detection accepts taller rows and rejects long yellow bands', () => {
  const { yellowTitleBoxes } = require('../site/layout.js');
  const yellow = [245, 173, 70];
  const gray = [60, 60, 60];
  const pixel = (x, y) => (
    (x >= 33 && x <= 184 && y >= 20 && y <= 73) ||
    (x >= 190 && x <= 342 && y >= 100 && y <= 189) ||
    (x >= 348 && x <= 499 && y >= 200 && y <= 322)
  ) ? yellow : gray;
  assert.deepEqual(yellowTitleBoxes({ height: 360 }, pixel), [
    { x1: 33, x2: 184, y1: 20, y2: 73 },
    { x1: 190, x2: 342, y1: 100, y2: 189 },
  ]);
});

test('row scans keep the original border and title thresholds', () => {
  const {listRows, ruleLines, yellowTitleBoxes}=require('../site/layout.js');
  const dark=[60,60,60], pale=[220,220,220], blue=[45,88,135], yellow=[245,173,70];
  const card=(borderCount)=>(x,y)=>{
    if((y===50||y===190)&&x>=40&&x<40+borderCount*5)return pale;
    if(y>=73&&y<99&&x>=52&&x<=64)return blue;
    return dark;
  };
  assert.deepEqual(listRows({height:220},card(108),null),[{y:50,h:140}]);
  assert.deepEqual(listRows({height:220},card(107),null),[]);
  assert.deepEqual(listRows({height:220},()=>{throw Error('unnecessary card scan');},{type:'titles',idx:1}),[]);
  assert.deepEqual(listRows({height:220},card(108),{type:'hallApt',idx:0,y:20}),[{y:50,h:140}]);
  const rules=(x,y)=>y<2&&x>=38&&x<38+(y===0?67:68)*6?pale:dark;
  assert.deepEqual(ruleLines({height:4},rules),[1]);
  const tiles=(x,y)=>x>=41&&x<41+(y<30?64:65)&&y<65?yellow:dark;
  assert.deepEqual(yellowTitleBoxes({height:80},tiles),[{x1:33,x2:184,y1:30,y2:64}]);
});

test('a nearly complete title grid skips heading OCR only with matching title boxes', () => {
  const { pickTitleTab } = require('../site/layout.js');
  const tab = { y: 350, type: 'titles', hall: false };
  const other = { y: 950, type: 'apt', hall: false };
  const grid = { total: 64, matched: 63, verified: false, ambiguousColor: false };
  assert.deepEqual(pickTitleTab([tab, other], () => grid, () => true), {
    ...tab, ambiguous: false, evidence: 'titleGridNear',
  });
  assert.equal(pickTitleTab([tab], () => grid, () => false), null);
  assert.equal(pickTitleTab([tab], () => grid), null);
  assert.equal(pickTitleTab([tab], () => ({ ...grid, matched: 62 }), () => true), null);
  assert.equal(pickTitleTab([tab], () => ({ ...grid, ambiguousColor: true }), () => true), null);
  assert.equal(pickTitleTab([tab, { ...tab, y: 400 }], () => grid, () => true), null);
  assert.equal(pickTitleTab([other], () => grid, () => true), null);
  assert.equal(pickTitleTab([tab], () => ({ ...grid, matched: 64, verified: true })).evidence, 'titleGrid');
});

test('yellow title tiles tolerate orange glyph edges only with matching background bands', () => {
  const {titleTile}=require('../site/layout.js');
  const yellow=[245,173,70],orange=[170,109,65],gray=[74,74,74];
  const JPEG=(x,y)=>Math.abs(y-100)<=10&&x<52?orange:yellow;
  assert.deepEqual(titleTile(JPEG,0,100,true),{
    present:true,active:true,certain:true,ambiguous:false,
  });
  const oneBand=(x,y)=>y>=116?gray:JPEG(x,y);
  assert.deepEqual(titleTile(oneBand,0,100,true),{
    present:true,active:false,certain:false,ambiguous:true,
  });
  const orangeMiddle=(x,y)=>Math.abs(y-100)<=10&&x<70?orange:yellow;
  assert.equal(titleTile(orangeMiddle,0,100,true).ambiguous,true);
  assert.deepEqual(titleTile(JPEG,0,100,false),{
    present:true,active:false,certain:false,ambiguous:true,
  });
  assert.deepEqual(titleTile(()=>gray,0,100,true),{
    present:true,active:false,certain:true,ambiguous:false,
  });
});

test('title footer OCR is skipped only for a complete nearby button after a blank gap', () => {
  const { titleNavigationAfter } = require('../site/layout.js');
  const start = 1780;
  const top = start + 71;
  const bottom = top + 65;
  const background = [40, 40, 40];
  const border = [235, 235, 235];
  function sample({ crown = false, rightEdge = true, arrow = true } = {}) {
    return (x, y) => {
      if (crown && y >= start + 20 && y < start + 29 && x >= 40 && x < 88) return border;
      const horizontal = (y === top || y === bottom) && x >= 33 && x <= 657;
      const side = y > top && y < bottom && (x === 33 || (rightEdge && x === 657));
      const icon = arrow && x >= 614 && x <= 637 && Math.abs(y - (top + 32)) <= 12;
      return horizontal || side || icon ? border : background;
    };
  }
  const image = { height: top + 150 };
  assert.equal(titleNavigationAfter(image, sample(), start), top);
  assert.equal(titleNavigationAfter(image, sample({ crown: true }), start), null);
  assert.equal(titleNavigationAfter(image, sample({ rightEdge: false }), start), null);
  assert.equal(titleNavigationAfter(image, sample({ arrow: false }), start), null);
  assert.equal(titleNavigationAfter({ height: top + 50 }, sample(), start), null);
});

test('OCR updates flag conflicting identity and preview only changes that would be applied', () => {
  const horse = {
    ...model.blank(), id:'existing', 馬名:'テストホース', 性別:'牝', 世代数:'2', 毛色:'鹿毛',
    獲得賞金:'800', 父:'sire', 強さコメント:'潜在・下',
  };
  const candidate = {
    馬名:'テストホース',
    情報:{ 性別:'牡', 世代数:'２', 毛色:'', 獲得賞金:'900', 父:'other',
      強さコメント:'怪物上・上', 詳細戦績:[{ グレード:'SWBC', '1着':'0' }] },
  };
  assert.deepEqual(model.ocrIdentityDifferences(candidate,horse), ['性別']);
  assert.deepEqual(model.ocrChanges(candidate,horse).map(row=>row.field),
    ['性別','世代数','獲得賞金','SWBC 1着']);
  assert.equal(horse.獲得賞金,'800');
});

test('same-name screenshots stay separate when identity is ambiguous regardless of order', () => {
  const make = (imageIndex, 性別='') => ({name:'同名馬',imageIndex,info:{性別}});
  const sparse=make(0), colt=make(1,'牡'), filly=make(2,'牝');
  assert.deepEqual(model.ocrGroups([sparse,colt,filly]),[[sparse],[colt],[filly]]);
  assert.deepEqual(model.ocrGroups([filly,colt,sparse]),[[filly],[colt],[sparse]]);
  assert.deepEqual(model.ocrGroups([sparse,colt]),[[sparse,colt]]);
  assert.deepEqual(model.ocrGroups([sparse,make(0)]),[[sparse],[make(0)]]);
});

test('same-name stable and hall screenshots combine only within the same stage', () => {
  const make = (imageIndex, stage) => ({
    name:'同名馬', imageIndex, stage, info:{性別:'牡',世代数:'5',毛色:'鹿毛'},
  });
  const stable=make(0,'所有馬'), hall=make(1,'殿堂馬'), partial=make(2,'');
  const stableApt=make(3,'所有馬'), hallApt=make(4,'殿堂馬');
  assert.deepEqual(model.ocrGroups([stable,hall,partial,stableApt,hallApt]),
    [[stable,stableApt],[hall,hallApt],[partial]]);
  assert.deepEqual(model.ocrGroups([hallApt,partial,stableApt,hall,stable]),
    [[hallApt,hall],[partial],[stableApt,stable]]);
  assert.deepEqual(model.ocrGroups([stable,partial,stableApt]),[[stable,partial,stableApt]]);
});

test('saved horses and OCR candidates require confirmation across hall stages', () => {
  const horse={...model.blank(),馬名:'同名馬',状態:'殿堂馬'};
  assert.deepEqual(model.ocrIdentityDifferences({馬名:'同名馬',画面区分:'所有馬',情報:{}},horse),['状態']);
  assert.deepEqual(model.ocrIdentityDifferences({馬名:'同名馬',画面区分:'殿堂馬',情報:{}},horse),[]);
  assert.deepEqual(model.ocrIdentityDifferences({馬名:'同名馬',情報:{状態:'殿堂馬'}},
    {...horse,状態:'種牡馬'}),['状態']);
  assert.deepEqual(model.ocrIdentityDifferences({馬名:'同名馬',情報:{}},horse),[]);
});

test('conflicting OCR readings preserve saved values until one whole screenshot is selected', () => {
  const from = (source, prize, starts, wins, places) => ({source,info:{
    獲得賞金:prize, 毛色:'鹿毛', 出走回数:starts, 勝利数:wins,
    詳細戦績:[{グレード:'SWBC','1着':wins,'2着':places}],
  }});
  const oldReading=from('画像1','810','1','1','0');
  const newReading=from('画像2','910','2','1','1');
  const {info,conflicts}=model.combineOcrSources([oldReading,newReading]);
  assert.deepEqual(info,{毛色:'鹿毛'});
  assert.deepEqual(conflicts.map(c=>c.項目),['獲得賞金','戦績']);
  assert.deepEqual(conflicts[0].候補,[{値:'810',出典:['画像1']},{値:'910',出典:['画像2']}]);
  const draft={馬名:'テストホース',情報:info,矛盾:conflicts};
  const existing={...model.blank(),馬名:draft.馬名,獲得賞金:'1000',出走回数:'9'};
  assert.equal(model.fromOCR(model.chooseOcrValues(draft,new Map()),existing).獲得賞金,'1000');
  assert.equal(model.fromOCR(model.chooseOcrValues(draft,new Map()),existing).出走回数,'9');
  const selected=model.chooseOcrValues(draft,new Map([['獲得賞金',1],['戦績',0]]));
  assert.equal(selected.情報.獲得賞金,'910');
  assert.equal(selected.情報.出走回数,'1');
  assert.equal(selected.情報.詳細戦績[0]['2着'],'0');
  assert.deepEqual(draft.情報,{毛色:'鹿毛'});
});

test('complementary OCR readings combine and a verified zero title count raises disagreements', () => {
  const {info,conflicts}=model.combineOcrSources([
    {source:'画像1',info:{馬体重:'430',獲得タイトル:'',獲得タイトル件数:'0',詳細戦績:[{グレード:'SWBC','1着':'0','2着':''}]}},
    {source:'画像2',info:{世代数:'5',獲得タイトル:'大阪杯',獲得タイトル件数:'1',詳細戦績:[{グレード:'SWBC','1着':'0','2着':'1'}]}},
  ]);
  assert.deepEqual(info,{馬体重:'430',世代数:'5',詳細戦績:[{グレード:'SWBC','1着':'0','2着':'1'}]});
  assert.deepEqual(conflicts,[{項目:'獲得タイトル',候補:[{値:'',出典:['画像1']},{値:'大阪杯',出典:['画像2']}]}]);
});

test('pedigree visits all reachable generations and shows repeated ancestors once', () => {
  const make = (id,父='',母='') => ({id,父,母});
  const family = [
    make('g0','g1','aunt'),make('g1','g2'),make('aunt','g2','missing'),
    make('g2','g3'),make('g3','g4'),make('g4'),
    make('child','g0'),make('grandchild','child'),make('great','grandchild'),
    make('unrelated'),
  ];
  const tree=model.pedigree(family,'g0');
  assert.deepEqual(tree.ancestors.map(row=>row.map(h=>h.id)),[['g1','aunt'],['g2'],['g3'],['g4']]);
  assert.deepEqual(tree.descendants.map(row=>row.map(h=>h.id)),[['child'],['grandchild'],['great']]);
  assert.deepEqual(model.pedigree(family,'unknown'),{ancestors:[],descendants:[]});
});

test('titles use layout only when every active color and mapped slot agrees', () => {
  const { directTitleLabels } = require('../site/layout.js');
  const grid={verified:true,ambiguousColor:false,colorCertain:true,activeTitles:['A','B']};
  assert.deepEqual(directTitleLabels(grid,['B','A']),['B','A']);
  assert.equal(directTitleLabels(grid,['A','A']),null);
  assert.equal(directTitleLabels(grid,['A']),null);
  assert.equal(directTitleLabels(grid,['A','C']),null);
  for(const invalid of [{verified:false},{ambiguousColor:true},{colorCertain:false}]){
    assert.equal(directTitleLabels({...grid,...invalid},['A','B']),null);
  }
  assert.deepEqual(directTitleLabels({...grid,activeTitles:[]},[]),[]);
});

test('OCR WASM recovery runs once only for an eligible failure', async () => {
  const { fallbackToWasm, wasmThreads } = require('../site/paddle-adapter.js');
  assert.equal(await fallbackToWasm(async()=>41,()=>true,()=>42),41);
  const fail=async()=>{throw Error('GPU lost');};
  assert.equal(await fallbackToWasm(fail,()=>true,error=>error.message),'GPU lost');
  await assert.rejects(fallbackToWasm(fail,()=>false,()=>42),/GPU lost/);
  await assert.rejects(fallbackToWasm(fail,()=>true,fail),/GPU lost/);
  assert.equal(wasmThreads(false,8),1);
  assert.equal(wasmThreads(true,1),1);
  assert.equal(wasmThreads(true,8),2);
});

test('known numeric rows bypass detection only when confidence and overall totals agree', () => {
  const { consistentStats } = require('../site/paddle-adapter.js');
  const texts=['50.00%','75.00%','1-0-1-0','1-1-0-0',...Array(6).fill('0-0-0-0')];
  const cells=texts.map(text=>({text,score:.99}));
  assert.deepEqual(consistentStats(cells,'総合戦績4戦2勝'),texts);
  assert.equal(consistentStats(cells,'5戦2勝'),null);
  assert.equal(consistentStats(cells.map((v,i)=>i===0?{...v,text:'52.00%'}:v),'4戦2勝'),null);
  assert.equal(consistentStats(cells.map((v,i)=>i===5?{...v,score:.3}:v),'4戦2勝'),null);
  assert.equal(consistentStats(cells.map((v,i)=>i===5?{...v,text:'0000'}:v),'4戦2勝'),null);
});
