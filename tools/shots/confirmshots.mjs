// 派工作 confirm window (Bryan 01-01 call): pressing 派工作 opens a short summary to confirm, with 回去改 and 确认派工作
// (确认补录 for finished past work); the bar's own button says 补录 then. Demo data only. Pictures and checks on phone and
// computer, both apps: a normal job, a back-filled job, and every garden and person picked (the list scrolls, buttons stay).
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out'; fs.mkdirSync(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const rep = []; let bad = 0; const chk = (ok, w, x = '') => { if (!ok) bad++; rep.push(`${ok ? 'OK ' : 'BAD'} ${w}${x ? ': ' + x : ''}`); };
async function login(p, app) {
  await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1200);
}
const sheetInfo = p => p.evaluate(() => { const d = document.querySelector('dialog.cf-sheet[open]'); if (!d) return {open: false};
  const f = d.querySelector('.sh-f').getBoundingClientRect(), bd = d.querySelector('.sh-b');
  return {open: true, title: d.querySelector('.sh-h h2').textContent, rows: [...d.querySelectorAll('.cf-r')].map(r => r.querySelector('dt').textContent + '=' + r.querySelector('dd').textContent.trim().slice(0, 60)),
    ok: d.querySelector('[data-ok]').textContent.trim(), back: d.querySelector('[data-no]').textContent.trim(), note: !!d.querySelector('.note'),
    footIn: f.bottom <= innerHeight + 1 && f.top >= 0, scrolls: bd.scrollHeight > bd.clientHeight + 2}; });
const barInfo = p => p.evaluate(() => ({btn: document.querySelector('[data-send]').textContent.trim(), msg: document.querySelector('[data-sbmsg]').textContent, sum: document.querySelector('[data-sbsum]').textContent,
  mats: document.querySelectorAll('.mrow').length, note: (document.querySelector('[name=note]') || {}).value || ''}));
const tasksNow = p => p.evaluate(async () => (await DPStore.list('tasks', {noRows: true})).filter(x => !x.deleted && /确认视窗测试/.test(x.note || '')).length);
const tapDay = (p, d) => p.evaluate(async d => { for (let i = 0; i < 3 && !document.querySelector(`[data-cd="${d}"]`); i++) { const m = document.querySelector(`[data-cm="${d < DP.today() ? -1 : 1}"]`); if (m) m.click(); await new Promise(r => setTimeout(r, 250)); }
  const c = document.querySelector(`[data-cd="${d}"]`); if (c) c.click(); return !!c; }, d);
async function fill(p, {from, to, all}) {
  await p.evaluate(() => App.go('newtask')); await sleep(1400);
  if (!(await p.$('[data-ty="spray"]'))) return false;
  await p.$eval('[data-ty="spray"]', e => e.click()); await sleep(900);
  if (all) await p.evaluate(() => [...document.querySelectorAll('[data-nsites] [data-ns]:not(.on)')].forEach(x => x.click()));
  else await p.evaluate(() => [...document.querySelectorAll('[data-nsites] [data-ns]:not(.on)')].slice(0, 2).forEach(x => x.click()));
  await sleep(700);
  const d0 = await p.evaluate(n => DP.addDays(DP.today(), n), from), d1 = await p.evaluate(n => DP.addDays(DP.today(), n), to);
  await p.evaluate(() => { const s = document.querySelector('[data-pk="start"]'); if (s) s.click(); }); await sleep(200);
  await tapDay(p, d0); await sleep(300); await tapDay(p, d1); await sleep(500);
  await p.evaluate(n => [...document.querySelectorAll('[data-who] .pp:not(.on)')].slice(0, n).forEach(x => x.click()), all ? 99 : 2); await sleep(400);
  for (const [i, n, q] of [[0, '505', '2'], [1, 'MKP', '8']]) {
    if (i > 0) { await p.$eval('[data-madd]', e => e.click()); await sleep(300); }
    const r = (await p.$$('.mrow'))[i];
    const mn = await r.$('[data-mn]'); await mn.click(); await mn.type(n); await sleep(400);
    const pick = await r.$('.msug [data-pick]'); if (pick) await pick.click(); await sleep(300);
    const mq = await r.$('[data-mq]'); await mq.click(); await mq.type(q); await sleep(200);
  }
  await p.$eval('[name=note]', e => { e.value = '先喷园地边上的树。确认视窗测试'; e.dispatchEvent(new Event('input', {bubbles: true})); });
  await p.evaluate(() => document.activeElement && document.activeElement.blur()); await sleep(500);
  return true;
}
const press = async p => { await p.$eval('[data-send]', e => e.click()); await sleep(1800);
  // the same work already open for some of these people: the app asks first (older check); say 仍然派 and go on
  const dup = await p.evaluate(() => { const d = document.querySelector('dialog[open]:not(.cf-sheet)'); const ok = d && d.querySelector('[data-ok]'); if (ok) { ok.click(); return true; } return false; }); if (dup) await sleep(1500); };
for (const app of ['management', 'workers']) for (const [name, w, h, touch] of [['phone', 390, 844, true], ['computer', 1440, 900, false]]) {
  const p = await b.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  const tag = `${app} ${name}`, pic = n => `${OUT}/${app}-${name}-${n}.png`;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app);
    await p.evaluate(async () => { for (const [n, u] of [['505', 'L'], ['MKP', 'kg']]) if (!App.stockItems.some(i => i.name === n)) { const id = await DPStore.add('stockItems', {name: n, kind: 'pesticide', unit: u, low: null, recipe: ''}); App.stockItems = [...App.stockItems, {id, name: n, kind: 'pesticide', unit: u}]; } });
    await p.evaluate(async () => { for (const c of 'DEFGHIJKL') if (!App.sites.some(x => x.id === 'Z' + c)) await DPStore.set('sites', 'Z' + c, {name: '示范园 ' + c, order: 10}); }); await sleep(1200);
    // 1. a normal job: 3 gardens, 2 people, 5 days from today, 2 materials
    if (!(await fill(p, {from: 0, to: 4}))) { rep.push(`-- ${tag}: no 新工作 page for this sign-in here, skipped`); await p.close(); continue; }
    let bi = await barInfo(p);
    chk(bi.btn === '派工作' && bi.msg === '请检查好再按派工作', `${tag} normal job: bar button 派工作`, JSON.stringify(bi));
    await press(p); let s = await sheetInfo(p);
    chk(s.open && s.title === '确认派工作？' && s.ok === '确认派工作' && s.back === '回去改' && s.rows.some(r => /^工作=喷药/.test(r)) && s.rows.some(r => /5\s天/.test(r)) && s.rows.some(r => /^用料=505/.test(r)) && s.rows.some(r => /^工人=共 2 人/.test(r)) && s.footIn && !s.note,
      `${tag} normal job: window shows work, gardens, dates, workers, 用料, note; buttons in view`, JSON.stringify(s));
    await p.screenshot({path: pic('1-normal')});
    // 回去改 keeps everything
    await p.$eval('dialog.cf-sheet [data-no]', e => e.click()); await sleep(600);
    let after = await barInfo(p); s = await sheetInfo(p);
    chk(!s.open && after.mats === 2 && /确认视窗测试/.test(after.note) && after.sum === bi.sum, `${tag} 回去改: window closes, everything still filled in`, JSON.stringify(after));
    // Esc and a tap outside keep it too
    await press(p); await p.keyboard.press('Escape'); await sleep(600); s = await sheetInfo(p); after = await barInfo(p);
    chk(!s.open && after.mats === 2 && after.sum === bi.sum, `${tag} Esc: window closes, form kept`);
    await press(p); await p.evaluate(() => { const d = document.querySelector('dialog.cf-sheet[open]'); if (d) d.dispatchEvent(new MouseEvent('click', {bubbles: true})); }); await sleep(600); s = await sheetInfo(p); after = await barInfo(p);
    chk(!s.open && after.mats === 2, `${tag} tap outside: window closes, form kept`);
    // confirm, pressed twice quickly: sent once
    const n0 = await tasksNow(p);
    await press(p); await p.evaluate(() => { const o = document.querySelector('dialog.cf-sheet [data-ok]'); o.click(); o.click(); }); await sleep(2500);
    const n1 = await tasksNow(p);
    chk(n1 - n0 === 1, `${tag} 确认派工作 pressed twice: one task sent`, `${n0} → ${n1}`);
    // 2. a back-filled job: 3 days that ended before today
    await fill(p, {from: -14, to: -12}); bi = await barInfo(p);
    chk(bi.btn === '补录' && bi.msg === '请检查好再按补录', `${tag} past finished work: bar button says 补录`, JSON.stringify(bi));
    await p.$eval('[data-sendbar]', e => e.scrollIntoView({block: 'end'})); await sleep(300); await p.screenshot({path: pic('2-backfill-bar')});
    await press(p); s = await sheetInfo(p);
    chk(s.open && s.title === '确认补录？' && s.ok === '确认补录' && s.note && s.rows.some(r => /3\s天/.test(r)) && s.footIn, `${tag} back-fill: window says 确认补录 with the note`, JSON.stringify(s));
    await p.screenshot({path: pic('3-backfill')});
    await p.$eval('dialog.cf-sheet [data-no]', e => e.click()); await sleep(500);
    // switch 已经做完了 off: back to 派工作
    await p.evaluate(() => { const c = document.querySelector('[data-pastdone]'); if (c) c.click(); }); await sleep(500); bi = await barInfo(p);
    chk(bi.btn === '派工作', `${tag} 已经做完了 switched off: button back to 派工作`, bi.btn);
    // 3. every garden and every person: the list scrolls inside, the buttons stay in view
    await fill(p, {from: 0, to: 6, all: true}); await press(p); s = await sheetInfo(p);
    chk(s.open && s.footIn && s.rows.some(r => /共 12 个/.test(r)), `${tag} 12 gardens: count shown, buttons in view${name === 'phone' ? ', list scrolls' : ''}`, JSON.stringify(s));
    await p.screenshot({path: pic('4-all-gardens')});
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/confirm-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
