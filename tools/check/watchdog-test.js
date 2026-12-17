// Checks the "no first answer" watchdog of the data layer (store.js) without Firebase:
// a dead link is reported after 8 seconds, but a big list that is only slow is left to finish while other lists
// are still getting answers from the server.
// Run: node tools/check/watchdog-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../../public/shared/store.js'), 'utf8');
let ok = 0, bad = 0;
const check = (name, cond) => { if (cond) { ok++; console.log('ok  ', name); } else { bad++; console.log('FAIL', name); } };

function make() {
  // a clock moved by hand
  let now = 0, timers = [], seq = 0;
  const clock = {
    setTimeout: (f, ms) => { const id = ++seq; timers.push({id, at: now + ms, f}); return id; },
    clearTimeout: id => { timers = timers.filter(t => t.id !== id); },
    go(ms) { const end = now + ms; for (;;) { const t = timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!t) break; timers = timers.filter(x => x !== t); now = t.at; t.f(); } now = end; },
  };
  const lists = {};   // collection → the snapshot callback the store gave to "Firestore"
  const q = c => ({where: () => q(c), orderBy: () => q(c), limit: () => q(c), doc: () => ({onSnapshot: () => () => {}}),
    onSnapshot: (opt, cb) => { lists[c] = cb; return () => { delete lists[c]; }; }});
  const D = function () {}; D.now = () => now; D.prototype = Date.prototype;
  const ctx = {console: {warn() {}, log() {}}, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, Date: D, navigator: {onLine: true},
    localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, document: undefined};
  ctx.window = ctx; ctx.DP = {demo: false, newId: () => 'x', cur: {user: {uid: 'u1'}}, db: {collection: c => q(c)}};
  ctx.firebase = {firestore: {FieldValue: {}}};
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const slow = []; ctx.DPStore.onSlow = c => slow.push(c);
  const snap = (c, fromCache) => lists[c]({docs: [], metadata: {fromCache: !!fromCache}});
  return {S: ctx.DPStore, clock, slow, snap};
}

{ // nothing answers at all: reported once, after 8 seconds
  const {S, clock, slow} = make();
  S.watch('stockMoves', () => {}); clock.go(7900);
  check('dead link: quiet before 8 seconds', slow.length === 0);
  clock.go(200);
  check('dead link: reported after 8 seconds', slow.length === 1 && slow[0] === 'stockMoves');
  clock.go(60000);
  check('dead link: reported once per list', slow.length === 1);
}
{ // a big list is still coming down while small lists keep answering: left alone; reported only when everything goes quiet
  const {S, clock, slow, snap} = make();
  S.watch('trees', () => {}); S.watch('settings', () => {});
  for (let i = 0; i < 6; i++) { clock.go(5000); snap('settings'); }   // 30 seconds, the link is clearly alive
  check('slow big list, live link: not reported in 30 seconds', slow.length === 0);
  snap('trees'); clock.go(60000);
  check('big list arrived: never reported', slow.length === 0);
}
{ // answers only from the phone's own copy do not count as a live link
  const {S, clock, slow, snap} = make();
  S.watch('trees', () => {}); S.watch('settings', () => {});
  clock.go(3000); snap('settings', true); clock.go(6000);
  check('only saved-copy answers: still reported after 8 seconds', slow.length === 1 && slow[0] === 'trees');
}
{ // the link dies in the middle of a big download: reported 8 to 16 seconds after the last server answer
  const {S, clock, slow, snap} = make();
  S.watch('trees', () => {}); S.watch('settings', () => {});
  clock.go(5000); snap('settings'); clock.go(10000);
  check('link died later: not yet (last answer under 8 s before the look)', slow.length === 0);
  clock.go(8000);
  check('link died later: reported at the next look', slow.length === 1);
}
{ // a list closed before it answered is never reported
  const {S, clock, slow} = make();
  const un = S.watch('trees', () => {}); clock.go(2000); un(); clock.go(30000);
  check('closed list: not reported', slow.length === 0);
}
// one-off reads: "unavailable" (no link, nothing kept on the phone) is tried again; other errors are not
async function reads() {
  const mk = fails => { let n = 0; const realSet = global.setTimeout;
    const res = {n: () => n};
    const q = {get: () => (++n <= fails.length ? Promise.reject(Object.assign(new Error('x'), {code: fails[n - 1]})) : Promise.resolve({docs: [], exists: false, data: () => ({})})),
      where: () => q, orderBy: () => q, limit: () => q, doc: () => q};
    const ctx = {console: {warn() {}, log() {}}, setTimeout: (f) => realSet(f, 0), clearTimeout() {}, Date, navigator: {onLine: true},
      localStorage: {getItem: () => null, setItem() {}, removeItem() {}}};
    ctx.window = ctx; ctx.DP = {demo: false, newId: () => 'x', cur: {user: {uid: 'u1'}}, db: {collection: () => q}};
    ctx.firebase = {firestore: {FieldValue: {}}};
    vm.createContext(ctx); vm.runInContext(src, ctx); res.S = ctx.DPStore; return res; };
  let r = mk(['unavailable', 'unavailable']);
  check('read: two "unavailable" then fine → answered', (await r.S.get('siteDays', 'DA').then(() => true, () => false)) && r.n() === 3);
  r = mk(['unavailable', 'unavailable', 'unavailable', 'unavailable', 'unavailable']);
  check('read: still unavailable after 4 tries → the error comes back', (await r.S.get('siteDays', 'DA').then(() => false, () => true)) && r.n() === 4);
  r = mk(['permission-denied']);
  check('read: refused by the rules → not tried again', (await r.S.list('tasks', {}).then(() => false, () => true)) && r.n() === 1);
  r = mk(['unavailable']);
  check('list: one "unavailable" then fine → answered', (await r.S.list('tasks', {}).then(() => true, () => false)) && r.n() === 2);
}
reads().then(() => {
console.log(bad ? `${bad} FAILED` : `all ${ok} ok`);
process.exit(bad ? 1 : 0);
});
