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
