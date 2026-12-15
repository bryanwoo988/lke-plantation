// One data layer for both apps.
// Firebase connected: Firestore (works offline; writes wait on the phone and upload later).
// Demo mode (no Firebase yet): everything stays in this browser only, so the whole app can be tried.
(function () {
  const {demo, newId} = DP;
  const CHUNK = 400;   // Firestore allows up to 500 writes in one batch
  const OPS = {'==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b,
    'in': (a, b) => b.includes(a), 'array-contains': (a, b) => Array.isArray(a) && a.includes(b), 'array-contains-any': (a, b) => Array.isArray(a) && a.some(x => b.includes(x))};
  // q = {where: [[field, op, value], ...], order: [field, 'asc'|'desc'], limit: n}
  const applyQ = (list, q) => {
    if (!q) return list;
    let l = list.filter(d => (q.where || []).every(([f, op, v]) => OPS[op](d[f], v)));
    if (q.order) { const [f, dir] = q.order, m = dir === 'desc' ? -1 : 1; l.sort((a, b) => (a[f] > b[f] ? 1 : a[f] < b[f] ? -1 : 0) * m); }
    if (q.limit) l = l.slice(0, q.limit);
    return l;
  };

  // ---------- demo: this browser only ----------
  const KEY = 'dp.demo.v2';
  let mem = null;
  const listeners = {};
  const load = () => { if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { mem = {}; } return mem; };
  let saveT = null;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { console.warn('demo save failed', e); } }, 60); };
  const colOf = c => (load()[c] = load()[c] || {});
  const listOf = c => Object.entries(colOf(c)).map(([id, d]) => ({id, ...d}));
  const emit = c => { const l = listOf(c); (listeners[c] || []).forEach(x => x.cb(applyQ(l, x.q))); };
  const clean = o => JSON.parse(JSON.stringify(o, (k, v) => v === undefined ? undefined : v));
  // Same as Firestore set(..., {merge:true}): nested maps merge, {__inc:n} adds, {__del:1} removes the field.
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const deep = (a, b) => {
    const o = isObj(a) ? {...a} : {};
    for (const k in b) {
      const v = b[k];
      if (isObj(v) && '__inc' in v) o[k] = (Number(o[k]) || 0) + v.__inc;
      else if (isObj(v) && '__del' in v) delete o[k];
      else if (isObj(v) && '__union' in v) o[k] = [...new Set([...(Array.isArray(o[k]) ? o[k] : []), ...v.__union])];
      else if (isObj(v) && '__remove' in v) o[k] = (Array.isArray(o[k]) ? o[k] : []).filter(x => !v.__remove.includes(x));
      else if (isObj(v) && !('__plain' in v)) o[k] = deep(o[k], v);
      else o[k] = v;
    }
    return o;
  };
  const strip = d => { const o = {}; for (const k in d) { const v = d[k]; if (isObj(v) && ('__inc' in v)) o[k] = v.__inc; else if (isObj(v) && '__union' in v) o[k] = v.__union; else if (isObj(v) && '__remove' in v) o[k] = []; else if (isObj(v) && '__del' in v) continue; else o[k] = isObj(v) ? strip(v) : v; } return o; };
  const now = () => Date.now();
  const who = () => (DP.cur.user && DP.cur.user.uid) || null;

  const demoStore = {
    watch(c, cb, q) { const x = {cb, q}; (listeners[c] = listeners[c] || []).push(x); setTimeout(() => cb(applyQ(listOf(c), q)), 0); return () => { listeners[c] = listeners[c].filter(y => y !== x); }; },
    async list(c, q) { return applyQ(listOf(c), q); },
    watchDoc(c, id, cb) { return demoStore.watch(c, l => cb(l.find(x => x.id === id) || null)); },
    async get(c, id) { const d = colOf(c)[id]; return d ? {id, ...d} : null; },
    async set(c, id, data, merge = true) { const col = colOf(c); col[id] = clean(merge ? deep(col[id], {...data, updatedAt: now(), updatedBy: who()}) : {...strip(data), updatedAt: now(), updatedBy: who()}); save(); emit(c); },
    async add(c, data) { const id = newId(); await demoStore.set(c, id, {...data, createdAt: data.createdAt || now(), createdBy: data.createdBy || who()}, false); return id; },
    async setMany(c, items) { const col = colOf(c); for (const {id, data, merge = true} of items) col[id] = clean(merge ? deep(col[id], {...data, updatedAt: now(), updatedBy: who()}) : {...strip(data), updatedAt: now(), updatedBy: who()}); save(); emit(c); },
    async updateMany(c, ids, patch) { const col = colOf(c); for (const id of ids) if (col[id]) col[id] = clean(deep(col[id], {...patch, updatedAt: now(), updatedBy: who()})); save(); emit(c); },
    inc: n => ({__inc: n}), del: () => ({__del: 1}), union: (...a) => ({__union: a}), unionOf: a => ({__union: a}), removeOf: a => ({__remove: a}),
    async remove(c, id) { delete colOf(c)[id]; save(); emit(c); },
    async clearDemo() { mem = {}; try { localStorage.removeItem(KEY); } catch (e) {} Object.keys(listeners).forEach(emit); },
    pending: () => 0,
  };

  // ---------- Firebase: Firestore ----------
  const ref = c => DP.db.collection(c);
  const build = (c, q) => {
    let r = ref(c);
    for (const [f, op, v] of (q && q.where) || []) r = r.where(f, op, v);
    if (q && q.order) r = r.orderBy(q.order[0], q.order[1] || 'asc');
    if (q && q.limit) r = r.limit(q.limit);
    return r;
  };
  const docs = s => s.docs.map(d => ({id: d.id, ...d.data()}));
  const stamp = d => ({...d, updatedAt: Date.now(), updatedBy: who()});
  let pendingWrites = 0;
  const track = p => { pendingWrites++; DPStore.onPending && DPStore.onPending(); return p.finally(() => { pendingWrites--; DPStore.onPending && DPStore.onPending(); }); };
  const fsStore = {
    watch(c, cb, q, onErr) { return build(c, q).onSnapshot({includeMetadataChanges: false}, s => cb(docs(s)), e => { console.warn(c, e); if (onErr) onErr(e); }); },
    async list(c, q) { return docs(await build(c, q).get()); },
    watchDoc(c, id, cb) { return ref(c).doc(id).onSnapshot(s => cb(s.exists ? {id: s.id, ...s.data()} : null), e => { console.warn(c, e); cb(null); }); },
    async get(c, id) { const s = await ref(c).doc(id).get(); return s.exists ? {id, ...s.data()} : null; },
    // writes resolve right away when offline (Firestore queues them); the promise only tracks the upload
    async set(c, id, data, merge = true) { track(ref(c).doc(id).set(stamp(data), {merge})).catch(e => console.warn(e)); },
    async add(c, data) { const r = ref(c).doc(); track(r.set(stamp({...data, createdAt: data.createdAt || Date.now(), createdBy: data.createdBy || who()}))).catch(e => console.warn(e)); return r.id; },
    async setMany(c, items) {
      for (let i = 0; i < items.length; i += CHUNK) {
        const b = DP.db.batch();
        for (const {id, data, merge = true} of items.slice(i, i + CHUNK)) b.set(ref(c).doc(id), stamp(data), {merge});
        // online: wait so progress bars are true; offline: Firestore keeps the batch and uploads it later
        const p = track(b.commit());
        if (navigator.onLine) await p; else p.catch(e => console.warn(e));
      }
    },
    async updateMany(c, ids, patch) { await fsStore.setMany(c, ids.map(id => ({id, data: patch}))); },
    async remove(c, id) { const p = track(ref(c).doc(id).delete()); if (navigator.onLine) await p; else p.catch(e => console.warn(e)); },
    pending: () => pendingWrites,
    inc: n => firebase.firestore.FieldValue.increment(n), del: () => firebase.firestore.FieldValue.delete(),
    union: (...a) => firebase.firestore.FieldValue.arrayUnion(...a), unionOf: a => firebase.firestore.FieldValue.arrayUnion(...a), removeOf: a => firebase.firestore.FieldValue.arrayRemove(...a),
  };

  window.DPStore = demo ? demoStore : fsStore;
})();
