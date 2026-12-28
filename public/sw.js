const CACHE_NAME = 'meridiana-cache-v5';
const CORE_ASSETS = [
  './',
  './index.html',
  './lab/',
  './lab/index.html',
  './manifest.webmanifest',
  './favicon.ico',
  './fonts/outfit-latin.woff2',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(CORE_ASSETS);
  const htmlRes = await cache.match('./index.html');
  if (!htmlRes) {
    return;
  }
  const html = await htmlRes.text();
  const discovered = new Set();
  const htmlRe = /(?:href|src)="([^"]*\/assets\/[^"]+|\.?\/?assets\/[^"]+)"/g;
  let match;
  while ((match = htmlRe.exec(html)) !== null) {
    const raw = match[1];
    const assetsIdx = raw.indexOf('/assets/');
    const normalized =
      assetsIdx !== -1
        ? `./assets/${raw.slice(assetsIdx + '/assets/'.length)}`
        : raw.startsWith('./')
          ? raw
          : `./${raw.replace(/^\//, '')}`;
    discovered.add(normalized);
  }
  for (const path of discovered) {
    try {
      await cache.add(path);
      if (path.endsWith('.js')) {
        const jsRes = await cache.match(path);
        if (jsRes) {
          const jsText = await jsRes.text();
          const workerRe = /([A-Za-z0-9_.-]*worker[A-Za-z0-9_.-]*\.js)/g;
          let wm;
          while ((wm = workerRe.exec(jsText)) !== null) {
            await cache.add(`./assets/${wm[1]}`);
          }
        }
      }
    } catch {
      // Best-effort precache for dynamic assets
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') {
    return;
  }
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first for HTML navigations so new deploys appear immediately online
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches
            .match(req, { ignoreVary: true })
            .then((cached) => cached || caches.match('./index.html', { ignoreVary: true }))
            .then((cached) => cached || new Response('', { status: 504, statusText: 'Offline' })),
        ),
    );
    return;
  }

  event.respondWith(
    caches
      .match(req, { ignoreVary: true })
      .then((cached) => cached || caches.match(req.url, { ignoreVary: true }))
      .then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(req)
          .then((res) => {
            if (res && res.ok && res.type === 'basic') {
              const copy = res.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => {
            if (req.mode === 'navigate') {
              return caches.match('./index.html', { ignoreVary: true });
            }
            return new Response('', { status: 504, statusText: 'Offline' });
          });
      }),
  );
});
