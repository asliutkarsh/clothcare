// Filled in at build time by vite.config.ts.
const cache = 'clothcare-__ID__';
const files = __FILES__;

self.addEventListener('install', (e) => e.waitUntil(caches.open(cache).then((c) => c.addAll(files.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('clothcare-') && k !== cache).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

/** Something shared from another app. It waits in a cache of its own until the page picks it up. See src/lib/shared.ts. */
async function shared(request) {
  const form = await request.formData(), box = await caches.open('shared-in');
  await Promise.all((await box.keys()).map((k) => box.delete(k)));
  const photos = form.getAll('photos').filter((f) => typeof f !== 'string' && f.size > 0).slice(0, 60);
  await Promise.all(photos.map((f, i) => box.put(`/shared/${i}`, new Response(f, { headers: { 'Content-Type': f.type, 'X-Name': encodeURIComponent(f.name) } }))));
  const say = (k) => (typeof form.get(k) === 'string' ? form.get(k).slice(0, 4000) : '');
  await box.put('/shared/note', new Response(JSON.stringify({ title: say('title'), text: [say('text'), say('url')].filter(Boolean).join(' ') })));
  return Response.redirect('/shared', 303);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname === '/shared') return e.respondWith(shared(e.request));
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('.apk')) return;
  // Pages: newest first, the saved copy when offline. Built files never change, so the saved copy is always right.
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then((r) => (r.ok ? r : caches.match('/app', { ignoreVary: true }).then((c) => c ?? r)), () => caches.match('/app', { ignoreVary: true })));
  else e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((r) => r ?? fetch(e.request)));
});
