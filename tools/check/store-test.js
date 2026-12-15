// Checks the data layer rules without Firebase: a block outline is saved in a form Firestore accepts
// (no list inside a list), reads back the same, and a bad write is reported instead of vanishing.
// Run: node tools/check/store-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../../public/shared/store.js'), 'utf8');
let ok = 0, bad = 0;
const check = (name, cond) => { if (cond) { ok++; console.log('ok  ', name); } else { bad++; console.log('FAIL', name); } };

async function run(demo) {
  const store = {};
  const ctx = {console: {warn() {}, log: console.log}, setTimeout, clearTimeout, navigator: {onLine: true},
    localStorage: {getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; }}};
  ctx.window = ctx;
  let n = 0; ctx.DP = {demo, newId: () => 'id' + (++n), cur: {user: {uid: 'u1'}}};
  const saved = {};
  if (!demo) { // a tiny stand-in for Firestore that refuses a list inside a list, like the real one
    const nestedArr = v => Array.isArray(v) ? v.some(x => Array.isArray(x) || nestedArr(x)) : v && typeof v === 'object' ? Object.values(v).some(nestedArr) : false;
    const doc = (c, id) => ({id, set(d) { if (nestedArr(d)) throw new Error('Function DocumentReference.set() called with invalid data. Nested arrays are not supported'); saved[c + '/' + id] = JSON.parse(JSON.stringify(d)); return Promise.resolve(); },
      get: () => Promise.resolve({exists: !!saved[c + '/' + id], id, data: () => saved[c + '/' + id]})});
    ctx.DP.db = {collection: c => ({doc: id => doc(c, id || 'id' + (++n))})};
    ctx.firebase = {firestore: {FieldValue: {}}};
  }
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const S = ctx.DPStore, tag = demo ? 'demo: ' : 'firestore: ';
  const errs = []; S.onError = e => errs.push(e);
  const poly = [[3.1, 102.1], [3.2, 102.2], [3.25, 102.05]];
  const id = await S.add('blocks', {site: 'MX', name: 'MX1', poly});
  check(tag + 'new block saves', !!id && errs.length === 0);
  if (!demo) check(tag + 'outline saved as lat/lng points', JSON.stringify(saved['blocks/' + id].poly) === JSON.stringify(poly.map(([lat, lng]) => ({lat, lng}))));
  const back = await S.get('blocks', id);
  check(tag + 'outline reads back as before', JSON.stringify(back.poly) === JSON.stringify(poly));
  await S.set('blocks', id, {poly: poly.slice(0, 3).reverse()});
  check(tag + 'redrawn outline saves', errs.length === 0);
  let threw = false;
  try { await S.add('tasks', {grid: [[1, 2], [3, 4]]}); } catch (e) { threw = true; }
  check(tag + 'a bad write is reported to the caller', threw);
  check(tag + 'and shown to the user', errs.length === 1);
}

(async () => {
  await run(true);
  await run(false);
  console.log(`${ok} ok, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
