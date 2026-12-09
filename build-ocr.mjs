import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const sdk = 'node_modules/@paddleocr/paddleocr-js/dist';
const output = 'site/vendor';
const ortDist = 'node_modules/onnxruntime-web/dist';
const wasmName = 'ort-wasm-simd-threaded.jsep.wasm';
const wasmVersion = createHash('sha256').update(await readFile(ortDist + '/' + wasmName)).digest('hex');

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
const workerEntries = assets.filter(file => /^worker-entry-.+\.js$/.test(file));
if (workerEntries.length !== 1) throw new Error('Expected one PaddleOCR worker entry');
// The pinned SDK does not expose the recognition-only path through its worker.
const workerEntry = workerEntries[0];
const workerSource = await readFile(sdk + '/assets/' + workerEntry, 'utf8');
const predictAnchor = 'return ocr.predict(sources, payload.params || {});';
const adapterAnchor = '    if (!adapter) {';
if (workerSource.split(predictAnchor).length !== 2 || workerSource.split(adapterAnchor).length !== 2) {
  throw new Error('Review the PaddleOCR worker adapter before upgrading the SDK');
}
const extendedWorker = workerSource
  .replace(predictAnchor, 'if (payload.params?.sh4DirectRegions) return recognizeRegions(ocr, sources);\n    ' + predictAnchor)
  .replace(adapterAnchor, '    if (!adapter || adapter.info?.isFallbackAdapter === true || adapter.isFallbackAdapter === true) {');
const extendedEntry = 'sh4-' + workerEntry;
await writeFile(output + '/assets/' + extendedEntry,
  "import { recognizeRegions } from '../../ocr-direct.mjs?v=1';\n" + extendedWorker);
await writeFile(
  output + '/profiled-worker.mjs',
  `import ${JSON.stringify('./assets/' + extendedEntry)};
import { createModelCache } from '../ocr-model-cache.mjs?v=3';

const modelCache = createModelCache(new URL('../', self.location.href), self, ${JSON.stringify(wasmVersion)});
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
  self.postMessage({ kind: 'sh4-init-profile', resources, modelCache: modelCache.entries, runtimeCache: modelCache.runtime, workerCrossOriginIsolated: self.crossOriginIsolated });
});
`,
);
for (const extension of ['mjs', 'wasm']) {
  const file = 'ort-wasm-simd-threaded.jsep.' + extension;
  await copyFile(ortDist + '/' + file, output + '/' + file);
}
