/* Service worker Survey PJU — aset statis saja. API Apps Script TIDAK pernah di-cache. */
var VERSI = 'pju-2.0.7';
var TILE = 'pju-tile-v1';
var ASET = [
  './', './index.html', './manifest.json', './css/app.css?v=2.0.7',
  './vendor/leaflet/leaflet.css?v=2.0.7', './vendor/leaflet/leaflet.js?v=2.0.7',
  './js/hitung.js?v=2.0.7', './js/inti.js?v=2.0.7', './js/outbox.js?v=2.0.7', './js/peta.js?v=2.0.7',
  './js/hal-utama.js?v=2.0.7', './js/hal-survey.js?v=2.0.7', './js/hal-laporan.js?v=2.0.7', './js/fotometri.js?v=2.0.7', './js/hal-teknik.js?v=2.0.7', './js/app.js?v=2.0.7',
  './vendor/qrcode.js?v=2.0.7', './icons/icon-192.png', './icons/icon-512.png',
  './vendor/leaflet/images/marker-icon.png', './vendor/leaflet/images/marker-shadow.png'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSI).then(function (c) { return c.addAll(ASET); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('message', function (e) { if (e.data === 'lewati') self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) {
    return Promise.all(k.map(function (n) { if (n !== VERSI && n !== TILE) return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});
function batasiTile() {
  caches.open(TILE).then(function (c) { c.keys().then(function (k) { if (k.length > 1500) for (var i = 0; i < k.length - 1200; i++) c.delete(k[i]); }); });
}
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname)) return;               // API: selalu jaringan
  if (url.pathname.endsWith('/js/config.js')) {                                          // config: jaringan dulu
    e.respondWith(fetch(req).then(function (r) { var cp = r.clone(); caches.open(VERSI).then(function (c) { c.put(req, cp); }); return r; }).catch(function () { return caches.match(req); }));
    return;
  }
  if (/arcgisonline\.com$|tile\.openstreetmap\.org$/.test(url.hostname)) {              // tile peta: cache untuk offline
    e.respondWith(caches.open(TILE).then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) { c.put(req, r.clone()); batasiTile(); } return r; }).catch(function () { return hit; });
        return hit || net;
      });
    }));
    return;
  }
  if (req.mode === 'navigate') {                                                         // halaman: jaringan dulu, cadangan cache
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).catch(function () { return fetch(req); }).catch(function () { return caches.match('./index.html'); }));
    return;
  }
  if (url.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {   // aset: cache dulu + segarkan
    e.respondWith(caches.open(VERSI).then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(function () { return hit; });
        return hit || net;
      });
    }));
  }
});
