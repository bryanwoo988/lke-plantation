// Read-only: are the monthly tying / harvest totals the server keeps (yieldMonths) the same as the tree rows added up?
// The yield page and the map use the months. Prints totals per garden and any difference (no personal data).
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
(async () => {
  const flag = (await db.doc('settings/yieldMonths').get()).data() || {};
  console.log('ready flag v', flag.v, 'made', flag.at ? new Date(flag.at).toISOString() : '-');
  const [tasks, rows, months] = await Promise.all([db.collection('tasks').where('type', 'in', ['tie', 'harvest']).get(), db.collection('taskEntries').where('type', 'in', ['tie', 'harvest']).get(), db.collection('yieldMonths').get()]);
  const off = new Set(), want = {}, have = {}, tot = {};
  const add = r => { if (!r || r.moved || !(Number(r.count) > 0) || !r.tree || !r.date) return; const s = String(r.site || r.tree.split('-')[0]), k = [s, r.date.slice(0, 7), r.type, r.tree].join('|'); want[k] = (want[k] || 0) + Number(r.count); };
  tasks.forEach(d => { const t = d.data(); if (t.status === 'cancelled') { off.add(d.id); return; } Object.values(t.entries || {}).forEach(e => add({...e, site: null, type: t.type, date: e.date || t.date})); });
  rows.forEach(d => { const r = d.data(); if (!off.has(r.task)) add(r); });
  months.forEach(d => { const m = d.data(); for (const [f, ty] of [['t', 'tie'], ['h', 'harvest']]) for (const [tree, n] of Object.entries(m[f] || {})) if (n) have[[m.site, m.month, ty, tree].join('|')] = n; });
  for (const [n, o] of [['rows', want], ['months', have]]) for (const [k, v] of Object.entries(o)) { const [s, , ty] = k.split('|'), z = tot[s + ' ' + ty] = tot[s + ' ' + ty] || {rows: 0, months: 0}; z[n] += v; }
  for (const k of Object.keys(tot).sort()) console.log(k, JSON.stringify(tot[k]));
  const diff = [...new Set([...Object.keys(want), ...Object.keys(have)])].filter(k => (want[k] || 0) !== (have[k] || 0));
  console.log('differences', diff.length); diff.slice(0, 20).forEach(k => console.log(' ', k, 'rows', want[k] || 0, 'months', have[k] || 0));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
