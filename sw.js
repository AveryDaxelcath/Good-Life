// Hors ligne : on essaie d'abord le réseau (pour recevoir les mises à jour), sinon la copie gardée.
const CACHE = 'avery-v1', FILES = ["./", "index.html", "engine.js", "store.js", "features.js", "money.js", "finance.js", "calendar.js", "daily.js", "seed.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const mine = new URL(r.url).origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com/.test(r.url);
  if (!mine && !font) return;
  e.respondWith(fetch(r, mine ? { cache: 'no-cache' } : undefined)
    .then(res => { if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); } return res; })
    .catch(() => caches.match(r, { ignoreSearch: true }).then(hit => hit || Response.error())));
});
