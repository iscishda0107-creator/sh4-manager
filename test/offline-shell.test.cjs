const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const scope='https://example.test/sh4-manager/';
const source=fs.readFileSync(require.resolve('../site/sw.js'),'utf8');

function serviceWorker(fetchResource){
  const handlers=new Map(), cached={source:'cache'}, matches=[];
  vm.runInNewContext(source,{
    URL,fetch:fetchResource,
    self:{registration:{scope},addEventListener:(type,fn)=>handlers.set(type,fn)},
    caches:{match:async url=>{matches.push(url);return cached;}},
  });
  return {
    cached,matches,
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
  assert.deepEqual(sw.matches,[scope+'index.html',scope+'index.html']);
});

test('offline owner management shell does not replace OCR pages or unrelated requests', () => {
  const sw=serviceWorker(async()=>{throw Error('offline');});
  assert.equal(sw.request(scope+'import.html'),undefined);
  assert.equal(sw.request(scope+'models/PP-OCRv6_medium_det.tar','cors'),undefined);
  assert.equal(sw.request('https://other.example/sh4-manager/'),undefined);
  assert.equal(sw.request(scope,'navigate','POST'),undefined);
  assert.equal(sw.request(scope,'cors'),undefined);
});
