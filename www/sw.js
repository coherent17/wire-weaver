// Offline cache. Bump CACHE when shipping a new version so players get updates.
const CACHE = 'wire-weaver-v24';
const FILES = ['./', 'index.html', 'style.css', 'logic.js', 'route-pack.js', 'partition.js', 'place.js', 'place-ui.js', 'meta.js', 'duel.js', 'fx.js', 'ads-config.js', 'ads.js', 'privacy.html', 'route-ui.js', 'split-ui.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request)));
});
