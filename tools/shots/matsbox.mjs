// 用料 on 新工作 (Bryan 01-01 call): a wider amount box that says 「用量」, the bar says to check before sending, and pressing
// 派工作 with an amount empty frames that box in red, moves the page there and names the item. Demo data only.
import puppeteer from 'puppeteer-core';
import {webkit} from 'playwright';
const WK = !!process.env.WEBKIT;
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out'; fs.mkdirSync(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = WK ? await webkit.launch() : await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const newPage = async (w, h, touch) => { if (!WK) { const p = await b.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch}); return p; }
  const c = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch}); return c.newPage(); };
const IDLE = WK ? 'networkidle' : 'networkidle0';
const rep = []; let bad = 0; const chk = (ok, w, x = '') => { if (!ok) bad++; rep.push(`${ok ? 'OK ' : 'BAD'} ${w}${x ? ': ' + x : ''}`); };
async function login(p, app) {
  await p.goto(`${BASE}/${app}/index.html`, {waitUntil: IDLE});
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: IDLE});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1200);
}
const sizes = [['phone', 390, 844, true], ['ipad', 820, 1180, true], ['computer', 1440, 900, false]];
for (const app of ['management', 'workers']) for (const [name, w, h, touch] of sizes) {
  const p = await newPage(w, h, touch); const tag = `${WK ? 'WebKit ' : ''}${app} ${name}`;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app);
    await p.evaluate(async () => { for (const n of ['505', 'Albarol', 'D-shield']) if (!App.stockItems.some(i => i.name === n)) { const id = await DPStore.add('stockItems', {name: n, kind: 'pesticide', unit: 'L', low: null, recipe: ''}); App.stockItems = [...App.stockItems, {id, name: n, kind: 'pesticide', unit: 'L'}]; } });
    await p.evaluate(() => App.go('newtask')); await sleep(1400);
    if (!(await p.$('[data-ty="spray"]'))) { rep.push(`-- ${tag}: no 新工作 page for this sign-in here, skipped`); await p.close(); continue; }
    await p.$eval('[data-ty="spray"]', e => e.click()); await sleep(900);
    await p.evaluate(() => { const d = document.querySelector('input[name=days]'); if (d) { d.value = '4'; d.dispatchEvent(new Event('input', {bubbles: true})); } else { const a = document.querySelector(`[data-cd="${DP.today()}"]`); if (a) a.click(); } const pp = document.querySelector('[data-who] .pp'); if (pp) pp.click(); }); await sleep(500);
    await p.evaluate(() => { const b = document.querySelector(`[data-cd="${DP.addDays(DP.today(), 3)}"]`); if (b) b.click(); }); await sleep(700);
    // three rows like Bryan's: 505 and Albarol with 2, D-shield left empty
    for (const [i, n, q] of [[0, '505', '2'], [1, 'Albarol', '2'], [2, 'D-shield', '']]) {
      if (i > 0) { await p.$eval('[data-madd]', e => e.click()); await sleep(300); }
      const r = (await p.$$('.mrow'))[i];
      const mn = await r.$('[data-mn]'); await mn.click(); await mn.type(n); await sleep(400);
      const pick = await r.$('.msug [data-pick]'); if (pick) await pick.click(); await sleep(300);
      if (q) { const mq = await r.$('[data-mq]'); await mq.click(); await mq.type(q); }
      await sleep(200);
    }
    await p.evaluate(() => document.activeElement && document.activeElement.blur()); await sleep(300);
    // the word in the empty amount box fits in every language at this size
    await p.evaluate(() => Promise.all(DP.LANGS.map(l => DP.loadLang(l.id))));
    const fit = await p.evaluate(() => {
      const inp = [...document.querySelectorAll('.mrow [data-mq]')].find(x => !x.value), cs = getComputedStyle(inp), room = inp.getBoundingClientRect().width - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const c = document.createElement('canvas').getContext('2d'); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      return {room: Math.round(room), shown: inp.placeholder, pads: [cs.paddingLeft, cs.paddingRight, inp.clientWidth, cs.width, cs.flex, cs.boxSizing, inp.parentElement.getBoundingClientRect().width, inp.getBoundingClientRect().width, inp.parentElement.className], langs: DP.LANGS.map(l => [l.id, Math.round(Math.max(c.measureText(DP.tIn(l.id, 'matUseDay')).width, c.measureText(DP.tIn(l.id, 'matUseTotal')).width))])};
    });
    const worst = fit.langs.reduce((a, x) => x[1] > a[1] ? x : a, ['', 0]);
    chk(fit.shown === '一天用' && worst[1] > 0 && worst[1] <= fit.room, `${tag} amount box says 一天用 and both words fit in every language`, `room ${fit.room}px ${JSON.stringify(fit.pads)}, longest ${worst[0]} ${worst[1]}px`);
    const tot = await p.evaluate(() => { const b = document.querySelector('[data-e="total"]'); if (!b) return 'no switch'; b.click(); const v = [...document.querySelectorAll('.mrow [data-mq]')].find(x => !x.value); const ph = v && v.placeholder; document.querySelector('[data-e="day"]').click(); return ph; });
    chk(tot === '总共用', `${tag} several days set to the total: box says 总共用`, tot);
    const bar = await p.$eval('[data-sbmsg]', e => e.textContent); chk(bar === '请检查好再按派工作', `${tag} bar before pressing`, bar);
    await p.$eval('[data-matsed]', e => e.scrollIntoView({block: 'center'})); await sleep(400);
    await p.screenshot({path: `${OUT}/${WK ? 'wk-' : ''}${app}-${name}-1-before.png`});
    await p.evaluate(() => window.scrollTo(0, 0)); await sleep(300);
    await p.$eval('[data-send]', e => e.click()); await sleep(1100);
    const after = await p.evaluate(() => { const m = [...document.querySelectorAll('.mrow .mqty.miss')], r = m[0] && m[0].getBoundingClientRect(), tt = document.querySelector('.toast'), sb = document.querySelector('.sendbar');
      return {clear: !!tt && !!sb && tt.getBoundingClientRect().bottom <= sb.getBoundingClientRect().top, framed: m.map(x => x.closest('.mrow').querySelector('[data-mn]').value), inView: !!r && r.top >= 0 && r.bottom <= innerHeight, toast: tt ? tt.textContent.trim() : '', page: App.cur && App.cur.id}; });
    chk(after.framed.join() === 'D-shield' && after.inView && after.page === 'newtask', `${tag} after pressing: red frame on D-shield's amount, in view, not sent`, JSON.stringify(after));
    chk(/D-shield/.test(after.toast), `${tag} message names the item`, after.toast);
    chk(after.clear, `${tag} message sits above the bottom bar, covers neither the words nor the button`);
    await p.screenshot({path: `${OUT}/${WK ? 'wk-' : ''}${app}-${name}-2-pressed.png`});
    const mq = (await p.$$('.mrow [data-mq]'))[2]; await mq.type('1'); await sleep(300);
    chk(!(await p.$('.mrow .mqty.miss')), `${tag} red frame goes once the amount is filled in`);
    // Bryan's photo 01-01: several days, 每天的量, a new row whose item is typed in full with its list still open and the cursor in it
    await p.$eval('[data-madd]', e => e.click()); await sleep(300);
    const r4 = (await p.$$('.mrow'))[3], mn4 = await r4.$('[data-mn]'); await mn4.click(); await mn4.type('D-shield'); await sleep(500);
    const lv = await p.evaluate(() => { const r = [...document.querySelectorAll('.mrow')][3], a = r.querySelector('[data-mn]').getBoundingClientRect(), q = r.querySelector('.mqty').getBoundingClientRect(), x = r.querySelector('[data-mrm]').getBoundingClientRect(), g = r.querySelector('.msug');
      return {list: !!g && !g.hidden, dq: Math.round(Math.abs(a.top - q.top)), dx: Math.round(Math.abs((a.top + a.bottom) / 2 - (x.top + x.bottom) / 2)), phone: innerWidth <= 600}; });
    chk(lv.list && (lv.phone || (lv.dq <= 1 && lv.dx <= 2)), `${tag} list open: amount box and × stay level with the item box`, JSON.stringify(lv));
    await p.$eval('[data-send]', e => e.click()); await sleep(1100);
    const red = await p.evaluate(() => ({block: !!document.querySelector('.matsbox.miss, [data-matsed].miss, .field.miss'), names: document.querySelectorAll('.mname.miss').length, amounts: [...document.querySelectorAll('.mrow .mqty.miss')].map(x => x.closest('.mrow').querySelector('[data-mn]').value), toast: (document.querySelector('.toast') || {}).textContent || ''}));
    chk(!red.block && !red.names && red.amounts.join() === 'D-shield', `${tag} list open and cursor in the item box, then 派工作: only the empty amount box is red`, JSON.stringify(red));
    await p.screenshot({path: `${OUT}/${WK ? 'wk-' : ''}${app}-${name}-3-list-open.png`});
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/matsbox-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
