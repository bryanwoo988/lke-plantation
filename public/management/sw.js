// Offline shell for the management app. Bump CACHE with every release (same number as APP_VERSION in shared/config.js).
const CACHE = 'dp-management-0.2.0';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', '../shared/config.js', '../shared/core.js', '../shared/trees.js', '../shared/store.js', '../shared/map.js', '../shared/excel.js', 'app.js', '../shared/app.css',
  '../shared/icon.svg', '../shared/vendor/leaflet.js', '../shared/vendor/exceljs.min.js', '../shared/vendor/leaflet.css',
  '../shared/vendor/firebase-app-compat.js', '../shared/vendor/firebase-auth-compat.js', '../shared/vendor/firebase-firestore-compat.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'})))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dp-management-') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || u.pathname.startsWith('/__/')) return;   // map tiles and Firebase go straight to the network
  if (e.request.mode === 'navigate') {
    // newest page if the server answers within 1.5 s, else the saved copy (no white screen without signal)
    const net = fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put('./', c)); } return r; });
    e.waitUntil(net.catch(() => {}));
    const late = new Promise((_, no) => setTimeout(no, 1500));
    e.respondWith(Promise.race([net, late]).catch(() => caches.match('./').then(h => h || net)));
    return;
  }
  // app files: saved copy at once, refreshed in the background
  const fresh = fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(h => h || fresh));
});
