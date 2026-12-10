importScripts('release.js?v=2');
if (!self.SH4Release.allowed) throw new Error('Unexpected SH4 worker deployment path');
const scope = new URL(self.registration.scope);
const development=self.SH4Release.channel==='development';
const prefix=development?`sh4-dev-shell:${scope.pathname}:`:'sh4-shell-';
// A worker waiting to activate must not replace the active release's offline files.
const CACHE=`${prefix}v21:${self.SH4Release.version}`;
const index = new URL('index.html', scope);
const about = new URL('about.html', scope);
const shell = new Set([index.href, about.href, ...[
  'app.js?v=18', 'navigation.js?v=1', 'navigation.css?v=1', 'release.js?v=2', 'model.js?v=7', 'titles.js?v=1', 'theme.css?v=3', 'running-style.js?v=5', 'manifest.webmanifest', 'icon.svg',
].map(path => new URL(path, scope).href)]);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll([...shell].map(url => new Request(url, { cache:'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== CACHE)
    .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

function cachedShellUrl(request) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && url.origin === scope.origin) {
    if (url.pathname === scope.pathname || url.pathname === index.pathname) return index.href;
    if (url.pathname === about.pathname) return about.href;
  }
  return shell.has(url.href) ? url.href : null;
}

self.addEventListener('fetch', event => {
  const fallback = cachedShellUrl(event.request);
  if (!fallback) return;
  event.respondWith(fetch(event.request).catch(async error => {
    const saved = await caches.match(fallback, { cacheName:CACHE });
    if (saved) return saved;
    throw error;
  }));
});
