// Phone-width check of every page (demo data, no Firebase): screenshots + a list of squeezed text.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = [];
for (const [app, w] of [['management', 390], ['workers', 390], ['management', 360]]) {
  const p = await b.newPage();
  await p.setViewport({width: w, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  p.on('pageerror', e => report.push(`${app}${w} pageerror ${e.message}`));
  await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => localStorage.setItem('dp.lang', 'zh-Hans')); await p.reload({waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
  try { await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); }
  catch (e) { await p.screenshot({path: `${OUT}/${app}-${w}-stuck.png`}); report.push(app + ' no login form: ' + (await p.evaluate(() => document.body.innerText.slice(0, 200)))); await p.close(); continue; }
  await new Promise(r => setTimeout(r, 800));
  await p.screenshot({path: `${OUT}/${app}-${w}-login.png`});
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000});
  await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await new Promise(r => setTimeout(r, 1500));
  const ids = await p.evaluate(() => Object.keys(App.pages).filter(id => !App.pages[id].hidden));
  // pages that need a tree, and the map at three zoom levels
  const tid = await p.evaluate(async () => { const l = await DPStore.list('trees'); const x = l.find(t => typeof t.lat === 'number'); return x && x.id; });
  const steps = ids.map(id => [id, id, {}]);
  if (tid) steps.push(['tree', 'tree', {id: tid}]);
  steps.push(['map', 'map-far', {}, 12], ['map', 'map-close', {}, 19.3], ['dash', 'dash-edit', {}, 0, '[data-edit]'], ['people', 'people-add', {}, 0, '[data-add]']);
  for (const [id, name, params, zoom, click] of steps) {
    await p.evaluate((id, params) => { try { App.go(id, params); } catch (e) {} }, id, params); await new Promise(r => setTimeout(r, 900));
    if (click) { await p.evaluate(c => { const b = document.querySelector(c); if (b) b.click(); }, click); await new Promise(r => setTimeout(r, 900)); }
    if (name === 'people-add') await p.evaluate(() => { const r = document.querySelector('dialog[open] [name=role]'); if (r) { r.value = 'management'; r.dispatchEvent(new Event('change', {bubbles: true})); } const f = document.querySelector('dialog[open] [data-sites]'); if (f) f.scrollIntoView({block: 'center'}); });
    if (zoom) { await p.evaluate(z => { const c = window.DPMap && DPMap.last; if (c) c.setZoom(z, {animate: false}); }, zoom); await new Promise(r => setTimeout(r, 2500)); }
    const bad = await p.evaluate(() => {
      const out = [];
      document.querySelectorAll('#root h1,#root h2,#root h3,#root p,#root button,#root label>span,#root th,#root td,#root .pill,#root .chip,#root small,#root b').forEach(e => {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) return;
        if (e.children.length > 1) return;
        let sc = e.parentElement; while (sc && sc !== document.body && !/(auto|scroll)/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement;
        const inScroller = sc && sc !== document.body;
        const txt = (e.innerText || '').trim(); if (txt.length < 3) return;
        const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3;
        const lines = Math.round(r.height / lh);
        if (lines >= 3 && txt.length / lines <= 3) out.push(`${e.tagName} "${txt.replace(/\s+/g, ' ').slice(0, 24)}" ${lines} lines in ${Math.round(r.width)}px`);
        if (r.right > innerWidth + 2 && !inScroller) out.push(`${e.tagName} "${txt.replace(/\s+/g, ' ').slice(0, 24)}" sticks out ${Math.round(r.right - innerWidth)}px`);
      });
      if (document.documentElement.scrollWidth > innerWidth + 2) out.push('page scrolls sideways ' + (document.documentElement.scrollWidth - innerWidth) + 'px');
      return [...new Set(out)].slice(0, 12);
    });
    if (bad.length) report.push(`${app}${w} #${name}: ` + bad.join(' | '));
    if (w === 390 || name.startsWith('tree') || name === 'dash-edit' || name === 'people-add') await p.screenshot({path: `${OUT}/${app}-${w}-${name}.png`});
  }
  await p.close();
}
await b.close().catch(() => {});
fs.writeFileSync(`${OUT}/report.txt`, report.join('\n') + '\n');
console.log(report.join('\n') || 'no squeezed text found');
