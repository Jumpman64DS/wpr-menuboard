// Optional light cache for the page and its scripts. Pictures and video are
// left to the network so this cache does not keep every slide in memory.
var C = 'wpr-v2';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { if (k !== C) return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = e.request.url;
  if (/\.(mp4|webm|jpg|jpeg|png|gif|webp)(\?|$)/i.test(url)) return;
  var key = url.split('?')[0];
  e.respondWith(caches.open(C).then(function (c) {
    return fetch(e.request).then(function (r) {
      if (r && r.ok && r.type !== 'opaque') c.put(key, r.clone());
      return r;
    }).catch(function () {
      return c.match(key).then(function (hit) {
        return hit || new Response('', { status: 504, statusText: 'offline' });
      });
    });
  }));
});
