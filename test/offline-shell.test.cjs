const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const scope='https://example.test/sh4-manager/';
const source=fs.readFileSync(require.resolve('../site/sw.js'),'utf8');

function serviceWorker(fetchResource,channel='production',version='1.0.0'){
  const handlers=new Map(), cached={source:'cache'}, matches=[],deleted=[],installed=[],cacheReads=[];
  vm.runInNewContext(source,{
    URL,Request,fetch:fetchResource,importScripts:()=>{},
    self:{SH4Release:{channel,version,allowed:true},registration:{scope},clients:{claim:async()=>{}},addEventListener:(type,fn)=>handlers.set(type,fn)},
    caches:{match:async (url,{cacheName})=>{matches.push(url);cacheReads.push(cacheName);return cached;},
      open:async name=>({addAll:async()=>installed.push(name)}),
      keys:async()=>['sh4-shell-v15','sh4-dev-shell:/sh4-manager/:v15','sh4-dev-shell:/another/:v15','sh4-ocr-models-v1:/sh4-manager/'],
      delete:async key=>deleted.push(key)},
  });
  return {
    cached,matches,deleted,installed,cacheReads,
    install(){let task;handlers.get('install')({waitUntil:promise=>task=promise});return task;},
    activate(){let task;handlers.get('activate')({waitUntil:promise=>task=promise});return task;},
    request(url,mode='navigate',method='GET'){
      let response;
      handlers.get('fetch')({request:{method,mode,url},respondWith:p=>response=p});
      return response;
    },
  };
}

test('owner management switches from the public root or index URL to the cached shell', async () => {
  const online={source:'network'};
  let connected=true;
  const sw=serviceWorker(async()=>{
    if(!connected)throw Error('offline');
    return online;
  });
  assert.equal(await sw.request(scope),online);
  assert.deepEqual(sw.matches,[]);
  connected=false;
  assert.equal(await sw.request(scope+'?launch=offline'),sw.cached);
  assert.equal(await sw.request(scope+'index.html?launch=offline'),sw.cached);
  assert.equal(await sw.request(scope+'about.html?launch=offline'),sw.cached);
  assert.deepEqual(sw.matches,[scope+'index.html',scope+'index.html',scope+'about.html']);
});

test('offline owner management shell does not replace OCR pages or unrelated requests', () => {
  const sw=serviceWorker(async()=>{throw Error('offline');});
  assert.equal(sw.request(scope+'import.html'),undefined);
  assert.equal(sw.request(scope+'models/PP-OCRv6_medium_det.tar','cors'),undefined);
  assert.equal(sw.request('https://other.example/sh4-manager/'),undefined);
  assert.equal(sw.request(scope,'navigate','POST'),undefined);
  assert.equal(sw.request(scope,'cors'),undefined);
});

test('offline owner management can load the versioned scripts referenced by its page', async () => {
  const html=fs.readFileSync(require.resolve('../site/index.html'),'utf8');
  const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(match=>match[1]);
  const styles=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(match=>match[1]);
  assert.ok(scripts.some(path=>path.startsWith('running-style.js?')));
  for(const channel of ['development','production']){
    const sw=serviceWorker(async()=>{throw Error('offline');},channel);
    const assets=[...scripts,...styles];
    const expected=assets.filter(path=>channel==='development'||!path.startsWith('sample-horses.js?'));
    for(const path of expected)assert.equal(await sw.request(scope+path,'cors'),sw.cached,path);
    if(channel==='production'){
      const sample=assets.find(path=>path.startsWith('sample-horses.js?'));
      assert.equal(sw.request(scope+sample,'cors'),undefined);
    }
    assert.deepEqual(sw.matches,expected.map(path=>scope+path));
  }
});

test('the development worker only cleans older development shells within its own scope',async()=>{
  const development=serviceWorker(async()=>{},'development');
  const production=serviceWorker(async()=>{},'production');
  await development.activate();
  await production.activate();
  assert.deepEqual(development.deleted,['sh4-dev-shell:/sh4-manager/:v15']);
  assert.deepEqual(production.deleted,['sh4-shell-v15']);
});

test('a waiting release installs in its own shell cache and the active worker keeps its fallback', async () => {
  const offline=async()=>{throw Error('offline');};
  const active=serviceWorker(offline,'production','1.0.0');
  const waiting=serviceWorker(offline,'production','1.0.1');
  await active.install();
  await waiting.install();
  assert.equal(active.installed.length,1);
  assert.equal(waiting.installed.length,1);
  assert.notEqual(active.installed[0],waiting.installed[0]);

  assert.equal(await active.request(scope),active.cached);
  assert.deepEqual(active.cacheReads,active.installed);
  assert.deepEqual(waiting.deleted,[]);
});
