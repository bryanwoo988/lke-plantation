// Read-only: counts what is in the database (no personal data printed except role/active flags).
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
(async () => {
  for (const c of ['sites', 'trees', 'blocks', 'users', 'phones', 'contacts', 'settings', 'audit', 'logins', 'tasks', 'taskEntries', 'stockMoves', 'stockItems', 'problems']) {
    const n = (await db.collection(c).count().get()).data().count;
    console.log(c, n);
  }
  const sites = await db.collection('sites').get();
  sites.forEach(d => console.log('site', d.id, JSON.stringify(Object.keys(d.data()))));
  const users = await db.collection('users').get();
  users.forEach(d => { const u = d.data(); console.log('user', d.id.slice(0, 6), u.role, 'active=' + u.active, 'deleted=' + !!u.deleted, 'sites=' + (u.sites || []).length, 'phoneInUsers=' + !!u.phone); });
  const t = await db.collection('trees').limit(2).get();
  t.forEach(d => console.log('tree sample', d.id, JSON.stringify(Object.keys(d.data()))));
  // per garden: trees far from the garden's middle (no coordinates printed)
  const all = await db.collection('trees').get(), by = {};
  all.forEach(d => { const x = d.data(); (by[x.site] = by[x.site] || []).push({id: d.id, lat: x.lat, lng: x.lng}); });
  const med = a => { const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
  for (const [site, l] of Object.entries(by)) {
    const p = l.filter(x => typeof x.lat === 'number'), mLat = med(p.map(x => x.lat)), mLng = med(p.map(x => x.lng));
    const far = p.map(x => ({id: x.id, m: Math.round(Math.hypot(x.lat - mLat, (x.lng - mLng) * Math.cos(mLat * Math.PI / 180)) * 111320)})).filter(x => x.m > 1000);
    const spots = new Set(p.map(x => x.lat.toFixed(7) + ',' + x.lng.toFixed(7))).size;
    console.log('garden', site, 'trees', l.length, 'located', p.length, 'distinctSpots', spots, 'far>1km', far.length, far.slice(0, 20).map(x => x.id + ':' + (x.m / 1000).toFixed(1) + 'km').join(' '));
  }
  const a = await db.collection('audit').orderBy('at', 'desc').limit(8).get().catch(e => ({forEach: () => console.log('audit err', e.message)}));
  a.forEach(d => { const x = d.data(); console.log('audit', new Date(x.at).toISOString(), x.what || x.action || x.k, x.ref || ''); });
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
