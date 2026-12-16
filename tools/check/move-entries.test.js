// Runs in the Firestore emulator: the copy of task rows into their own records (move-entries.js).
// Nothing may be lost or changed: every row gets its own record, the old copy stays inside the task.
process.env.MOVE_PROJECT = 'demo-lke';
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
const {execFileSync} = require('node:child_process');
initializeApp({projectId: 'demo-lke'}, 'test');
const db = getFirestore(require('firebase-admin/app').getApp('test'));
let bad = 0;
const ok = (name, c) => { console.log(c ? 'OK  ' : 'FAIL', name); if (!c) bad++; };
const run = () => execFileSync('node', [require('node:path').join(__dirname, 'move-entries.js')], {env: process.env, encoding: 'utf8'});
(async () => {
  const big = {};
  for (let i = 0; i < 950; i++) big['e' + i] = {tree: 'DA-' + i, count: i % 7, by: 'w1', at: 1000 + i, date: '2026-12-01', gps: {lat: 3.1 + i / 1e4, lng: 101.2, acc: 8}, checks: i % 50 ? [] : [{kind: 'far', dist: 40}]};
  await db.doc('tasks/big').set({type: 'harvest', site: 'DA', status: 'approved', entries: big, treeIds: []});
  await db.doc('tasks/imp-DA-2026-01-02-tie').set({type: 'tie', site: 'DA', status: 'approved', imported: true, entries: {'DA-1': {tree: 'DA-1', count: 5, imp: true}, 'DA-2': {tree: 'DA-2', count: 0, imp: true}}});
  await db.doc('tasks/newer').set({type: 'tie', site: 'DA', status: 'doing', entries: {a1: {tree: 'DA-9', count: 1, by: 'w1'}}});
  await db.doc('taskEntries/newer_a1').set({tree: 'DA-9', count: 4, by: 'w1', task: 'newer', eid: 'a1', site: 'DA', type: 'tie'});   // fixed later in the new app
  await db.doc('tasks/block').set({type: 'spray', site: 'DA', status: 'approved', entries: {}});
  console.log(run().trim());
  const rows = (await db.collection('taskEntries').where('task', '==', 'big').get()).docs;
  ok('every row of a big task has its own record (950)', rows.length === 950);
  const r7 = (await db.doc('taskEntries/big_e50').get()).data();
  ok('a row keeps every field, the GPS and the checks', r7 && r7.count === 50 % 7 && r7.gps.lat === big.e50.gps.lat && r7.checks[0].kind === 'far' && r7.at === 1050 && r7.tree === 'DA-50');
  const t = (await db.doc('tasks/big').get()).data();
  ok('the old rows are still inside the task', Object.keys(t.entries).length === 950 && t.entries.e5.count === big.e5.count);
  ok('every old row is marked moved and the task is marked', Object.values(t.entries).every(e => e.moved === true) && t.entSub === true);
  const imp = (await db.doc('taskEntries/imp-DA-2026-01-02-tie_DA-2').get()).data();
  ok('an imported 0 is kept', imp && imp.count === 0);
  ok('a record already fixed in the app is not overwritten', (await db.doc('taskEntries/newer_a1').get()).data().count === 4);
  ok('a task with no rows is left alone', !(await db.doc('tasks/block').get()).data().entSub);
  const t1 = (await db.collection('taskEntries').count().get()).data().count;
  await db.doc('tasks/big').update({'entries.late1': {tree: 'DA-999', count: 3, by: 'w1', at: 9}});   // an older app adds a row afterwards
  const second = run().trim(); console.log(second);
  ok('running again copies only the new row', /copied 1 /.test(second) && (await db.doc('taskEntries/big_late1').get()).exists);
  ok('nothing is ever removed', (await db.collection('taskEntries').count().get()).data().count === t1 + 1);
  console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('ERR', e); process.exit(1); });
