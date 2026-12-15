// Read-only: counts what is in the database (no personal data printed except role/active flags).
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
(async () => {
  for (const c of ['sites', 'trees', 'blocks', 'users', 'phones', 'settings', 'audit', 'logins']) {
    const n = (await db.collection(c).count().get()).data().count;
    console.log(c, n);
  }
  const sites = await db.collection('sites').get();
  sites.forEach(d => console.log('site', d.id, JSON.stringify(Object.keys(d.data()))));
  const users = await db.collection('users').get();
  users.forEach(d => { const u = d.data(); console.log('user', d.id.slice(0, 6), u.role, 'active=' + u.active, 'deleted=' + !!u.deleted); });
  const t = await db.collection('trees').limit(2).get();
  t.forEach(d => console.log('tree sample', d.id, JSON.stringify(Object.keys(d.data()))));
  const a = await db.collection('audit').orderBy('at', 'desc').limit(8).get().catch(e => ({forEach: () => console.log('audit err', e.message)}));
  a.forEach(d => { const x = d.data(); console.log('audit', new Date(x.at).toISOString(), x.what || x.action || x.k, x.ref || ''); });
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
