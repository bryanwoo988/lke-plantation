// Map drag speed (demo data, no Firebase): drag the garden map at several zoom levels and measure frame times
// and where the time goes (script / style / layout / paint). Variants switch single suspects off to find the cause.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--enable-gpu-rasterization']});
const out = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = s => { out.push(s); console.log(s); };
const VARIANTS = [['default', ''], ['noShadow', '.treemk{filter:none!important}'], ['noLabel', '.blocklbl{text-shadow:none!important}']];
for (const [name, w, h, touch, dpr] of [['laptop', 1440, 900, false, 2], ['phone', 390, 844, true, 3]]) {
  const p = await b.newPage();
  await p.setViewport({width: w, height: h, deviceScaleFactor: dpr, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => log(`${name} pageerror ${e.message}`));
  const cdp = await p.target().createCDPSession(); await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', {rate: 4});
  await p.goto(`${BASE}/management/index.html`, {waitUntil: 'networkidle0', timeout: 90000});
  await p.evaluate(() => { localStorage.setItem('dp.mapLock', '0'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 30000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 60000}); await sleep(1200);
  await p.evaluate(() => App.go('map')); await sleep(4000);
  const base = await p.evaluate(() => { const m = DPMap.last, c = m.getCenter(); return {lat: c.lat, lng: c.lng, z: m.getZoom()}; });
  log(`${name}: start zoom ${base.z.toFixed(2)}`);
  for (const [vn, css] of VARIANTS) {
    await p.evaluate(css => { let s = document.getElementById('pv'); if (!s) { s = document.createElement('style'); s.id = 'pv'; document.head.appendChild(s); } s.textContent = css; }, css);
    for (const z of [15.5, 17, 18, 18.4, 19, 20]) {
      await p.evaluate((b, z) => DPMap.last.setView([b.lat, b.lng], z, {animate: false}), base, z); await sleep(2500);
      const st = await p.evaluate(() => { const box = DPMap.last.getContainer();
        return {icons: box.querySelectorAll('.leaflet-marker-icon').length, tiles: box.querySelectorAll('.leaflet-tile').length,
          canvas: [...box.querySelectorAll('canvas')].map(c => c.width + 'x' + c.height).join(','), svg: box.querySelectorAll('.leaflet-overlay-pane svg path').length}; });
      const c = await p.evaluate(() => { const r = DPMap.last.getContainer().getBoundingClientRect(); return {x: r.x + r.width * .35, y: r.y + r.height * .45}; });
      const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
      await p.evaluate(() => { window.__fr = []; let last = performance.now(); const f = t => { window.__fr.push(t - last); last = t; if (window.__on) requestAnimationFrame(f); }; window.__on = true; requestAnimationFrame(f); });
      const t0 = Date.now();
      if (touch) { await p.touchscreen.touchStart(c.x, c.y); for (let i = 1; i <= 40; i++) await p.touchscreen.touchMove(c.x + i * 4, c.y + i * 3); await p.touchscreen.touchEnd(); }
      else { await p.mouse.move(c.x, c.y); await p.mouse.down(); for (let i = 1; i <= 40; i++) await p.mouse.move(c.x + i * 6, c.y + i * 3); await p.mouse.up(); }
      const dragMs = Date.now() - t0; await sleep(1200);
      const fr = await p.evaluate(() => { window.__on = false; const f = window.__fr.slice(1).sort((a, b) => a - b); return {n: f.length, p50: Math.round(f[f.length >> 1] || 0), p95: Math.round(f[Math.floor(f.length * .95)] || 0), max: Math.round(f[f.length - 1] || 0)}; });
      const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
      const d = k => Math.round((m1[k] - m0[k]) * 1000);
      log(`${name} ${vn} z${z}: icons ${st.icons} tiles ${st.tiles} canvas ${st.canvas || '-'} svg ${st.svg} | drag ${dragMs}ms frames p50 ${fr.p50} p95 ${fr.p95} max ${fr.max} | script ${d('ScriptDuration')} style ${d('RecalcStyleDuration')} layout ${d('LayoutDuration')} task ${d('TaskDuration')}`);
      if (vn === 'default') await p.screenshot({path: `${OUT}/${name}-z${z}.png`});
    }
  }
  await p.close();
}
await b.close();
fs.writeFileSync(`${OUT}/all.txt`, out.join('\n') + '\n');
