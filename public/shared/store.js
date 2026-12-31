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
    watchDoc(c, id, cb) { return demoStore.watch(c, l => cb(l.find(x => x.id === id) || null)); },   // (no errors in demo)
    async get(c, id) { const d = colOf(c)[id]; return d ? fromDb({id, ...d}) : null; },
    async set(c, id, data, merge = true) { data = chk(data); const col = colOf(c); col[id] = clean(merge ? deep(col[id], {...data, updatedAt: now(), updatedBy: who()}) : {...strip(data), updatedAt: now(), updatedBy: who()}); save(); emit(c); },
    async add(c, data) { const id = newId(); await demoStore.set(c, id, {...data, createdAt: data.createdAt || now(), createdBy: data.createdBy || who()}, false); return id; },
    async setMany(c, items) { items = items.map(x => ({...x, data: chk(x.data)})); const col = colOf(c); for (const {id, data, merge = true} of items) col[id] = clean(merge ? deep(col[id], {...data, updatedAt: now(), updatedBy: who()}) : {...strip(data), updatedAt: now(), updatedBy: who()}); save(); emit(c); },
    async updateMany(c, ids, patch) { patch = chk(patch); const col = colOf(c); for (const id of ids) if (col[id]) col[id] = clean(deep(col[id], {...patch, updatedAt: now(), updatedBy: who()})); save(); emit(c); },
    serverNow: () => Date.now(),
    inc: n => ({__inc: n}), del: () => ({__del: 1}), union: (...a) => ({__union: a}), unionOf: a => ({__union: a}), removeOf: a => ({__remove: a}),
    async remove(c, id) { delete colOf(c)[id]; save(); emit(c); },
    async removeMany(c, ids) { const col = colOf(c); for (const id of ids) delete col[id]; save(); emit(c); },
    async batch(items) { for (const {c, id, data, merge = true} of items) await demoStore.set(c, id, data, merge); return {done: Promise.resolve()}; },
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
  const docs = s => s.docs.map(d => { const o = fromDb({id: d.id, ...d.data()}); if (d.metadata && d.metadata.hasPendingWrites) Object.defineProperty(o, '_pend', {value: true}); return o; });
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
  // A list that gets no first answer within 8 seconds while the phone says it is online: the link to the server is
  // most likely dead without saying so (the app was in the background, the phone changed network). Firestore then
  // holds back even what is already kept on the phone, so the page stays empty. The app is told (DPStore.onSlow)
  // and opens the link again; what is on the phone shows at once and the newest data follows.
  // A big list on a slow connection can take longer than that while the link is fine (a new phone loading months of
  // work): opening the link again would only start the download over. So while any list has had an answer from the
  // server in the last 8 seconds, this list just keeps waiting and looks again later.
  let serverAt = 0;
  const alive = s => { if (!s || !s.metadata || !s.metadata.fromCache) serverAt = Date.now(); };
  const firstWait = c => {
    let tm = null;
    const arm = () => { tm = setTimeout(() => { tm = null;
      if (Date.now() - serverAt < 8000) return arm();
      if (navigator.onLine !== false) { try { DPStore.onSlow && DPStore.onSlow(c); } catch (x) {} } }, 8000); };
    arm();
    return () => { if (tm) { clearTimeout(tm); tm = null; } };
  };
  // A one-off read that finds no link to the server (the link is being opened again, the phone just woke up) and
  // nothing kept on the phone fails with "unavailable". Nobody can do anything about it on the page, which then stays
  // empty (12-17 log: the 产季 of the dashboard and the map). So it is tried again a few times, 1.5, 3 and 6 s later.
  const again = async f => {
    for (let i = 0; ; i++) {
      try { return await f(); }
      catch (e) { if (i >= 3 || !e || e.code !== 'unavailable') throw e; await new Promise(r => setTimeout(r, 1500 * 2 ** i)); }
    }
  };
  const fsStore = {
    // a list that stops (or cannot start) tells the app (DPStore.onWatchErr), so it can open the database link again
    watch(c, cb, q, onErr) {
      const fail = e => { console.warn(c, e); try { DPStore.onWatchErr && DPStore.onWatchErr(e, c); } catch (x) {} if (onErr) onErr(e); };
      const got = firstWait(c);
      // q.whole: nothing is shown until the server has answered for the whole list (what this phone still keeps may be only part of
      // it, and a total of a part is wrong); without internet, or no answer in 10 s, what the phone has is used
      let full = !(q && q.whole) || navigator.onLine === false, held = null, tw = null;
      const whole = s => { if (full) return true; if (!s.metadata.fromCache) { full = true; clearTimeout(tw); return true; } held = s; if (!tw) tw = setTimeout(() => { if (!full) { full = true; cb(docs(held)); } }, 10000); return false; };
      try { const un = build(c, q).onSnapshot({includeMetadataChanges: c === 'taskEntries' || c === 'taskMsgs' || c === 'dmMsgs' || !!(q && q.whole)}   /* taskMsgs, dmMsgs: the talk's clock turns into a tick when the server has it */, s => { got(); alive(s); if (!whole(s)) return; cb(docs(s)); }, e => { got(); fail(e); }); return () => { clearTimeout(tw); full = true; got(); un(); }; }
      catch (e) { got(); setTimeout(() => fail(e), 0); return () => {}; }   // later, so a page still being drawn is not called back half-made
    },
    async list(c, q) { return docs(await again(() => build(c, q).get())); },
    // onErr given: a failed read is not passed on as "no such record" (the dashboard layout must not fall back to default)
    watchDoc(c, id, cb, onErr) {
      const fail = e => { console.warn(c, e); try { DPStore.onWatchErr && DPStore.onWatchErr(e, c); } catch (x) {} if (onErr) onErr(e); else cb(null); };
      const got = firstWait(c);
      try { const un = ref(c).doc(id).onSnapshot(s => { got(); alive(s); cb(s.exists ? fromDb({id: s.id, ...s.data()}) : null); }, e => { got(); fail(e); }); return () => { got(); un(); }; }
      catch (e) { got(); setTimeout(() => fail(e), 0); return () => {}; }
    },
    async get(c, id) { const s = await again(() => ref(c).doc(id).get()); return s.exists ? fromDb({id, ...s.data()}) : null; },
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
    // several records that must land together (a tree row and the task's count): all go, or none, and the caller hears if the server refuses
    async batch(items) { const b = DP.db.batch(); try { for (const {c, id, data, merge = true} of items) b.set(ref(c).doc(id), stamp(data), {merge}); } catch (e) { failed(e); throw e; } const p = track(b.commit()); p.catch(failed); return {done: p}; },
    async updateMany(c, ids, patch) { await fsStore.setMany(c, ids.map(id => ({id, data: patch}))); },
    async remove(c, id) { const p = track(ref(c).doc(id).delete()); if (navigator.onLine) await p; else p.catch(failed); },
    // many records taken away, a batch at a time (undoing an import)
    async removeMany(c, ids) {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const b = DP.db.batch(); for (const id of ids.slice(i, i + CHUNK)) b.delete(ref(c).doc(id));
        const p = track(b.commit()); if (navigator.onLine) await p; else p.catch(failed);
      }
    },
    // changes saved on this phone before the app was closed (Firestore keeps them on the phone) count as one waiting item
    pending: () => pendingWrites + leftover,
    tracked: () => pendingWrites,   // only the changes made in this run of the app (no "still checking" item)
    _test: {toDb, fromDb, nested},
    inc: n => firebase.firestore.FieldValue.increment(n), del: () => firebase.firestore.FieldValue.delete(),
    serverNow: () => firebase.firestore.FieldValue.serverTimestamp(),   // the server's own clock, set when the write arrives
    union: (...a) => firebase.firestore.FieldValue.arrayUnion(...a), unionOf: a => firebase.firestore.FieldValue.arrayUnion(...a), removeOf: a => firebase.firestore.FieldValue.arrayRemove(...a),
  };

  // ---------- a task's tree rows live in their own records (taskEntries), one record per row ----------
  // A task used to keep every row inside itself; a big task could grow past what one record can hold.
  // Rows are now kept one by one. Rows still inside an older task are read too, so nothing goes missing:
  // a row copied out is marked "moved" inside the task (the old copy stays as it was) and its own record is used.
  // Every screen still sees task.entries as before.
  const base = demo ? demoStore : fsStore, ENT = 'taskEntries', IN = 30;
  const eKey = (task, eid) => `${task}_${eid}`;
  const needs = tk => tk && tk.entSub === true;
  const mergeRows = (tk, rows) => {
    if (!tk) return tk;
    const out = {};
    for (const [k, e] of Object.entries(tk.entries || {})) if (e && !e.moved) out[k] = e;
    for (const r of rows || []) { if (!r || !r.eid) continue; const {id, task, eid, site, type, ...e} = r; if (r._pend) Object.defineProperty(e, '_pend', {value: true}); out[eid] = e; }
    const res = {...tk, entries: out};
    // which rows still have their older copy inside the task (so an edit can mark that copy as moved)
    Object.defineProperty(res, '_emb', {value: Object.keys(tk.entries || {}).filter(k => tk.entries[k] && !tk.entries[k].moved), enumerable: false});
    return res;
  };
  const byTask = rows => { const m = {}; for (const r of rows) (m[r.task] = m[r.task] || []).push(r); return m; };
  const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
  const plainQ = q => { if (!q || !q.noRows) return q; const {noRows, ...r} = q; return r; };

  // ---------- a task's summary of its tree rows (agg) ----------
  // Pages that only show a task's state (home, the work list, the dashboard, the map) read the task without its rows
  // (Bryan 12-21: a tying or harvest task can hold thousands). What they need from the rows is kept on the task:
  //   chk: the kinds of check any row got (the task's red flag), cnt: {site: {day: fruit}}, ud: {person: {day: rows}}.
  // It changes in the same step as the row. A task made before this has none: its rows are read once, the summary
  // is worked out, and someone who may change the task saves it (DPStore.onAggFix), so it is read with rows only once.
  const AGG_V = 1;
  const hasAgg = tk => !!(tk && tk.agg && tk.agg.v === AGG_V);
  const rowSite = (tk, e) => (e.tree && String(e.tree).split('-')[0]) || tk.site || '';
  const rowParts = (tk, e) => {   // what one row adds to the summary
    if (!e || e.moved) return null;
    const d = e.date || tk.date || '', n = Number(e.count) > 0 ? Number(e.count) : 0;
    return {site: rowSite(tk, e), d, n, by: e.by || '', chk: (e.checks || []).map(c => c && c.kind).filter(Boolean)};
  };
  const aggOf = tk => {
    const a = {v: AGG_V, chk: [], cnt: {}, ud: {}}, chk = new Set();
    for (const e of Object.values((tk && tk.entries) || {})) {
      const r = rowParts(tk, e); if (!r) continue;
      r.chk.forEach(k => chk.add(k));
      if (r.n && r.site && r.d) { const c = a.cnt[r.site] = a.cnt[r.site] || {}; c[r.d] = (c[r.d] || 0) + r.n; }
      if (r.by && r.d) { const u = a.ud[r.by] = a.ud[r.by] || {}; u[r.d] = (u[r.d] || 0) + 1; }
    }
    a.chk = [...chk].sort();
    return a;
  };
  // the change one row makes: old row out (or null), new row in (or null), as additions the database adds up
  const aggDelta = (tk, oldRow, newRow) => {
    const cnt = {}, ud = {};
    const add = (r, m) => { if (!r) return;
      if (r.n && r.site && r.d) { const c = cnt[r.site] = cnt[r.site] || {}; c[r.d] = (c[r.d] || 0) + m * r.n; }
      if (r.by && r.d) { const u = ud[r.by] = ud[r.by] || {}; u[r.d] = (u[r.d] || 0) + m; } };
    add(rowParts(tk, oldRow), -1); add(rowParts(tk, newRow), 1);
    const inc = o => { const out = {}; for (const [k, v] of Object.entries(o)) { const w = {}; for (const [d, n] of Object.entries(v)) if (n) w[d] = base.inc(n); if (Object.keys(w).length) out[k] = w; } return out; };
    const p = {v: AGG_V}, c = inc(cnt), u = inc(ud);
    if (Object.keys(c).length) p.cnt = c; if (Object.keys(u).length) p.ud = u;
    return p;
  };
  // the same summary, written so it can be compared (no zero days, no empty people or gardens)
  const aggKey = a => { if (!a) return ''; const z = o => Object.fromEntries(Object.keys(o || {}).sort().map(k => [k, Object.fromEntries(Object.keys(o[k] || {}).sort().filter(d => Number(o[k][d]) > 0).map(d => [d, Number(o[k][d])]))]).filter(([, v]) => Object.keys(v).length));
    return JSON.stringify([[...(a.chk || [])].sort(), z(a.cnt), z(a.ud)]); };
  // tasks read without rows that have no summary yet: their rows once (kept per task until the task changes)
  const aggMemo = new Map();
  const withAgg = async l => {
    const need = l.filter(tk => needs(tk) && !hasAgg(tk));
    if (!need.length) return l;
    const ver = tk => tk.id + '|' + (tk.updatedAt || 0);
    const todo = need.filter(tk => !aggMemo.has(ver(tk)));
    if (todo.length) {
      const m = await rowsFor(todo.map(x => x.id)), fix = [];
      for (const tk of todo) { const a = aggOf(mergeRows(tk, m[tk.id])); aggMemo.set(ver(tk), a); fix.push({tk, agg: a}); }
      if (aggMemo.size > 3000) aggMemo.clear();
      try { store.onAggFix && store.onAggFix(fix); } catch (e) { console.warn('agg fix', e); }
    }
    return l.map(tk => needs(tk) && !hasAgg(tk) && aggMemo.has(ver(tk)) ? {...tk, agg: aggMemo.get(ver(tk))} : tk);
  };
  const rowsFor = async ids => {
    const all = await Promise.all(chunks(ids, IN).map(c => base.list(ENT, {where: [['task', 'in', c]]}).catch(e => { failed(e); return []; })));
    return byTask(all.flat());
  };
  const store = Object.assign({}, base, {
    async list(c, q) {
      const l = await base.list(c, plainQ(q));
      if (c === 'tasks' && q && q.noRows) return withAgg(l);
      if (c !== 'tasks') return l;
      const ids = l.filter(needs).map(x => x.id);
      if (!ids.length) return l;
      const m = await rowsFor(ids);
      return l.map(tk => needs(tk) ? mergeRows(tk, m[tk.id]) : tk);
    },
    async get(c, id) {
      const d = await base.get(c, id);
      if (c !== 'tasks' || !d) return d;
      return mergeRows(d, (await rowsFor([id]))[id]);
    },
    watchDoc(c, id, cb, onErr) {
      if (c !== 'tasks') return base.watchDoc(c, id, cb, onErr);
      let tk, got = false, rows = null;
      const emit = () => { if (got && rows) cb(tk ? mergeRows(tk, rows) : null); };
      const a = base.watchDoc(c, id, d => { tk = d; got = true; emit(); });
      const b = base.watch(ENT, l => { rows = l; emit(); }, {where: [['task', '==', id]]}, e => { failed(e); rows = rows || []; emit(); });
      return () => { a(); b(); };
    },
    watch(c, cb, q, onErr) {
      if (c !== 'tasks') return base.watch(c, cb, q, onErr);
      if (q && q.noRows) {   // without rows: a task with no summary yet gets one first (its rows read once)
        let seq = 0, dead = false;
        const un = base.watch(c, l => { const my = ++seq; withAgg(l).then(r => { if (!dead && my === seq) cb(r); }, e => { failed(e); if (!dead && my === seq) cb(l); }); }, plainQ(q), onErr);
        return () => { dead = true; un(); };
      }
      // rows are watched in groups of up to 30 tasks; a group is kept while any of its tasks is still shown
      let tasks = null, dead = false;
      const groups = [], seen = new Set();
      const emit = () => {
        if (dead || !tasks || groups.some(g => !g.ready)) return;
        const m = {}; for (const g of groups) for (const [k, v] of Object.entries(g.rows)) m[k] = v;
        cb(tasks.map(tk => needs(tk) ? mergeRows(tk, m[tk.id] || []) : tk));
      };
      const un = base.watch(c, l => {
        tasks = l;
        const ids = l.filter(needs).map(x => x.id), now = new Set(ids);
        for (let i = groups.length - 1; i >= 0; i--) if (!groups[i].ids.some(x => now.has(x))) { groups[i].un(); groups[i].ids.forEach(x => seen.delete(x)); groups.splice(i, 1); }
        for (const part of chunks(ids.filter(x => !seen.has(x)), IN)) {
          const g = {ids: part, ready: false, rows: {}};
          part.forEach(x => seen.add(x));
          g.un = base.watch(ENT, rl => { g.ready = true; g.rows = byTask(rl); emit(); }, {where: [['task', 'in', part]], whole: q && q.whole}, e => { failed(e); g.ready = true; emit(); });
          groups.push(g);
        }
        emit();
      }, plainQ(q), onErr);
      return () => { dead = true; un(); groups.forEach(g => g.un()); };
    },
    // one tree row: saved in its own record; the copy inside an older task (if any) is marked moved, never removed here
    rowDoc: (tk, eid, e) => ({c: ENT, id: eKey(tk.id, eid), merge: false, data: {...e, task: tk.id, eid, site: (e.tree && String(e.tree).split('-')[0]) || tk.site || null, type: tk.type || null}}),
    async setRow(tk, eid, e) {
      await base.set(ENT, eKey(tk.id, eid), {...e, task: tk.id, eid, site: (e.tree && String(e.tree).split('-')[0]) || tk.site || null, type: tk.type || null}, false);   // the tree's own garden (a task can cover several)
    },
    async delRow(tk, eid) { await base.remove(ENT, eKey(tk.id, eid)); },
    rowKey: eKey,
    hasAgg, aggOf, aggDelta, aggKey,
    _rows: {mergeRows},
  });

  window.DPStore = store;
})();
