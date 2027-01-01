// 「问我」 also teaches how to use the app (Bryan 01-01: "只要有新功能或者功能有 update，你都要 update 这个清单").
// Fails when the app has a page, permission, person-by-person feature or settings tab that the how-to list doesn't know, or when the
// list in the app (public/shared/pages/askhow.js) and the one on the server (functions/ask.js) are not the same.
// It can't see a new button on an old page or a renamed step: those need the topic changed by hand (CLAUDE.md says how).
// Run: node tools/check/howto-check.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..'), rd = f => fs.readFileSync(path.join(root, f), 'utf8'), A = require('../../functions/ask.js');
// pages nobody asks for by name: another topic opens them, or they only open from a list. A new one goes here only with a reason
const PAGE_OK = {
  newtask: 'task_add', report: 'problem_report', task: 'task_edit', tree: 'tree_edit', dm: 'message_send', work: 'task_do',
  words: 'set_words', templates: 'set_task_kinds', more: 'the menu itself',
};
const PERM_OK = {roles: 'role_permissions'};
// settings tab -> its topic
const TAB = {general: 'set_general', notif: 'set_notifications', sites: 'garden_add', types: 'set_task_kinds', varieties: 'set_varieties', problems: 'set_problem_kinds', measure: 'set_soil_items', units: 'set_units', words: 'set_words'};

const miss = [], need = (ok, what, how) => { if (!ok) miss.push(`  ${what}\n      → ${how}`); };
// the app's list, read by running the file with a stand-in for everything around it
const any = () => new Proxy(function () {}, {get: (o, k) => k === Symbol.toPrimitive ? () => '' : any(), apply: () => any(), construct: () => any()});
const win = {}; new vm.Script(rd('public/shared/pages/askhow.js')).runInNewContext(new Proxy({window: win, console}, {has: () => true, get: (o, k) => k in o ? o[k] : k in globalThis ? globalThis[k] : typeof k === 'symbol' ? undefined : any()}));
const H = win.DPAskHow, files = d => fs.readdirSync(path.join(root, d), {withFileTypes: true}).flatMap(e => e.name === 'vendor' || e.name === 'i18n' ? [] : e.isDirectory() ? files(d + '/' + e.name) : /\.js$/.test(e.name) ? [d + '/' + e.name] : []);
const same = (a, b, what) => need(a.length && [...a].sort().join() === [...b].sort().join(), `${what} differ: ${[...a.filter(x => !b.includes(x)), ...b.filter(x => !a.includes(x))].join(', ')}`, 'the same names in public/shared/pages/askhow.js and functions/ask.js');
same(H.topics, Object.keys(A.HOW), 'topics'); same(H.PAGES, A.HOW_ARGS.page, 'pages'); same(H.FIELD, A.HOW_ARGS.field, 'fields of a person');

const src = files('public').map(rd).join('\n'), all = (re, s = src) => [...new Set([...s.matchAll(re)].map(m => m[1]))];
const pages = all(/App\.page\('([A-Za-z]+)'/g), perms = all(/^\s*([A-Za-z]+):\s*\[/gm, (rd('public/shared/logic.js').match(/const PERMS = \{([\s\S]*?)\n\s*\};/) || [])[1] || '');
const feats = (rd('public/shared/app-base.js').match(/App\.FEATS = \[([\s\S]*?)\n\s*\];/) || [])[1] || '', lists = [...new Set([...all(/\{id: '([A-Za-z]+)'/g, feats), ...[...feats.matchAll(/parts: \[([^\]]*)\]/g)].flatMap(m => all(/'([A-Za-z]+)'/g, m[1])), 'askData', 'askOrder'])];
const tabs = all(/\['([A-Za-z]+)',/g, (rd('public/shared/pages/admin.js').match(/const TABS = \[(.*)\];/) || [])[1] || '');
// reading found nothing: the code was written another way, and this check would pass without looking
for (const [n, l, min] of [['pages', pages, 30], ['permissions', perms, 10], ['features', lists, 5], ['settings tabs', tabs, 5]]) need(l.length >= min, `this check found only ${l.length} ${n}`, 'the way they are written in the code changed: correct tools/check/howto-check.js');
for (const p of pages) need(H.PAGES.includes(p) || PAGE_OK[p], `page ${p}`, 'PAGES in askhow.js, page in HOW_ARGS and its words in the how_to tool in functions/ask.js, and a topic for what is done there');
for (const p of perms) need(A.HOW_ARGS.permission.includes(p) || PERM_OK[p], `permission ${p}`, 'permission in HOW_ARGS and its words in the how_to tool in functions/ask.js');
for (const f of lists) { need(A.HOW_ARGS.permission.includes(f), `feature ${f}`, 'permission in HOW_ARGS and FEATURES in functions/ask.js'); need(H.FEAT.includes(f), `feature ${f}`, 'FEAT in askhow.js'); }
for (const s of tabs) need(TAB[s] && H.topics.includes(TAB[s]), `settings tab ${s}`, 'a topic in askhow.js and functions/ask.js, and the tab in TAB in tools/check/howto-check.js');
for (const x of [...Object.values(PAGE_OK), ...Object.values(PERM_OK)]) need(/ /.test(x) || H.topics.includes(x), `topic ${x} is gone`, 'correct the lists in tools/check/howto-check.js');

if (miss.length) { console.log(`「问我」 DOES NOT KNOW ${miss.length} (add them to its how-to list, see CLAUDE.md):\n${miss.join('\n')}`); process.exit(1); }
console.log(`how-to ok: 「问我」 knows all ${pages.length} pages, ${perms.length} permissions, ${lists.length} features and ${tabs.length} settings tabs (${H.topics.length} topics)`);
