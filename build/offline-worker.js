const scope = new URL(self.registration.scope);
const index = new URL('index.html', scope);
const shellPrefix = `fake-ms:${scope.pathname}:shell:`;
const shellCache = shellPrefix + SHELL_VERSION;
const tileCache = `fake-ms:${scope.pathname}:tiles`;
const shellAssets = new Set(PRECACHE_ASSETS.map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  const requests = [...shellAssets].map(url => new Request(url, { cache: 'reload', credentials: 'same-origin' }));
  event.waitUntil(caches.open(shellCache).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key === tileCache || (key.startsWith(shellPrefix) && key !== shellCache))
      .map(key => caches.delete(key)));
    // Navigation preload lets the browser initiate the online navigation itself.
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.enable(); } catch { /* optional browser feature */ }
    }
    await self.clients.claim();
  })());
});

async function cached(url) {
  try {
    const cache = await caches.open(shellCache);
    return await cache.match(url, { ignoreVary: true });
  } catch {
    // An unavailable or corrupt Cache Storage must not break online access.
    return undefined;
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const app = request.mode === 'navigate' && url.origin === scope.origin
    && (url.pathname === scope.pathname || url.pathname === index.pathname);
  if (app) {
    event.respondWith((async () => {
      // Prefer the current authenticated online document, never a stale shell.
      // Return HTTP errors (including 401/403) rather than hiding them with an old page.
      try {
        const preload = await event.preloadResponse;
        return preload ?? await fetch(request);
      } catch (error) {
        const offline = await cached(index.href);
        if (offline) return offline;
        throw error;
      }
    })());
  } else if (shellAssets.has(url.href)) {
    event.respondWith((async () => (await cached(url.href)) ?? fetch(request))());
  }
});
