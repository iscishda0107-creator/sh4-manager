import { readFile, writeFile } from 'node:fs/promises';

const [tag] = process.argv.slice(2);
if (!/^v[1-9]\d*\.\d+\.\d+$/.test(tag ?? '')) {
  throw new Error('Use a production version tag such as v1.0.0.');
}
const metadata = {
  channel: 'production', version: tag.slice(1), label: '正式公開版', allowed: true,
};
await writeFile('site/release.js', 'globalThis.SH4Release=Object.freeze(' + JSON.stringify(metadata) + ');\n');
for (const page of ['index.html','import.html','sw.js']) {
  const path = 'site/' + page;
  const source = await readFile(path, 'utf8');
  if (!source.includes('release.js?v=1')) throw new Error('Expected a versioned release script in ' + path);
  await writeFile(path, source.replaceAll('release.js?v=1', 'release.js?v=' + tag));
}
