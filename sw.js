/* Service worker.
   - plan.json, training.ics, widget-main.js: network-first (cache-busted), cache only as an offline fallback.
   - Static assets: cache-first from a versioned cache. The deploy workflow replaces 'dev' with the commit SHA,
     so every deploy installs a fresh cache; locally ('dev') everything is network-first so edits show at once. */
const VERSION = 'dev';
const STATIC = `bcn-static-${VERSION}`;
const DATA = 'bcn-data';
const ASSETS = ['./', 'index.html', 'app.js', 'style.css', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const LIVE = /\/(plan\.json|training\.ics|widget-main\.js)$/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(STATIC)
    .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== STATIC && k !== DATA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (LIVE.test(url.pathname)) return e.respondWith(networkFirst(url.origin + url.pathname, DATA));
  if (VERSION === 'dev') return e.respondWith(networkFirst(req, STATIC));
  e.respondWith(caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
    return res;
  })));
});

async function networkFirst(key, cacheName) {
  try {
    // ?t= busts the GitHub Pages CDN (max-age=600) so a fresh push shows up immediately.
    const url = typeof key === 'string' ? `${key}?t=${Date.now()}` : key;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    (await caches.open(cacheName)).put(key, res.clone());
    return res;
  } catch {
    return (await caches.match(key, { ignoreSearch: true })) || new Response('Offline and not cached yet', { status: 503 });
  }
}
