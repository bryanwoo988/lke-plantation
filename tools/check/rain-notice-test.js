// The notice for a rain gauge reading (functions/notify.js onRain) with a stand-in database and stand-in phones: who gets it,
// what it says, and that a change, a late photo or the same event twice never rings again. Run: node tools/check/rain-notice-test.js
const fs = require('fs'), path = require('path'), fake = require('./fake-db.js');
{ const p = require.resolve('../../functions/translate.js'); require.cache[p] = {id: p, filename: p, loaded: true, exports: {many: async () => ({tr: {}, src: ''})}}; }   // no Google Translate here
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); };
const FV = {arrayUnion: (...x) => x, arrayRemove: (...x) => x, delete: () => null};
const real = Date.now;
(async () => {
  const at = (d, hm) => Date.parse(`${d}T${hm}:00+08:00`); let clock = at('2026-12-31', '07:06'); Date.now = () => clock;
  const make = notif => {
    const db = fake(), sent = [];
    db.data.settings = {app: {notif}}; db.data.sites = {AA: {name: '园 A'}, BB: {name: '园 B'}};
    const u = (role, o = {}) => ({name: o.name || role, role, active: true, lang: 'zh-Hans', pushTokens: ['t'], ...o});
    db.data.users = {su: u('superadmin'), mg: u('management', {lang: 'en'}), m1: u('manager', {sites: ['AA'], lang: 'ms'}), m2: u('manager', {sites: ['BB']}), mAll: u('manager', {sites: []}), off: u('manager', {sites: ['AA'], notifOff: ['rainNew']}),
      gone: u('manager', {sites: ['AA'], active: false}), night: u('manager', {sites: ['AA'], quiet: {on: true, from: '06:00', to: '09:00'}}), w1: u('worker', {name: 'Aung Ko', sites: ['AA']}), w2: u('worker', {sites: ['AA']})};
    const N = require('../../functions/notify.js')({db, FieldValue: FV, getMessaging: () => ({sendEachForMulticast: async m => { sent.push(m.data); return {successCount: 1, responses: [{success: true}]}; }})});
    return {db, sent, N, list: () => Object.values(db.data.notifs || {}), to: () => Object.values(db.data.notifs || {}).map(n => n.to).sort().join()};
  };
  const rec = {site: 'AA', d: '2026-12-31', sd: 'AA_2026-12-31', at: at('2026-12-31', '07:05'), mm: 12.5, photos: {p1: {url: ''}, p2: {url: ''}}, by: 'w1', byName: 'Aung Ko'};
  let T = make({}); await T.N.onRain('r1', rec);
  ok('the garden\'s managers, management and Super Admin; no worker, no other garden, nobody who left', T.to() === 'm1,mAll,mg,night,off,su', T.to());
  const by = id => T.list().find(n => n.to === id), txt = (id, lang) => T.N.text(null, by(id), lang);
  T.N.text = (g => (c, n, l) => g({settings: {}, byId: {w1: {name: 'Aung Ko'}}}, n, l))(T.N.text);
  ok('Chinese words', txt('su', 'zh-Hans') === '园 A 雨量 12.5 毫米，Aung Ko 07:05 填，2 张照片', txt('su', 'zh-Hans'));
  ok('every language writes the garden, the person and no empty places', Object.keys(require('../../functions/notif-text.json')).every(l => { const x = txt('su', l); return x.includes('园 A') && x.includes('Aung Ko') && !/[{}]|undefined|null/.test(x); }));
  ok('phone rings now', by('su').push === 'now' && by('m1').push === 'now');
  ok('switched off by the person: in the list, phone quiet', by('off').push === 'no');
  ok('quiet hours: held back', by('night').push === 'later');
  ok('management opens the weather page on that day', T.N._t.urlOf({role: 'management'}, by('mg').data) === '/management/#/weather?site=AA&day=2026-12-31', T.N._t.urlOf({role: 'management'}, by('mg').data));
  ok('a manager opens that day in the workers app', T.N._t.urlOf({role: 'manager'}, by('m1').data) === '/workers/#/home?rain=AA_2026-12-31', T.N._t.urlOf({role: 'manager'}, by('m1').data));
  await T.N.onNotice(by('su')); ok('the phone gets the same words', T.sent.length === 1 && T.sent[0].body.startsWith('园 A 雨量 12.5 毫米'), T.sent);
  const n0 = T.list().length; await T.N.onRain('r1', rec); ok('the same event twice: one notice', T.list().length === n0);
  await T.N.onRain('r2', {...rec, site: 'BB', sd: 'BB_2026-12-31', mm: 0, photos: {}, video: {id: 'v', url: ''}}); const b0 = T.list().filter(n => n.data.s === '园 B');
  ok('every garden its own notice, also 0 mm', b0.map(n => n.to).sort().join() === 'm2,mAll,mg,su' && T.N.text(null, b0[0], 'zh-Hans') === '园 B 雨量 0 毫米，Aung Ko 07:05 填，有视频', T.N.text(null, b0[0], 'zh-Hans'));
  T = make({}); await T.N.onRain('r3', {...rec, by: 'm1', byName: 'manager'}); ok('never to the person who filled it in', T.to() === 'mAll,mg,night,off,su', T.to());
  T = make({}); await T.N.onRain('r4', {...rec, deleted: true}); await T.N.onRain('r5', null); ok('deleted or missing: nobody', T.list().length === 0);
  T = make({}); clock = at('2026-12-31', '11:40'); await T.N.onRain('r6', {...rec, photos: {}});
  ok('no signal, arrived later the same day: says when it was read', T.N.text({settings: {}, byId: {}}, T.list()[0], 'zh-Hans') === '园 A 雨量 12.5 毫米，Aung Ko 07:05 填', T.N.text({settings: {}, byId: {}}, T.list()[0], 'zh-Hans'));
  T = make({}); clock = at('2027-01-01', '08:00'); await T.N.onRain('r7', {...rec, photos: {}}); const x = T.N.text({settings: {}, byId: {}}, T.list()[0], 'zh-Hans');
  ok('arrived on another day: the day is written too', /12月31日/.test(x) && x.includes('07:05'), x);
  T = make({cells: {rainNew: {manager: 'off', management: 'must'}}}); clock = at('2026-12-31', '07:06'); T.db.data.users.mg.notifOff = ['rainNew']; await T.N.onRain('r8', rec);
  ok('Settings: managers off, management must', T.to() === 'mg,su' && T.list().every(n => n.must && n.push === 'now'), T.to());
  // only a new record rings: the trigger is onDocumentCreated, so a change, a photo that arrives later or a deletion never calls onRain
  const ix = fs.readFileSync(path.join(__dirname, '../../functions/index.js'), 'utf8'), calls = ix.split('\n').filter(l => l.includes('N.onRain('));
  ok('only a new reading calls it', calls.length === 1 && calls[0].includes("onDocumentCreated('rains/{id}'"), calls);
  Date.now = real; console.log(bad ? bad + ' FAILED' : 'rain notice ok'); process.exit(bad ? 1 : 0);
})();
