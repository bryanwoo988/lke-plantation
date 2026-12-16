// Read-only: what the dashboard layout and the 用量记录 rest on (no names or phone numbers printed).
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
const iso = n => (typeof n === 'number' ? new Date(n).toISOString() : n && n.toDate ? n.toDate().toISOString() : String(n || ''));
const s6 = x => String(x || '').slice(0, 6);
(async () => {
  const users = await db.collection('users').get(), role = {};
  users.forEach(d => { role[d.id] = d.data().role; });
  const prefs = await db.collection('prefs').get();
  prefs.forEach(d => {
    const x = d.data(), ds = x.dash;
    console.log('prefs', s6(d.id), role[d.id] || '?', 'updated', iso(x.updatedAt), 'keys', Object.keys(x).join(','));
    if (ds) console.log('  dash order', JSON.stringify(ds.order), 'hidden', JSON.stringify(ds.hidden), 'lay', JSON.stringify(ds.lay));
  });
  const items = await db.collection('stockItems').get();
  items.forEach(d => { const x = d.data(); console.log('item', s6(d.id), x.kind, x.unit, 'deleted=' + !!x.deleted, 'created', iso(x.createdAt)); });
  const moves = await db.collection('stockMoves').get();
  console.log('stockMoves', moves.size);
  moves.forEach(d => { const x = d.data(); console.log('move', s6(d.id), x.date, x.dir, x.qty, 'item', s6(x.item), 'site', x.site, 'task', s6(x.task), 'src', x.src, 'deleted=' + !!x.deleted, 'at', iso(x.at), 'upd', iso(x.updatedAt), 'by', s6(x.by), 'updBy', s6(x.updatedBy)); });
  const tasks = await db.collection('tasks').get();
  console.log('tasks', tasks.size);
  tasks.forEach(d => { const x = d.data(); console.log('task', s6(d.id), x.type, x.kind, x.site, 'block', x.block, x.date, '→', x.due || '', x.status, 'mats', JSON.stringify((x.mats || []).map(m => [s6(m.item), m.qty])), x.matsEach || '', 'matMoves', JSON.stringify((x.matMoves || []).map(s6)), 'backfill=' + !!x.backfill, 'created', iso(x.createdAt), 'upd', iso(x.updatedAt), 'edits', Object.keys(x.edits || {}).length); });
  const st = await db.collection('settings').get();
  st.forEach(d => { const x = d.data(); console.log('settings', d.id, 'stockMode', x.stockMode, 'kinds', JSON.stringify(x.stockKinds), 'units', JSON.stringify(x.units), 'upd', iso(x.updatedAt)); });
  const a = await db.collection('audit').orderBy('at', 'desc').limit(40).get();
  a.forEach(d => { const x = d.data(); console.log('audit', iso(x.at), x.what || x.action || x.k, s6(x.ref), s6(x.by), JSON.stringify(x.extra || x.data || {}).slice(0, 120)); });
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
