const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../site/model.js');

const newer = M.storageKeys.horses;
const me = 'sh4-manager-v1:me', sister = 'sh4-manager-v1:sister';
const record = (name,parents=[]) => JSON.stringify({
  schema:1, horses:[...parents,{...M.blank(),id:'horse',馬名:name,父:parents[0]?.id??''}],
});
function fixture(entries){
  const values=new Map(Object.entries(entries));
  return {
    getItem:key=>values.get(key)??null,
    setItem:(key,value)=>values.set(key,value),
  };
}

test('a single populated legacy dataset is copied with its original identifiers and pedigree', () => {
  const father={...M.blank(),id:'sire',馬名:'父テスト',性別:'牡'};
  const raw=record('検証馬',[father]);
  const storage=fixture({[sister]:raw,[me]:'{"schema":1,"horses":[]}'});
  const {source}=M.legacySelection(M.legacyRecords(storage));
  assert.equal(source.key,sister);
  M.copyLegacyRecords(storage,source);
  assert.equal(storage.getItem(newer),raw);
  assert.equal(storage.getItem(sister),raw);
  assert.equal(M.checkBackup(JSON.parse(storage.getItem(newer)))[1].父,father.id);
});

test('two populated legacy datasets require an explicit choice and leave both originals intact', () => {
  const first=record('検証馬一'), second=record('検証馬二');
  const storage=fixture({[me]:first,[sister]:second});
  const sources=M.legacyRecords(storage);
  assert.deepEqual(M.legacySelection(sources),{needsChoice:true});
  assert.equal(storage.getItem(newer),null);
  M.copyLegacyRecords(storage,sources[1]);
  assert.equal(storage.getItem(newer),second);
  assert.throws(()=>M.copyLegacyRecords(storage,sources[0]),/別の画面/);
  assert.deepEqual([storage.getItem(me),storage.getItem(sister)],[first,second]);
});

test('unreadable or changed legacy data cannot silently replace current data', () => {
  const damaged='invalid JSON';
  const storage=fixture({[me]:damaged,[sister]:record('検証馬')});
  const sources=M.legacyRecords(storage);
  assert.equal(sources[0].count,null);
  assert.deepEqual(M.legacySelection(sources),{needsChoice:true});
  assert.throws(()=>M.copyLegacyRecords(storage,sources[0]),SyntaxError);
  storage.setItem(sister,record('別タブの更新'));
  assert.throws(()=>M.copyLegacyRecords(storage,sources[1]),/別の画面/);
  assert.equal(storage.getItem(newer),null);
  assert.equal(storage.getItem(me),damaged);
});
