// 「问我」 against the questions of the FAQ, on the demo copy (made-up gardens): the real app, the real server code (functions/ask.js)
// and either Google's AI (AI=real, TOKEN from gcloud) or a stand-in that already knows which lookup is wanted (AI=fake, checks the lookups).
// Nothing here reaches the real database. Run by ask-faq.yml; locally: AI=fake node tools/check/ask-faq.mjs
import http from 'http'; import fs from 'fs'; import path from 'path'; import {createRequire} from 'module';
const here = path.dirname(new URL(import.meta.url).pathname), root = path.join(here, '../..'), rq = createRequire(import.meta.url), A = rq('../../functions/ask.js');
const REAL = process.env.AI === 'real', ONLY = (process.env.ONLY || '').split(',').filter(Boolean), LANG = process.env.LANG_APP || 'zh-Hans', OUT = process.env.OUT || '';
const PART = (process.env.PART || '').split('-').filter(Boolean), Q = JSON.parse(fs.readFileSync(path.join(here, 'ask-questions.json'))).filter(q => (!ONLY.length || ONLY.includes(q[0])) && (!PART.length || PART.includes(q[0][0])));
const NOW = Date.parse('2026-12-31T15:06:00+08:00'), off = NOW - Date.now(), now = () => Date.now() + off;
// the few parts of the database the server reads, filled from the demo copy
const store = {}, col = c => store[c] = store[c] || {}, snap = (c, id) => ({id, exists: !!col(c)[id], data: () => col(c)[id] && structuredClone(col(c)[id])});
const doc = p => { const [c, id] = p.split('/'); return {path: p, get: async () => snap(c, id), set: async (v, o) => { const cur = o && o.merge ? {...(col(c)[id] || {})} : {}; for (const [k, x] of Object.entries(v)) cur[k] = x && x.inc !== undefined ? (cur[k] || 0) + x.inc : x; col(c)[id] = cur; }}; };
const db = {doc, collection: c => ({get: async () => ({docs: Object.keys(col(c)).map(id => snap(c, id))})}), runTransaction: f => f({get: r => r.get(), set: (r, v, o) => r.set(v, o)})};
const fail = c => { throw Object.assign(new Error(c), {code: c}); };
const DEF = {yield: {kind: 'harvest', by: 'total'}, tasks: {by: 'list'}, trees: {by: 'total'}, problems: {by: 'list', status: 'any'}, usage: {by: 'item'}, rain: {what: 'total'}, weather: {what: 'days'}, measure: {what: 'latest'}, cannot: {why: 'not_recorded', say: '系统没有记录这个。'}};
const fake = async body => { const u = body.contents[0].parts[0].text, q = (u.match(/<question>([\s\S]*?)<\/question>/) || [])[1];
  if (!body.tools) return {candidates: [{content: {parts: [{text: '查到了。'}]}}]};
  const s = Q.find(x => x[1] === q); return {candidates: [{content: {parts: s[2].map(n => ({functionCall: {name: n, args: {...(DEF[n] || {}), ...Object.fromEntries(Object.entries(s[3]).map(([k, v]) => [k, Array.isArray(v) && k === 'why' ? v[0] : v]))}}}))}}], usageMetadata: {promptTokenCount: 1, candidatesTokenCount: 1}}; };
const real = A.gemini('lke-plantation', async () => process.env.TOKEN); let last = '', used = {in: 0, out: 0, calls: 0};
const ai = async b => { const r = await (globalThis.askStandIn || (REAL ? real : fake))(b); used.calls++; last = (r.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('') || r.candidates?.[0]?.finishReason || ''; used.in += r.usageMetadata?.promptTokenCount || 0; used.out += (r.usageMetadata?.candidatesTokenCount || 0) + (r.usageMetadata?.thoughtsTokenCount || 0); return r; };
const S = A({db, FieldValue: {increment: n => ({inc: n})}, fail, ai, now, fetch: async () => ({json: async () => ({current: {temperature_2m: 30.4, weather_code: 2, time: '2026-12-31T15:00'}})})});
// the demo copy
const TYPES = {html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', webmanifest: 'application/json'};
const srv = http.createServer((r, s) => { const p = decodeURIComponent(r.url.split('?')[0]), f = path.join(root, 'public', p.endsWith('/') ? p + 'index.html' : p); if (!f.startsWith(path.join(root, 'public')) || !fs.existsSync(f) || /sw\.js$/.test(f)) { s.writeHead(404); return s.end(); } let b = fs.readFileSync(f); if (p.endsWith('shared/config.js')) b = b + '\nwindow.FIREBASE_CONFIG = null;'; s.writeHead(200, {'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream'}); s.end(b); }).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r)); const URL0 = `http://127.0.0.1:${srv.address().port}/management/index.html`;
let pp, opt; try { const r2 = createRequire(process.env.PP || import.meta.url); pp = (await import(r2.resolve('puppeteer-core'))).default; } catch (e) { console.log('puppeteer-core missing'); process.exit(2); }
if (process.env.PP) { const r2 = createRequire(process.env.PP), ch = (await import(r2.resolve('@sparticuz/chromium'))).default; opt = {args: ch.args, executablePath: await ch.executablePath(), headless: 'shell'}; } else opt = {executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true};
const b = await pp.launch({...opt, env: {...process.env, TZ: 'Asia/Kuala_Lumpur'}});
export async function person(uid, {w = 390, h = 844, lang = LANG, app = 'management', dark = false, on = null} = {}) {
  const c = await b.createBrowserContext(), p = await c.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: w < 700, hasTouch: w < 700});
  p.on('pageerror', e => { if (/clearRect/.test(e.message)) return;   // the map is left while it still draws
    console.log('PAGE ERROR', e.message, String(e.stack || '').split('\n')[1] || ''); bad++; });
  await p.exposeFunction('askNode', async (id, d) => { try { return {ok: await S.run(id, d)}; } catch (e) { if (!e.code) console.log('server', e); return {err: e.code || String(e)}; } });
  await p.evaluateOnNewDocument(off => { const D = Date; class F extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + off); } static now() { return D.now() + off; } } window.Date = F; window.DPAskCall = async d => { const r = await window.askNode(App.user.uid, JSON.parse(JSON.stringify(d))); if (r.err) throw Object.assign(new Error(r.err), {code: r.err}); return r.ok; }; }, off);
  await p.goto(URL0.replace('management', app)); await p.evaluate(l => { localStorage.setItem('dp.lang', 'zh-Hans'); }, lang); await p.reload();
  await p.waitForSelector('.lform input[name=p]', {timeout: 30000}); await new Promise(r => setTimeout(r, 700)); await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary'); await p.waitForSelector('.otp input'); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 40000}); await new Promise(r => setTimeout(r, 1000));
  if (on) { await p.evaluate(async on => { for (const [k, l] of Object.entries(on)) await App.setFeats(k, Object.fromEntries(l.map(u => [u, true]))); }, on); await new Promise(r => setTimeout(r, 400)); }
  if (uid) { await p.evaluate(u => DP.ls.set('dp.demo.session', u), uid); await p.reload(); await p.waitForFunction(u => window.App && App.user && App.user.uid === u && document.querySelector('[data-me]'), {timeout: 40000}, uid); await new Promise(r => setTimeout(r, 900)); }
  if (dark) await p.evaluate(() => DP.setTheme('dark')); if (lang !== 'zh-Hans') { await p.evaluate(l => DP.setLang(l), lang); await new Promise(r => setTimeout(r, 900)); }
  await p.addStyleTag({content: '.demo-note,.demobar,.demo-strip,dialog.version{display:none!important}'}); await sync(p); return p;
}
export async function sync(p) { const d = await p.evaluate(async () => ({users: App.users.map(u => ({id: u.id, name: u.name, role: u.role, active: u.active !== false, sites: u.sites || [], permOver: u.permOver || null})), me: {...App.user}, sites: App.sites, settings: App.settings, access: App.access}));
  store.users = Object.fromEntries([...d.users, {id: d.me.uid, name: d.me.name, role: d.me.role, active: true, sites: d.me.sites || [], permOver: d.me.permOver || null}].map(u => [u.id, u])); store.sites = Object.fromEntries(d.sites.map(s => [s.id, s])); store.settings = {app: d.settings}; store.access = d.access || {}; }
export const put = async (p, q) => { await p.evaluate(q => { if (!document.querySelector('.qa-b')) DPAskUI.open(); return DPAskUI.ask(q); }, q); return p.evaluate(() => { const m = DPAskUI.talk().slice(-1)[0], r = [...document.querySelectorAll('.qa-b .qa-r')].pop(); return {st: m.st, text: m.text, no: m.no, also: m.also, cannot: m.cannot, instead: m.instead, calls: m.calls, did: m.did, facts: m.res.map(r => r.facts), excel: m.res.map(r => r.excel && r.excel.name), html: r ? r.innerText.replace(/\s+/g, ' ').slice(0, 600) : ''}; }); };
export {store, S, b, srv, used, Q}; export const lastSaid = () => last;
let bad = 0; export const count = () => bad;
const same = (want, got) => { const miss = []; for (const [k, v] of Object.entries(want)) { const g = got[k]; const eq = k === 'why' ? [].concat(v).includes(g) : Array.isArray(v) ? JSON.stringify(v) === JSON.stringify(g) : typeof v === 'string' ? String(g || '').replace(/[\s-]/g, '').toUpperCase() === v.replace(/[\s-]/g, '').toUpperCase() : g === v; if (!eq) miss.push(`${k}: want ${JSON.stringify(v)}, got ${JSON.stringify(g)}`); } return miss; };
if (!process.env.LIB) {
  const p = await person(''), out = []; col('access').askMe = {max: 1000};
  for (const [id, q, want, args, must = [], never = []] of Q) {
        if (!/^c[2-9]/.test(id)) await p.evaluate(() => { const b = document.querySelector('.qa-h .clr'); if (b && !b.hidden) b.click(); });
    const orig = await p.evaluate(() => { if (!window.__w) { const c = window.DPAskCall; window.DPAskCall = async d => { const r = await c(d); if (d.op === 'ask') window.__calls = r.calls; return r; }; window.__w = 1; } });
    const r = await put(p, q), calls = await p.evaluate(() => window.__calls || []);
    const names = calls.map(c => c.name), okName = want.length > 1 && want[0] !== 'cannot' ? want.every(w => names.includes(w)) : names.some(n => want.includes(n)), c = calls.find(c => want.includes(c.name)) || calls[0] || {args: {}}, miss = okName ? same(args, c.args || {}) : [`lookup: want ${want}, got ${names}`];
    if (r.st !== 'done') miss.push('state ' + r.st + ' ' + r.text); if (!r.cannot && !r.no && r.text === '查到了，看下面。') miss.push('no sentence: ' + last);
    const plain = r.text.replace(/示范园|[A-Z] 区|肥|[\u4e00-\u9fff ]*?(?=\*\*)/g, m => /示范园|区/.test(m) ? '' : m), han = (plain.match(/[\u4e00-\u9fff]/g) || []).length;
    if (/^[es]\d/.test(id) && han > 6) miss.push('answered in Chinese'); if (/Excel|下载|导出/.test(r.text)) miss.push('talks about the file'); if (/您|任务/.test(r.text)) miss.push('您 / 任务');
    if (REAL) for (const m of must) if (!r.text.replace(/\*/g, '').replace(/(\d),(?=\d{3})/g, '$1').includes(m)) miss.push('missing ' + m);
    if (REAL) for (const m of never) if (r.text.replace(/\*/g, '').includes(m)) miss.push('says ' + m);
    if (/绑[了果]?\s*[\d,]+\s*棵|收成?了?\s*[\d,]+\s*棵/.test(r.text.replace(/\*/g, ''))) miss.push('fruits called trees');
    if (miss.length) bad++; out.push({id, q, miss, calls, ...r});
    console.log(`${miss.length ? 'CHECK' : 'OK   '} ${id} ${q}\n      ${calls.map(c => c.name + ' ' + JSON.stringify(c.args || {}).slice(0, 220) + (c.no ? ' NO ' + c.no : '')).join(' | ')}\n      → ${r.text}${r.instead ? '  [' + r.instead + ']' : ''}${miss.length ? '\n      !! ' + miss.join('; ') : ''}${!REAL || process.env.SHOW ? '\n      ' + r.html : ''}`);
  }
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log(`\n${Q.length} questions, ${bad} to look at. AI calls ${used.calls}, words in ${used.in}, out ${used.out}`);
  await b.close(); srv.close(); process.exit(0);
}
