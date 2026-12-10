const CACHE = 'sh4-shell-v15';
const scope = new URL(self.registration.scope);
const index = new URL('index.html', scope);
const shell = new Set([index.href, ...[
  'app.js?v=13', 'model.js?v=6', 'running-style.js?v=4', 'manifest.webmanifest', 'icon.svg',
].map(path => new URL(path, scope).href)]);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll([...shell].map(url => new Request(url, { cache:'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('sh4-shell-') && key !== CACHE)
    .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

function cachedShellUrl(request) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && url.origin === scope.origin &&
      (url.pathname === scope.pathname || url.pathname === index.pathname)) return index.href;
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
