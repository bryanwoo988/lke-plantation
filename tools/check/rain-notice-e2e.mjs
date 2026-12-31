// The rain gauge notice from end to end, in the Firebase emulators (nothing reaches the real project): a reading is saved in the
// database, the real server code (functions/index.js) answers it. Run by rain-notice-check.yml inside emulators:exec.
import {createRequire} from 'module';
const rq = createRequire(new URL('../../functions/package.json', import.meta.url));
const {initializeApp} = rq('firebase-admin/app'), {getFirestore} = rq('firebase-admin/firestore');
initializeApp({projectId: 'demo-lke'}); const db = getFirestore();
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); };
const sleep = ms => new Promise(r => setTimeout(r, ms)), u = (role, o = {}) => ({name: role, role, active: true, lang: 'zh-Hans', quiet: {on: false}, ...o});
const list = async () => (await db.collection('notifs').get()).docs.map(d => d.data()), until = async n => { for (let i = 0; i < 60; i++) { const l = await list(); if (l.length >= n) return l; await sleep(500); } return list(); };
const to = (l, s) => l.filter(n => n.data.s === s).map(n => n.to).sort().join();
await db.doc('settings/app').set({}); await db.doc('sites/AA').set({name: 'A'}); await db.doc('sites/BB').set({name: 'B'});
for (const [id, d] of Object.entries({su: u('superadmin'), mg: u('management'), m1: u('manager', {sites: ['AA']}), m2: u('manager', {sites: ['BB']}), w1: u('worker', {name: 'Aung Ko', sites: ['AA']})})) await db.doc('users/' + id).set(d);
const now = Date.now(), d = new Date(now + 8 * 36e5).toISOString().slice(0, 10), rec = s => ({site: s, d, sd: s + '_' + d, at: now, mm: 12.5, by: 'w1', byName: 'Aung Ko', photos: {p1: {url: '', path: 'photos/2026/rains/none/p1.jpg'}}});
await db.doc('rains/r1').set(rec('AA'));
let l = await until(3); ok('the garden\'s manager, management and Super Admin each get one', l.length === 3 && to(l, 'A') === 'm1,mg,su', to(l, 'A'));
ok('with the figure and the photo count', l.every(n => n.kind === 'rainNew' && n.data.mm === 12.5 && n.data.ph === 1 && n.push === 'now'), l[0]);
await db.doc('rains/r2').set(rec('BB')); l = await until(6); ok('the next garden rings by itself', l.length === 6 && to(l, 'B') === 'm2,mg,su', to(l, 'B'));
await db.doc('rains/r1').update({'photos.p1.url': 'https://example.invalid/x.jpg'}); await db.doc('rains/r1').update({mm: 9, edits: [{at: now, by: 'w1', mm: 12.5}]}); await db.doc('rains/r1').update({deleted: true, deletedAt: now, deletedBy: 'su'});
await sleep(9000); l = await list(); ok('the photo that arrives, a changed figure and a deleted reading ring nobody', l.length === 6, l.length);
console.log(bad ? bad + ' FAILED' : 'rain notice end to end ok'); process.exit(bad ? 1 : 0);
