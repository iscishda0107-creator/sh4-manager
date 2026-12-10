const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { execFileSync } = require('node:child_process');
const vm = require('node:vm');

test('a stamped production release refuses the development Pages path', t => {
  const build = fs.mkdtempSync(path.join(tmpdir(), 'sh4-stamp-'));
  t.after(() => fs.rmSync(build, { recursive: true, force: true }));
  fs.mkdirSync(path.join(build, 'site'));
  const files = ['index.html', 'import.html', 'about.html', 'sw.js', 'release.js'];
  for (const file of [...files, 'sample-horses.js']) fs.copyFileSync(path.join(__dirname, '..', 'site', file), path.join(build, 'site', file));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'stamp-release.mjs'), 'v1.0.0'], { cwd: build });
  const read = file => fs.readFileSync(path.join(build, 'site', file), 'utf8');
  const origin = 'https://iscishda0107-creator.github.io';
  function loadRelease(pathname) {
    const context = { location: { origin, pathname } };
    vm.runInNewContext(read('release.js'), context);
    return context.SH4Release;
  }
  const published = loadRelease('/sh4-manager/');
  assert.equal(published.channel, 'production');
  assert.equal(published.version, '1.0.0');
  assert.equal(published.allowed, true);
  assert.equal(loadRelease('/sh4-manager-dev/').allowed, false);
  assert.equal(loadRelease('/sh4-manager-dev/sw.js').allowed, false);
  assert.doesNotMatch(read('index.html'), /sample-horses\.js/);
  assert.equal(fs.existsSync(path.join(build, 'site', 'sample-horses.js')), false);
  for (const file of files.slice(0, -1)) assert.match(read(file), /release\.js\?v=v1\.0\.0/);
});
