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
  let pendingN = 0;
  const listeners = [];
  const notify = () => listeners.forEach(f => f(pendingN));
  async function count() { try { pendingN = demo ? 0 : (await qAll()).length; } catch (e) { pendingN = 0; } notify(); return pendingN; }

  // Adds a photo to collection/doc. Returns the photo entry (with a local preview url).
  async function add(col, docId, file) {
    const id = newId(), by = DP.cur.user && DP.cur.user.uid, at = Date.now();
    if (demo) {
      const url = await toDataUrl(await shrink(file, 900, 0.62));
      await DPStore.set(col, docId, {photos: {[id]: {url, at, by}}});
      return {id, url};
    }
    const blob = await shrink(file);
    const d = new Date(), path = `photos/${d.getFullYear()}/${col}/${docId}/${id}.jpg`;
    const u = URL.createObjectURL(blob); local[id] = u;
    await qPut({id, col, docId, path, blob, at, by});
    await DPStore.set(col, docId, {photos: {[id]: {url: '', path, at, by}}});
    count(); upload();
    return {id, url: u};
  }
  async function remove(col, docId, id) {
    if (!demo) { try { await qDel(id); } catch (e) {} }
    const cur = await DPStore.get(col, docId); if (!cur || !cur.photos) return;
    const p = {...cur.photos}; delete p[id];
    await DPStore.set(col, docId, {photos: p}, true);
    if (!demo) await DP.db.collection(col).doc(docId).update({['photos.' + id]: firebase.firestore.FieldValue.delete()}).catch(() => {});
  }
  // one upload run at a time; a photo added while a run is going is picked up by that run right after
  let busy = false, again = false;
  async function upload() {
    if (demo || !navigator.onLine || !DP.storage) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      let failed = false;
      do {
        again = false;
        for (const it of await qAll()) {
          try {
            const r = DP.storage.ref(it.path);
            await r.put(it.blob, {contentType: 'image/jpeg'});
            const url = await r.getDownloadURL();
            await DP.db.collection(it.col).doc(it.docId).set({photos: {[it.id]: {url, path: it.path, at: it.at, by: it.by}}}, {merge: true});
            await qDel(it.id);
          } catch (e) { console.warn('photo upload', e); failed = true; break; }
          count();
        }
      } while (again && !failed);
    } finally { busy = false; again = false; count(); }
  }
  // local preview for photos still waiting on this phone
  async function srcOf(id, p) {
    if (p && p.url) return p.url;
    if (local[id]) return local[id];
    if (demo) return '';
    try { const it = (await qAll()).find(x => x.id === id); if (it) return (local[id] = URL.createObjectURL(it.blob)); } catch (e) {}
    return '';
  }
  window.addEventListener('online', upload);
  setInterval(upload, 60e3);
  setTimeout(() => { count(); upload(); }, 1500);

  window.DPPhotos = {add, remove, srcOf, srcNow: id => local[id] || '', upload, count, onPending: f => listeners.push(f), get pending() { return pendingN; }, shrink};
})();
