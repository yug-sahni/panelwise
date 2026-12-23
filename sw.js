/* Keeps a copy of the app so it opens without internet. The network comes first,
   so a new version shows up as soon as you are online. */
const CACHE = 'panelwise';
const APP = ['./', 'index.html', 'worker.js', 'sample.js', 'unrar.js', 'unrar-wasm.js', '7z.js', '7z-wasm.js', 'pdf.js', 'pdf-worker.js', 'logo.svg', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP))); });
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const url = new URL(e.request.url), own = url.origin === location.origin;
  if (e.request.method !== 'GET' || !(own || /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname))) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), saved = () => c.match(e.request, { ignoreSearch: own });
    if (!own) { const s = await saved(); if (s) return s; }
    try {
      const r = await fetch(e.request);
      if (r.ok) e.waitUntil(c.put(e.request, r.clone()));
      return r;
    } catch (x) { return await saved() || Response.error(); }
  })());
});
