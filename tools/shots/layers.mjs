// Header-over-map check (demo data, no Firebase): on phone, iPad and computer, scroll each page that shows a map so the
// map sits under the header, then check that the header (logo, title, buttons) is what is on top there, not the map.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = [], bad = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sizes = [['phone', 390, 844, true], ['fold', 673, 841, true], ['ipad', 820, 1180, true], ['desktop', 1440, 900, false]];
for (const app of ['management', 'workers']) for (const [name, w, h, touch] of sizes) {
  const p = await b.newPage();
  const tag = `${app}/${name}`, log = (...a) => report.push(`${tag}: ` + a.join(' '));
  await p.setViewport({width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => log('pageerror', e.message));
  await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1200);
  // pages with a map inside the scrolling page: dashboard, a tree page, the people page
  const tree = await p.evaluate(async () => { const l = await DPStore.list('trees', {}); const t = l.find(x => x.lat); return t && t.id; });
  const pages = app === 'management' ? [['dash', {}], ['tree', {id: tree}], ['people', {}]] : [['tree', {id: tree}]];
  for (const [pg, prm] of pages) {
    await p.evaluate((pg, prm) => App.go(pg, prm), pg, prm); await sleep(2500);
    const has = await p.evaluate(() => !!document.querySelector('.content .mapbox .leaflet-container'));
    if (!has) { log(pg, 'no map on this page here'); continue; }
    // scroll a little at a time and look at the header after each step
    let worst = '';
    for (let step = 0; step < 14; step++) {
      const r = await p.evaluate(() => {
        const top = document.querySelector('.top'), box = document.querySelector('.content .mapbox');
        if (!top || !box) return {done: true};
        const tr = top.getBoundingClientRect(), br = box.getBoundingClientRect();
        const xs = [0.1, 0.3, 0.5, 0.7, 0.9].map(f => tr.left + tr.width * f), y = tr.top + tr.height * 0.6;
        const overlap = br.top < tr.bottom && br.bottom > tr.top;
        const wrong = overlap ? xs.map(x => document.elementFromPoint(x, y)).filter(e => e && !top.contains(e) && box.contains(e)).length : 0;
        const sc = document.scrollingElement; const before = sc.scrollTop; sc.scrollBy(0, 70); for (const c of document.querySelectorAll('.content,.main')) c.scrollBy && c.scrollBy(0, 70);
        return {overlap, wrong, moved: sc.scrollTop !== before};
      });
      if (r.done) break;
      if (r.wrong) { worst = `map drawn over the header at scroll step ${step}`; await p.screenshot({path: `${OUT}/${app}-${name}-${pg}-bad.png`}); break; }
      await sleep(150);
    }
    await p.screenshot({path: `${OUT}/${app}-${name}-${pg}.png`});
    if (worst) { bad.push(`${tag} ${pg}: ${worst}`); log(pg, 'FAIL', worst); } else log(pg, 'ok: header stays on top of the map');
  }
  await p.close();
}
await b.close();
fs.writeFileSync(`${OUT}/all.txt`, report.join('\n') + '\n');
fs.writeFileSync(`${OUT}/report.txt`, bad.join('\n') + (bad.length ? '\n' : ''));
console.log(report.join('\n'));
if (bad.length) { console.log('PROBLEMS:\n' + bad.join('\n')); process.exitCode = 1; }
