// Photos: shrunk on the phone (about 0.3 MB), kept on the phone until uploaded, then saved in Firebase Storage.
// A record's photos live in data.photos = {id: {url, path, at, by}}; url is empty until the upload is done.
(function () {
  const {demo, newId} = DP;
  const DBN = 'dp-photos', ST = 'q';
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST, {keyPath: 'id'}); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction(ST, mode); const out = fn(t.objectStore(ST)); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); };
  const qAll = () => tx('readonly', s => s.getAll());
  const qPut = item => tx('readwrite', s => s.put(item));
  const qDel = id => tx('readwrite', s => s.delete(id));
  const qHas = id => tx('readonly', s => s.count(id)).then(n => n > 0).catch(() => true);

  function shrink(file, max = 1600, q = 0.72) {
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(b => b ? res(b) : rej(new Error('photo')), 'image/jpeg', q);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('photo')); };
      img.src = url;
    });
  }
  const toDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });

  const local = {};
  let pendingN = 0, items = [];
  const listeners = [];
  // progress of the current round of uploads (resets when everything is up), and the last problem, so the app can show it
  const st = {total: 0, done: 0, busy: false, error: '', errorAt: 0, fails: {}};
  const notify = () => listeners.forEach(f => f(pendingN));
  async function count() {
    try { items = demo ? [] : (await qAll()).map(x => ({id: x.id, col: x.col, docId: x.docId, at: x.at})); } catch (e) { items = []; }
    pendingN = items.length;
    if (!pendingN) { st.total = 0; st.done = 0; st.fails = {}; } else if (st.total < st.done + pendingN) st.total = st.done + pendingN;
    notify(); return pendingN;
  }

  // Adds a photo to collection/doc. Returns the photo entry (with a local preview url).
  // extra: plain fields kept with the photo, e.g. {entry, tree} for the photo of one tree row
  async function add(col, docId, file, extra = {}) {
    const id = newId(), by = DP.cur.user && DP.cur.user.uid, at = Date.now();
    if (demo) {
      const url = await toDataUrl(await shrink(file, 900, 0.62));
      await DPStore.set(col, docId, {photos: {[id]: {url, at, by, ...extra}}});
      return {id, url};
    }
    const blob = await shrink(file);
    const d = new Date(), path = `photos/${d.getFullYear()}/${col}/${docId}/${id}.jpg`;
    const u = URL.createObjectURL(blob); local[id] = u;
    await qPut({id, col, docId, path, blob, at, by});
    await DPStore.set(col, docId, {photos: {[id]: {url: '', path, at, by, ...extra}}});
    count(); bgSync(); upload();
    return {id, url: u};
  }
  // photos picked before their record exists: write(photos) saves the record with all of them in it, in one go
  // (a rain gauge reading may not be changed later by everyone who may fill one in). A picture that can't be read is left out: bad() is told.
  async function addWith(col, docId, files, write, bad = () => {}) {
    const by = DP.cur.user && DP.cur.user.uid, at = Date.now(), out = {}, items = [];
    for (const file of files) {
      const id = newId();
      try {
        if (demo) { out[id] = {url: await toDataUrl(await shrink(file, 900, 0.62)), at, by}; continue; }
        const blob = await shrink(file), path = `photos/${new Date().getFullYear()}/${col}/${docId}/${id}.jpg`;
        local[id] = URL.createObjectURL(blob); out[id] = {url: '', path, at, by}; items.push({id, col, docId, path, blob, at, by});
      } catch (e) { console.warn('photo', e); bad(e); }
    }
    for (const it of items) await qPut(it);
    await write(out);
    if (items.length) { count(); bgSync(); upload(); }
    return out;
  }
  // any other file with the same keep-and-send-later care (a voice message): the record is written by the caller,
  // with {url: '', path}; once the file is up, <field>.url is filled in. item: {id, col, docId, path, blob, type, field}
  async function queueFile(item) {
    const by = DP.cur.user && DP.cur.user.uid, at = Date.now();
    local[item.id] = URL.createObjectURL(item.blob);
    if (demo) return {id: item.id, url: local[item.id]};
    await qPut({...item, at, by});
    count(); bgSync(); upload();
    return {id: item.id, url: local[item.id]};
  }
  async function remove(col, docId, id) {
    if (!demo) { try { await qDel(id); await qDel(id + '~m'); } catch (e) {} }
    const cur = await DPStore.get(col, docId); if (!cur || !cur.photos) return;
    const p = {...cur.photos}; delete p[id];
    await DPStore.set(col, docId, {photos: p}, true);
    if (!demo) await DP.db.collection(col).doc(docId).update({['photos.' + id]: firebase.firestore.FieldValue.delete()}).catch(() => {});
  }
  // Marks drawn on a photo (病虫害 etc.): the photo shows a copy with the marks drawn in, the original stays under "orig",
  // and the marks themselves are kept (marks: [{t, col, w, p: [[u, v]…], s}] with u, v from 0 to 1) so they can be changed later.
  // blob = the marked copy (JPEG), or null with no marks to go back to the original.
  async function annotate(col, docId, id, blob, marks) {
    const cur = await DPStore.get(col, docId), p = cur && cur.photos && cur.photos[id];
    if (!p) throw new Error('nophoto');
    marks = (marks || []).map(m => m && Array.isArray(m.p) && Array.isArray(m.p[0]) ? {...m, p: m.p.flat()} : m);   // Firestore: no list inside a list
    const by = DP.cur.user && DP.cur.user.uid, at = Date.now();
    const orig = p.orig || {url: p.url || '', path: p.path || ''};
    if (!marks.length || !blob) {
      if (!p.orig) return;   // never marked: nothing to undo
      if (!demo) { try { await qDel(id + '~m'); const q = (await qAll()).find(x => x.id === id); if (q && q.asOrig) { delete q.asOrig; await qPut(q); } } catch (e) {} }
      if (local[id + '~o']) local[id] = local[id + '~o']; else delete local[id];
      await DPStore.set(col, docId, {photos: {[id]: {url: orig.url || '', path: orig.path || '', marks: [], mby: by, mat: at}}});
      return;
    }
    if (demo) {
      const url = await toDataUrl(blob);
      await DPStore.set(col, docId, {photos: {[id]: {url, orig, marks, mby: by, mat: at}}});
      return;
    }
    const n = (p.mn || 0) + 1, path = `photos/${new Date().getFullYear()}/${col}/${docId}/${id}-m${n}.jpg`;
    if (!p.orig) {
      // the original may still be waiting on this phone: when it goes up, it is filed as the original
      try { const q = (await qAll()).find(x => x.id === id); if (q && !q.asOrig) { q.asOrig = true; await qPut(q); } } catch (e) {}
      if (local[id]) local[id + '~o'] = local[id];
    }
    local[id] = URL.createObjectURL(blob);
    await qPut({id: id + '~m', pid: id, col, docId, path, blob, at, by});
    // others keep seeing the photo they had until the marked copy is up (this phone shows it already)
    await DPStore.set(col, docId, {photos: {[id]: {url: p.url || '', path, orig, marks, mn: n, mby: by, mat: at}}});
    count(); bgSync(); upload();
  }
  // the picture under the marks (for marking again); a blob or http url, or '' when it can't be found
  async function origSrc(id, p) {
    if (!p || !p.orig) return local[id] || p && p.url || '';
    if (local[id + '~o']) return local[id + '~o'];
    if (p.orig.url) return p.orig.url;
    if (!demo) {
      try { const it = (await qAll()).find(x => x.id === id); if (it) return (local[id + '~o'] = URL.createObjectURL(it.blob)); } catch (e) {}
      if (p.orig.path && DP.storage) { try { return await DP.storage.ref(p.orig.path).getDownloadURL(); } catch (e) {} }
    }
    return '';
  }
  // Android/Chrome: ask the phone to wake the app's service worker when the internet is back, even if the app is closed,
  // so the photo files go up in the background (sw-template.js). The service worker needs to know where to send them.
  function bgSync() {
    if (demo || !('serviceWorker' in navigator) || !window.SyncManager) return;
    navigator.serviceWorker.ready.then(r => r.sync && r.sync.register('dp-photos')).catch(() => {});
  }
  if (!demo && window.FIREBASE_CONFIG) {
    const c = window.FIREBASE_CONFIG;
    const r = indexedDB.open('dp-bg', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv', {keyPath: 'k'});
    r.onsuccess = () => { try { r.result.transaction('kv', 'readwrite').objectStore('kv').put({k: 'cfg', apiKey: c.apiKey, bucket: c.storageBucket}); } catch (e) {} };
  }
  // one upload run at a time; a photo added while a run is going is picked up by that run right after
  // A photo that fails is kept and tried again (next round, when the network comes back, or when the app is opened again);
  // a failure of one photo no longer stops the others. Nothing is removed from this phone until the server has it.
  let busy = false, again = false;
  const netErr = e => !navigator.onLine || /network|retry-limit|unavailable|timeout|canceled/i.test(String((e && (e.code || e.message)) || ''));
  async function upload() {
    if (demo || !navigator.onLine || !DP.storage || !(DP.cur && DP.cur.user)) return;
    if (busy) { again = true; return; }
    busy = true; st.busy = true; notify();
    try {
      let stop = false;
      do {
        again = false;
        for (const it of await qAll()) {
          try {
            const r = DP.storage.ref(it.path);
            // the phone may already have sent the file in the background (Android); a file that is already there is not sent twice
            let url = it.url || '';
            if (!url) {
              try { await r.put(it.blob, {contentType: it.type || 'image/jpeg'}); }
              catch (e) { if (!/unauthorized/i.test(String(e && e.code))) throw e; url = await r.getDownloadURL().catch(() => { throw e; }); }
            }
            if (!url) url = await r.getDownloadURL();
            // a marked copy fills the photo's picture; the original of a marked photo goes under "orig" (kept for marking again)
            const pid = it.pid || it.id, rec = it.asOrig ? {orig: {url, path: it.path}} : it.pid ? {url, path: it.path} : {url, path: it.path, at: it.at, by: it.by};
            // the photo may have been deleted while its file was going up: then nothing is written back
            if (await qHas(it.id)) await DP.db.collection(it.col).doc(it.docId).set(it.field ? {[it.field]: {url, path: it.path}} : {photos: {[pid]: rec}}, {merge: true});
            await qDel(it.id); delete st.fails[it.id]; st.done++; if (!Object.keys(st.fails).length) st.error = '';
          } catch (e) {
            console.warn('photo upload', e);
            st.fails[it.id] = (st.fails[it.id] || 0) + 1; st.error = String((e && (e.code || e.message)) || 'error').replace(/^storage\//, '').slice(0, 40); st.errorAt = Date.now();
            if (netErr(e)) { stop = true; bgSync(); break; }
          }
          await count();
        }
      } while (again && !stop);
    } finally { busy = false; again = false; st.busy = false; await count(); }
  }
  const status = () => ({pending: pendingN, total: st.total, done: st.done, busy: st.busy, error: pendingN ? st.error : '', items: items.slice()});
  // local preview for photos still waiting on this phone
  async function srcOf(id, p) {
    if (p && p.url) return p.url;
    if (local[id]) return local[id];
    if (demo) return '';
    try { const all = await qAll(), it = all.find(x => x.id === id + '~m') || all.find(x => x.id === id); if (it) return (local[id] = URL.createObjectURL(it.blob)); } catch (e) {}
    return '';
  }
  // try again when the network comes back, when the app comes back to the front (a phone pauses a web app in the background),
  // and every 30 seconds while it is open
  window.addEventListener('online', upload);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') upload(); });
  window.addEventListener('pageshow', () => upload());
  setInterval(() => { if (pendingN) upload(); }, 30e3);
  setTimeout(() => { count().then(n => { if (n) bgSync(); }); upload(); }, 1500);

  window.DPPhotos = {add, addWith, queueFile, remove, annotate, origSrc, srcOf, srcNow: id => local[id] || '', upload, count, status, onPending: f => listeners.push(f), get pending() { return pendingN; }, shrink};
})();
