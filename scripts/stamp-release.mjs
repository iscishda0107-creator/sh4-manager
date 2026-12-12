import { readFile, rm, writeFile } from 'node:fs/promises';

const [tag] = process.argv.slice(2);
if (!/^v[1-9]\d*\.\d+\.\d+$/.test(tag ?? '')) {
  throw new Error('Use a production version tag such as v1.0.0.');
}
const metadata = {
  channel: 'production', version: tag.slice(1), label: '正式公開版',
};
const releasePath = 'site/release.js';
const source = await readFile(releasePath, 'utf8');
const metadataLine = /const metadata=\{"channel":"development",[^\n]+\};/;
if (!metadataLine.test(source)) throw new Error('Expected the development metadata in ' + releasePath);
await writeFile(releasePath, source.replace(metadataLine, () => 'const metadata=' + JSON.stringify(metadata) + ';'));
for (const page of ['index.html','import.html','about.html','sw.js']) {
  const path = 'site/' + page;
  const html = await readFile(path, 'utf8');
  if (!html.includes('release.js?v=18')) throw new Error('Expected a versioned release script in ' + path);
  const stamped=html.replaceAll('release.js?v=18', 'release.js?v=' + tag);
  await writeFile(path, stamped.replace(/<script src="sample-horses\.js\?v=\d+"><\/script>/g, ''));
}
await rm('site/sample-horses.js');
