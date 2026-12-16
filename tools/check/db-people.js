// Read-only: how people are set up (role, custom role, gardens, own permission changes) and today's people changes.
// No names or phone numbers printed: ids are cut to 6 characters.
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
const kv = o => Object.entries(o || {}).map(([k, v]) => k + ':' + v).join(' ') || '-';
const ts = v => !v ? '' : new Date(typeof v === 'number' ? v : v.toMillis ? v.toMillis() : v).toISOString();
(async () => {
  const sites = (await db.collection('sites').get()).docs.map(d => d.id);
  console.log('sites', sites.join(','));
  const st = (await db.doc('settings/app').get()).data() || {};
  console.log('managersCanAddWorkers', !!st.managersCanAddWorkers, 'roles table keys', Object.keys(st.perms || {}).join(','));
  for (const [k, v] of Object.entries(st.perms || {})) console.log('  perm', k, JSON.stringify(v));
  console.log('custom roles', JSON.stringify((st.roles || []).map(r => ({id: r.id, base: r.base, perms: r.perms}))));
  const users = await db.collection('users').get();
  const contacts = new Set((await db.collection('contacts').get()).docs.filter(d => d.data().phone).map(d => d.id));
  users.forEach(d => { const u = d.data(); console.log('user', d.id.slice(0, 6), 'role=' + u.role, 'roleId=' + (u.roleId || ''), 'active=' + u.active, 'deleted=' + !!u.deleted,
    'sites=' + JSON.stringify(u.sites || []), 'permOver=' + kv(u.permOver) + ' rolePerms=' + kv(u.rolePerms), 'hasPhone=' + contacts.has(d.id), 'created=' + ts(u.createdAt), 'updated=' + ts(u.updatedAt)); });
  const tasks = await db.collection('tasks').where('date', '>=', '2026-12-01').get();
  const by = {};
  tasks.forEach(d => { const x = d.data(); const k = (x.createdBy || x.by || '?').slice(0, 6) + ' -> ' + (x.assignees || []).map(a => a.slice(0, 6)).join('+'); by[k] = (by[k] || 0) + 1; });
  console.log('tasks since 12-01 by creator -> assignees', JSON.stringify(by));
  const ua = await db.collection('audit').orderBy('at', 'desc').limit(200).get();
  ua.forEach(d => { const x = d.data(); if (!/^(userEdit|userAdd|permChange)$/.test(x.what || x.action || x.k || '')) return; const m = x.detail || x.meta || x; console.log('people-audit', ts(x.at), x.what || x.action || x.k, String(x.ref || x.id || x.target || '').slice(0, 6), 'role=' + (m.role || ''), 'active=' + m.active, 'before=' + String(m.before || '').replace(/[{}"]/g, ''), 'after=' + String(m.after || '').replace(/[{}"]/g, ''), 'keys=' + Object.keys(x).join('/')); });
  const a = await db.collection('audit').orderBy('at', 'desc').limit(60).get();
  a.forEach(d => { const x = d.data(); const s = JSON.stringify(x); if (/user|role|perm|people|person/i.test((x.what || x.action || x.k || '') + ' ' + (x.ref || '') + ' ' + (x.col || ''))) console.log('audit', ts(x.at), x.what || x.action || x.k, String(x.ref || '').replace(/[A-Za-z0-9]{20,}/g, m => m.slice(0, 6)), 'by', String(x.by || x.uid || '').slice(0, 6), Object.keys(x).join(',')); });
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
