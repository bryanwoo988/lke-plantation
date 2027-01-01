// 新工作 bottom bar (Bryan 01-01 call): the middle says what is about to be sent (work, gardens, dates), so nobody has to scroll
// up before pressing 派工作. Demo data only. Pictures: filled in like Bryan's photo (6 days, several materials), nothing picked
// yet, and every garden picked (long text), on phone and computer; checks in Chrome, and WebKit with WEBKIT=1.
import puppeteer from 'puppeteer-core';
import {webkit} from 'playwright';
import fs from 'fs';
const WK = !!process.env.WEBKIT;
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
const barInfo = p => p.evaluate(() => { const bar = document.querySelector('[data-sendbar]'), s = document.querySelector('[data-sbsum]'), send = document.querySelector('[data-send]'), cancel = document.querySelector('[data-cancel]'), m = document.querySelector('[data-sbmsg]');
  const was = s.hidden; s.hidden = true; const h0 = Math.round(bar.getBoundingClientRect().height); s.hidden = was;
  const br = bar.getBoundingClientRect(), sr = send.getBoundingClientRect(), cr = cancel.getBoundingClientRect(), ss = s.getBoundingClientRect();
  return {sum: s.hidden ? '' : s.textContent, msg: m.textContent, barH: Math.round(br.height), barWithout: h0, cut: s.scrollHeight > s.clientHeight + 1, buttonsIn: sr.right <= br.right + 1 && cr.left >= br.left, sendW: Math.round(sr.width),
    overlap: !s.hidden && ss.right > cr.left + 1 && ss.bottom > cr.top + 1 && ss.top < cr.bottom - 1}; });
const sizes = [['phone', 390, 844, true], ['ipad', 820, 1180, true], ['computer', 1440, 900, false]];
for (const app of ['management', 'workers']) for (const [name, w, h, touch] of sizes) {
  const p = await newPage(w, h, touch); const tag = `${WK ? 'WebKit ' : ''}${app} ${name}`, pic = n => `${OUT}/${WK ? 'wk-' : ''}${app}-${name}-${n}.png`;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app);
    await p.evaluate(async () => { for (const [n, u] of [['505', 'L'], ['MKP', 'kg'], ['Boroplus', 'L'], ['Silicon', 'mL']]) if (!App.stockItems.some(i => i.name === n)) { const id = await DPStore.add('stockItems', {name: n, kind: 'pesticide', unit: u, low: null, recipe: ''}); App.stockItems = [...App.stockItems, {id, name: n, kind: 'pesticide', unit: u}]; } });
    // 12 gardens like the real farm (demo has 3): 9 more, made-up names
    await p.evaluate(async () => { for (const c of 'DEFGHIJKL') if (!App.sites.some(x => x.id === 'Z' + c)) await DPStore.set('sites', 'Z' + c, {name: '示范园 ' + c, order: 10}); }); await sleep(1200);
    await p.evaluate(() => App.go('newtask')); await sleep(1400);
    if (!(await p.$('[data-ty="spray"]'))) { rep.push(`-- ${tag}: no 新工作 page for this sign-in here, skipped`); await p.close(); continue; }
    // nothing picked yet: the work is left out, never a made-up value
    let s = await barInfo(p);
    chk(s.sum && !/喷药|施肥|浇水/.test(s.sum) && s.buttonsIn && !s.overlap, `${tag} nothing picked yet`, JSON.stringify(s));
    await p.evaluate(() => window.scrollTo(0, 0)); await sleep(300); await p.screenshot({path: pic('0-nothing')});
    await p.$eval('[data-ty="spray"]', e => e.click()); await sleep(900);
    await p.evaluate(() => { const a = document.querySelector(`[data-cd="${DP.today()}"]`); if (a) a.click(); }); await sleep(400);
    await p.evaluate(() => { const b = document.querySelector(`[data-cd="${DP.addDays(DP.today(), 5)}"]`); if (b) b.click(); const pp = document.querySelector('[data-who] .pp'); if (pp) pp.click(); }); await sleep(700);
    for (const [i, n, q] of [[0, '505', '2'], [1, 'MKP', '8'], [2, 'Boroplus', '2'], [3, 'Silicon', '300']]) {
      if (i > 0) { await p.$eval('[data-madd]', e => e.click()); await sleep(300); }
      const r = (await p.$$('.mrow'))[i];
      const mn = await r.$('[data-mn]'); await mn.click(); await mn.type(n); await sleep(400);
      const pick = await r.$('.msug [data-pick]'); if (pick) await pick.click(); await sleep(300);
      const mq = await r.$('[data-mq]'); await mq.click(); await mq.type(q); await sleep(200);
    }
    await p.evaluate(() => document.activeElement && document.activeElement.blur()); await sleep(400);
    s = await barInfo(p);
    chk(/喷药/.test(s.sum) && /6\s天/.test(s.sum) && s.msg === '请检查好再按派工作' && s.buttonsIn && !s.overlap, `${tag} filled in: work, garden and 6 days shown`, JSON.stringify(s));
    await p.$eval('[data-matsed]', e => e.scrollIntoView({block: 'end'})); await sleep(400); await p.screenshot({path: pic('1-filled')});
    const h1 = s.barH;
    // every garden picked: a long line, cut with … and the buttons stay where they are
    await p.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
    await p.evaluate(() => [...document.querySelectorAll('[data-nsites] [data-ns]:not(.on)')].forEach(x => x.click())); await sleep(700);
    s = await barInfo(p);
    chk(/等 12 个园地/.test(s.sum) && /（6\s天）/.test(s.sum) && !s.cut && s.buttonsIn && !s.overlap && s.barH <= h1 + 22, `${tag} all 12 gardens picked: count shown, dates readable, buttons stay, bar grows little`, JSON.stringify(s));
    await p.$eval('[data-matsed]', e => e.scrollIntoView({block: 'end'})); await sleep(400); await p.screenshot({path: pic('2-all-gardens')});
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/${WK ? 'wk-' : ''}sendsum-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
