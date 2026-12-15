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

  // Firestore can't keep a list inside a list. Block outlines are [[lat, lng], ...] in the app,
  // so they are saved as [{lat, lng}, ...] and turned back when read (old and new both read fine).
  const polyOut = p => Array.isArray(p) ? p.map(x => Array.isArray(x) ? {lat: +x[0], lng: +x[1]} : x) : p;
  const polyIn = p => Array.isArray(p) ? p.map(x => x && !Array.isArray(x) && typeof x === 'object' && 'lat' in x ? [x.lat, x.lng] : x) : p;
  const fromDb = o => (o && Array.isArray(o.poly) ? {...o, poly: polyIn(o.poly)} : o);
  const nested = (v, path) => { // name of the first field holding a list inside a list, or ''
    if (Array.isArray(v)) { for (const x of v) { if (Array.isArray(x)) return path; const r = x && typeof x === 'object' ? nested(x, path) : ''; if (r) return r; } return ''; }
    if (v && typeof v === 'object' && v.constructor === Object) for (const k of Object.keys(v)) { const r = nested(v[k], path ? path + '.' + k : k); if (r) return r; }
    return '';
  };
  const toDb = d => { const o = d && 'poly' in d ? {...d, poly: polyOut(d.poly)} : d; const bad = nested(o, ''); if (bad) throw new Error('nested-array:' + bad); return o; };
  // a write that fails (bad data, no permission) is shown to the user instead of vanishing
  const failed = e => { console.warn(e); DPStore.onError && DPStore.onError(e); };
  const chk = d => { try { return toDb(d); } catch (e) { failed(e); throw e; } };
  // the demo copy keeps the same rule, so the automatic checks catch a list inside a list too
  const inDemo = l => l.map(fromDb);
  const demoStore = {
    watch(c, cb, q) { const x = {cb: l => cb(inDemo(l)), q}; (listeners[c] = listeners[c] || []).push(x); setTimeout(() => x.cb(applyQ(listOf(c), q)), 0); return () => { listeners[c] = listeners[c].filter(y => y !== x); }; },
    async list(c, q) { return inDemo(applyQ(listOf(c), q)); },
    watchDoc(c, id, cb) { return demoStore.watch(c, l => cb(l.find(x => x.id === id) || null)); },
    async get(c, id) { const d = colOf(c)[id]; return d ? fromDb({id, ...d}) : null; },
    async set(c, id, data, merge = true) { data = chk(data); const col = colOf(c); col[id] = clean(merge ? deep(col[id], {...data, updatedAt: now(), updatedBy: who()}) : {...strip(data), updatedAt: now(), updatedBy: who()}); save(); emit(c); },
    async add(c, data) { const id = newId(); await demoStore.set(c, id, {...data, createdAt: data.createdAt || now(), createdBy: data.createdBy || who()}, false); return id; },
    async setMany(c, items) { items = items.map(x => ({...x, data: chk(x.data)})); const col = colOf(c); for (const {id, data, merge = true} of items) col[id] = clean(merge ? deep(col[id], {...data, updatedAt: now(), updatedBy: who()}) : {...strip(data), updatedAt: now(), updatedBy: who()}); save(); emit(c); },
    async updateMany(c, ids, patch) { patch = chk(patch); const col = colOf(c); for (const id of ids) if (col[id]) col[id] = clean(deep(col[id], {...patch, updatedAt: now(), updatedBy: who()})); save(); emit(c); },
    inc: n => ({__inc: n}), del: () => ({__del: 1}), union: (...a) => ({__union: a}), unionOf: a => ({__union: a}), removeOf: a => ({__remove: a}),
    async remove(c, id) { delete colOf(c)[id]; save(); emit(c); },
    async clearDemo() { mem = {}; try { localStorage.removeItem(KEY); } catch (e) {} Object.keys(listeners).forEach(emit); },
    pending: () => 0,
    _test: {toDb, fromDb, nested},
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
  const docs = s => s.docs.map(d => fromDb({id: d.id, ...d.data()}));
  const stamp = d => toDb({...d, updatedAt: Date.now(), updatedBy: who()});
  let pendingWrites = 0, leftover = 0, checking = false;
  const checkLeft = () => {
    if (checking || !DP.db || !DP.db.waitForPendingWrites) return; checking = true;
    let done = false; const w = DP.db.waitForPendingWrites().catch(() => {}).finally(() => { done = true; checking = false; if (leftover) { leftover = 0; DPStore.onPending && DPStore.onPending(); } });
    setTimeout(() => { if (!done && !pendingWrites) { leftover = 1; DPStore.onPending && DPStore.onPending(); } }, 600);
    return w;
  };
  if (!demo && typeof document !== 'undefined') { setTimeout(checkLeft, 2500); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkLeft(); }); }
  const track = p => { pendingWrites++; DPStore.onPending && DPStore.onPending(); return p.finally(() => { pendingWrites--; DPStore.onPending && DPStore.onPending(); }); };
  const fsStore = {
    watch(c, cb, q, onErr) { return build(c, q).onSnapshot({includeMetadataChanges: false}, s => cb(docs(s)), e => { console.warn(c, e); if (onErr) onErr(e); }); },
    async list(c, q) { return docs(await build(c, q).get()); },
    watchDoc(c, id, cb) { return ref(c).doc(id).onSnapshot(s => cb(s.exists ? fromDb({id: s.id, ...s.data()}) : null), e => { console.warn(c, e); cb(null); }); },
    async get(c, id) { const s = await ref(c).doc(id).get(); return s.exists ? fromDb({id, ...s.data()}) : null; },
    // writes resolve right away when offline (Firestore queues them); the promise only tracks the upload
    // a bad-data error comes back to the caller right away (and is shown); an upload error is shown when it happens
    async set(c, id, data, merge = true) { let w; try { w = ref(c).doc(id).set(stamp(data), {merge}); } catch (e) { failed(e); throw e; } track(w).catch(failed); },
    async add(c, data) { const r = ref(c).doc(); let w; try { w = r.set(stamp({...data, createdAt: data.createdAt || Date.now(), createdBy: data.createdBy || who()})); } catch (e) { failed(e); throw e; } track(w).catch(failed); return r.id; },
    async setMany(c, items) {
      for (let i = 0; i < items.length; i += CHUNK) {
        const b = DP.db.batch();
        try { for (const {id, data, merge = true} of items.slice(i, i + CHUNK)) b.set(ref(c).doc(id), stamp(data), {merge}); } catch (e) { failed(e); throw e; }
        // online: wait so progress bars are true; offline: Firestore keeps the batch and uploads it later
        const p = track(b.commit());
        if (navigator.onLine) await p; else p.catch(failed);
      }
    },
    async updateMany(c, ids, patch) { await fsStore.setMany(c, ids.map(id => ({id, data: patch}))); },
    async remove(c, id) { const p = track(ref(c).doc(id).delete()); if (navigator.onLine) await p; else p.catch(failed); },
    // changes saved on this phone before the app was closed (Firestore keeps them on the phone) count as one waiting item
    pending: () => pendingWrites + leftover,
    _test: {toDb, fromDb, nested},
    inc: n => firebase.firestore.FieldValue.increment(n), del: () => firebase.firestore.FieldValue.delete(),
    union: (...a) => firebase.firestore.FieldValue.arrayUnion(...a), unionOf: a => firebase.firestore.FieldValue.arrayUnion(...a), removeOf: a => firebase.firestore.FieldValue.arrayRemove(...a),
  };

  window.DPStore = demo ? demoStore : fsStore;
})();
