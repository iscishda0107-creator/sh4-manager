const scope = new URL(self.registration.scope);
const page = new URL('index.html', scope);
const cacheName = 'sh4-move-notice-v1';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(page, {cache:'reload'});
    if (!response.ok || !(await response.clone().text()).includes('name="sh4-page" content="moved"')) {
      throw Error('The SH4 migration notice is unavailable.');
    }
    await (await caches.open(cacheName)).put(page, response);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.mode !== 'navigate' || url.origin !== scope.origin ||
      !url.pathname.startsWith(scope.pathname)) return;
  event.respondWith(fetch(request).catch(async error => {
    const saved = await caches.match(page, {cacheName});
    if (saved) return saved;
    throw error;
  }));
});
