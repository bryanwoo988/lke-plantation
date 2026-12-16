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
    console.log('task', c6(d.id), x.type, x.site, x.date, '→', x.due || x.date, 'status=' + x.status, 'entSub=' + !!x.entSub, 'treeIds=' + JSON.stringify(x.treeIds || []), 'assignees=' + (x.assignees || []).map(c6).join('+'), 'upd=' + ts(x.updatedAt), 'updBy=' + c6(x.updatedBy), 'doneBy=' + (x.doneBy || []).map(c6).join('+'));
    ents.forEach(e => console.log('  row', c6(e.eid), e.tree, 'by', c6(e.by), ts(e.at), 'deleted=' + !!e.deleted));
    inside.forEach(([k, e]) => console.log('  row-in-task', c6(k), e.tree, 'by', c6(e.by), ts(e.at)));
    photos.forEach(([k, p]) => console.log('  photo', c6(k), 'entry=' + c6(p.entry), 'tree=' + (p.tree || ''), 'by', c6(p.by), ts(p.at), 'rowExists=' + (!p.entry || ents.some(e => e.eid === p.entry) || inside.some(([i]) => i === p.entry)), 'deleted=' + !!p.deleted));
  }
  // every row saved in the last day, whatever task it names, and the newest logins of everyone on today's tasks
  const recent = await db.collection('taskEntries').where('at', '>=', Date.now() - 864e5).get();
  recent.forEach(r => { const e = r.data(); console.log('recent-row', c6(r.id), 'task=' + c6(e.task), e.tree, 'by', c6(e.by), ts(e.at)); });
  const br = ua => { ua = String(ua || ''); return (/iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : 'other') + '/' + ((ua.match(/(CriOS|Chrome|Version|Firefox|SamsungBrowser)\/[\d.]+/) || [''])[0]); };
  for (const u of ['gAWkCv', 'nIlgDR', 'gI1iuW']) {
    const all = (await db.collection('users').get()).docs.filter(d => d.id.startsWith(u));
    for (const d of all) { const l = (await db.collection('logins').where('uid', '==', d.id).get()).docs.map(x => x.data()).sort((a, b) => b.at - a.at).slice(0, 3);
      console.log('logins', u, l.map(x => ts(x.at) + ' ' + x.app + ' ' + br(x.ua)).join(' | ')); }
  }
  // what changed the test account today (role changes), and the fields the database rules read for it
  const au = await db.collection('audit').where('at', '>=', Date.now() - 864e5).get();
  au.docs.map(d => d.data()).filter(a => String(a.target || '').startsWith('gAWkCv') || JSON.stringify(a.detail || {}).includes('gAWkCv')).sort((a, b) => a.at - b.at)
    .forEach(a => console.log('audit', ts(a.at), a.action, 'by', c6(a.by), 'role=' + ((a.detail || {}).role || (a.detail || {}).to || ''), Object.keys(a.detail || {}).join(',')));
  const ud = (await db.collection('users').get()).docs.find(d => d.id.startsWith('gAWkCv'));
  if (ud) { const v = ud.data(); console.log('userdoc gAWkCv role=' + v.role, 'active=' + v.active, 'permOver=' + JSON.stringify(v.permOver || {}), 'rolePerms=' + JSON.stringify(v.rolePerms || null), 'upd=' + ts(v.updatedAt), 'sites=' + (v.sites || []).length); }
  const us = await db.collection('users').get();
  us.forEach(u => { const v = u.data(); console.log('user', c6(u.id), 'role=' + v.role, 'active=' + v.active); });
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
