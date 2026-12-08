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
