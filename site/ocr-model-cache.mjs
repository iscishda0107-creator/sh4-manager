// Cache only the two public model archives. The cache has one slot per model per site.
const modelFiles = ['PP-OCRv6_medium_det.tar', 'PP-OCRv6_medium_rec.tar'];
const modelVersion = /^[a-f0-9]{40}-[a-f0-9]{64}$/;
const versionHeader = 'x-sh4-model-version';
const headroomBytes = 200 * 1024 * 1024;

export function createModelCache(base, environment = globalThis) {
  const fetchResource = environment.fetch.bind(environment);
  const models = new Map(modelFiles.map(asset => [new URL('models/' + asset, base).href, asset]));
  const cacheName = 'sh4-ocr-models-v1:' + base.pathname;
  const entries = [];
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
    const asset = options === undefined && models.get(input);
    if (!asset) return fetchResource(input, options);

    const entry = { asset, source: 'fetch' };
    entries.push(entry);
    const revision = (await (versions ??= readVersions()))?.[asset];
    if (typeof revision !== 'string' || !modelVersion.test(revision)) {
      return fetchResource(input);
    }

    const versioned = new URL(input);
    versioned.searchParams.set('model', revision);
    let cache;
    try {
      cache = await environment.caches?.open(cacheName);
      const previous = await cache?.match(input);
      if (previous?.headers.get(versionHeader) === revision) {
        entry.source = 'model-cache';
        return previous;
      }
    } catch {
      // A blocked or unavailable cache falls back to an ordinary HTTP request.
      cache = undefined;
    }

    const response = await fetchResource(versioned.href);
    if (cache && response.status === 200 && response.url === versioned.href &&
      !response.headers.get('content-type')?.includes('text/html') &&
      await (capacity ??= hasCapacity())) {
      // The SDK already reads the complete archive as a buffer. Use those bytes
      // for the cache so a streaming clone cannot outlive this worker.
      const read = response.arrayBuffer.bind(response);
      response.arrayBuffer = async () => {
        const buffer = await read();
        try {
          await cache.put(input, new Response(buffer, {
            headers: { [versionHeader]: revision },
          }));
          entry.write = 'stored';
        } catch {
          entry.write = 'unavailable';
        }
        return buffer;
      };
    }
    return response;
  }

  return { fetch, entries };
}
