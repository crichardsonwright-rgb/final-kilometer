const CACHE = "final-km-web-14";
const FILES = ['./', './index.html', './style.css', './app.js', './engine.js', './route.js', './art.js', './fonts/limelight.woff2', './fonts/josefin.woff2', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './art/green-R-climb.jpg', './art/green-R-cobbles.jpg', './art/green-R-descent.jpg', './art/green-R-flat.jpg', './art/green-R-rain.jpg', './art/green-R-tired.jpg', './art/green-R-wind.jpg', './art/green-S-climb.jpg', './art/green-S-cobbles.jpg', './art/green-S-descent.jpg', './art/green-S-flat.jpg', './art/green-S-rain.jpg', './art/green-S-tired.jpg', './art/green-S-wind.jpg', './art/red-R-climb.jpg', './art/red-R-cobbles.jpg', './art/red-R-descent.jpg', './art/red-R-flat.jpg', './art/red-R-rain.jpg', './art/red-R-tired.jpg', './art/red-R-wind.jpg', './art/red-S-climb.jpg', './art/red-S-cobbles.jpg', './art/red-S-descent.jpg', './art/red-S-flat.jpg', './art/red-S-rain.jpg', './art/red-S-tired.jpg', './art/red-S-wind.jpg'];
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
