// Everything that changes a task: create, start/finish (block tasks), add tree rows (tree tasks), submit,
// approve, return, edit with a log. Used by both apps so the rules are the same everywhere.
(function () {
  const {t, newId} = DP;
  const L = DPLogic;
  const S = () => DPStore;
  const me = () => App.user.uid;

  // tasks this person may see, for a date range [from, to]
  function query(from, to, extra = []) {
    const w = [['date', '>=', from], ['date', '<=', to], ...extra];
    if (!App.isManager()) w.push(['assignees', 'array-contains', me()]);
    else if (!App.isMgmt()) { const s = App.mySites(); if (s.length && s.length <= 30) w.push(['site', 'in', s]); }
    return {where: w};
  }
  // the same, live: a manager who has only some gardens also sees work given to him in another garden
  // (e.g. 补录 by Super Admin), so his own work never goes missing from his list
  // {noRows: true}: without the tree rows (timeline, export), much less to download for tying / harvest work
  function watch(from, to, cb, {noRows = false} = {}) {
    const nr = q => noRows ? {...q, noRows: true} : q;
    const s = App.isManager() && !App.isMgmt() ? App.mySites() : [];
    if (!s.length || s.length > 30) return App.watch('tasks', nr(query(from, to)), cb);
    let a = null, b = null;
    const both = () => { if (!a || !b) return; const m = new Map(a.map(x => [x.id, x])); b.forEach(x => m.set(x.id, x)); cb([...m.values()]); };
    const u1 = App.watch('tasks', nr(query(from, to)), l => { a = l; both(); });
    const u2 = App.watch('tasks', nr({where: [['date', '>=', from], ['date', '<=', to], ['assignees', 'array-contains', me()]]}), l => { b = l; both(); });
    return () => { u1(); u2(); };
  }

  async function create(d) {
    const ty = App.typeOf(d.type);
    const sites = [...new Set([d.site, ...(d.sites || [])].filter(Boolean))];
    const doc = {type: d.type, kind: ty.kind, site: d.site, sites, block: d.block || null, date: d.date, ...(d.due && d.due > d.date ? {due: d.due} : {}), assignees: d.assignees || [],
      planTrees: d.planTrees || [], note: d.note || '', plan: d.plan || {}, showRecipe: !!d.showRecipe, workerFinish: !!d.workerFinish, by: me(), byName: App.user.name,
      status: 'todo', entries: {}, sessions: {}, values: {}, treeIds: [], doneBy: [], returnedCount: 0, createdAt: Date.now(), ...(ty.kind === 'tree' ? {entSub: true, agg: {v: 1, chk: [], cnt: {}, ud: {}}} : {})};
    const mats = TaskMats.clean(d.mats);
    if (mats.length) { doc.mats = mats; doc.matsEach = d.matsEach === 'total' ? 'total' : 'day'; doc.rounds = TaskMats.roundsOf(d); }
    // 补录: work done before (Bryan fills in this year's old records) is saved as done and checked, with no notices
    if (d.done) {
      const end = [doc.due || doc.date, DP.today()].sort()[0], noon = new Date(end + 'T17:00:00').getTime();
      Object.assign(doc, {status: 'approved', backfill: true, doneDate: end, submittedAt: Math.min(noon, Date.now()), submittedBy: doc.assignees[0] || me(), doneBy: doc.assignees.slice(),
        review: {by: me(), byName: App.user.name, at: Date.now(), result: 'approved'}});
    }
    const id = await S().add('tasks', doc);
    if (d.done && mats.length) { const ids = await TaskMats.write({...doc, id}, mats, doc.matsEach); await S().set('tasks', id, {matMoves: ids, matsAt: S().serverNow()}); }
    if (d.done) return id;
    return id;
  }

  // GPS for start / finish / submit. Returns null when the phone gives none (the task gets a flag).
  async function gps() { try { return await DP.readGps(12000); } catch (e) { return null; } }
  // why the phone gave no location: denied (location not allowed), timeout (no fix in time), unavailable (location off / no signal)
  const gpsWhy = e => !e ? 'nogps' : e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : e.code === 2 ? 'unavailable' : 'nogps';
  async function gpsTry(ms = 12000) { try { return {g: slim(await DP.readGps(ms))}; } catch (e) { return {g: null, err: gpsWhy(e)}; } }
  // no location when pressing start / finish: try again in the background (3 times, about a minute in all) and save it when it comes
  // (inside or outside a block, drawn or not: the location is always kept)
  const gpsLater = async (tk, sid, k) => {
    let g = null;
    for (let i = 0; i < 3 && !g; i++) { await new Promise(r => setTimeout(r, 5000)); ({g} = await gpsTry(15000)); }   // 3 more tries, a little apart
    if (!g) return;
    const p = {[k + 'Gps']: g, [k + 'Block']: L.blockAt(g, App.blocksOfTask(tk)), [k + 'GpsLate']: true, [k + 'GpsErr']: null};
    return S().set('tasks', tk.id, {sessions: {[sid]: p}}).catch(() => {});
  };
  const slim = g => g ? {lat: +g.lat.toFixed(7), lng: +g.lng.toFixed(7), acc: Math.round(g.acc || 0), at: g.at || Date.now()} : null;

  async function start(tk) {
    const {g, err} = await gpsTry();
    const sid = newId();
    const where = g ? L.blockAt(g, App.blocksOfTask(tk)) : null;
    await S().set('tasks', tk.id, {status: tk.status === 'todo' || tk.status === 'returned' ? 'doing' : tk.status,
      sessions: {[sid]: {by: me(), startAt: Date.now(), startGps: g, startBlock: where, ...(g ? {} : {startGpsErr: err})}}, doneBy: S().union(me())});
    if (!g && err !== 'denied') gpsLater(tk, sid, 'start');
    return {sid, gps: g, where, err};
  }
  async function finish(tk, sid, {percent} = {}) {
    const {g, err} = await gpsTry();
    const where = g ? L.blockAt(g, App.blocksOfTask(tk)) : null;
    const patch = {endAt: Date.now(), endGps: g, endBlock: where, ...(g ? {} : {endGpsErr: err})};
    if (percent != null && percent !== '') patch.percent = Number(percent);
    await S().set('tasks', tk.id, {sessions: {[sid]: patch}});
    if (!g && err !== 'denied') gpsLater(tk, sid, 'end');
    return {gps: g, where, err};
  }
  const openSession = tk => L.sessionList(tk).find(s => s.by === me() && !s.endAt);

  // the task's summary of its rows (store.js) after one row changes: added up by the database, so two phones
  // writing at once both count. A task with no summary yet gets the whole of it, worked out from all its rows.
  const aggPatch = (tk, oldRow, newRow) => {
    if (!S().hasAgg(tk)) {
      const es = {...(tk.entries || {})}; if (oldRow && oldRow.id) delete es[oldRow.id]; if (newRow) es[newRow.id || '_new'] = newRow;
      return S().aggOf({...tk, entries: es});
    }
    const p = S().aggDelta(tk, oldRow, newRow), add = ((newRow && newRow.checks) || []).map(c => c.kind).filter(Boolean);
    if (oldRow) {   // a row went or changed: the flags are worked out again from the rows that stay
      const rest = L.entryList(tk).filter(e => e.id !== oldRow.id), k = new Set(add);
      rest.forEach(e => (e.checks || []).forEach(c => c && c.kind && k.add(c.kind)));
      p.chk = [...k].sort();
    } else if (add.length) p.chk = S().unionOf(add);
    return p;
  };
  // a page that has all of a task's rows checks the summary against them; if it stays different for a few
  // seconds (an older app wrote a row without it), it is written again in full. Only by someone who may change the task.
  const aggWait = new Map();
  function checkAgg(tk) {
    if (!tk || !tk.entSub || !tk.id) return;
    const staff = App.can('assign') || App.can('review'), mine = (tk.assignees || []).includes(me()) && ['todo', 'doing', 'returned'].includes(tk.status);
    if (!staff && !mine) return;
    const want = S().aggOf(tk), trees = [...new Set(L.entryList(tk).map(e => e.tree).filter(Boolean))].sort();
    const same = S().hasAgg(tk) && S().aggKey(tk.agg) === S().aggKey(want) && JSON.stringify([...(tk.treeIds || [])].sort()) === JSON.stringify(trees);
    clearTimeout(aggWait.get(tk.id)); aggWait.delete(tk.id);
    if (same) return;
    aggWait.set(tk.id, setTimeout(() => {
      aggWait.delete(tk.id);
      S().batch([{c: 'tasks', id: tk.id, data: {agg: S().del(), treeIds: S().del()}}, {c: 'tasks', id: tk.id, data: {agg: want, treeIds: trees}}]).catch(() => {});
    }, 4000));
  }

  // one tree row: {tree, count, variety, girth, gps, eremark}
  // a tree the database refused stays on this phone (with its own id, so its photo still matches) until it is sent again
  const FAILKEY = 'dp.rowfail';
  const failList = () => { try { return JSON.parse(localStorage.getItem(FAILKEY)) || []; } catch (e) { return []; } };
  const failSave = l => { try { localStorage.setItem(FAILKEY, JSON.stringify(l)); } catch (e) {} };
  const failedRows = tkId => failList().filter(x => x.task === tkId && x.by === me());
  const dropFailed = eid => failSave(failList().filter(x => x.eid !== eid));
  async function addEntry(tk, row, tree, again) {
    const eid = again || newId(), today = DP.today();
    const e = {tree: row.tree, by: me(), at: Date.now(), date: today};
    for (const k of ['count', 'girth']) if (row[k] !== '' && row[k] != null) e[k] = Number(row[k]);
    if (row.variety) e.variety = row.variety;
    if (row.eremark) e.eremark = row.eremark;
    if (row.gps) e.gps = slim(row.gps);
    e.checks = L.entryChecks(e, tree, App.settings);
    // the row and the task's tree count go in one step: both reach the server or neither does
    const {done: sent} = await S().batch([S().rowDoc(tk, eid, e), {c: 'tasks', id: tk.id, data: {entSub: true, agg: aggPatch(tk, null, {...e, id: eid}), treeIds: S().union(row.tree), doneBy: S().union(me()),
      status: tk.status === 'todo' || tk.status === 'returned' ? 'doing' : tk.status}}]);
    if (again) dropFailed(eid);
    Promise.resolve(sent).catch(er => {
      failSave([...failList().filter(x => x.eid !== eid), {task: tk.id, eid, by: me(), row, at: Date.now(), code: String((er && er.code) || '').replace(/^firestore\//, '').slice(0, 30)}]);
      DPUI.toast(t('rowRefused', {id: L.treeCode(row.tree)}), true); App.emit && App.emit();
    });
    // fill what the tree profile is missing; anything that differs goes to management for review
    if (tree) {
      const fill = {};
      if (e.variety && !tree.variety) fill.variety = e.variety;
      if (e.gps && typeof tree.lat !== 'number') Object.assign(fill, {lat: e.gps.lat, lng: e.gps.lng, locBy: me(), locAt: Date.now(), locAcc: e.gps.acc});
      if (e.girth != null) Object.assign(fill, {girth: e.girth, girthAt: today});
      if (Object.keys(fill).length) S().set('trees', tree.id, fill).catch(() => {});
      for (const c of e.checks) S().add('reviews', {kind: c.kind, tree: tree.id, site: tree.site, task: tk.id, entry: eid, from: c.from || (typeof tree.lat === 'number' ? {lat: tree.lat, lng: tree.lng} : null), to: c.to, dist: c.dist || null, by: me(), byName: App.user.name, at: Date.now(), status: 'open'});
    }
    if (['tie', 'harvest'].includes(tk.type)) { const days = {}; days[today] = S().inc(1); S().set('siteDays', (tree && tree.site) || tk.site, {days}); }
    return eid;
  }
  // the task's tree list and who-did-it list follow the rows: a tree (or person) with no row left comes off them
  const leftAfter = (tk, eid, row) => {
    const rest = L.entryList(tk).filter(e => e.id !== eid), patch = {};
    if (row.tree && !rest.some(e => e.tree === row.tree)) patch.treeIds = S().removeOf([row.tree]);
    if (row.by && !rest.some(e => e.by === row.by) && !L.sessionList(tk).some(x => x.by === row.by)) patch.doneBy = S().removeOf([row.by]);
    return patch;
  };
  async function removeEntry(tk, eid) {
    const row = L.entryList(tk).find(e => e.id === eid) || {}, patch = {...leftAfter(tk, eid, row), ...(row.id ? {agg: aggPatch(tk, row, null)} : {})};
    // a row still kept only inside the task (written by an older app) is removed there; any other row is its own record
    if ((tk._emb || []).includes(eid)) await S().set('tasks', tk.id, {entries: {[eid]: S().del()}, ...patch});
    else { await S().delRow(tk, eid); if (Object.keys(patch).length) await S().set('tasks', tk.id, patch); }
    // that tree's photo goes with its record, so the task doesn't keep a photo of a tree it no longer counts
    for (const ph of PC.rowPhotos(tk, eid)) await DPPhotos.remove('tasks', tk.id, ph.id).catch(() => {});
    App.audit('rowDelete', row.tree || '', {task: tk.id});
  }

  // what's missing before the task can be sent for checking
  function missing(tk, values = {}, mats) {
    const ty = App.typeOf(tk.type), out = [];
    if (ty.kind === 'tree' && !L.entryList(tk).length) out.push(t('needOneTree'));
    if (ty.kind === 'block') {
      const ss = L.sessionList(tk);
      if (!ss.length) out.push(t('needStart'));
      if (ss.some(s => !s.endAt)) out.push(t('needFinish'));
    }
    if (L.mode(ty, 'photo') === 'required' && ty.kind !== 'tree' && !Object.keys(tk.photos || {}).length) out.push(t('needPhoto'));
    for (const f of L.TASK_FIELDS[ty.kind] || []) if (f !== 'photo' && L.mode(ty, f) === 'required' && (values[f] == null || values[f] === '') && (tk.values || {})[f] == null) out.push(t('needField', {f: t('f_' + f)}));
    if (L.mode(ty, 'mats') === 'required' && !TaskMats.clean(mats || tk.mats).length) out.push(t('needField', {f: t('f_mats')}));
    for (const c of L.customOf(ty)) { const k = L.cfKey(c); if (c.mode === 'required' && (values[k] == null || values[k] === '') && (tk.values || {})[k] == null) out.push(t('needField', {f: L.cfName(ty, c)})); }
    return out;
  }
  async function submit(tk, values = {}, mats) {
    const g = slim(await gps());
    const clean = {}; for (const k in values) if (values[k] !== '' && values[k] != null) clean[k] = values[k];
    // the 用料 goes into 用量记录 now that the work is done (written first: once sent, the task is closed to the field)
    const mp = {};
    if (mats) {
      const m = TaskMats.clean(mats.mats), each = mats.each === 'total' ? 'total' : 'day';
      const rounds = TaskMats.roundsOf(mats.rounds != null ? mats : tk);
      Object.assign(mp, {mats: m, matsEach: each, rounds, matsAt: S().serverNow()});
      if (m.length || (tk.matMoves || []).length) mp.matMoves = m.length ? await TaskMats.write({...tk, rounds, doneDate: DP.today()}, m, each) : (await TaskMats.unwrite(tk), []);
      TaskMats.remember(tk.type, m, each, rounds);
    }
    await S().set('tasks', tk.id, {status: 'submitted', values: clean, submittedAt: Date.now(), submittedBy: me(), submitGps: g, doneBy: S().union(me()), doneDate: DP.today(), ...mp});
  }
  const approving = new Set();   // a quick second tap must not approve (and take stock out) twice
  async function approve(tk, extra = {}) {
    if (approving.has(tk.id)) return;
    approving.add(tk.id); setTimeout(() => approving.delete(tk.id), 8000);
    // finished by the manager straight from 进行中 (the worker never sent it): the day it was done and its 用料 go in now
    // (a task sent back for fixing counts the same: its 用料 were taken out of 用量记录 when it went back)
    const early = {}, open = ['todo', 'doing', 'returned'].includes(tk.status);
    if (open) Object.assign(early, {submittedAt: tk.submittedAt || Date.now(), doneDate: DP.today()});
    if (open && !(tk.matMoves || []).length && TaskMats.clean(tk.mats).length) {
      try { early.matsAt = S().serverNow(); early.matMoves = await TaskMats.write({...tk, doneDate: early.doneDate}, TaskMats.clean(tk.mats), tk.matsEach === 'total' ? 'total' : 'day'); } catch (e) { console.warn('mats', e); }
    }
    await S().set('tasks', tk.id, {status: 'approved', ...early, review: {by: me(), byName: App.user.name, at: Date.now(), result: 'approved', ...((extra.planMissing || []).length ? {planMissing: extra.planMissing} : {})}});
    // take fertilizer / spray out of the store when this is switched on in settings
    const v = tk.values || {}, item = v.product || (tk.plan || {}).product;
    if (App.settings.autoDeduct && item && Number(v.amount) > 0 && !tk.stockMove && !TaskMats.clean(tk.mats).length) {
      const mid = await S().add('stockMoves', {item, dir: 'out', qty: Number(v.amount), site: tk.site, date: tk.date, task: tk.id, note: App.typeName(tk.type), by: me(), at: Date.now()});
      S().set('tasks', tk.id, {stockMove: mid});
    }
    App.audit('taskApprove', tk.id, {type: tk.type});
  }
  async function ret(tk, reason) {
    // sent back to redo: the 用料 comes out of 用量记录 until it is sent again
    if ((tk.matMoves || []).length) { await TaskMats.unwrite(tk); S().set('tasks', tk.id, {matMoves: []}).catch(() => {}); }
    await S().set('tasks', tk.id, {status: 'returned', returnedCount: S().inc(1), review: {by: me(), byName: App.user.name, at: Date.now(), result: 'returned', reason}});
    App.audit('taskReturn', tk.id, {type: tk.type});
  }
  async function cancel(tk) {
    await S().set('tasks', tk.id, {status: 'cancelled', cancelledBy: me(), cancelledAt: Date.now(), ...(tk.stockMove ? {stockMove: S().del()} : {})});
    // what approving took out of the store goes back
    if (tk.stockMove) S().set('stockMoves', tk.stockMove, {deleted: true}).catch(() => {});
    if ((tk.matMoves || []).length) { TaskMats.unwrite(tk); S().set('tasks', tk.id, {matMoves: []}).catch(() => {}); }
    App.audit('taskCancel', tk.id, {type: tk.type});
  }
  // checker fixes a row; the old value is kept in the task's log
  async function editEntry(tk, eid, patch) {
    const old = (tk.entries || {})[eid] || {}, from = {}, to = {};
    for (const k in patch) if (String(old[k] ?? '') !== String(patch[k] ?? '')) { from[k] = old[k] ?? null; to[k] = patch[k]; }
    if (!Object.keys(to).length) return;
    const e = {...patch}; if (patch.tree) {
      const tr = await PC.findTree(patch.tree); e.checks = L.entryChecks({...old, ...patch}, tr, App.settings);
    }
    const full = {...old, ...e}; delete full.id;
    await S().setRow(tk, eid, full);
    await S().set('tasks', tk.id, {entSub: true, agg: aggPatch(tk, {...old, id: eid}, {...full, id: eid}), ...((tk._emb || []).includes(eid) ? {entries: {[eid]: {moved: true}}} : {}),
      ...(patch.tree ? {treeIds: S().union(patch.tree)} : {}), edits: {[DP.newId()]: {by: me(), byName: App.user.name, at: Date.now(), entry: eid, from, to}}});
    if (patch.tree && old.tree && old.tree !== patch.tree && !L.entryList(tk).some(e => e.id !== eid && e.tree === old.tree))
      await S().set('tasks', tk.id, {treeIds: S().removeOf([old.tree])});
    App.audit('taskEdit', tk.id, {entry: eid, from, to});
  }
  async function editValues(tk, patch) {
    const old = tk.values || {}, from = {}, to = {};
    for (const k in patch) if (String(old[k] ?? '') !== String(patch[k] ?? '')) { from[k] = old[k] ?? null; to[k] = patch[k]; }
    if (!Object.keys(to).length) return;
    await S().set('tasks', tk.id, {values: to, edits: {[DP.newId()]: {by: me(), byName: App.user.name, at: Date.now(), from, to}}});
    // the amount taken out of the store follows a corrected amount
    if (tk.stockMove && 'amount' in to && Number(to.amount) > 0) S().set('stockMoves', tk.stockMove, {qty: Number(to.amount)}).catch(() => {});
  }
  async function editTask(tk, patch) {
    await S().set('tasks', tk.id, patch);
    const added = (patch.assignees || []).filter(u => !(tk.assignees || []).includes(u));
  }

  window.TaskOps = {checkAgg, query, watch, create, start, finish, openSession, addEntry, failedRows, dropFailed, removeEntry, missing, submit, approve, ret, cancel, editEntry, editValues, editTask, gps, gpsTry, slim};
})();
