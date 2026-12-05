const scope = new URL(self.registration.scope);
const index = new URL('index.html', scope);
const shellPrefix = `fake-ms:${scope.pathname}:shell:`;
const shellCache = shellPrefix + SHELL_VERSION;
const tileCache = `fake-ms:${scope.pathname}:tiles`;
const shellAssets = new Set(PRECACHE_ASSETS.map(path => new URL(path, scope).href));
const tileHosts = /^(?:[a-c]\.)?(?:tile\.openstreetmap\.org|basemaps\.cartocdn\.com)$/;

self.addEventListener('install', event => {
  const requests = [...shellAssets].map(url => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(shellCache).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(shellPrefix) && key !== shellCache)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isAppPage = request.mode === 'navigate' && url.origin === scope.origin
    && (url.pathname === scope.pathname || url.pathname === index.pathname);
  if (isAppPage || shellAssets.has(url.href)) {
    event.respondWith((async () => {
      const cache = await caches.open(shellCache);
      return await cache.match(isAppPage ? index.href : url.href, { ignoreVary: true }) ?? fetch(request);
    })());
    return;
  }

  if (tileHosts.test(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(tileCache);
      const cached = await cache.match(request);
      if (cached) return cached;

      const response = await fetch(request);
      if (response.ok) {
        await cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    })());
  }
});
