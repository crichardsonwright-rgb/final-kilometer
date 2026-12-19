const CACHE = "final-km-web-22";
const FILES = ['./', './index.html', './style.css', './app.js', './engine.js', './route.js', './net.js', './qr.js', './art.js', './fonts/limelight.woff2', './fonts/josefin.woff2', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './art/red-R-climb.jpg', './art/red-R-cobbles.jpg', './art/red-R-descent.jpg', './art/red-R-flat.jpg', './art/red-R-rain.jpg', './art/red-R-tired.jpg', './art/red-R-wind.jpg', './art/red-S-climb.jpg', './art/red-S-cobbles.jpg', './art/red-S-descent.jpg', './art/red-S-flat.jpg', './art/red-S-rain.jpg', './art/red-S-tired.jpg', './art/red-S-wind.jpg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  })));
});
