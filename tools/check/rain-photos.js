// Read-only: have the photos of rain gauge readings arrived? Counts and times only (public logs): no names, gardens or addresses.
// (times in Malaysia, with seconds)
const {initializeApp} = require('firebase-admin/app'), {getFirestore} = require('firebase-admin/firestore'), {getStorage} = require('firebase-admin/storage'), {getAuth} = require('firebase-admin/auth');
initializeApp({projectId: 'lke-plantation'}); const db = getFirestore();
const vm = require('vm'), fs = require('fs'), c = {window: {}}; try { vm.runInNewContext(fs.readFileSync('public/shared/config.js', 'utf8'), c); } catch (e) {}
const T = ms => ms ? new Date(ms + 8 * 36e5).toISOString().slice(5, 19).replace('T', ' ') : '-';
(async () => {
  const B = getStorage().bucket((c.window.FIREBASE_CONFIG || {}).storageBucket), R = (await db.collection('rains').get()).docs.map(d => d.data());
  console.log('now', T(Date.now()), '| readings', R.length, '| marked deleted', R.filter(x => x.deleted).length);
  let i = 0; for (const x of R) { i++; const P = Object.values(x.photos || {}).concat(x.video ? [{...x.video, v: 1}] : []);
    console.log(`reading ${i}: filled in ${T(x.createdAt)}, last change ${T(x.updatedAt)}, photos and videos ${P.length}`);
    for (const p of P) { const [e] = p.path ? await B.file(p.path).exists() : [null]; let at = 0, kb = 0; if (e) { const [m] = await B.file(p.path).getMetadata(); at = Date.parse(m.timeCreated); kb = Math.round(m.size / 1024); } console.log(`  ${p.v ? 'video' : 'photo'}: taken ${T(p.at)}, link on the reading ${p.url ? 'yes' : 'no'}, file on the server ${e === null ? 'no path' : e ? 'yes, arrived ' + T(at) + ', ' + kb + ' KB' : 'no'}`); } }
  const on = ((await db.doc('access/rainLog').get()).data() || {}).on || {}, U = (await db.collection('users').get()).docs.map(d => ({id: d.id, ...d.data()})).filter(u => u.active !== false && (typeof on[u.id] === 'boolean' ? on[u.id] : u.role === 'superadmin'));
  let m = 0; for (const u of U) { const a = await getAuth().getUser(u.id).catch(() => null); if (a && (a.customClaims || {}).rain === true) m++; }
  const other = {}; for (const c of ['tasks', 'problems', 'taskMsgs', 'dmMsgs', 'measurements', 'announcements']) { let n = 0, wait = 0, there = 0; for (const d of (await db.collection(c).get()).docs) for (const p of Object.values(d.data().photos || {})) { n++; if (!p.url && p.path) { wait++; if ((await B.file(p.path).exists())[0]) there++; } } other[c] = [n, wait, there]; } console.log('reading check, other photos [all, without a link, of them on the server]', JSON.stringify(other));
  for (const l of ['rainEdit', 'rainDel']) { const d = (await db.doc('access/' + l).get()).data() || {}, on2 = d.on || {}; const n = (await db.collection('users').get()).docs.map(x => ({id: x.id, ...x.data()})).filter(u => u.active !== false && (typeof on2[u.id] === 'boolean' ? on2[u.id] : u.role === 'superadmin')); console.log(l, 'on for', n.length, '| of them not a super admin', n.filter(u => u.role !== 'superadmin').length, '| own switch', d.own === undefined ? 'as it comes (on)' : d.own); }
  { const {getSecurityRules} = require('firebase-admin/security-rules'), raw = f => fetch('https://raw.githubusercontent.com/bryanwoo988/lke-plantation/main/' + f, {cache: 'no-store'}).then(r => r.text()), live = f => fetch('https://lke-plantation.web.app/' + f, {cache: 'no-store'}).then(r => r.text());
    console.log('live version', ((await live('shared/config.js')).match(/APP_VERSION = '([^']+)/) || [])[1]);
    for (const f of ['shared/rainmath.js', 'shared/pages/weather.js', 'shared/pages/rain.js', 'shared/pages/admin.js', 'shared/app.css']) console.log('live file same as main', f, (await live(f)) === (await raw('public/' + f)));
    const r = await getSecurityRules().getFirestoreRuleset().catch(e => ({err: e.code})); console.log('database rules live are the ones on main', r.err || (r.source[0].content.trim() === (await raw('firestore.rules')).trim()), r.createTime || '');
    fs.writeFileSync('/tmp/rm.js', await raw('public/shared/rainmath.js')); const M = require('/tmp/rm.js'), td = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10), y = M.addD(td, -1), by = {}; R.forEach(x => (by[x.site] = by[x.site] || []).push(x));
    let i = 0; for (const s in by) { const m = M.realMap(by[s], {from: '2020-01-01', to: y}); console.log('garden with readings', ++i, '| days filled in', [...m.values()].filter(g => !g.none).length, '| days counted as no rain', [...m.values()].filter(g => g.none).length); } }
  console.log('people who may fill in', U.length, '| of them with the mark for photos', m);
})().catch(e => { console.log('stopped:', e.code || e.name, String(e.message).slice(0, 80)); process.exit(1); });
