const assert = require('node:assert/strict');
const test = require('node:test');

const base = new URL('https://example.test/sh4-manager/');
const asset = 'PP-OCRv6_medium_det.tar';
const model = new URL('models/' + asset, base).href;
const revision = 'a'.repeat(40) + '-' + 'b'.repeat(64);

function responseFor(url) {
  const response = new Response('model');
  // Mock an HTTP response's final URL.
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

async function modelText(response) {
  return new TextDecoder().decode(await response.arrayBuffer());
}

function fixture() {
  const calls = [];
  const stored = new Map();
  const cache = {
    match: async key => stored.get(key),
    put: async (key, response) => stored.set(key, response),
  };
  const environment = {
    fetch: async input => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/versions.json')) return Response.json({ [asset]: revision });
      return responseFor(url);
    },
    caches: { open: async () => cache },
    navigator: { storage: { estimate: async () => ({ quota: 1e9, usage: 10 }) } },
  };
  return { environment, cache, calls, stored };
}

test('a fresh worker reuses the cached model but still fetches other resources normally', async () => {
  const { createModelCache } = await import('../site/ocr-model-cache.mjs');
  const { environment, calls } = fixture();
  const first = createModelCache(base, environment);
  const second = createModelCache(base, environment);
  assert.equal(await modelText(await first.fetch(model)), 'model');
  assert.equal(await modelText(await second.fetch(model)), 'model');
  const other = new URL('vendor/runtime.wasm', base).href;
  await second.fetch(other);
  assert.deepEqual(calls, [
    new URL('models/versions.json', base).href, model + '?model=' + revision,
    new URL('models/versions.json', base).href, other,
  ]);
  assert.equal(first.entries[0].write, 'stored');
  assert.deepEqual(second.entries, [{ asset, source: 'model-cache' }]);
});

test('a model update replaces its old cache slot', async () => {
  const { createModelCache } = await import('../site/ocr-model-cache.mjs');
  const { environment, calls, stored } = fixture();
  stored.set(model, new Response('old model', { headers: { 'x-sh4-model-version': 'old' } }));
  await modelText(await createModelCache(base, environment).fetch(model));
  assert.equal(stored.size, 1);
  assert.equal(stored.get(model).headers.get('x-sh4-model-version'), revision);
  assert.ok(calls.includes(model + '?model=' + revision));
});

test('low storage and cache write failures keep model loading available', async () => {
  const { createModelCache } = await import('../site/ocr-model-cache.mjs');
  const { environment, cache, stored } = fixture();
  const estimate = environment.navigator.storage.estimate;
  environment.navigator.storage.estimate = async () => ({ quota: 1e9, usage: 999999999 });
  assert.equal(await modelText(await createModelCache(base, environment).fetch(model)), 'model');
  assert.equal(stored.size, 0);
  environment.navigator.storage.estimate = estimate;
  cache.put = async () => { throw new Error('QuotaExceededError'); };
  const worker = createModelCache(base, environment);
  assert.equal(await modelText(await worker.fetch(model)), 'model');
  assert.equal(worker.entries[0].write, 'unavailable');
});

test('a missing version manifest leaves the ordinary model URL usable', async () => {
  const { createModelCache } = await import('../site/ocr-model-cache.mjs');
  const { environment, stored } = fixture();
  environment.fetch = async input => String(input).endsWith('/versions.json')
    ? new Response(null, { status: 404 })
    : responseFor(String(input));
  const worker = createModelCache(base, environment);
  assert.equal((await worker.fetch(model)).url, model);
  assert.equal(stored.size, 0);
});

test('WASM reuses a matching runtime version with the streaming compiler media type', async () => {
  const { createModelCache } = await import('../site/ocr-model-cache.mjs');
  const { environment, stored } = fixture();
  const wasmURL = new URL('vendor/ort-wasm-simd-threaded.jsep.wasm',base);
  const version = 'c'.repeat(64);
  const calls = [];
  environment.fetch = async (input,options) => {
    calls.push([String(input),options]);
    const response = new Response('wasm', {headers:{'content-type':'application/wasm'}});
    Object.defineProperty(response,'url',{value:String(input)});
    return response;
  };
  const first=createModelCache(base,environment,version);
  const options={credentials:'same-origin'};
  assert.equal(await (await first.fetch(wasmURL,options)).text(),'wasm');
  const second=createModelCache(base,environment,version);
  const fromCache=await second.fetch(wasmURL,options);
  assert.equal(fromCache.headers.get('content-type'),'application/wasm');
  assert.equal(await fromCache.text(),'wasm');
  assert.equal(second.runtime[0].source,'runtime-cache');
  assert.deepEqual(calls,[[wasmURL.href+'?runtime='+version,options]]);

  const version2='d'.repeat(64);
  await createModelCache(base,environment,version2).fetch(wasmURL,options);
  assert.equal(stored.size,1);
  assert.equal(stored.get(wasmURL.href).headers.get('x-sh4-model-version'),version2);
});

test('WASM can compile while the cache is still writing its copy', { timeout: 2000 }, async () => {
  const { createModelCache } = await import('../site/ocr-model-cache.mjs');
  const { environment, cache } = fixture();
  const wasm = new Uint8Array([0,97,115,109,1,0,0,0]);
  const wasmURL = new URL('vendor/ort-wasm-simd-threaded.jsep.wasm',base);
  const release = Promise.withResolvers();
  const saved = Promise.withResolvers();
  environment.fetch = async input => {
    const response = new Response(wasm,{headers:{'content-type':'application/wasm'}});
    Object.defineProperty(response,'url',{value:String(input)});
    return response;
  };
  cache.put = async (url,response) => {
    await release.promise;
    saved.resolve(new Uint8Array(await response.arrayBuffer()));
  };
  const worker=createModelCache(base,environment,'a'.repeat(64));
  try {
    const { instance } = await WebAssembly.instantiateStreaming(worker.fetch(wasmURL));
    assert.ok(instance instanceof WebAssembly.Instance);
    assert.equal(worker.runtime[0].write,'pending');
  } finally {
    release.resolve();
  }
  assert.deepEqual(await saved.promise,wasm);
});
