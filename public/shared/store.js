// One data layer for both apps.
// With Firebase connected it reads and writes Firestore (works offline, uploads later).
// In demo mode (no Firebase yet) it keeps everything in this browser only, so the screens can be tried out.
(function () {
  const {demo} = DP;
  const CHUNK = 400;   // Firestore allows up to 500 writes in one batch

  // ---------- demo: data kept in this browser (localStorage) ----------
  const KEY = 'dp.demo.v1';
  let mem = null;
  const listeners = {};
  const load = () => {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { mem = {}; }
    return mem;
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { console.warn('demo save failed', e); } };
  const colOf = c => (load()[c] = load()[c] || {});
  const listOf = c => Object.entries(colOf(c)).map(([id, d]) => ({id, ...d}));
  const emit = c => { const l = listOf(c); (listeners[c] || []).forEach(cb => cb(l)); };
  const clean = o => JSON.parse(JSON.stringify(o, (k, v) => v === undefined ? undefined : v));

  const demoStore = {
    watch(c, cb) { (listeners[c] = listeners[c] || []).push(cb); setTimeout(() => cb(listOf(c)), 0); return () => { listeners[c] = listeners[c].filter(x => x !== cb); }; },
    async get(c, id) { const d = colOf(c)[id]; return d ? {id, ...d} : null; },
    async set(c, id, data, merge = true) { const col = colOf(c); col[id] = clean(merge ? {...col[id], ...data} : data); save(); emit(c); },
    async setMany(c, items) { const col = colOf(c); for (const {id, data, merge = true} of items) col[id] = clean(merge ? {...col[id], ...data} : data); save(); emit(c); },
    async updateMany(c, ids, patch) { const col = colOf(c); for (const id of ids) if (col[id]) col[id] = clean({...col[id], ...patch}); save(); emit(c); },
    async remove(c, id) { delete colOf(c)[id]; save(); emit(c); },
    async clearDemo() { mem = {}; save(); Object.keys(listeners).forEach(emit); },
  };

  // ---------- Firebase: Firestore ----------
  const fsStore = {
    watch(c, cb) { return DP.db.collection(c).onSnapshot(s => cb(s.docs.map(d => ({id: d.id, ...d.data()}))), e => console.warn(c, e)); },
    async get(c, id) { const s = await DP.db.collection(c).doc(id).get(); return s.exists ? {id, ...s.data()} : null; },
    async set(c, id, data, merge = true) { await DP.db.collection(c).doc(id).set(stamp(data), {merge}); },
    async setMany(c, items) {
      for (let i = 0; i < items.length; i += CHUNK) {
        const b = DP.db.batch();
        for (const {id, data, merge = true} of items.slice(i, i + CHUNK)) b.set(DP.db.collection(c).doc(id), stamp(data), {merge});
        await b.commit();
      }
    },
    async updateMany(c, ids, patch) { await fsStore.setMany(c, ids.map(id => ({id, data: patch}))); },
    async remove(c, id) { await DP.db.collection(c).doc(id).delete(); },
  };
  // who changed what, and when
  function stamp(d) {
    const u = DP.auth && DP.auth.currentUser;
    return {...d, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedBy: u ? u.uid : null};
  }

  window.DPStore = demo ? demoStore : fsStore;
})();
