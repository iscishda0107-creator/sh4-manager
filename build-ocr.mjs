import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const sdk = 'node_modules/@paddleocr/paddleocr-js/dist';
const output = 'site/vendor';
const ortDist = 'node_modules/onnxruntime-web/dist';
const wasmName = 'ort-wasm-simd-threaded.jsep.wasm';
const wasmVersion = createHash('sha256').update(await readFile(ortDist + '/' + wasmName)).digest('hex');

await mkdir(output + '/assets', { recursive: true });
// The browser always supplies a worker. Keep the SDK transport and option handling,
// but leave OpenCV and the inference runtime in the separate worker bundle.
const sdkSource = await readFile(sdk + '/index.mjs', 'utf8');
const localRunner = `class PaddleOCR extends OcrPipelineRunner {
  constructor(options) {
    super({
      ...options,
      ensureServedFromHttp,
      sourceToMat
    });
  }`;
const runnerSelection = `const instance = workerOptions.enabled ? createWorkerBackedPaddleOCR(resolvedOptions, {
      createWorker: workerOptions.createWorker ?? void 0
    }) : new PaddleOCR({
      ...resolvedOptions,
      fetch: options.fetch
    });`;
const fetchCheck = 'if (workerOptions.enabled && options.fetch) {';
if ([localRunner, runnerSelection, fetchCheck].some(anchor => sdkSource.split(anchor).length !== 2)) {
  throw new Error('Review the PaddleOCR browser entry before upgrading the SDK');
}
const clientSource = sdkSource.replace(localRunner, 'class PaddleOCR {')
  .replace(fetchCheck, `if (!workerOptions.enabled) throw new Error("SH4 requires a Web Worker for OCR.");
    if (options.fetch) {`)
  .replace(runnerSelection, `const instance = createWorkerBackedPaddleOCR(resolvedOptions, {
      createWorker: workerOptions.createWorker ?? void 0
    });`);
const resolveSdk = createRequire(new URL('./' + sdk + '/index.mjs', import.meta.url)).resolve;
await build({
  stdin: { contents: clientSource, sourcefile: sdk + '/index.mjs', resolveDir: sdk },
  outfile: output + '/paddleocr.mjs',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  external: ['fs', 'path'],
  minify: true,
  legalComments: 'linked',
  plugins: [{
    name: 'ocr-worker-only-dependencies',
    setup(build) {
      build.onResolve({ filter: /^(?:@techstark\/opencv-js|clipper-lib)$/ }, ({ path }) => ({
        path: resolveSdk(path), sideEffects: false,
      }));
    },
  }],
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
