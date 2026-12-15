// Runs in the Firestore emulator: who may read phone numbers (contacts/{id})?
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {readFileSync} from 'node:fs';
const env = await initializeTestEnvironment({projectId: 'demo-lke', firestore: {rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080}});
const people = {
  boss: {role: 'superadmin'}, mg: {role: 'management', sites: []}, mgSome: {role: 'management', sites: ['DC']},
  mgr: {role: 'manager', sites: ['DA']}, mgrAll: {role: 'manager', sites: []}, mgrOff: {role: 'manager', sites: ['DA'], permOver: {contact: false}},
  w1: {role: 'worker', sites: ['DA']}, w2: {role: 'worker', sites: ['DA']}, w3: {role: 'worker', sites: ['DB']}, w0: {role: 'worker', sites: []},
  wOn: {role: 'worker', sites: ['DA'], permOver: {contact: true}}, wPeople: {role: 'worker', sites: ['DB'], permOver: {people: true}},
};
await env.withSecurityRulesDisabled(async c => {
  const f = c.firestore();
  let i = 0;
  for (const [id, u] of Object.entries(people)) { await f.doc(`users/${id}`).set({...u, active: true, name: id}); await f.doc(`contacts/${id}`).set({phone: '+6012000' + String(i++).padStart(4, '0')}); }
  await f.doc('settings/app').set({managersCanAddWorkers: false});
});
let bad = 0;
const step = async (name, want, f) => { let ok; try { await f(); ok = true; } catch (e) { ok = false; } const pass = ok === want; if (!pass) bad++; console.log(pass ? 'OK  ' : 'FAIL', name, '->', ok ? 'allowed' : 'denied'); };
const get = (u, id) => env.authenticatedContext(u).firestore().doc(`contacts/${id}`).get();
const list = u => env.authenticatedContext(u).firestore().collection('contacts').get();
await step('super admin reads a worker', true, () => get('boss', 'w3'));
await step('super admin lists all', true, () => list('boss'));
await step('management reads a manager', true, () => get('mg', 'mgr'));
await step('management with one site reads a worker elsewhere', true, () => get('mgSome', 'w1'));
await step('management lists all', true, () => list('mg'));
await step('manager reads worker of own site', true, () => get('mgr', 'w1'));
await step('manager reads worker with all sites', true, () => get('mgr', 'w0'));
await step('manager reads worker of another site', false, () => get('mgr', 'w3'));
await step('manager reads management', false, () => get('mgr', 'mg'));
await step('manager reads another manager', false, () => get('mgr', 'mgrAll'));
await step('manager lists all', false, () => list('mgr'));
await step('manager with all sites reads any worker', true, () => get('mgrAll', 'w3'));
await step('manager with contact off reads worker', false, () => get('mgrOff', 'w1'));
await step('manager reads own number', true, () => get('mgr', 'mgr'));
await step('worker reads own number', true, () => get('w1', 'w1'));
await step('worker reads co-worker', false, () => get('w1', 'w2'));
await step('worker reads manager', false, () => get('w1', 'mgr'));
await step('worker lists all', false, () => list('w1'));
await step('worker given contact reads co-worker', true, () => get('wOn', 'w2'));
await step('worker given people lists all', true, () => list('wPeople'));
await step('worker still reads the people list (names)', true, () => env.authenticatedContext('w1').firestore().collection('users').get());
await step('management cannot write a number', false, () => env.authenticatedContext('mg').firestore().doc('contacts/w1').set({phone: '+1'}));
await step('signed out reads', false, () => env.unauthenticatedContext().firestore().doc('contacts/w1').get());
await env.withSecurityRulesDisabled(c => c.firestore().doc('settings/app').set({managersCanAddWorkers: true}));
await step('manager with contact off but may add workers reads worker', true, () => get('mgrOff', 'w1'));
await step('… but not a worker of another site', false, () => get('mgrOff', 'w3'));
await env.cleanup();
console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
