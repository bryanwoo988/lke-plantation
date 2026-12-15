// White lines across the satellite map on iPhone: open both apps in WebKit (Safari's engine) at iPhone size, 3x pixels,
// put the map at whole and in-between zoom levels, and look for lines between the map tiles in two ways:
//  1. geometry: the gap between each tile and its right / lower neighbour, in screen pixels (> 0 means a line shows through)
//  2. picture: a row or column that is clearly brighter or darker than the rows around it across most of the map
import {webkit, chromium} from 'playwright';
import {PNG} from 'pngjs';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const report = [], bad = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ENGINE = process.env.ENGINE || 'webkit';
const b = await (ENGINE === 'chromium' ? chromium : webkit).launch();
const HIDE = '.leaflet-control-container,.leaflet-overlay-pane,.leaflet-marker-pane,.leaflet-shadow-pane,.leaflet-tooltip-pane,.leaflet-popup-pane,.mapfloat,.mapbox>*:not(.leaflet-container),.maphint{visibility:hidden!important}';
function lines(buf) {
  const png = PNG.sync.read(buf), {width: w, height: h, data} = png, L = (x, y) => { const i = (y * w + x) * 4; return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]; };
  const m = 30, found = [];
  const scan = (n, len, at) => { for (let k = m; k < n - m; k++) { let hit = 0, tot = 0; for (let j = m; j < len - m; j += 3) { tot++; const c = at(j, k), a = at(j, k - 4), z = at(j, k + 4); if (Math.abs(c - (a + z) / 2) > 16 && Math.sign(c - a) === Math.sign(c - z)) hit++; } if (hit / tot > 0.6) found.push(k); } };
  const rows = [], cols = [];
  scan(h, w, (x, y) => L(x, y)); rows.push(...found.splice(0));
  scan(w, h, (y, x) => L(x, y)); cols.push(...found.splice(0));
  const group = a => a.reduce((g, v) => { if (g.length && v - g[g.length - 1][1] <= 1) g[g.length - 1][1] = v; else g.push([v, v]); return g; }, []).map(([a, z]) => a === z ? `${a}` : `${a}-${z}`);
  return {rows: group(rows), cols: group(cols)};
}
for (const app of ['management', 'workers']) {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'});
  const p = await ctx.newPage();
  const log = (...a) => report.push(`${ENGINE} ${app}: ` + a.join(' '));
  const check = (ok, what) => { log(ok ? 'ok' : 'FAIL', what); if (!ok) bad.push(`${ENGINE} ${app}: ${what}`); };
  try {
    p.on('pageerror', e => log('pageerror', e.message));
    await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle'});
    await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.setItem('dp.layer', 'sat'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle'});
    await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
    await p.fill('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.locator('.otp input').first().pressSequentially('123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), null, {timeout: 30000}); await sleep(1500);
    const pages = app === 'management' ? ['dash', 'map'] : ['map'];
    for (const pg of pages) {
      await p.evaluate(pg => App.go(pg), pg); await sleep(2500);
      const sel = pg === 'dash' ? '.dashmap .leaflet-container' : '.leaflet-container';
      if (!await p.$(sel)) { check(false, `${pg}: map is on the page`); continue; }
      const z0 = await p.evaluate(() => Math.floor(DPMap.last.getZoom()));
      for (const dz of [0, 0.13, 0.37, 0.5, 0.71, 0.88, 2.42]) {
        const z = Math.min(20.6, z0 + dz);
        await p.evaluate(z => { DPMap.last.setZoom(z, {animate: false}); DPMap.last.panBy([37.3, 23.7], {animate: false}); }, z);
        await sleep(400); await p.waitForFunction(() => [...document.querySelectorAll('.leaflet-tile-container img.leaflet-tile')].every(i => i.complete), null, {timeout: 15000}).catch(() => {}); await sleep(1200);
        const geo = await p.evaluate(() => {
          const dpr = devicePixelRatio, box = DPMap.last.getContainer().getBoundingClientRect();
          const cont = [...document.querySelectorAll('.leaflet-tile-container')].filter(c => c.style.zIndex == 18 || +getComputedStyle(c).zIndex >= 18 || c.querySelector('img.leaflet-tile-loaded'));
          const imgs = [...DPMap.last.getContainer().querySelectorAll('.leaflet-tile-container img.leaflet-tile-loaded')].filter(i => getComputedStyle(i.parentNode).visibility !== 'hidden' && +getComputedStyle(i).opacity > 0.99);
          const R = imgs.map(i => i.getBoundingClientRect()).filter(r => r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom);
          let worst = -99;
          for (const a of R) for (const c of R) {
            if (Math.abs(c.top - a.top) < 2 && c.left > a.left + 2 && c.left - a.right < 3) worst = Math.max(worst, (c.left - a.right) * dpr);
            if (Math.abs(c.left - a.left) < 2 && c.top > a.top + 2 && c.top - a.bottom < 3) worst = Math.max(worst, (c.top - a.bottom) * dpr);
          }
          return {n: R.length, worst: Math.round(worst * 100) / 100, size: R[0] ? Math.round(R[0].width * 100) / 100 : 0};
        });
        await p.addStyleTag({content: HIDE});
        const shot = await p.locator(sel).first().screenshot();
        await p.evaluate(() => { const s = [...document.querySelectorAll('style')].pop(); s.remove(); });
        const ln = lines(shot);
        const name = `${ENGINE}-${app}-${pg}-z${z.toFixed(2)}`;
        if (ln.rows.length || ln.cols.length || geo.worst > 0) fs.writeFileSync(`${OUT}/${name}.png`, shot);
        check(geo.worst <= 0 && !ln.rows.length && !ln.cols.length, `${pg} zoom ${z.toFixed(2)}: ${geo.n} tiles ${geo.size}px wide, biggest gap between tiles ${geo.worst} screen px; lines in picture rows [${ln.rows.join(',')}] columns [${ln.cols.join(',')}]`);
      }
    }
  } catch (e) { log('ERROR', e.message); bad.push(`${app}: ${e.message}`); }
  await ctx.close();
}
await b.close();
fs.writeFileSync(`${OUT}/report-${ENGINE}.txt`, report.join('\n') + `\n\n${bad.length ? 'PROBLEMS:\n' + bad.join('\n') : 'ALL OK'}\n`);
console.log(report.join('\n')); console.log(bad.length ? 'PROBLEMS:\n' + bad.join('\n') : 'ALL OK');
process.exit(bad.length ? 1 : 0);
