import { copyFile, mkdir, readdir } from 'node:fs/promises';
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
for (const file of await readdir(sdk + '/assets')) {
  if (file.endsWith('.js')) {
    await copyFile(sdk + '/assets/' + file, output + '/assets/' + file);
  }
}
for (const extension of ['mjs', 'wasm']) {
  const file = 'ort-wasm-simd-threaded.jsep.' + extension;
  await copyFile('node_modules/onnxruntime-web/dist/' + file, output + '/' + file);
}
