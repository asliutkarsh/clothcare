// Filled in at build time by vite.config.ts.
const cache = 'clothcare-__ID__';
const files = __FILES__;

self.addEventListener('install', (e) => e.waitUntil(caches.open(cache).then((c) => c.addAll(files.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('clothcare-') && k !== cache).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('.apk')) return;
  // Pages: newest first, the saved copy when offline. Built files never change, so the saved copy is always right.
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then((r) => (r.ok ? r : caches.match('/', { ignoreVary: true }).then((c) => c ?? r)), () => caches.match('/', { ignoreVary: true })));
  else e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((r) => r ?? fetch(e.request)));
});
