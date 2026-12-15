// Speed of every page with farm-sized demo data (the workflow grows the demo to about 4,300 trees), on a phone
// with the processor slowed 4x (a mid-range phone) and on a laptop. For each page: time until the page stops changing,
// the longest freeze, how many things are on the page, and memory. Writes shots-out/report.txt.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lines = []; const log = s => { lines.push(s); console.log(s); };
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--enable-precise-memory-info']});
for (const [dev, w, h, touch, cpu] of [['phone', 390, 844, true, 4], ['laptop', 1440, 900, false, 1]]) {
  for (const app of ['management', 'workers']) {
    const p = await b.newPage();
    await p.setViewport({width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0', timeout: 120000});
    await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
    await p.waitForSelector('.lform input[name=p]', {timeout: 30000}); await sleep(800);
    await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 180000}); await sleep(4000);
    const cdp = await p.target().createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', {rate: cpu});
    const counts = await p.evaluate(async () => ({trees: (await DPStore.list('trees')).length, tasks: (await DPStore.list('tasks')).length, entries: (await DPStore.list('tasks')).reduce((n, t) => n + Object.keys(t.entries || {}).length, 0)}));
    log(`== ${dev} ${app} (cpu ${cpu}x): ${counts.trees} trees, ${counts.tasks} tasks, ${counts.entries} records`);
    const ids = await p.evaluate(() => Object.keys(App.pages).filter(id => !App.pages[id].hidden));
    const tid = await p.evaluate(async () => { const l = await DPStore.list('trees'); return l[Math.floor(l.length / 2)].id; });
    const steps = ids.map(id => [id, {}]); steps.push(['tree', {id: tid}]);
    const res = [];
    for (const [id, params] of steps) {
      await p.evaluate(() => App.go(App.pages.home ? 'home' : Object.keys(App.pages)[0])); await sleep(1500);
      const r = await p.evaluate(async (id, params) => {
        let longest = 0, total = 0; const po = new PerformanceObserver(l => l.getEntries().forEach(e => { longest = Math.max(longest, e.duration); total += e.duration; })); po.observe({type: 'longtask', buffered: false});
        let last = performance.now(); const mo = new MutationObserver(() => { last = performance.now(); }); mo.observe(document.getElementById('root'), {subtree: true, childList: true, characterData: true, attributes: true});
        const t0 = performance.now(); App.go(id, params);
        while (performance.now() - last < 600 && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 100));
        while (performance.now() - last < 600 && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 100));
        mo.disconnect(); po.disconnect();
        return {ms: Math.round(last - t0), longest: Math.round(longest), block: Math.round(total), nodes: document.getElementById('root').getElementsByTagName('*').length, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0};
      }, id, params);
      res.push([id, r]);
      log(`${id.padEnd(12)} ready ${String(r.ms).padStart(6)}ms  longest freeze ${String(r.longest).padStart(5)}ms  frozen total ${String(r.block).padStart(6)}ms  ${String(r.nodes).padStart(6)} elements  ${r.heap}MB`);
    }
    if (errs.length) log('page errors: ' + [...new Set(errs)].slice(0, 5).join(' | '));
    await p.close();
  }
}
fs.writeFileSync(`${OUT}/report.txt`, lines.join('\n') + '\n');
await b.close().catch(() => {});
