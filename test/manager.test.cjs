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
