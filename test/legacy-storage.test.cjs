const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../site/model.js');

const newer = M.storageKeys.legacyHorses;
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
  assert.deepEqual(M.checkBackup(JSON.parse(storage.getItem(newer)))[1].配合元,[father.id]);
  assert.equal(storage.getItem(M.storageKeys.horses),null);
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

test('the development channel uses its own saved horses, draft, backup and preference keys', () => {
  const fs=require('node:fs'),vm=require('node:vm');
  const model=fs.readFileSync(require.resolve('../site/model.js'),'utf8');
  const preview=vm.createContext({location:{origin:'https://preview.example.test'}});
  const release=fs.readFileSync(require.resolve('../site/release.js'),'utf8');
  vm.runInContext(release,preview);
  vm.runInContext(model,preview);
  assert.equal(preview.SH4Release.allowed,true);
  assert.deepEqual({...preview.SH4.storageKeys},{
   horses:'sh4-dev-manager-v2',legacyHorses:'sh4-dev-manager-v1',breedingRecovery:'sh4-dev-breeding-recovery-v1',
   draft:'sh4-dev-import-draft-v1',backupDate:'sh4-dev-last-backup-v1',backupSnapshot:'sh4-dev-backup-snapshot-v1',
   skipManualRegistrationConfirmation:'sh4-dev-skip-manual-registration-confirmation-v1',
  });
  assert.equal(M.storageKeys.skipManualRegistrationConfirmation,'sh4-skip-manual-registration-confirmation-v1');
  const origin='https://iscishda0107-creator.github.io';
  const deployedPreview=vm.createContext({location:{origin,pathname:'/sh4-manager-dev/index.html'}});
  vm.runInContext(release,deployedPreview);
  vm.runInContext(model,deployedPreview);
  assert.equal(deployedPreview.SH4Release.allowed,true);
  assert.deepEqual({...deployedPreview.SH4.storageKeys},{...preview.SH4.storageKeys});
  for(const pathname of ['/sh4-manager/','/sh4-manager/sw.js','/sh4-manager-dev-copy/']){
   const wrongPath=vm.createContext({location:{origin,pathname}});
   vm.runInContext(release,wrongPath);
   assert.equal(wrongPath.SH4Release.allowed,false);
  }
  const old=new Map([['sh4-manager-v1:me','{"schema":1,"horses":[]}']]);
  assert.equal(preview.SH4.legacyRecords({getItem:key=>old.get(key)??null}).length,0);
});
