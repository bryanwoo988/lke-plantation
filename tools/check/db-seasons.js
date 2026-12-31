// Read-only: how many seasons each garden has before and after the new rule (a tying stretch goes with the picking after it).
// The repository's run logs are public, so this prints counts only: gardens by number, no codes, dates, fruit counts, names or places. Changes nothing.
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
function seasonsFrom(days, gapDays = 60) {
  const ds = [...new Set(days)].filter(Boolean).sort(), out = [];
  for (const d of ds) { const last = out[out.length - 1]; if (last && (Date.parse(d) - Date.parse(last.end)) / 864e5 <= gapDays) last.end = d; else out.push({start: d, end: d}); }
  return out;
}
function seasonsFromKinds(tt, hh, gapDays = 60, waitDays = 180) {
  const ds = [...new Set([...Object.keys(tt), ...Object.keys(hh)])].filter(d => (tt[d] || 0) > 0 || (hh[d] || 0) > 0).sort(), out = [];
  for (const d of ds) {
    const last = out[out.length - 1], gap = last ? (Date.parse(d) - Date.parse(last.end)) / 864e5 : Infinity;
    if (last && (gap <= gapDays || (!last.pick1 && hh[d] > 0 && gap <= waitDays))) last.end = d;
    else out.push({start: d, end: d, tie1: null, pick1: null});
    const s = out[out.length - 1];
    if (tt[d] > 0 && !s.tie1) s.tie1 = d;
    if (hh[d] > 0 && !s.pick1) s.pick1 = d;
  }
  return out;
}
(async () => {
  const KINDS = {tie: 't', harvest: 'h'};
  const [tasks, rows, sd, st] = await Promise.all([
    db.collection('tasks').where('type', 'in', ['tie', 'harvest']).get(),
    db.collection('taskEntries').where('type', 'in', ['tie', 'harvest']).get(),
    db.collection('siteDays').get(), db.doc('settings/app').get()]);
  const gap = (st.data() || {}).seasonGapDays || 60;
  console.log('season gap setting', gap, 'days');
  const off = new Set(), days = {};
  const add = r => {
    if (!r || r.moved) return; const f = KINDS[r.type], n = Number(r.count), tree = typeof r.tree === 'string' ? r.tree : '', d = typeof r.date === 'string' ? r.date.slice(0, 10) : '';
    if (!f || !(n > 0) || !tree || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const site = String(r.site || tree.split('-')[0]); const o = days[site] = days[site] || {t: {}, h: {}}; o[f][d] = (o[f][d] || 0) + n;
  };
  tasks.forEach(s => { const tk = s.data(); if (tk.status === 'cancelled') { off.add(s.id); return; } Object.values(tk.entries || {}).forEach(e => e && add({...e, type: tk.type, date: e.date || tk.date})); });
  rows.forEach(s => { const r = s.data(); if (!off.has(r.task)) add(r); });
  const oldDays = {}; sd.forEach(s => { oldDays[s.id] = Object.keys((s.data() || {}).days || {}); });
  const sites = [...new Set([...Object.keys(days), ...Object.keys(oldDays)])].sort();
  let changed = 0, i = 0, before = 0, after = 0, joined = 0;
  for (const s of sites) {
    i++;
    const o = seasonsFrom(oldDays[s] || [], gap), k = days[s] || {t: {}, h: {}}, n = seasonsFromKinds(k.t, k.h, gap);
    const same = o.length === n.length && o.every((x, j) => x.start === n[j].start && x.end === n[j].end);
    const pairs = n.filter(x => x.tie1 && x.pick1).length, pickOnly = n.filter(x => !x.tie1).length, tieOnly = n.filter(x => !x.pick1).length;
    before += o.length; after += n.length; if (!same) changed++; if (n.length < o.length) joined++;
    console.log(`garden ${i}: ${same ? 'same' : 'changed'}; seasons before ${o.length}, after ${n.length} (tying and picking ${pairs}, picking only ${pickOnly}, tying only ${tieOnly})`);
  }
  console.log(`gardens ${sites.length}, changed ${changed}; seasons before ${before}, after ${after}; gardens with fewer seasons ${joined}`);
})().catch(e => { console.error(e.message); process.exit(1); });
