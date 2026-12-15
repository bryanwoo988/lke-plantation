// Offline shell. Written by tools/build-html.py from shared/sw-template.js; edit the template, not this file.
const CACHE = 'dp-workers-1.3.7';
const SHELL = [
  './',
  'index.html',
  'app.js',
  'manifest.webmanifest',
  '../shared/app.css',
  '../shared/icon-192.png',
  '../shared/icon-512.png',
  '../shared/favicon-32.png',
  '../shared/favicon-64.png',
  '../shared/apple-touch-icon.png',
  '../shared/brand/logo-tile.png',
  '../shared/vendor/leaflet.css',
  '../shared/vendor/fonts/fonts.css',
  '../shared/vendor/fonts/pjs-latin.woff2',
  '../shared/vendor/fonts/pjs-latin-ext.woff2',
  '../shared/vendor/fonts/pjs-vietnamese.woff2',
  '../shared/config.js',
  '../shared/vendor/leaflet.js',
  '../shared/vendor/firebase-app-compat.js',
  '../shared/vendor/firebase-auth-compat.js',
  '../shared/vendor/firebase-firestore-compat.js',
  '../shared/vendor/firebase-storage-compat.js',
  '../shared/vendor/firebase-messaging-compat.js',
  '../shared/core.js',
  '../shared/ui.js',
  '../shared/store.js',
  '../shared/photos.js',
  '../shared/logic.js',
  '../shared/trees.js',
  '../shared/map.js',
  '../shared/excel.js',
  '../shared/app-base.js',
  '../shared/pages/common.js',
  '../shared/pages/taskops.js',
  '../shared/pages/problems.js',
  '../shared/pages/trees.js',
  '../shared/pages/tasks.js',
  '../shared/pages/work.js',
  '../shared/pages/reports.js',
  '../shared/pages/dash.js',
  '../shared/pages/people.js',
  '../shared/pages/ops.js',
  '../shared/pages/news.js',
  '../shared/pages/admin.js',
  '../shared/pages/home.js',
  '../shared/pages/exports.js',
  '../shared/changelog.js',
  '../shared/demo.js',
  '../shared/push.js',
  '../shared/i18n/zh-Hans.js',
  '../shared/i18n/zh-Hant.js',
  '../shared/i18n/en.js',
  '../shared/i18n/ms.js',
  '../shared/i18n/my.js',
  '../shared/i18n/id.js',
  '../shared/i18n/vi.js',
  '../shared/i18n/th.js',
  '../shared/i18n/km.js',
  '../shared/i18n/bn.js',
  '../shared/i18n/ne.js',
  '../shared/login/p1-800.webp',
  '../shared/login/p2-800.webp',
  '../shared/login/p3-800.webp',
  '../shared/login/p4-800.webp',
  '../shared/login/p5-800.webp'
];
self.addEventListener('install', e => {
  // keep going if one file fails, so one missing file never stops the app from installing
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, {cache: 'reload'})).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dp-workers-') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || u.pathname.startsWith('/__/')) return;   // map tiles, fonts and Firebase go straight to the network
  if (e.request.cache === 'no-store') return;   // the app's own "which version is live" check always asks the server
  // only this app's own saved copies: the other app (same shared files) may keep an old copy in its own store
  const mine = r => caches.open(CACHE).then(c => c.match(r, {ignoreSearch: true}));
  if (e.request.mode === 'navigate') {
    // newest page if the server answers within 1.5 s, else the saved copy (no white screen without signal)
    const net = fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put('./', c)); } return r; });
    e.waitUntil(net.catch(() => {}));
    const late = new Promise((_, no) => setTimeout(no, 1500));
    e.respondWith(Promise.race([net, late]).catch(() => mine('./').then(h => h || net)));
    return;
  }
  // app files: saved copy at once, refreshed in the background
  const fresh = fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(mine(e.request).then(h => h || fresh));
});
// phone notifications (sent by the server when someone gets a notice)
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  const n = d.notification || d.data || {};
  e.waitUntil(self.registration.showNotification(n.title || 'LKE', {body: n.body || '', icon: '../shared/icon-192.png', badge: '../shared/icon-192.png', data: {url: (d.data && d.data.url) || './'}}));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(clients.matchAll({type: 'window'}).then(ws => { const w = ws.find(x => x.url.includes(self.registration.scope)); return w ? (w.focus(), w.navigate(url)) : clients.openWindow(url); }));
});
