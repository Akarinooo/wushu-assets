const CACHE_VERSION = 'v11';
const CACHE_NAME = 'wushu-assets-' + CACHE_VERSION;

// Later tasks: add new app files to this list.
const APP_FILES = [
  './',
  './index.html',
  './css/app.css',
  './js/main.js',
  './js/state.js',
  './js/state-core.js',
  './js/db.js',
  './js/settings.js',
  './js/transport.js',
  './js/backend-demo.js',
  './js/demo-data.js',
  './js/photos.js',
  './js/ui/dom.js',
  './js/ui/components.js',
  './js/ui/camera.js',
  './js/ui/setup.js',
  './js/ui/home.js',
  './js/ui/list.js',
  './js/ui/item.js',
  './js/ui/checkout.js',
  './js/ui/return.js',
  './js/ui/stock.js',
  './js/ui/stock-result.js',
  './js/ui/purchase.js',
  './js/ui/disposals.js',
  './js/ui/disposal.js',
  './js/ui/export.js',
  './js/ui/problems.js',
  './js/ui/settings.js',
  './js/ui/pickers.js',
  './js/ui/identify.js',
  './js/ui/extra.js',
  './manifest.webmanifest',
  '../shared/domain.js',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './fonts/SpaceGrotesk-latin.woff2',
  './fonts/JetBrainsMono-500-latin.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Cross-origin (the Apps Script backend): network only, never cached.
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
