// Read-only: today's per-tree tasks — their rows (taskEntries), rows still kept inside the task, and photos tied to rows.
// No names, places or phone numbers printed: ids are cut to 6 characters.
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
const ts = v => !v ? '' : new Date((typeof v === 'number' ? v : v.toMillis ? v.toMillis() : +new Date(v)) + 8 * 3600e3).toISOString().slice(5, 16).replace('T', ' ');
const c6 = x => String(x || '').slice(0, 6);
(async () => {
  const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const tasks = await db.collection('tasks').where('date', '>=', '2026-12-10').get();
  for (const d of tasks.docs) {
    const x = d.data(); if (x.kind !== 'tree') continue;
    const ents = (await db.collection('taskEntries').where('task', '==', d.id).get()).docs.map(r => ({id: r.id, ...r.data()}));
    const inside = Object.entries(x.entries || {});
    const photos = Object.entries(x.photos || {});
    console.log('task', c6(d.id), x.type, x.site, x.date, '→', x.due || x.date, 'status=' + x.status, 'entSub=' + !!x.entSub, 'treeIds=' + JSON.stringify(x.treeIds || []), 'assignees=' + (x.assignees || []).map(c6).join('+'), 'upd=' + ts(x.updatedAt));
    ents.forEach(e => console.log('  row', c6(e.eid), e.tree, 'by', c6(e.by), ts(e.at), 'deleted=' + !!e.deleted));
    inside.forEach(([k, e]) => console.log('  row-in-task', c6(k), e.tree, 'by', c6(e.by), ts(e.at)));
    photos.forEach(([k, p]) => console.log('  photo', c6(k), 'entry=' + c6(p.entry), 'tree=' + (p.tree || ''), 'by', c6(p.by), ts(p.at), 'rowExists=' + (!p.entry || ents.some(e => e.eid === p.entry) || inside.some(([i]) => i === p.entry)), 'deleted=' + !!p.deleted));
  }
  const us = await db.collection('users').get();
  us.forEach(u => { const v = u.data(); console.log('user', c6(u.id), 'role=' + v.role, 'active=' + v.active); });
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
