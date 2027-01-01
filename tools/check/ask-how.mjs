// 「问我」 teaches the app (Bryan 01-01): every topic is opened for every role, in both apps, on a phone and a computer. Each button has to
// land on the right page, with the yellow ring on something that can be seen and pressed; who may not is told so and gets no button.
// Demo gardens, no AI:  PP=... node tools/check/ask-how.mjs [folder for pictures]
process.env.LIB = '1'; process.env.AI = 'fake';
import {createRequire} from 'module'; const rq = createRequire(import.meta.url), A = rq('../../functions/ask.js');
const {person, b, srv, count} = await import('./ask-faq.mjs'); const dir = process.argv[2], w = ms => new Promise(r => setTimeout(r, ms)); let bad = 0, n = 0;
const say = (ok, ...x) => { n++; if (!ok) bad++; if (!ok || process.env.ALL) console.log(ok ? 'ok  ' : 'BAD ', ...x); };
const X = [['person_edit', {person: 'Aung Ko', field: 'phone'}], ['person_edit', {person: 'Aung Ko', field: 'gardens'}], ['person_edit', {person: 'Aung Ko', field: 'active'}], ['person_edit', {person: 'Aung Ko', field: 'delete'}], ['person_edit', {person: 'Aung Ko', field: 'name'}], ['person_edit', {person: 'Aung Ko', field: 'role'}], ['person_edit', {person: 'Aung Ko', field: 'language'}], ['person_edit', {person: 'Nobody Xyz', field: 'phone'}], ['person_edit', {person: 'me', field: 'phone'}], ['person_edit', {person: 'Lim Mei Ling', field: 'phone'}],
  ['person_permission', {person: 'Ali', permission: 'reports'}], ['person_permission', {person: 'Ali', permission: 'map'}], ['person_permission', {person: 'Aung Ko', permission: 'map'}], ['person_permission', {person: 'Aung Ko', permission: 'reports'}], ['person_permission', {person: 'Ali'}], ['person_permission', {permission: 'map'}], ['person_permission', {person: 'Ali', permission: 'soil'}],
  ['role_permissions', {role: 'manager', permission: 'map'}], ...['askMe', 'askData', 'rainLog', 'rainEdit', 'rainDel', 'soil', 'soilEdit', 'soilDel', 'treeTag'].map(p => ['feature_switch', {person: 'Ali', permission: p}]), ['feature_switch', {permission: 'rainLog'}],
  ['tree_edit', {tree: 'DA 12'}], ['tree_edit', {tree: 'ZZ 12'}]];
// what each person has to be refused (the button must not be there)
const NO = {
  u_demo_mg: ['role_permissions', 'role_new', 'feature_switch', 'ask_limit', 'task_do', 'my_records', 'open_page:roles', 'open_page:loginIssues'],
  u_demo_m1: ['person_add', 'person_edit', 'person_permission', 'role_permissions', 'role_new', 'feature_switch', 'ask_limit', 'garden_add', 'garden_edit', 'garden_order', 'map_layers', 'tree_edit', 'tree_add', 'tree_import', 'tree_update_many', 'tree_location', 'set_words', 'export_data', 'yield_import', 'soil_import', 'open_page:map', 'open_page:people', 'open_page:settings', 'open_page:dash', 'open_page:audit'],
  u_demo_w1: ['person_add', 'person_edit', 'person_permission', 'feature_switch', 'task_add', 'task_edit', 'task_check', 'task_cancel', 'usage_add', 'news_add', 'photo_post', 'garden_order', 'problem_solve', 'person_contact', 'set_general', 'rain_add', 'rain_edit', 'soil_add', 'soil_edit', 'soil_compare', 'tree_tag', 'open_page:map', 'open_page:yield', 'open_page:tasks', 'open_page:weather'],
};
const MUST = {'': ['person_add', 'role_permissions', 'feature_switch', 'garden_order', 'set_words', 'open_page:roles', 'soil_edit', 'soil_compare', 'rain_edit', 'video_keep'], u_demo_mg: ['person_add', 'person_edit', 'person_permission', 'garden_add', 'tree_add', 'set_words', 'task_add', 'news_add', 'open_page:map'], u_demo_m1: ['notifications_on', 'task_add', 'task_check', 'problem_solve', 'usage_add', 'news_add', 'person_contact', 'task_do', 'open_page:yield'], u_demo_w1: ['notifications_on', 'my_language', 'task_do', 'my_records', 'problem_report', 'message_send', 'video_keep', 'open_page:news']};
const RUN = [['', 'management', 1366, 800], ['', 'management', 390, 844], ['u_demo_mg', 'management', 390, 844], ['u_demo_m1', 'workers', 402, 874], ['u_demo_w1', 'workers', 390, 844], ['u_demo_mg', 'management', 820, 1180]].filter(x => !process.env.ONLY || process.env.ONLY === (x[0] || 'super'));
for (const [uid, app, W, H] of RUN) {
  const p = await person(uid, {w: W, h: H, app, on: {askMe: ['u_demo_m1', 'u_demo_w1']}}), who = (uid || 'super') + ' ' + W; await p.evaluate(() => DP.setLang('zh-Hans')); await w(700); await p.addStyleTag({content: '.demo-note,.demobar,.demo-strip,dialog.version{display:none!important}'});
  await p.evaluate(() => { window.DPPush = {supported: () => true, state: () => 'default', enable: async () => {}}; window.DPAskCall = async d => ({calls: [{name: 'how_to', args: JSON.parse(d.q)}]}); });
  await p.evaluate(async () => { DPAskUI.open(); await DPAskUI.ask('{"topic":"log_out"}'); });
  const T = await p.evaluate(() => [DPAskHow.topics, DPAskHow.PAGES, DPAskHow.FIELD, DPAskHow.FEAT]);
  say(JSON.stringify([...T[0]].sort()) === JSON.stringify(Object.keys(A.HOW).sort()), who, 'the same topics as the server', T[0].filter(x => !A.HOW[x]), Object.keys(A.HOW).filter(x => !T[0].includes(x)));
  say(JSON.stringify([...T[1]].sort()) === JSON.stringify([...A.HOW_ARGS.page].sort()) && T[2].every(x => A.HOW_ARGS.field.includes(x)) && T[3].every(x => A.HOW_ARGS.permission.includes(x)), who, 'the same pages, fields and permissions');
  const all = T[0].filter(x => x !== 'open_page').map(x => [x, {}]).concat(T[1].map(x => ['open_page', {page: x}]), X), got = {};
  for (const [topic, a] of all) {
    const id = topic + (a.page ? ':' + a.page : ''), name = who + ' ' + id + ' ' + JSON.stringify(a);
    await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); DPAskHow.unring(); App.go(App.cfg.home(App.user)); }); await w(60);
    const r = await p.evaluate(async q => { DPAskUI.talk().length = 0; if (!document.querySelector('.qa-b')) DPAskUI.open(); await DPAskUI.ask(q); const m = DPAskUI.talk()[0], e = [...document.querySelectorAll('.qa-b .qa-r')].pop(), x = m.how && DPAskHow.make(m.how); return {st: m.st, text: m.text, html: e.innerText, btn: [...e.querySelectorAll('[data-how]')].map(b => b.innerText.trim()), no: x && x.no, sel: x && x.go && x.go.sel, page: x && x.go && x.go.page, lock: !!e.querySelector('.qa-note.lock')}; }, JSON.stringify({topic, ...a}));
    got[id] = got[id] || r.btn.length;
    if (r.st !== 'done' || !r.text || /undefined|null|\{|how_|\*\*|nav_|set_/.test(r.html)) { say(false, name, 'text', r.text, r.html); continue; }
    if (!r.btn.length) { say(r.no || ['ask_clear', 'ask_newline', 'ask_photo', 'ask_order', 'tree_tag'].includes(topic) ? true : /(自己|同级|超级管理员永远|管理层设定)/.test(r.text), name, 'no button', r.html.replace(/\n/g, ' ')); continue; }
    await p.evaluate(() => [...document.querySelectorAll('.qa-b [data-how]')].pop().click()); let s = null;
    for (let i = 0; i < 40; i++) { await w(100); s = await p.evaluate((sel, page) => { const ring = document.querySelector('.qa-ring:not([hidden])'), d = document.querySelector('dialog[open]:not(.qa)'), cur = location.hash.replace(/^#\//, '').split('?')[0]; const o = {cur, ring: !!ring, dlg: d ? d.innerText.slice(0, 30).replace(/\n/g, ' ') : ''};
      if (ring) { const q = ring.getBoundingClientRect(), g = document.querySelector('.qa-tag').getBoundingClientRect(), x = Math.min(Math.max(q.left + Math.min(q.width, 320) / 2, 1), innerWidth - 1), y = q.top + q.height / 2, e = document.elementFromPoint(x, y); o.in = q.top > -12 && q.bottom < innerHeight + 12 && q.left > -12 && q.right < innerWidth + 12; o.tag = g.left >= 0 && g.right <= innerWidth && g.top >= 0 && g.bottom <= innerHeight; o.free = !!e && !e.closest('.qa-side,.dock,.top,.savebar.fixed') ; o.over = e ? (e.className && e.className.toString().slice(0, 40)) + ' ' + e.tagName : ''; o.box = [q.left, q.top, q.width, q.height].map(Math.round); } return o; }, r.sel, r.page); if (r.sel ? s.ring : s.cur && i > 3) break; }
    const okPage = r.page ? s.cur === r.page : s.cur === 'people' && !!s.dlg;
    const none = topic === 'task_do' && await p.evaluate(() => !document.querySelector('[data-work]'));   // nobody has work for this person today: no ring
    say(okPage && (!r.sel || none || (s.ring && s.in && s.tag && s.free)), name, r.btn.join('|'), JSON.stringify(s), r.text);
    if (dir && (process.env.PIC || '').split(',').includes(id)) { await w(500); await p.screenshot({path: `${dir}/${who.replace(' ', '-')}-${id.replace(':', '-')}-${n}.png`}); }
  }
  { await p.evaluate(() => { window.DPAskCall = async () => ({calls: [{name: 'cannot', args: {why: 'no_function', say: ''}}]}); DPAskUI.open(); }); const x = await p.evaluate(async () => { DPAskUI.talk().length = 0; await DPAskUI.ask('怎样算工人薪水？'); return [DPAskUI.talk()[0].text, document.querySelectorAll('.qa-b [data-how]').length]; });
    say(x[0] === (uid ? '没有找到相关的功能。你可以换个讲法再问，或者问超级管理员。' : '没有找到相关的功能。你可以换个讲法再问。') && !x[1], who, 'a function that is not there', x); }
  for (const id of NO[uid] || []) say(got[id] === 0, who, 'must not get a button:', id, got[id]);
  for (const id of MUST[uid] || []) say(got[id] > 0, who, 'must get a button:', id, got[id]);
  await p.close();
}
bad += count();   // errors of the page, also while it loads before anybody is signed in
await b.close(); srv.close(); console.log(n + ' checked, ' + (bad ? bad + ' bad' : 'how ok')); process.exit(bad ? 1 : 0);
