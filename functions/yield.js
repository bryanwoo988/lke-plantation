// Tying and harvest per tree, kept per garden and month (yieldMonths/{site}_{YYYY-MM}: {site, month, t: {tree: n}, h: {tree: n}}).
// Also per garden and day (seasonDays/{site}: {site, t: {day: n}, h: {day: n}}): the app works the seasons out from it,
// knowing which days were tying and which were picking (Bryan 12-31: a tying stretch goes with the picking after it).
// The map shows a tree red when more was harvested than tied this season. It used to read every tying and harvest
// row of the season for that (thousands on a big garden, each time the map opened). Now it reads one record per month.
// Every tree row that is written, changed or removed changes the month it belongs to here, whichever app wrote it.
// A cancelled task's rows don't count (as before): they come off when it is cancelled.
// rebuild() works it all out again from the rows (once, when this starts; the app asks for it while settings/yieldMonths is missing).
module.exports = ({db, FieldValue}) => {
  const KINDS = {tie: 't', harvest: 'h'};
  const part = r => {   // what one row adds: {key, f, tree, n} or null
    if (!r || r.moved) return null;
    const f = KINDS[r.type], n = Number(r.count), tree = typeof r.tree === 'string' ? r.tree : '', d = typeof r.date === 'string' ? r.date : '';
    if (!f || !(n > 0) || !tree || !/^\d{4}-\d{2}/.test(d)) return null;
    const site = String(r.site || tree.split('-')[0] || '');
    if (!site || /[\/]/.test(site)) return null;
    return {key: `${site}_${d.slice(0, 7)}`, site, month: d.slice(0, 7), day: d.slice(0, 10), f, tree, n};
  };
  // adds up the changes of many rows, then writes each month once
  const apply = async (changes) => {
    const by = {}, days = {};
    for (const [r, m] of changes) {
      const p = part(r); if (!p) continue;
      const o = by[p.key] = by[p.key] || {site: p.site, month: p.month, t: {}, h: {}};
      o[p.f][p.tree] = (o[p.f][p.tree] || 0) + m * p.n;
      const sd = days[p.site] = days[p.site] || {t: {}, h: {}};
      sd[p.f][p.day] = (sd[p.f][p.day] || 0) + m * p.n;
    }
    const w = Object.entries(by).map(([k, o]) => {
      const data = {site: o.site, month: o.month, at: Date.now()};
      for (const f of ['t', 'h']) { const x = {}; for (const [tree, n] of Object.entries(o[f])) if (n) x[tree] = FieldValue.increment(n); if (Object.keys(x).length) data[f] = x; }
      return data.t || data.h ? db.doc(`yieldMonths/${k}`).set(data, {merge: true}) : null;
    }).filter(Boolean);
    for (const [site, sd] of Object.entries(days)) {
      const data = {site, at: Date.now()};
      for (const f of ['t', 'h']) { const x = {}; for (const [d, n] of Object.entries(sd[f])) if (n) x[d] = FieldValue.increment(n); if (Object.keys(x).length) data[f] = x; }
      if (data.t || data.h) w.push(db.doc(`seasonDays/${site}`).set(data, {merge: true}));
    }
    await Promise.all(w);
  };
  const embRows = tk => Object.values((tk && tk.entries) || {}).filter(e => e && !e.moved).map(e => ({...e, type: tk.type, date: e.date || tk.date}));
  const counts = tk => tk && KINDS[tk.type] && tk.status !== 'cancelled';
  return {
    // a tree row in taskEntries
    async onEntry(b, a) {
      if (!(b && KINDS[b.type]) && !(a && KINDS[a.type])) return;
      await apply([[b, -1], [a, 1]]);
    },
    // a task: the rows still kept inside an older task, and cancelling (its rows come off; back on if it opens again)
    async onTask(id, b, a) {
      if (!(b && KINDS[b.type]) && !(a && KINDS[a.type])) return;
      const ch = [];
      const was = counts(b), is = counts(a);
      if (was) embRows(b).forEach(r => ch.push([r, -1]));
      if (is) embRows(a).forEach(r => ch.push([r, 1]));
      // only a task that is cancelled or opened again: a new task's rows, and a removed task's, count through their own row records
      // (an import writes the rows first and the task after; counting them here too gave every imported number twice)
      if (b && a && was !== is && (b.entSub || a.entSub)) {
        const rows = await db.collection('taskEntries').where('task', '==', id).get();
        rows.forEach(s => ch.push([s.data(), is ? 1 : -1]));
      }
      if (ch.length) await apply(ch);
    },
    // everything again from the rows: the months are written whole, then settings/yieldMonths says they can be used
    async rebuild() {
      const [tasks, rows] = await Promise.all([
        db.collection('tasks').where('type', 'in', Object.keys(KINDS)).get(),
        db.collection('taskEntries').where('type', 'in', Object.keys(KINDS)).get(),
      ]);
      const off = new Set(), by = {}, days = {};
      const add = r => { const p = part(r); if (!p) return; const o = by[p.key] = by[p.key] || {site: p.site, month: p.month, t: {}, h: {}}; o[p.f][p.tree] = (o[p.f][p.tree] || 0) + p.n;
        const sd = days[p.site] = days[p.site] || {site: p.site, t: {}, h: {}}; sd[p.f][p.day] = (sd[p.f][p.day] || 0) + p.n; };
      tasks.forEach(s => { const tk = s.data(); if (!counts(tk)) { off.add(s.id); return; } embRows(tk).forEach(add); });
      rows.forEach(s => { const r = s.data(); if (!off.has(r.task)) add(r); });
      const old = await db.collection('yieldMonths').get();
      let b = db.batch(), n = 0;
      const flush = async () => { if (n) { await b.commit(); b = db.batch(); n = 0; } };
      for (const s of old.docs) if (!by[s.id]) { b.delete(s.ref); if (++n >= 400) await flush(); }
      for (const [k, o] of Object.entries(by)) { b.set(db.doc(`yieldMonths/${k}`), {...o, at: Date.now()}); if (++n >= 400) await flush(); }
      const oldDays = await db.collection('seasonDays').get();
      for (const s of oldDays.docs) if (!days[s.id]) { b.delete(s.ref); if (++n >= 400) await flush(); }
      for (const [site, o] of Object.entries(days)) { b.set(db.doc(`seasonDays/${site}`), {...o, at: Date.now()}); if (++n >= 400) await flush(); }
      await flush();
      // v 3: the days of tying and picking per garden are kept too (seasonDays)
      await db.doc('settings/yieldMonths').set({v: 3, at: Date.now(), months: Object.keys(by).length, rows: rows.size, sites: Object.keys(days).length});
      return {months: Object.keys(by).length, rows: rows.size};
    },
  };
};
