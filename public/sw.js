const VERSION = 'wordflow-open-shell-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './theme-init.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('wordflow-open-shell-') && key !== VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function remember(cache, request, response) {
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

async function pageResponse(request) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request, { cache: 'no-cache', signal: AbortSignal.timeout(4500) });
    if (!response.ok) return (await cache.match('./index.html')) || (await cache.match('./')) || response;
    return remember(cache, request, response);
  } catch {
    return (
      (await cache.match(request)) ||
      (await cache.match('./index.html')) ||
      (await cache.match('./')) ||
      new Response('当前处于离线状态，请先联网打开一次主页以缓存离线资源。', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    );
  }
}

async function assetResponse(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    return await remember(cache, request, await fetch(request));
  } catch (error) {
    const fallback = await caches.match(request);
    if (fallback) return fallback;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Strictly only intercept same-origin GET requests; never cache external BYOK API calls.
  if (url.origin !== self.location.origin) return;
  if (request.method !== 'GET' || url.pathname.endsWith('/sw.js')) return;
  event.respondWith(request.mode === 'navigate' ? pageResponse(request) : assetResponse(request));
});
