// 「问我」 on the server: who may ask, whose garden, today's limit, numbers the AI made up, phone numbers. No network, no database.
const A = require('../../functions/ask.js'); let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); };
const S = {}, col = c => S[c] = S[c] || {}, snap = (c, i) => ({id: i, exists: !!col(c)[i], data: () => col(c)[i]});
const doc = p => { const [c, i] = p.split('/'); return {get: async () => snap(c, i), set: async (v, o) => { const r = o && o.merge ? {...(col(c)[i] || {})} : {}; for (const [k, x] of Object.entries(v)) r[k] = x && x.inc !== undefined ? (r[k] || 0) + x.inc : x; col(c)[i] = r; }}; };
let chain = Promise.resolve(); const db = {doc, collection: c => ({get: async () => ({docs: Object.keys(col(c)).map(i => snap(c, i))})}), runTransaction: f => chain = chain.then(() => f({get: r => r.get(), set: (r, v, o) => r.set(v, o)}))};
let reply = [], sent = [], T = Date.parse('2027-01-01T01:00:00+08:00');
const call = (name, args = {}) => ({candidates: [{content: {parts: [{functionCall: {name, args}}]}}], usageMetadata: {promptTokenCount: 10, candidatesTokenCount: 2}}), text = t => ({candidates: [{content: {parts: [{text: t}]}}]});
const ai = async b => { sent.push(JSON.stringify(b)); const r = reply.length > 1 ? reply.shift() : reply[0]; if (r instanceof Error) throw r; return JSON.parse(JSON.stringify(r)); };
const X = A({db, FieldValue: {increment: n => ({inc: n})}, fail: c => { throw Object.assign(new Error(c), {code: c}); }, ai, now: () => T, fetch: async () => ({json: async () => ({current: {temperature_2m: 27.1, weather_code: 3, time: '2027-01-01T01:00'}})})});
const run = (u, d) => X.run(u, d).then(r => r, e => ({err: e.code || String(e)})), ask = (u, q = '今天有什么工作？', o = {}) => run(u, {op: 'ask', q, lang: 'zh-Hans', ...o});
const U = (role, o = {}) => ({name: role, role, active: true, phone: '60123456789', ...o});
(async () => {
  S.sites = {AA: {name: '甲园'}, BB: {name: '乙园'}, CC: {name: '旧园', deleted: true}}; S.settings = {app: {}}; S.weather = {AA: {lat: 1.5, lng: 103.5}};
  S.users = {su: U('superadmin'), mg: U('management'), m1: U('manager', {sites: ['AA']}), wk: U('worker', {sites: ['AA']}), off: U('management', {active: false}), gone: U('management', {deleted: true}), mx: U('management', {permOver: {assign: false}})};
  reply = [call('tasks', {by: 'list'})];
  ok('nobody signed in', (await ask(null)).err === 'login'); ok('Super Admin may ask', (await ask('su')).calls[0].name === 'tasks'); ok('Management may ask, and take data out', (await ask('mg')).data === true);
  ok('a manager may not, until it is switched on', (await ask('m1')).err === 'noAccess'); ok('a worker may not', (await ask('wk')).err === 'noAccess'); ok('a switched-off person may not', (await ask('off')).err === 'noAccess'); ok('a deleted person may not', (await ask('gone')).err === 'noAccess'); ok('a stranger may not', (await ask('nobody')).err === 'noAccess');
  const n0 = S.askDays['2027-01-01'].n; ok('a refused question is not counted and never reaches the AI', n0 === 2 && sent.length === 2, [n0, sent.length]);
  S.access = {askMe: {on: {m1: true, wk: true, mg: false}}};
  ok('switched off for one manager of the office: works at once', (await ask('mg')).err === 'noAccess'); let r = await ask('m1'); ok('a manager who is switched on asks', r.calls[0].name === 'tasks' && r.data === false, r);
  ok('the AI only hears of the manager\'s own gardens', sent[sent.length - 1].includes('甲园') && !sent[sent.length - 1].includes('乙园'));
  ok('the AI is never told a phone number', !sent.some(s => s.includes('60123456789')));
  reply = [call('tasks', {by: 'list', sites: ['BB']})]; ok('someone else\'s garden is refused', (await ask('m1')).calls[0].no === 'perm');
  reply = [call('tasks', {by: 'list', sites: ['AA', 'BB']})]; r = await ask('m1'); ok('of two gardens only the own one is looked up', r.calls[0].args.sites.join() === 'AA', r);
  reply = [call('problems', {status: 'any', by: 'list', tree: 'BB 12'})]; ok('a tree in someone else\'s garden is refused', (await ask('m1')).calls[0].no === 'perm');
  reply = [call('trees', {by: 'total'})]; ok('the tree list needs the tree permission: refused for a manager', (await ask('m1')).calls[0].no === 'perm'); 
  reply = [call('tasks', {by: 'list'})]; ok('a worker who is switched on still can\'t see tasks of others', (await ask('wk')).calls[0].no === 'perm'); S.access.askMe.on.mx = true; ok('a permission taken away from one person counts here too', (await ask('mx')).calls[0].no === 'perm');
  reply = [call('tasks', {by: 'list', excel: true})]; r = await ask('m1'); ok('Excel without 「拿资料」: refused', r.calls[0].no === 'excel' && r.data === false, r); S.access.askData = {on: {m1: true}}; r = await ask('m1'); ok('Excel with 「拿资料」: allowed', !r.calls[0].no && r.data === true, r);
  reply = [call('dropAll', {})]; ok('a function that does not exist becomes "not understood"', (await ask('su')).calls[0].args.why === 'unclear');
  reply = [call('cannot', {why: 'not_recorded', say: '今年卖了 50000 元。'})]; ok('an answer with a figure of its own is thrown away', (await ask('su')).calls[0].args.say === '');
  S.settings.app = {measureItems: [{id: 'ph', name: 'pH'}, {id: 'ec', name: 'EC'}]}; T += 6 * 6e4; S.askDays['2027-01-01'].n = 3;
  reply = [call('measure', {what: 'change'})]; ok('the thing measured is taken from the question', (await ask('su', 'EC 比上次高还是低？')).calls[0].args.item === 'ec'); reply = [call('problems', {status: 'any', by: 'site'})]; ok('so is the kind of problem', (await ask('su', '哪个园最多虫害？', {kinds: ['pest = 虫害', 'disease = 病害']})).calls[0].args.kind === 'pest');
  reply = [call('yield', {kind: 'tie', by: 'total', period: 'this_year'})]; r = (await ask('su', '甲园从开始绑果到今天几天了？')).calls[0].args; ok('days since tying started: the season, not a sum of fruits', r.season === 'this' && !r.from, r);
  reply = [call('rain', {what: 'gauge'})]; ok('a garden named in the question is used', (await ask('su', '今天乙园雨量筒多少？')).calls[0].args.sites.join() === 'BB'); ok('someone else\'s garden that is named is refused, not swapped', (await ask('m1', '今天乙园雨量筒多少？')).calls[0].no === 'perm');
  // today's limit
  S.access.askMe.max = 30; S.askDays['2027-01-01'].n = 27; reply = [call('people')]; const before = sent.length, all = await Promise.all([1, 2, 3, 4, 5, 6].map(() => ask('su')));
  ok('at 27 of 30, six at the same moment: three go through, three are stopped', all.filter(x => x.calls).length === 3 && all.filter(x => x.err === 'limit').length === 3 && sent.length - before === 3, all); ok('the count stays at 30', S.askDays['2027-01-01'].n === 30); ok('the last one is told 0 are left', all.filter(x => x.calls).map(x => x.left).sort().join() === '0,1,2');
  S.access.askMe.max = 31; ok('raised in the settings: one more goes through', !!(await ask('su')).calls && (await ask('su')).err === 'limit'); S.access.askMe.max = 5000; S.askDays['2027-01-01'].n = 999; await ask('su'); ok('never more than 1,000', (await ask('su')).err === 'limit');
  T += 864e5; delete S.access.askMe.max; ok('a new day starts again', (await ask('su')).left === 99);
  // the sentence
  const say = (facts, q = '今年收了几粒？') => run('su', {op: 'say', q, facts, lang: 'zh-Hans'}); S.askDays['2027-01-02'].s = 0;
  reply = [text('今年收了 **9,385** 粒。')]; ok('figures that are in the records pass', (await say({picked: 9385})).text.includes('9,385'));
  reply = [text('今年收了 9400 粒。'), text('今年收了 9385 粒。')]; let k = sent.length; ok('a made-up figure is sent back once', (await say({picked: 9385})).text === '今年收了 9385 粒。' && sent.length - k === 2);
  reply = [text('今年收了 **9385** 粒。请直接点击下方按钮下载 Excel。')]; S.askDays['2027-01-02'].s = 0; ok('a sentence about buttons and files is left out', (await say({picked: 9385})).text === '今年收了 **9385** 粒。');
  reply = [text('大约 9400 粒。')]; S.askDays['2027-01-02'].s = 0; ok('made up twice: no sentence at all', (await say({picked: 9385})).text === '');
  reply = [text('好。')]; S.askDays['2027-01-02'].s = 0; k = sent.length; await say({by: 'Ali +60 12-345 6789', loc: [1.234567, 103.765432], note: '电话 0123456789', d: '2026-12-31', n: 9385}); ok('phone numbers and locations are taken out before the AI', !/6789|234567|765432/.test(sent[k].split('<figures>')[1]) && /2026-12-31/.test(sent[k]) && /9385/.test(sent[k]), sent[k].split('<figures>')[1]);
  S.askDays['2027-01-02'] = {n: 1, s: 4}; ok('sentences only go with questions', (await say({picked: 1})).err === 'bad');
  // Google is down
  S.askDays['2027-01-02'] = {n: 0}; reply = [Object.assign(new Error('x'), {status: 503})]; ok('Google does not answer: said so', (await ask('su')).err === 'aiDown');
  ok('temperature now', (await run('su', {op: 'now', site: 'AA'})).t === 27.1); ok('temperature of someone else\'s garden: refused', (await run('m1', {op: 'now', site: 'BB'})).err === 'noAccess');
  ok('answers in the language asked in', X._.answerIn('Will it rain tomorrow?', 'zh-Hans').includes('not Chinese') && X._.answerIn('明天会下雨吗', 'en') === 'Simplified Chinese' && X._.answerIn('DA 12', 'ms') === 'Malay');
  const P = n => X._.period(n, '2027-01-01').join(' '), G = (a, q, day = '2027-01-01') => { X._.dates(a, day, q); return a.from + ' ' + a.to; };
  ok('dates across the new year', P('yesterday') === '2026-12-31 2026-12-31' && P('last_month') === '2026-12-01 2026-12-31' && P('last_week') === '2026-12-21 2026-12-27' && P('last_year') === '2026-01-01 2026-12-31' && P('past_30_days') === '2026-12-02 2026-12-31' && P('this_week') === '2026-12-28 2027-01-01');
  ok('"in November" is the latest November', G({period: 'other', from: '2025-11-01', to: '2025-11-30'}, '11月下了多少雨') === '2026-11-01 2026-11-30'); ok('a year that was named stays', G({period: 'other', from: '2020-11-01', to: '2020-11-30'}, '2020年11月下了多少雨') === '2020-11-01 2020-11-30'); ok('last November stays', G({period: 'other', from: '2025-11-01', to: '2025-11-30'}, '去年11月') === '2025-11-01 2025-11-30');
  ok('a named period wins over the dates of the AI', G({period: 'last_month', from: '2025-11-01', to: '2025-11-30'}, '上个月', '2026-12-31') === '2026-11-01 2026-11-30');
  ok('how many there are in a list may be said', X._.strange('有 2 个公告', JSON.stringify({announcements: [{a: 'x'}, {a: 'y'}]}), '').length === 0);
  ok('only what is asked is kept: counts, no questions', Object.values(S.askDays).every(d => Object.keys(d).every(k => ['n', 's', 'at', 'tin', 'tout'].includes(k))), S.askDays);
  console.log(bad ? bad + ' FAILED' : 'ask ok'); process.exit(bad ? 1 : 0);
})();
