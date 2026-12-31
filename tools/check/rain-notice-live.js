// Read-only, counts only (the log is public): who would hear of a rain gauge reading, and the notices made so far.
const {initializeApp} = require('firebase-admin/app'), {getFirestore} = require('firebase-admin/firestore'), K = require('../../functions/notif-kinds.js');
initializeApp({projectId: 'lke-plantation'}); const db = getFirestore();
(async () => {
  const cfg = ((await db.doc('settings/app').get()).data() || {}).notif || {}, us = (await db.collection('users').get()).docs.map(d => ({id: d.id, ...d.data()})).filter(u => !u.deleted && u.active !== false);
  for (const r of ['superadmin', 'management', 'manager', 'worker']) { const l = us.filter(u => u.role === r), g = l.map(u => K.forPerson(cfg, 'rainNew', u, {})).filter(Boolean); console.log('LIVE', r, 'people', l.length, 'get it', g.length, 'phone alert wanted', g.filter(x => x.push).length, 'phone set up', l.filter(u => (u.pushTokens || []).length).length); }
  const on = ((await db.doc('access/rainLog').get()).data() || {}).on || {}; console.log('LIVE may fill in', us.filter(u => typeof on[u.id] === 'boolean' ? on[u.id] : u.role === 'superadmin').length);
  console.log('LIVE cell set', JSON.stringify((cfg.cells || {}).rainNew || null), 'rain notices', (await db.collection('notifs').where('kind', '==', 'rainNew').get()).size, 'readings', (await db.collection('rains').get()).size);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
