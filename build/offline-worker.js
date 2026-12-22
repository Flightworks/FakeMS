const scope = new URL(self.registration.scope);
const index = new URL('index.html', scope);
const shellPrefix = `fake-ms:${scope.pathname}:shell:`;
const shellCache = shellPrefix + SHELL_VERSION;
const tileCache = `fake-ms:${scope.pathname}:tiles`;
const shellAssets = new Set(PRECACHE_ASSETS.map(path => path === 'index.html' ? scope.href : new URL(path, scope).href));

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

// Cloudflare redirects index.html to the directory. WebKit rejects a followed
// redirect when a navigation is intercepted with redirect mode "manual".
function navigationResponse(response) {
  if (!response.redirected) return response;
  const final = new URL(response.url);
  if (final.origin !== scope.origin || ![scope.pathname, scope.pathname + 'index.html'].includes(final.pathname)) {
    return Response.error();
  }
  return new Response(response.body, {
    status: response.status, statusText: response.statusText, headers: response.headers,
  });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const app = request.mode === 'navigate' && url.origin === scope.origin
    && (url.pathname === scope.pathname || url.pathname === index.pathname);
  if (app) {
    event.respondWith((async () => {
      let response;
      try {
        response = (await event.preloadResponse) ?? await fetch(request);
      } catch (error) {
        const offline = await cached(scope.href);
        if (offline) return navigationResponse(offline);
        throw error;
      }
      // Only the protected Pages handler opts into a browser-level challenge.
      // A denied retry must stop here, never bounce back to login or cache.
      if (response.status === 401 && response.headers.get('X-Sigma-Recovery') === '1'
          && !url.search.startsWith('?__sigma_retry=1&') && url.search !== '?__sigma_retry=1') {
        return Response.redirect(scope.origin + '/_login-fakems' + url.search, 302);
      }
      return navigationResponse(response);
    })());
  } else if (url.href !== scope.href && shellAssets.has(url.href)) {
    event.respondWith((async () => (await cached(url.href)) ?? fetch(request))());
  }
});
