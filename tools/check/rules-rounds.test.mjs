// Runs in the Firestore emulator: 一天几轮 (Bryan 01-01). An order of more than one round takes 用料 writes only from an app
// that knows rounds (matsAt = the server's time on the task, rv 2 on its 用量记录 rows); one-round orders work as before.
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {readFileSync} from 'node:fs';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
const env = await initializeTestEnvironment({projectId: 'demo-lke', firestore: {rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080}});
let bad = 0;
const step = async (name, want, f) => { let ok, why = ''; try { await f(); ok = true; } catch (e) { ok = false; why = String((e && e.code) || e).slice(0, 60); } const pass = ok === want; if (!pass) bad++; console.log(pass ? 'OK ' : 'BAD', name, want ? '(allowed)' : '(refused)', pass ? '' : why); };
const fs = u => env.authenticatedContext(u).firestore();
const now = () => firebase.firestore.FieldValue.serverTimestamp();
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  for (const [id, role] of [['boss', 'superadmin'], ['m1', 'manager'], ['w1', 'worker']]) await db.doc(`users/${id}`).set({active: true, sites: [], role, name: id});
  const base = {type: 'spray', kind: 'block', site: 'S1', date: '2027-01-01', assignees: ['m1', 'w1'], status: 'doing', mats: [{item: 'i1', qty: 2}], matsEach: 'day', by: 'boss'};
  await db.doc('tasks/one').set({...base});
  await db.doc('tasks/two').set({...base, rounds: 2});
});
const upd = (u, id, x) => fs(u).doc('tasks/' + id).set({...x, updatedAt: 1, updatedBy: u}, {merge: true});
await step('one round: an old app saves 用料 as before', true, () => upd('w1', 'one', {mats: [{item: 'i1', qty: 3}]}));
await step('one round: the new app saves 用料', true, () => upd('w1', 'one', {mats: [{item: 'i1', qty: 3}], matsAt: now()}));
await step('one round → two: without matsAt (an old app cannot do this anyway)', false, () => upd('w1', 'one', {rounds: 2}));
await step('one round → two, by the person pressing 完成, with matsAt', true, () => upd('w1', 'one', {rounds: 2, matsAt: now()}));
await step('two rounds: an old app saving 用料 is refused', false, () => upd('w1', 'two', {mats: [{item: 'i1', qty: 2}], matMoves: ['x']}));
await step('two rounds: a manager on an old app is refused too', false, () => upd('m1', 'two', {matMoves: ['x']}));
await step('two rounds: the new app saves 用料', true, () => upd('w1', 'two', {mats: [{item: 'i1', qty: 2}], matMoves: ['x'], matsAt: now()}));
await step('two rounds: other fields (status) still change as before', true, () => upd('w1', 'two', {status: 'doing'}));
await step('two rounds: the Super Admin back to one round with matsAt', true, () => upd('boss', 'two', {rounds: 1, matsAt: now()}));
await env.withSecurityRulesDisabled(c => c.firestore().doc('tasks/two').set({rounds: 2}, {merge: true}));
const mv = (u, task, x = {}) => fs(u).collection('stockMoves').add({item: 'i1', dir: 'out', qty: 4, site: 'S1', date: '2027-01-01', task, src: 'task', by: u, at: 1, ...x});
await step('用量记录 row of a two-round order from an old app', false, () => mv('w1', 'two'));
await step('用量记录 row of a two-round order from the new app', true, () => mv('w1', 'two', {rv: 2}));
await step('用量记录 row of a one-round order from an old app', true, () => env.withSecurityRulesDisabled(c => c.firestore().doc('tasks/one').set({rounds: 1}, {merge: true})).then(() => mv('w1', 'one')));
await env.cleanup();
console.log(bad ? `${bad} problem(s)` : 'rounds rules: all OK');
process.exit(bad ? 1 : 0);
