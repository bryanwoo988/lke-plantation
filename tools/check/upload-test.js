// Checks the photo upload queue without a phone: photos saved while offline stay on the phone (also after the app is closed),
// go up once the internet is back, a failing photo does not hold up the others, nothing is sent twice,
// and the Android background upload in the service worker sends the files and leaves the record for the app.
// Run: npm i fake-indexeddb (once, anywhere on the path), then node tools/check/upload-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
require('fake-indexeddb/auto');
const ROOT = path.join(__dirname, '../../public');
const photosSrc = fs.readFileSync(path.join(ROOT, 'shared/photos.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(ROOT, 'workers/sw.js'), 'utf8');
let ok = 0, bad = 0;
const check = (name, cond, extra) => { if (cond) { ok++; console.log('ok  ', name); } else { bad++; console.log('FAIL', name, extra || ''); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const net = {on: false};
const server = {files: {}, docs: {}, puts: 0, failOnce: {}, breakAt: null, notThere: false};
const store = {};

// one "start" of the app: a fresh copy of photos.js on the same phone storage
function startApp() {
  const ev = {};
  const on = (k, f) => (ev[k] = ev[k] || []).push(f);
  const ctx = {console: {warn() {}, log: console.log}, setTimeout, clearTimeout, setInterval: () => 0, indexedDB, Blob, URL: {createObjectURL: () => 'blob:x'},
    navigator: {get onLine() { return net.on; }}, addEventListener: on, document: {addEventListener: on, visibilityState: 'visible'}};
  ctx.window = ctx;
  ctx.DP = {demo: false, newId: () => 'n' + Math.random(), cur: {user: {uid: 'w1'}},
    storage: {ref: p => ({
      async put() {
        if (!net.on) throw Object.assign(new Error('x'), {code: 'storage/retry-limit-exceeded'});
        if (server.breakAt != null && server.puts === server.breakAt) { server.breakAt = null; net.on = false; throw Object.assign(new Error('x'), {code: 'storage/retry-limit-exceeded'}); }
        if (server.failOnce[p]) { delete server.failOnce[p]; throw Object.assign(new Error('x'), {code: 'storage/unknown'}); }
        if (server.files[p]) throw Object.assign(new Error('x'), {code: 'storage/unauthorized'});   // the rules allow create only
        server.puts++; server.files[p] = 'https://files/' + p;
      },
      async getDownloadURL() { if (!server.files[p]) throw Object.assign(new Error('x'), {code: 'storage/object-not-found'}); return server.files[p]; }})},
    db: {collection: c => ({doc: id => ({async set(d) { if (!net.on) throw Object.assign(new Error('x'), {code: 'unavailable'}); const k = c + '/' + id; server.docs[k] = server.docs[k] || {photos: {}}; for (const [pid, v] of Object.entries(d.photos)) { const o = server.docs[k].photos[pid] || {}; server.docs[k].photos[pid] = {...o, ...v, ...(v.orig ? {orig: {...(o.orig || {}), ...v.orig}} : {})}; } }})})}};
  // the app's own copy of the records (what DPStore keeps on the phone), merged like Firestore does
  ctx.DPStore = {get: async (c, id) => JSON.parse(JSON.stringify(store[c + '/' + id] || null)), set: async (c, id, d) => { const k = c + '/' + id; const o = store[k] = store[k] || {photos: {}}; for (const [pid, v] of Object.entries(d.photos || {})) o.photos[pid] = {...(o.photos[pid] || {}), ...v}; }};
  vm.createContext(ctx); vm.runInContext(photosSrc, ctx);
  return {P: ctx.DPPhotos, fire: k => (ev[k] || []).forEach(f => f())};
}
const qOpen = () => new Promise((res, rej) => { const r = indexedDB.open('dp-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', {keyPath: 'id'}); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const qAll = async () => { const db = await qOpen(); return new Promise(res => { const r = db.transaction('q').objectStore('q').getAll(); r.onsuccess = () => { db.close(); res(r.result); }; }); };
const qAdd = async items => { const db = await qOpen(); await new Promise(res => { const t = db.transaction('q', 'readwrite'); items.forEach(x => t.objectStore('q').put(x)); t.oncomplete = res; }); db.close(); };
const photo = (i, rep = 'r1') => ({id: 'p' + i, col: 'problems', docId: rep, path: `photos/2026/problems/${rep}/p${i}.jpg`, blob: new Blob(['jpeg' + i]), at: 1, by: 'w1'});
const until = async (f, ms = 3000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await wait(20); return f(); };

(async () => {
  // 1. offline: a report with 10 photos is kept on the phone
  await qAdd([...Array(10)].map((_, i) => photo(i + 1)));
  let app = startApp();
  await app.P.count(); await app.P.upload();
  check('offline: 10 photos wait on the phone', (await qAll()).length === 10 && app.P.status().pending === 10 && server.puts === 0);
  // 2. the app is closed and opened again, still offline: nothing lost
  app = startApp(); await app.P.count();
  check('app closed and opened again: still 10 waiting', app.P.status().pending === 10 && (await qAll()).length === 10);
  // 3. internet back, but the connection drops after 4 photos: the rest stay, then go up when the internet returns
  server.breakAt = 4; net.on = true; app.fire('online');
  await until(() => !app.P.status().busy && server.puts === 4 && !net.on);
  check('connection drops half way: 4 up, 6 still on the phone', server.puts === 4 && (await qAll()).length === 6, JSON.stringify({puts: server.puts, left: (await qAll()).length}));
  check('the line shows progress 4 of 10', app.P.status().done === 4 && app.P.status().total === 10, JSON.stringify(app.P.status()));
  // 4. one photo has a server problem: the others still go up, that one stays with the reason
  server.failOnce['photos/2026/problems/r1/p7.jpg'] = 1;
  net.on = true; app.fire('online');
  await until(async () => false, 300); await until(() => !app.P.status().busy);
  const left = await qAll();
  check('one failing photo does not stop the others', server.puts === 9 && left.length === 1 && left[0].id === 'p7', JSON.stringify({puts: server.puts, left: left.map(x => x.id)}));
  check('that photo shows what went wrong', /unknown/.test(app.P.status().error));
  // 5. next try (every 30 s / back to the app): it goes up; each file was sent exactly once
  app.fire('visibilitychange'); await wait(50); await until(() => !app.P.status().busy);
  const doc = server.docs['problems/r1'];
  check('all 10 photos on the server, queue empty', (await qAll()).length === 0 && Object.keys(doc.photos).length === 10 && Object.values(doc.photos).every(p => p.url));
  check('no photo sent twice', server.puts === 10 && Object.keys(server.files).length === 10);
  check('line back to "nothing to sync"', app.P.status().pending === 0 && app.P.status().total === 0);
  // 6. a file the phone already sent (background upload, or sent but the app was closed before the record was saved)
  server.files['photos/2026/problems/r2/p11.jpg'] = 'https://files/x11';
  await qAdd([photo(11, 'r2'), {...photo(12, 'r2'), url: 'https://files/bg12'}]);
  server.files['photos/2026/problems/r2/p12.jpg'] = 'https://files/bg12';
  const p0 = server.puts; app = startApp(); await app.P.count(); await app.P.upload();
  check('a file already on the server is not sent again and its record is finished', server.puts === p0 && (await qAll()).length === 0
    && server.docs['problems/r2'].photos.p11.url === 'https://files/x11' && server.docs['problems/r2'].photos.p12.url === 'https://files/bg12');

  // ---------- photo marks (标注) ----------
  // 7. a photo marked while still offline: the original and the marked copy both wait; when they go up the marked copy
  //    is what the record shows and the original is filed under "orig"
  net.on = false; app = startApp();
  await qAdd([photo(31, 'r4')]); store['problems/r4'] = {photos: {p31: {url: '', path: 'photos/2026/problems/r4/p31.jpg', at: 1, by: 'w1'}}};
  const marks = [{t: 'ellipse', col: '#e53935', w: 2, p: [[0.1, 0.1], [0.3, 0.3]]}];
  await app.P.annotate('problems', 'r4', 'p31', new Blob(['marked']), marks);
  let q7 = await qAll();
  check('marked offline: original and marked copy both wait on the phone', q7.length === 2 && q7.find(x => x.id === 'p31').asOrig === true && q7.find(x => x.id === 'p31~m').pid === 'p31', JSON.stringify(q7.map(x => [x.id, x.asOrig, x.pid])));
  check('marks are stored without a list inside a list (Firestore refuses those)', !store['problems/r4'].photos.p31.marks.some(m => m.p.some(Array.isArray)));
  check('marked offline: the record keeps the marks and where the original is', store['problems/r4'].photos.p31.marks.length === 1 && store['problems/r4'].photos.p31.orig.path === 'photos/2026/problems/r4/p31.jpg' && /p31-m1\.jpg$/.test(store['problems/r4'].photos.p31.path));
  net.on = true; await app.P.upload();
  const d7 = server.docs['problems/r4'].photos.p31;
  check('marked offline, then online: record shows the marked copy, original kept under orig', (await qAll()).length === 0 && /p31-m1\.jpg$/.test(d7.url) && /p31\.jpg$/.test(d7.orig.url), JSON.stringify(d7));
  // 8. a photo already on the server marked again: a new file (the old one is never written over), original untouched
  store['problems/r4'].photos.p31 = {...store['problems/r4'].photos.p31, url: d7.url, orig: d7.orig};
  await app.P.annotate('problems', 'r4', 'p31', new Blob(['marked2']), [...marks, {t: 'text', col: '#1e88e5', w: 2, p: [[0.5, 0.5]], s: 'hole'}]);
  await until(() => !app.P.status().busy && !app.P.status().pending);
  const d8 = server.docs['problems/r4'].photos.p31;
  check('marked again: new marked file, same original', /p31-m2\.jpg$/.test(d8.url) && /p31\.jpg$/.test(d8.orig.url) && store['problems/r4'].photos.p31.marks.length === 2, JSON.stringify(d8));
  // 9. all marks taken off: back to the original picture
  store['problems/r4'].photos.p31.url = d8.url;
  await app.P.annotate('problems', 'r4', 'p31', null, []);
  check('marks taken off: the record shows the original again', store['problems/r4'].photos.p31.url === d8.orig.url && store['problems/r4'].photos.p31.marks.length === 0);
  // 10. a photo that was never marked: taking marks off changes nothing
  store['problems/r5'] = {photos: {p51: {url: 'https://files/p51', path: 'x'}}};
  await app.P.annotate('problems', 'r5', 'p51', null, []);
  check('never marked: nothing changes', store['problems/r5'].photos.p51.url === 'https://files/p51' && !store['problems/r5'].photos.p51.orig);

  // ---------- the Android background upload (service worker) ----------
  const sw = (opt = {}) => {
    const calls = [];
    const ctx = {console, indexedDB, Blob, URL, Date, JSON, Promise, encodeURIComponent, setTimeout, caches: {open: async () => ({})},
      clients: {matchAll: async () => opt.visible ? [{visibilityState: 'visible'}] : []},
      fetch: async (u, o) => { calls.push({u, o}); if (opt.offline) throw new TypeError('Failed to fetch');
        if (/securetoken/.test(u)) return {ok: true, json: async () => ({id_token: 'fresh'})};
        const name = decodeURIComponent(u.split('name=')[1]); return {ok: true, json: async () => ({name, downloadTokens: 'tok-' + name.split('/').pop()})}; }};
    ctx.self = ctx; ctx.self.addEventListener = () => {}; ctx.self.registration = {};
    vm.createContext(ctx); vm.runInContext(swSrc, ctx);
    return {BG: ctx.BG, calls};
  };
  const dbNames = async () => (await indexedDB.databases()).map(d => d.name);
  await qAdd([photo(21, 'r3'), photo(22, 'r3')]);
  let s = sw(); await s.BG.run();
  check('background: does nothing before the app has saved where to send', s.calls.length === 0);
  // the app saves the address of the photo store (as photos.js does)
  await new Promise(res => { const r = indexedDB.open('dp-bg', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv', {keyPath: 'k'}); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({k: 'cfg', apiKey: 'K', bucket: 'b.app'}); t.oncomplete = () => { r.result.close(); res(); }; }; });
  s = sw(); await s.BG.run();
  check('background: not signed in, nothing sent', s.calls.length === 0);
  check('background: never creates the sign-in store itself', !(await dbNames()).includes('firebaseLocalStorageDb'));
  // sign-in saved by Firebase on this phone (token about to run out, so it asks for a fresh one)
  await new Promise(res => { const r = indexedDB.open('firebaseLocalStorageDb', 1); r.onupgradeneeded = () => r.result.createObjectStore('firebaseLocalStorage', {keyPath: 'fbase_key'}); r.onsuccess = () => { const t = r.result.transaction('firebaseLocalStorage', 'readwrite'); t.objectStore('firebaseLocalStorage').put({fbase_key: 'firebase:authUser:K:[DEFAULT]', value: {uid: 'w1', stsTokenManager: {accessToken: 'old', refreshToken: 'R', expirationTime: Date.now() + 1000}}}); t.oncomplete = () => { r.result.close(); res(); }; }; });
  s = sw({visible: true}); await s.BG.run();
  check('background: app on screen, leaves it to the app', s.calls.length === 0);
  s = sw({offline: true}); let threw = false; try { await s.BG.run(); } catch (e) { threw = true; }
  check('background: no internet, fails so the phone tries again later, queue untouched', threw && (await qAll()).every(x => !x.url));
  s = sw(); await s.BG.run();
  const ups = s.calls.filter(c => /firebasestorage/.test(c.u));
  const q = await qAll();
  check('background: both photo files sent with a fresh sign-in key', ups.length === 2 && ups.every(c => c.o.headers.Authorization === 'Firebase fresh' && /multipart\/related/.test(c.o.headers['Content-Type'])));
  check('background: photos stay in the queue with their address, for the app to finish', q.length === 2 && q.every(x => /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/b\.app\/o\/photos%2F2026%2Fproblems%2Fr3%2Fp2\d\.jpg\?alt=media&token=tok-p2\d\.jpg$/.test(x.url)), JSON.stringify(q.map(x => x.url)));
  s = sw(); await s.BG.run();
  check('background: run again, nothing sent twice', s.calls.filter(c => /firebasestorage/.test(c.u)).length === 0);
  // the app is opened: it finishes the records without sending the files again
  for (const x of q) server.files[x.path] = x.url;
  const p1 = server.puts; app = startApp(); net.on = true; await app.P.count(); await app.P.upload();
  check('app opened after a background upload: records finished, files not sent again', server.puts === p1 && (await qAll()).length === 0 && Object.values(server.docs['problems/r3'].photos).every(p => /token=tok-/.test(p.url)));

  console.log(`${ok} ok, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
