// Dashboard check (demo data): the garden list follows the order the person dragged on the map page (Bryan 01-01),
// also on a device where the map page was never opened (the order comes from the account), on phone, tablet and computer.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = []; let bad = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const [name, w, h, touch] of [['phone', 390, 844, true], ['ipad', 820, 1180, true], ['desktop', 1440, 900, false]]) {
  const p = await b.newPage();
  const log = (...a) => report.push(`${name}: ` + a.join(' '));
  const chk = (what, ok, x = '') => { if (!ok) bad++; log(ok ? 'OK ' : 'BAD', what, x); };
  await p.setViewport({width: w, height: h, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { bad++; log('pageerror', e.message); });
  await p.goto(`${BASE}/management/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1000);
  const opts = () => p.evaluate(() => [...document.querySelectorAll('select[data-site] option')].map(o => o.value));
  await p.evaluate(() => App.go('dash')); await p.waitForSelector('select[data-site]', {timeout: 20000}); await sleep(800);
  const def = await opts();
  chk('before any dragging: the usual order', JSON.stringify(def) === JSON.stringify(await p.evaluate(() => App.mySites())), def.join(','));
  // another device saved an order (the map page was never opened here): last garden first, then the rest turned round
  const want = [...def].reverse();
  await p.evaluate(async l => { localStorage.removeItem('dp.siteOrder.' + App.user.uid); await DPStore.set('prefs', App.user.uid, {siteOrder: l}); }, want); await sleep(900);
  chk('order from the account shows on the dashboard while it is open', JSON.stringify(await opts()) === JSON.stringify(want), (await opts()).join(','));
  await p.evaluate(() => App.go('tasks')); await sleep(500); await p.evaluate(() => App.go('dash')); await p.waitForSelector('select[data-site]'); await sleep(800);
  chk('still in that order after opening the dashboard again', JSON.stringify(await opts()) === JSON.stringify(want));
  // dragged on the map page of this device
  await p.evaluate(() => App.go('map')); await sleep(1500);
  const mapRow = await p.evaluate(() => [...document.querySelectorAll('[data-sitechips] [data-s]')].map(x => x.dataset.s).filter(Boolean));
  chk('map row shows the same order', JSON.stringify(mapRow) === JSON.stringify(want), mapRow.join(','));
  const two = [want[1], want[0], ...want.slice(2)];
  await p.evaluate(l => App.saveSiteOrder(l), two); await sleep(300);
  await p.evaluate(() => App.go('dash')); await p.waitForSelector('select[data-site]'); await sleep(800);
  chk('after dragging on the map, the dashboard follows', JSON.stringify(await opts()) === JSON.stringify(two), (await opts()).join(','));
  const us = await p.evaluate(() => [...document.querySelectorAll('select[data-us] option')].map(o => o.value).filter(Boolean));
  chk('usage chart garden list follows too', !us.length || JSON.stringify(us) === JSON.stringify(two.filter(s => us.includes(s))), us.join(','));
  chk('nothing wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.screenshot({path: `${OUT}/${name}-dash.png`});
  await p.close();
}
await b.close();
report.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/dashorder-report.txt`, report.join('\n') + '\n');
console.log(report.join('\n')); process.exit(bad ? 1 : 0);
