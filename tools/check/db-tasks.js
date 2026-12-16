// Read-only: what the newest tasks look like (no names or phone numbers printed).
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
(async () => {
  console.log('tasks total', (await db.collection('tasks').count().get()).data().count);
  const all = await db.collection('tasks').get();
  const l = [];
  all.forEach(d => l.push({id: d.id, ...d.data()}));
  l.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  for (const x of l.slice(0, 20)) {
    console.log('task', x.id.slice(0, 6), 'created', x.createdAt ? new Date(x.createdAt).toISOString() : '-', 'createdAtType', typeof x.createdAt,
      'type', x.type, 'kind', x.kind, 'site', x.site, 'block', x.block ? 'yes' : 'no',
      'date', JSON.stringify(x.date), 'dateType', typeof x.date, 'due', JSON.stringify(x.due), 'status', x.status,
      'assignees', (x.assignees || []).length, 'assigneesType', Array.isArray(x.assignees) ? 'array' : typeof x.assignees,
      'byRole?', x.by ? x.by.slice(0, 4) : '-', 'deleted', !!x.deleted, 'mats', (x.mats || []).length, 'sites', (x.sites || []).length, 'keys', Object.keys(x).sort().join(','));
  }
  // what reached the server lately, by when it was last written (ids cut, no names)
  for (const c of ['tasks', 'stockMoves', 'taskEntries', 'prefs', 'users', 'stockItems', 'settings']) {
    const r = await db.collection(c).orderBy('updatedAt', 'desc').limit(8).get().catch(e => ({docs: [], err: e.message}));
    if (r.err) console.log('recent', c, 'err', r.err);
    for (const d of r.docs) { const x = d.data(); console.log('recent', c, d.id.slice(0, 6), 'updated', x.updatedAt ? new Date(x.updatedAt).toISOString() : '-', 'by', x.updatedBy ? String(x.updatedBy).slice(0, 4) : '-', 'date', x.date || '-', 'deleted', !!x.deleted); }
  }
  const users = await db.collection('users').get();
  users.forEach(d => { const u = d.data(); console.log('user', d.id.slice(0, 4), u.role, 'active=' + u.active, 'sites=' + JSON.stringify((u.sites || []).length)); });
  const a = await db.collection('audit').orderBy('at', 'desc').limit(40).get();
  a.forEach(d => { const x = d.data(); console.log('audit', new Date(x.at).toISOString(), x.action || x.what, (x.ref || '').slice(0, 6), x.by ? x.by.slice(0, 4) : ''); });
  const n = await db.collection('notifications').orderBy('at', 'desc').limit(5).get().catch(e => ({forEach: () => console.log('notif err', e.message)}));
  n.forEach(d => { const x = d.data(); console.log('notif', x.at ? new Date(x.at).toISOString() : '-', x.kind || x.type, x.to ? String(x.to).slice(0, 4) : ''); });
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
