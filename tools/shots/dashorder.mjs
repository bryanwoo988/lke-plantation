// Garden order check (demo data): every garden picker follows the order the person dragged on the map page (Bryan 01-01),
// also on a device where the map page was never opened (the order comes from the account), in both apps, on phone, tablet and computer.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = []; let bad = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function login(p, app) {
  await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && App.sites && App.sites.length, {timeout: 30000}); await sleep(1200);
}
// the gardens a picker shows, in order (selects and chip rows that hold gardens)
const read = p => p.evaluate(() => {
  const ids = new Set(App.mySites()), out = [];
  for (const s of document.querySelectorAll('select')) { const l = [...s.options].map(o => o.value).filter(v => ids.has(v)); if (l.length > 1) out.push(['select', l]); }
  for (const c of document.querySelectorAll('.chips')) { const l = [...c.querySelectorAll('[data-s]')].map(x => x.dataset.s).filter(v => ids.has(v)); if (l.length > 1) out.push(['chips', l]); }
  return out;
});
const sizes = [['phone', 390, 844, true], ['ipad', 820, 1180, true], ['desktop', 1440, 900, false]];
for (const app of ['management', 'workers']) for (const [name, w, h, touch] of sizes) {
  const p = await b.newPage();
  const log = (...a) => report.push(`${app} ${name}: ` + a.join(' '));
  const chk = (what, ok, x = '') => { if (!ok) bad++; log(ok ? 'OK ' : 'BAD', what, x); };
  await p.setViewport({width: w, height: h, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { bad++; log('pageerror', e.message); });
  await login(p, app);
  const def = await p.evaluate(() => App.mySites());
  // another device saved an order; this one never opened the map
  const want = [...def].reverse();
  await p.evaluate(async l => { localStorage.removeItem('dp.siteOrder.' + App.user.uid); await DPStore.set('prefs', App.user.uid, {siteOrder: l}); }, want); await sleep(900);
  chk('order from the account arrives without opening the map', JSON.stringify(await p.evaluate(() => App.mySitesInOrder())) === JSON.stringify(want));
  chk('the first garden picked by default is the first in the order', await p.evaluate(w => { localStorage.removeItem('dp.site'); return App.site() === w[0]; }, want));
  const pages = app === 'management' ? ['dash', 'trees', 'tasks', 'problems', 'measure', 'yield', 'tievs', 'rank', 'stock', 'weather', 'exports'] : ['home', 'work', 'trees', 'problems', 'measure'];
  let seen = 0;
  for (const pg of pages) {
    const ok = await p.evaluate(pg => { try { App.go(pg); return true; } catch (e) { return false; } }, pg); if (!ok) continue;
    await sleep(1300);
    const l = await read(p);
    for (const [kind, ids] of l) { seen++; const exp = want.filter(x => ids.includes(x)); chk(`${pg}: ${kind} in the dragged order`, JSON.stringify(ids) === JSON.stringify(exp), ids.join(',')); }
  }
  // new task form (garden chips)
  if (app === 'management') {
    await p.evaluate(() => App.go('newtask')); await sleep(1500);
    for (const [kind, ids] of await read(p)) { seen++; const exp = want.filter(x => ids.includes(x)); chk(`newtask: ${kind} in the dragged order`, JSON.stringify(ids) === JSON.stringify(exp), ids.join(',')); }
  }
  chk('pickers found and checked', seen >= 3, seen);
  await p.evaluate(() => App.go('map')); await sleep(1500);
  const mapRow = await p.evaluate(() => [...document.querySelectorAll('[data-sitechips] [data-s]')].map(x => x.dataset.s).filter(Boolean));
  chk('map row shows the same order', JSON.stringify(mapRow) === JSON.stringify(want), mapRow.join(','));
  const two = [want[1], want[0], ...want.slice(2)];
  await p.evaluate(l => App.saveSiteOrder(l), two); await sleep(300);
  await p.evaluate(a => App.go(a === 'management' ? 'dash' : 'problems'), app); await sleep(1300);
  const after = await read(p);
  chk('after dragging on the map, pickers follow', after.length && after.every(([, ids]) => JSON.stringify(ids) === JSON.stringify(two.filter(x => ids.includes(x)))), JSON.stringify(after));
  chk('nothing wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.screenshot({path: `${OUT}/${app}-${name}.png`});
  await p.close();
}
await b.close();
report.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/dashorder-report.txt`, report.join('\n') + '\n');
console.log(report.join('\n')); process.exit(bad ? 1 : 0);
