// Cache the public models and WASM, with one slot per asset per site.
const modelFiles = ['PP-OCRv6_medium_det.tar', 'PP-OCRv6_medium_rec.tar'];
const modelVersion = /^[a-f0-9]{40}-[a-f0-9]{64}$/;
const wasmFile = 'ort-wasm-simd-threaded.jsep.wasm';
const versionHeader = 'x-sh4-model-version';
const headroomBytes = 200 * 1024 * 1024;

export function createModelCache(base, environment = globalThis, wasmVersion) {
  const fetchResource = environment.fetch.bind(environment);
  const models = new Map(modelFiles.map(asset => [new URL('models/' + asset, base).href, asset]));
  const cacheName = 'sh4-ocr-models-v1:' + base.pathname;
  const wasmURL = new URL('vendor/' + wasmFile, base).href;
  const entries = [], runtime = [];
  let versions;
  let capacity;

  async function readVersions() {
    try {
      const response = await fetchResource(new URL('models/versions.json', base), { cache: 'no-cache' });
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  }

  async function hasCapacity() {
    try {
      const estimate = await environment.navigator?.storage?.estimate?.();
      if (Number.isFinite(estimate?.quota) && Number.isFinite(estimate?.usage)) {
        return estimate.quota - estimate.usage >= headroomBytes;
      }
    } catch {
      return false;
    }
    return false;
  }

  async function fetch(input, options) {
    const url = input instanceof URL ? input.href : input;
    // ORT asks for this same-origin binary with credentials: 'same-origin'.
    const wasm = url === wasmURL && /^[a-f0-9]{64}$/.test(wasmVersion ?? '') &&
      (!options || (Object.keys(options).length === 1 && options.credentials === 'same-origin'));
    const asset = wasm ? wasmFile : options === undefined && models.get(url);
    if (!asset) return fetchResource(input, options);

    const entry = { asset, source: 'fetch' };
    (wasm ? runtime : entries).push(entry);
    const revision = wasm ? wasmVersion : (await (versions ??= readVersions()))?.[asset];
    if (typeof revision !== 'string' || (!wasm && !modelVersion.test(revision))) {
      return fetchResource(input, options);
    }

    const versioned = new URL(url);
    versioned.searchParams.set(wasm ? 'runtime' : 'model', revision);

    let cache;
    try {
      cache = await environment.caches?.open(cacheName);
      const previous = await cache?.match(url);
      if (previous?.headers.get(versionHeader) === revision) {
        entry.source = wasm ? 'runtime-cache' : 'model-cache';
        return previous;
      }
    } catch {
      // A blocked or unavailable cache falls back to an ordinary HTTP request.
      cache = undefined;
    }

    const response = await fetchResource(versioned.href, options);
    const contentType = response.headers.get('content-type') ?? '';
    if (cache && response.status === 200 && response.url === versioned.href &&
      !contentType.includes('text/html') && (!wasm || contentType.startsWith('application/wasm')) &&
      await (capacity ??= hasCapacity())) {
      async function readAndStore(read) {
        const buffer = await read();
        try {
          const headers = { [versionHeader]: revision };
          if (wasm) headers['content-type'] = contentType;
          await cache.put(url, new Response(buffer, { headers }));
          entry.write = 'stored';
        } catch {
          entry.write = 'unavailable';
        }
        return buffer;
      }
      const read = response.arrayBuffer.bind(response);
      // ONNX Runtime uses instantiateStreaming, which consumes the response
      // directly. Keep the required WASM media type when returning the bytes.
      if (wasm) return new Response(await readAndStore(read), {
        headers: { 'content-type': contentType },
      });
      // The OCR SDK already reads each model as a buffer.
      response.arrayBuffer = () => readAndStore(read);
    }
    return response;
  }

  return { fetch, entries, runtime };
}
