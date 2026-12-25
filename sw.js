// Offline support. tools/stamp.mjs rewrites VERSION from the files' contents, so every release gets a clean cache.
const VERSION = '84948af0b22e';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/core.js', 'js/foods.js', 'js/host.js', 'js/nutrients.js', 'js/store.js', 'data/foods.json', 'vendor/zxing.min.js', 'scriptable/food-log.js', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const CACHE = `food-log-${VERSION}`;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('food-log-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }).then((hit) => hit ?? fetch(e.request))));
});
