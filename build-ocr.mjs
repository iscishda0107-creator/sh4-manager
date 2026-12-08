import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const sdk = 'node_modules/@paddleocr/paddleocr-js/dist';
const output = 'site/vendor';

await mkdir(output + '/assets', { recursive: true });
await build({
  entryPoints: [sdk + '/index.mjs'],
  outfile: output + '/paddleocr.mjs',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  external: ['fs', 'path'],
  minify: true,
  legalComments: 'linked',
});
const assets = await readdir(sdk + '/assets');
for (const file of assets.filter(file => file.endsWith('.js'))) {
  await copyFile(sdk + '/assets/' + file, output + '/assets/' + file);
}
const workerEntries = assets.filter(file => /^worker-entry-.+\.js$/.test(file));
if (workerEntries.length !== 1) throw new Error('Expected one PaddleOCR worker entry');
await writeFile(
  output + '/profiled-worker.mjs',
  `import ${JSON.stringify('./assets/' + workerEntries[0])};
import { createModelCache } from '../ocr-model-cache.mjs?v=1';

const modelCache = createModelCache(new URL('../', self.location.href));
self.fetch = modelCache.fetch;

const assetNames = new Set([
  'PP-OCRv6_medium_det.tar', 'PP-OCRv6_medium_rec.tar',
  'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm',
]);
self.addEventListener('message', ({ data }) => {
  if (data?.kind !== 'sh4-init-profile-request') return;
  const resources = (performance.getEntriesByType?.('resource') ?? []).flatMap(entry => {
    const asset = new URL(entry.name).pathname.split('/').pop();
    if (!assetNames.has(asset)) return [];
    return [{
      asset,
      startMs: Math.round(entry.startTime),
      durationMs: Math.round(entry.duration),
      transferBytes: entry.transferSize,
      encodedBodyBytes: entry.encodedBodySize,
    }];
  });
  self.postMessage({ kind: 'sh4-init-profile', resources, modelCache: modelCache.entries });
});
`,
);
for (const extension of ['mjs', 'wasm']) {
  const file = 'ort-wasm-simd-threaded.jsep.' + extension;
  await copyFile('node_modules/onnxruntime-web/dist/' + file, output + '/' + file);
}
