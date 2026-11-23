importScripts('./version.js');

const CACHE_NAME = `aviation-briefing-shell-v${self.AVIATION_BRIEFING_VERSION}`;
const NSWC_CACHE_NAME = 'aviation-briefing-nswc-v1';
const APP_SHELL = [
  './index.html',
  './version.js',
  './styles.css',
  './app.js',
  './presets/index.json',
  './manifest.json',
  './icon.svg'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const existed = (await caches.keys()).includes(CACHE_NAME);
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(APP_SHELL.map(url => new Request(url, { cache: 'reload' })));
      const response = await cache.match('./presets/index.json');
      const catalog = response ? await response.json() : {};
      const files = Array.isArray(catalog.presets) ? catalog.presets
        .map(preset => preset?.file)
        .filter(file => typeof file === 'string' && /^[A-Za-z0-9_-]+\.json$/.test(file)) : [];
      await cache.addAll(files.map(file => new Request(`./presets/${file}`, { cache: 'reload' })));
    } catch (error) {
      if (!existed) await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith('aviation-briefing-shell-') && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method === 'GET' && url.origin === 'https://aro.lfv.se' && url.pathname === '/tor/nswc2aro.gif') {
    event.respondWith((async () => {
      const cache = await caches.open(NSWC_CACHE_NAME);
      const entries = await cache.keys();
      const previousKey = entries.find(key => key.url !== request.url);
      const previousImage = previousKey ? await cache.match(previousKey) : null;
      const cached = await cache.match(request);
      if (cached && !url.searchParams.has('refresh')) return cached;
      try {
        const response = await fetch(request);
        if (!response.ok && response.type !== 'opaque') return previousImage || response;
        // Keep the previous chart until the refreshed image is safely stored.
        await cache.put(request, response.clone());
        const oldEntries = (await cache.keys()).filter(key => key.url !== request.url);
        await Promise.all(oldEntries.map(key => cache.delete(key)));
        return response;
      } catch {
        return previousImage || cached || Response.error();
      }
    })());
    return;
  }
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (request.mode === 'navigate') {
      return (await cache.match('./index.html')) || Response.error();
    }
    const cached = await cache.match(request);
    if (cached) return cached;
    // Do not mix a newly published shell file into the active release.
    const scopePath = new URL(self.registration.scope).pathname;
    const relativePath = `.${url.pathname.slice(scopePath.length - 1)}`;
    if (APP_SHELL.includes(relativePath) || relativePath.startsWith('./presets/')) {
      return Response.error();
    }
    return fetch(request);
  })());
});
