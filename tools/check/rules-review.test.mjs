// Runs in the Firestore emulator: the rules changed in the 1.4.6 review.
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {readFileSync} from 'node:fs';
const env = await initializeTestEnvironment({projectId: 'demo-lke', firestore: {rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080}});
const people = {
  boss: {role: 'superadmin'}, mg: {role: 'management'}, mgr: {role: 'manager', sites: ['DA']},
  w1: {role: 'worker', sites: ['DA']}, w2: {role: 'worker', sites: ['DA']},
  wStock: {role: 'worker', sites: ['DA'], roleId: 'rS', rolePerms: {stock: true}},
  mgrNoStock: {role: 'manager', sites: ['DA'], roleId: 'rN', rolePerms: {stock: false}},
  mgrSet: {role: 'manager', sites: ['DA'], permOver: {settings: true}},
};
await env.withSecurityRulesDisabled(async c => {
  const f = c.firestore();
  for (const [id, u] of Object.entries(people)) await f.doc(`users/${id}`).set({...u, active: true, name: id});
  await f.doc('settings/app').set({managersCanAddWorkers: false, perms: {measure: ['superadmin', 'management']}});
  for (const st of ['todo', 'doing', 'submitted', 'approved', 'cancelled', 'returned'])
    await f.doc(`tasks/t_${st}`).set({status: st, assignees: ['w1'], site: 'DA', date: '2026-12-01', entries: {}});
});
let bad = 0;
const step = async (name, want, f) => { let ok; try { await f(); ok = true; } catch (e) { ok = false; } const pass = ok === want; if (!pass) bad++; console.log(pass ? 'OK  ' : 'FAIL', name, '->', ok ? 'allowed' : 'denied'); };
const db = u => env.authenticatedContext(u).firestore();
const row = {entries: {e1: {tree: 'DA-1', count: 3, by: 'w1'}}};
// late writes from the field
await step('worker adds a row to a task being done', true, () => db('w1').doc('tasks/t_doing').set({...row, status: 'doing'}, {merge: true}));
await step('worker starts a returned task', true, () => db('w1').doc('tasks/t_returned').set({...row, status: 'doing'}, {merge: true}));
await step('worker submits a task being done', true, () => db('w1').doc('tasks/t_todo').set({status: 'submitted'}, {merge: true}));
await step('late offline row on an approved task', false, () => db('w1').doc('tasks/t_approved').set({...row, status: 'doing'}, {merge: true}));
await step('late offline row on a cancelled task', false, () => db('w1').doc('tasks/t_cancelled').set({...row, status: 'cancelled'}, {merge: true}));
await step('late offline row on a submitted task', false, () => db('w1').doc('tasks/t_submitted').set({...row, status: 'submitted'}, {merge: true}));
await step('photo finishing upload on an approved task', true, () => db('w1').doc('tasks/t_approved').set({photos: {p1: {url: 'https://x/y.jpg', path: 'a'}}}, {merge: true}));
await step('someone not on the task adds a row', false, () => db('w2').doc('tasks/t_doing').set({...row, status: 'doing'}, {merge: true}));
await step('manager approves', true, () => db('mgr').doc('tasks/t_submitted').set({status: 'approved'}, {merge: true}));
// login records
await step('login record with a number', true, () => db('w1').collection('logins').add({uid: 'w1', name: 'w1', lat: 3.1, lng: 101.2, acc: 12, at: 1}));
await step('login record without GPS', true, () => db('w1').collection('logins').add({uid: 'w1', name: 'w1', lat: null, lng: null, acc: null, at: 1}));
await step('login record with text in acc', false, () => db('w1').collection('logins').add({uid: 'w1', name: 'w1', lat: 3.1, lng: 101.2, acc: '<img src=x onerror=alert(1)>', at: 1}));
await step('login record for someone else', false, () => db('w1').collection('logins').add({uid: 'w2', name: 'w2', at: 1}));
// settings
await step('management changes a setting', true, () => db('mg').doc('settings/app').set({seasonGapDays: 50}, {merge: true}));
await step('management turns on managers adding workers', false, () => db('mg').doc('settings/app').set({managersCanAddWorkers: true}, {merge: true}));
await step('management edits the roles table', false, () => db('mg').doc('settings/app').set({perms: {stock: ['superadmin']}}, {merge: true}));
await step('super admin edits the roles table', true, () => db('boss').doc('settings/app').set({perms: {measure: ['superadmin', 'management']}}, {merge: true}));
await step('manager given Settings changes a setting', true, () => db('mgrSet').doc('settings/app').set({seasonGapDays: 55}, {merge: true}));
await step('manager changes a setting', false, () => db('mgr').doc('settings/app').set({seasonGapDays: 40}, {merge: true}));
// roles table and custom roles
await step('manager writes a reading after Measure was turned off for managers', false, () => db('mgr').collection('measurements').add({site: 'DA', values: {}}));
await step('management not on the soil list writes a reading', false, () => db('mg').collection('measurements').add({site: 'DA', values: {}, by: 'mg'}));
await step('worker with a custom role that has Store adds an item', true, () => db('wStock').collection('stockItems').add({name: 'NPK'}));
await step('plain worker adds an item', false, () => db('w1').collection('stockItems').add({name: 'NPK'}));
await step('manager whose custom role has Store off adds an item', false, () => db('mgrNoStock').collection('stockItems').add({name: 'NPK'}));
await step('manager adds an item', true, () => db('mgr').collection('stockItems').add({name: 'NPK'}));
await step('worker cannot give themself custom-role permissions', false, () => db('w1').doc('users/w1').set({rolePerms: {stock: true}}, {merge: true}));
// 1.4.8: tree rows in their own records, task 用料, back-filled tasks
const er = (t, e, by = 'w1') => ({task: t, eid: e, tree: 'DA-1', count: 2, by, at: 1, date: '2026-12-01', site: 'DA', type: 'tie'});
await step('worker adds own row record on a task being done', true, () => db('w1').doc('taskEntries/t_doing_e1').set(er('t_doing', 'e1')));
await step('worker adds own row record on a returned task', true, () => db('w1').doc('taskEntries/t_returned_e1').set(er('t_returned', 'e1')));
await step('worker row record with a wrong record name', false, () => db('w1').doc('taskEntries/zzz').set(er('t_doing', 'e2')));
await step('worker row record on a submitted task', false, () => db('w1').doc('taskEntries/t_submitted_e1').set(er('t_submitted', 'e1')));
await step('worker row record on an approved task', false, () => db('w1').doc('taskEntries/t_approved_e1').set(er('t_approved', 'e1')));
await step('row record for someone else', false, () => db('w1').doc('taskEntries/t_doing_e3').set(er('t_doing', 'e3', 'w2')));
await step('someone not on the task adds a row record', false, () => db('w2').doc('taskEntries/t_doing_e4').set(er('t_doing', 'e4', 'w2')));
await step('worker can not remove own row record (managers only)', false, () => db('w1').doc('taskEntries/t_doing_e1').delete());
await step('manager fixes a row record on an approved task', true, () => db('mgr').doc('taskEntries/t_approved_e9').set(er('t_approved', 'e9', 'w1')));
await step('worker changes a row record on an approved task', false, () => db('w1').doc('taskEntries/t_approved_e9').set({...er('t_approved', 'e9'), count: 99}));
await step('manager removes a row record', true, () => db('mgr').doc('taskEntries/t_approved_e9').delete());
await step('worker writes 用料 records for own task', true, () => db('w1').doc('stockMoves/m1').set({item: 'i1', dir: 'out', qty: 2, task: 't_returned', by: 'w1', date: '2026-12-01', src: 'task'}));
await step('worker marks a row moved, adds 用料 and sends the task', true, () => db('w1').doc('tasks/t_returned').set({entSub: true, entries: {e1: {moved: true}}, mats: [{item: 'i1', qty: 2}], matsEach: 'day', matMoves: ['m1'], doneDate: '2026-12-01', status: 'submitted'}, {merge: true}));
await step('worker writes 用料 records for a task already sent', false, () => db('w1').doc('stockMoves/m3').set({item: 'i1', dir: 'out', qty: 2, task: 't_returned', by: 'w1', date: '2026-12-01', src: 'task'}));
await step('worker takes own task 用料 record out again', true, () => db('w1').doc('stockMoves/m1').set({deleted: true}, {merge: true}));
await step('worker changes the amount of a task 用料 record', false, () => db('w1').doc('stockMoves/m1').set({qty: 50}, {merge: true}));
await step('worker writes a store record not from a task', false, () => db('w1').doc('stockMoves/m2').set({item: 'i1', dir: 'out', qty: 2, by: 'w1'}));
await step('manager takes a worker task 用料 record out', true, () => db('mgr').doc('stockMoves/m1').set({deleted: true}, {merge: true}));
await step('other worker takes the 用料 record out', false, () => db('w2').doc('stockMoves/m1').set({deleted: true}, {merge: true}));
await env.cleanup();
console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
