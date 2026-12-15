// Offline shell. Written by tools/build-html.py from shared/sw-template.js; edit the template, not this file.
const CACHE = '__CACHE__';
const SHELL = [
  __SHELL__
];
self.addEventListener('install', e => {
  // keep going if one file fails, so one missing file never stops the app from installing
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, {cache: 'reload'})).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('__PREFIX__') && k !== CACHE).map(k => caches.delete(k)))));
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
