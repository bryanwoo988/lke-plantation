// Who gets the 填雨量 photo mark on their sign-in (functions/rainclaims.js), with a pretend database and sign-in service.
// Run: node tools/check/rainclaims-test.js
const mk = require('../../functions/rainclaims.js');
let bad = 0;
const ok = (what, c) => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', what); };
const docs = {}, claims = {}, writes = [];
const db = {doc: p => ({get: async () => ({exists: p in docs, data: () => docs[p]})})};
const getAuth = () => ({
  getUser: async uid => { if (!(uid in claims)) { const e = new Error('no user'); e.code = 'auth/user-not-found'; throw e; } return {uid, customClaims: claims[uid]}; },
  setCustomUserClaims: async (uid, c) => { claims[uid] = c; writes.push(uid); },
});
const RC = mk({db, getAuth});
const users = {boss: {role: 'superadmin'}, boss2: {role: 'superadmin'}, mg: {role: 'management'}, w1: {role: 'worker'}, w2: {role: 'worker'}, gone: {role: 'worker', active: false}};
for (const [id, u] of Object.entries(users)) { docs[`users/${id}`] = {active: true, ...u}; claims[id] = id === 'mg' ? {other: 1} : undefined; }
(async () => {
  // no list yet
  ok('no list: super admin yes', await RC.set('boss') === true && claims.boss.rain === true);
  ok('no list: worker no', await RC.set('w1') === false && claims.w1.rain === false);
  ok('no list: management no, and its other mark kept', await RC.set('mg') === false && claims.mg.other === 1);
  // soil (土壤, Bryan 01-01): a mark of its own, from access/soil and access/soilEdit
  ok('no soil list: super admin soil yes, worker soil no', claims.boss.soil === true && claims.w1.soil === false);
  docs['access/soil'] = {on: {w1: true}}; await RC.onAccess({on: {}}, {on: {w1: true}});
  ok('worker switched on for soil: soil yes, rain still no', claims.w1.soil === true && claims.w1.rain === false);
  docs['access/soil'] = {on: {w1: false}}; await RC.onAccess({on: {w1: true}}, {on: {w1: false}});
  ok('worker switched off for soil again: soil no', claims.w1.soil === false);
  delete docs['access/soil'];
  // list
  const before = {}, after = {w1: true, boss2: false, gone: true, mg: true};
  docs['access/rainLog'] = {on: after};
  writes.length = 0;
  docs['access/rainEdit'] = {on: {boss2: false}};   // taken off both lists
  const n = await RC.onAccess({on: before}, {on: after});
  ok('list change touches only the people whose entry changed', n === 4);
  ok('switched-on worker yes', claims.w1.rain === true);
  ok('switched-off super admin no', claims.boss2.rain === false);
  ok('switched-on but account off: no', claims.gone.rain === false);
  ok('management switched on yes, other mark kept', claims.mg.rain === true && claims.mg.other === 1);
  ok('super admin not in the list keeps yes', await RC.set('boss') === true);
  writes.length = 0; await RC.set('w1');
  ok('nothing written when the mark is already right', writes.length === 0);
  // switched off again
  docs['access/rainEdit'] = {on: {w2: true, boss2: false}};
  await RC.onAccess({on: {}}, {on: {w2: true}});
  ok('may change readings but not fill in: yes, for photos added later', claims.w2.rain === true);
  docs['access/rainEdit'] = {on: {boss2: false}}; await RC.onAccess({on: {w2: true}}, null);
  ok('taken off that list: no', claims.w2.rain === false);
  const again = {...after, w1: false}; docs['access/rainLog'] = {on: again};
  await RC.onAccess({on: after}, {on: again});
  ok('switched off again: no', claims.w1.rain === false);
  ok('someone with no sign-in yet is skipped', await RC.set('nobody') === null);
  ok('a bad id is skipped', await RC.set('a/b') === null);
  console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
