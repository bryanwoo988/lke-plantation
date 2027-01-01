// Offline shell. Written by tools/build-html.py from shared/sw-template.js; edit the template, not this file.
const CACHE = 'dp-workers-1.7.8';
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
  '../shared/notif-kinds.js',
  '../shared/trees.js',
  '../shared/map.js',
  '../shared/excel.js',
  '../shared/geo.js',
  '../shared/app-base.js',
  '../shared/pages/common.js',
  '../shared/pages/treetag.js',
  '../shared/pages/annotate.js',
  '../shared/pages/taskops.js',
  '../shared/pages/mats.js',
  '../shared/pages/problems.js',
  '../shared/pages/trees.js',
  '../shared/pages/tasks.js',
  '../shared/pages/work.js',
  '../shared/pages/reports.js',
  '../shared/pages/dash.js',
  '../shared/pages/people.js',
  '../shared/pages/ops.js',
  '../shared/pages/news.js',
  '../shared/pages/dm.js',
  '../shared/pages/admin.js',
  '../shared/pages/rain.js',
  '../shared/pages/home.js',
  '../shared/pages/exports.js',
  '../shared/rainmath.js',
  '../shared/pages/weather.js',
  '../shared/pages/askdata.js',
  '../shared/pages/askhow.js',
  '../shared/pages/askphoto.js',
  '../shared/pages/ask.js',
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
  '../shared/ask/small.svg',
  '../shared/ask/sad.svg',
  '../shared/ask/head.svg'
];
self.addEventListener('install', e => {
  // keep going if one file fails, so one missing file never stops the app from installing
  // big files that don't change between versions (Firebase, map, Excel, login photos) are copied from the last version's store,
  // so an update downloads only what changed (they are still refreshed in the background when used)
  const SAME = /\/(vendor|login|fonts)\//;
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(async u => {
    try { if (SAME.test(u)) { const old = await caches.match(u, {ignoreSearch: true}); if (old) return await c.put(u, old); } } catch (x) {}
    return c.add(new Request(u, {cache: 'reload'})).catch(() => {});
  }))));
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
// Photos waiting on the phone (queue "dp-photos"): on Android/Chrome the phone wakes this up when the internet comes back,
// even if the app is closed, and sends the photo files to Firebase Storage. The app finishes the record (one small write)
// the next time it is opened. iPhone does not support this: there the app sends them when it is open.
// Nothing is removed from the queue here; only the app removes a photo, after the server has the record.
const BG = {
  open(name, ver, up) { return new Promise((res, rej) => { const r = indexedDB.open(name, ver); r.onupgradeneeded = () => up(r); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async cfg() { const db = await BG.open('dp-bg', 1, r => r.result.createObjectStore('kv', {keyPath: 'k'})); try { return await BG.req(db.transaction('kv').objectStore('kv').get('cfg')); } finally { db.close(); } },
  // the signed-in user's key, read from Firebase's own store on this phone (never created here if it is missing)
  async token(cfg) {
    let db; try { db = await BG.open('firebaseLocalStorageDb', undefined, r => r.transaction.abort()); } catch (e) { return null; }
    try {
      if (!db.objectStoreNames.contains('firebaseLocalStorage')) return null;
      const row = await BG.req(db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').get('firebase:authUser:' + cfg.apiKey + ':[DEFAULT]'));
      const m = row && row.value && row.value.stsTokenManager; if (!m) return null;
      if (m.accessToken && m.expirationTime - Date.now() > 120e3) return m.accessToken;
      if (!m.refreshToken) return null;
      const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(cfg.apiKey), {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(m.refreshToken)});
      if (!r.ok) return null;
      return (await r.json()).id_token || null;
    } finally { db.close(); }
  },
  async put(cfg, tok, it) {
    const b = 'dp' + Math.random().toString(36).slice(2), meta = JSON.stringify({name: it.path, fullPath: it.path, contentType: it.type || 'image/jpeg'});
    const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: ${it.type || 'image/jpeg'}\r\n\r\n`, it.blob, `\r\n--${b}--`]);
    const r = await fetch('https://firebasestorage.googleapis.com/v0/b/' + encodeURIComponent(cfg.bucket) + '/o?name=' + encodeURIComponent(it.path),
      {method: 'POST', headers: {Authorization: 'Firebase ' + tok, 'X-Goog-Upload-Protocol': 'multipart', 'Content-Type': 'multipart/related; boundary=' + b}, body});
    if (!r.ok) return {status: r.status};
    const j = await r.json(), tk = String(j.downloadTokens || '').split(',')[0];
    return tk ? {url: 'https://firebasestorage.googleapis.com/v0/b/' + encodeURIComponent(cfg.bucket) + '/o/' + encodeURIComponent(it.path) + '?alt=media&token=' + tk} : {status: 0};
  },
  async run() {
    // the app is on screen: it does the work itself
    const ws = await clients.matchAll({type: 'window', includeUncontrolled: true});
    if (ws.some(w => w.visibilityState === 'visible')) return;
    const cfg = await BG.cfg(); if (!cfg || !cfg.apiKey || !cfg.bucket) return;
    const db = await BG.open('dp-photos', 1, r => r.result.createObjectStore('q', {keyPath: 'id'}));
    try {
      const all = (await BG.req(db.transaction('q').objectStore('q').getAll())).filter(x => !x.url && x.blob && x.path && !/^videos\//.test(x.path));   // videos (big) go up while the app is open
      if (!all.length) return;
      const tok = await BG.token(cfg); if (!tok) return;
      for (const it of all) {
        const out = await BG.put(cfg, tok, it);   // a network failure throws, and the phone tries this again later
        if (!out.url) continue;
        const tx = db.transaction('q', 'readwrite'), s = tx.objectStore('q');
        const cur = await BG.req(s.get(it.id)); if (cur) s.put({...cur, url: out.url});
        await new Promise(res => { tx.oncomplete = tx.onerror = tx.onabort = res; });
      }
    } finally { db.close(); }
  }
};
self.addEventListener('sync', e => { if (e.tag === 'dp-photos') e.waitUntil(BG.run()); });
self.BG = BG;
