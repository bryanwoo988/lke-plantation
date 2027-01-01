// 设定 > 园地和区块 follows the garden order dragged on the map, and the other way round (Bryan 01-01 call), for the
// person's own account only; sites.order (the default for everyone) stays as it was. Demo data only.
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
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1500);
}
for (const [name, w, h, touch] of [['computer', 1440, 900, false], ['phone', 390, 844, true]]) {
  const p = await b.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  const tag = `management ${name}`; p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, 'management');
    const listed = () => p.evaluate(() => [...document.querySelectorAll('[data-sn]')].map(x => x.dataset.sn).join(','));
    const orders = () => p.evaluate(() => App.sites.map(s => s.id + ':' + s.order).join(','));
    const o0 = await orders();
    await p.evaluate(() => App.go('settings', {tab: 'sites'})); await sleep(1500);
    const l0 = await listed();
    chk(l0 === (await p.evaluate(() => App.orderSites(App.sites.map(x => x.id)).join(','))) && !!(await p.$('.ordnote')), `${tag} 设定 lists the gardens in the own order, with the note`, l0);
    // arrow: the first garden down one place
    await p.$eval('[data-down="0"]', e => e.click()); await sleep(1200);
    const l1 = await listed(), mine = await p.evaluate(() => App.mySiteOrder().slice(0, 3).join(',')), a = l0.split(',');
    chk(l1.split(',')[0] === a[1] && l1.split(',')[1] === a[0], `${tag} arrow down: first two swap in 设定`, l1);
    chk(mine.startsWith(a[1] + ',' + a[0]), `${tag} arrow down: saved as the own order (same as the map drag)`, mine);
    chk((await orders()) === o0, `${tag} the order for everyone (sites.order) is unchanged`);
    await p.screenshot({path: `${OUT}/siteorder-${name}-settings.png`});
    // the map row and every garden picker now follow it
    await p.evaluate(() => App.go('map')); await sleep(2000);
    const chips = await p.evaluate(() => [...document.querySelectorAll('[data-sitechips] [data-s]')].map(x => x.dataset.s).filter(Boolean).slice(0, 2).join(','));
    chk(chips === a[1] + ',' + a[0], `${tag} the map's garden row follows 设定`, chips);
    // the other way: the order dragged on the map (same save), also from another device (the prefs change arrives)
    await p.evaluate(() => App.go('settings', {tab: 'sites'})); await sleep(1200);
    const rev = l0.split(',').reverse();
    await p.evaluate(async r => { await DPStore.set('prefs', App.user.uid, {siteOrder: r}); }, rev); await sleep(1800);
    const l2 = await listed();
    chk(l2 === rev.join(','), `${tag} a new order from the map (another device) shows in 设定 at once`, l2);
    // arrow up on the last one
    await p.$eval(`[data-up="${rev.length - 1}"]`, e => e.click()); await sleep(1000);
    const l3 = (await listed()).split(',');
    chk(l3[rev.length - 2] === rev[rev.length - 1] && l3[rev.length - 1] === rev[rev.length - 2], `${tag} arrow up on the last one`, l3.join(','));
    chk((await orders()) === o0, `${tag} sites.order still unchanged`);
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/siteorder-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
