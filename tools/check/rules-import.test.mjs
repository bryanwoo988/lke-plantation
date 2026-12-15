// Runs in the Firestore emulator: can a Super Admin do what the tree import does?
import {initializeTestEnvironment, assertSucceeds} from '@firebase/rules-unit-testing';
import {readFileSync} from 'node:fs';
const env = await initializeTestEnvironment({projectId: 'demo-lke', firestore: {rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080}});
await env.withSecurityRulesDisabled(async c => { await c.firestore().doc('users/boss').set({role: 'superadmin', active: true, name: 'x', phone: '+60'}); });
const db = env.authenticatedContext('boss').firestore();
const stamp = d => ({...d, updatedAt: Date.now(), updatedBy: 'boss'});
const step = async (name, f) => { try { await f(); console.log('OK  ', name); } catch (e) { console.log('FAIL', name, '-', e.code || '', String(e.message).slice(0, 200)); } };
await step('site set', () => db.doc('sites/AX').set(stamp({name: 'AppleX', order: 0}), {merge: true}));
for (const n of [1, 5, 10, 11, 20, 21, 50, 400]) {
  await step('trees batch ' + n, async () => { const b = db.batch(); for (let i = 0; i < n; i++) b.set(db.doc(`trees/AX-${n}-${i}`), stamp({site: 'AX', n: i, lat: 3.1, lng: 102.1, alt: 50, locBy: 'import', status: 'normal'}), {merge: true}); await b.commit(); });
}
await step('audit add', () => db.collection('audit').add({action: 'import', target: 'AX', detail: {n: 1}, by: 'boss', byName: 'x', at: Date.now()}));
await env.cleanup();
