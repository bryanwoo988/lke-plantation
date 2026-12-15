// Upload status line, offline bar and re-tapping a bottom tab (demo data, no Firebase), both apps, phone size:
// - home (worker) / 總覽 (management) shows the upload line with "nothing to sync"; tapping it opens the upload sheet
// - with no internet every page shows the offline bar, and it goes when the internet is back
// - tapping the bottom tab of the page you are on does not rebuild it; the dashboard map never shows 0 trees,
//   also when going away and back, for every garden
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = [], bad = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const app of ['workers', 'management']) {
  const p = await b.newPage();
  const log = (...a) => report.push(`${app}: ` + a.join(' '));
  const check = (ok, what) => { log(ok ? 'ok' : 'FAIL', what); if (!ok) bad.push(`${app}: ${what}`); };
  try {
    await p.setViewport({width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true});
    p.on('pageerror', e => { log('pageerror', e.message); bad.push(`${app}: page error ${e.message}`); });
    await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
    await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
    await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
    await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1500);
    const home = app === 'workers' ? 'home' : 'dash';
    await p.evaluate(h => App.go(h), home); await sleep(1800);
    const line = await p.evaluate(() => { const e = document.querySelector('.content [data-syncline]'); return e ? {t: e.innerText.replace(/\s+/g, ' ').trim(), cls: e.className, top: Math.round(e.getBoundingClientRect().top)} : null; });
    check(line && /没有资料要同步/.test(line.t) && /\b(done|offnone)\b/.test(line.cls), `upload line shows "${line && line.t}" (${line && line.cls}), ${line && line.top}px from the top`);
    await p.screenshot({path: `${OUT}/${app}-home.png`});
    await p.click('.content [data-syncopen]'); await sleep(800);
    const sh = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.innerText.replace(/\s+/g, ' ').slice(0, 120) : ''; });
    check(/上传状态/.test(sh), `tapping it opens the upload sheet ("${sh.slice(0, 50)}")`);
    await p.screenshot({path: `${OUT}/${app}-sheet.png`});
    await p.keyboard.press('Escape'); await sleep(500);
    // how the line looks while uploading and when a photo failed (the demo has no real queue, so the numbers are set by hand)
    for (const [st, ph] of [['busy', {pending: 6, total: 10, done: 4, busy: true, error: '', items: []}], ['failed', {pending: 1, total: 10, done: 9, busy: false, error: 'unknown', items: [{id: 'x', col: 'problems', at: Date.now() - 6e4}]}], ['offline', {pending: 10, total: 10, done: 0, busy: false, error: '', items: []}]]) {
      await p.evaluate((st, ph) => { const real = App.syncState; window.__realSS = window.__realSS || real; App.syncState = () => ({...window.__realSS(), n: ph.pending, ph, state: st}); App.drawSync(); }, st, ph); await sleep(700);
      const t = await p.evaluate(() => document.querySelector('.content [data-syncline]').innerText.replace(/\s+/g, ' '));
      check(t.length > 5, `line while ${st}: "${t}"`);
      await p.screenshot({path: `${OUT}/${app}-line-${st}.png`, clip: {x: 0, y: 0, width: 390, height: 420}});
    }
    await p.evaluate(() => { App.syncState = window.__realSS; App.drawSync(); });
    // offline bar
    await p.setOfflineMode(true); await sleep(800);
    const off = await p.evaluate(() => { const e = document.querySelector('[data-offbar]'); return e && !e.hidden && e.offsetHeight ? e.innerText.replace(/\s+/g, ' ') : ''; });
    check(/离线/.test(off), `no internet: offline bar shows ("${off.slice(0, 40)}")`);
    const lineOff = await p.evaluate(() => (document.querySelector('.content [data-syncline]') || {}).className || '');
    check(/offnone|offline/.test(lineOff), `upload line knows there is no internet (${lineOff})`);
    await p.screenshot({path: `${OUT}/${app}-offline.png`});
    await p.evaluate(h => App.go(h === 'dash' ? 'tasks' : 'mine'), home); await sleep(1200);
    const off2 = await p.evaluate(() => { const e = document.querySelector('[data-offbar]'); return !!(e && !e.hidden && e.offsetHeight); });
    check(off2, 'offline bar also on another page');
    await p.screenshot({path: `${OUT}/${app}-offline-page2.png`});
    await p.setOfflineMode(false); await sleep(800);
    const gone = await p.evaluate(() => { const e = document.querySelector('[data-offbar]'); return !e || e.hidden; });
    check(gone, 'internet back: offline bar gone');
    // re-tapping each bottom tab of the page you are on: the page is not rebuilt
    const tabs = await p.evaluate(() => [...document.querySelectorAll('.dock [data-nav]')].map(x => x.dataset.nav).filter(x => App.pages[x] && !document.querySelector(`.dock .fab[data-nav="${x}"]`)));
    for (const id of tabs) {
      await p.evaluate(id => App.go(id), id); await sleep(1500);
      await p.evaluate(() => { document.querySelector('#content').firstElementChild && (document.querySelector('#content').firstElementChild.dataset.mark = '1'); });
      for (let i = 0; i < 3; i++) { await p.click(`.dock [data-nav="${id}"]`); await sleep(250); }
      const kept = await p.evaluate(() => { const f = document.querySelector('#content').firstElementChild; return !!(f && f.dataset.mark === '1'); });
      check(kept, `tab ${id}: tapping it again 3 times keeps the page (no rebuild)`);
    }
    // map page: the background-map list is on top of the garden chips and nothing covers any of its rows, in every language
    for (const lang of (app === 'workers' ? ['zh-Hant', 'en', 'ms', 'my', 'km', 'th', 'vi', 'id', 'bn', 'ne', 'zh-Hans'] : ['zh-Hant', 'en', 'ms', 'zh-Hans'])) {
      await p.evaluate(l => { localStorage.setItem('dp.lang', l); location.hash = '#/map'; }, lang); await p.reload({waitUntil: 'networkidle0'});
      await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-laybtn]'), {timeout: 30000}).catch(() => {});
      await sleep(1500);
      if (!await p.$('[data-laybtn]')) { check(false, `${lang}: map page has the background-map button`); continue; }
      await p.click('[data-laybtn]'); await sleep(500);
      const r = await p.evaluate(() => [...document.querySelectorAll('.maplay .lay button')].map(b => {
        const q = b.getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width * 0.25, q.top + q.height / 2);
        return {t: b.textContent, onTop: !!(hit && b.contains(hit) || hit === b), whole: b.scrollWidth <= b.clientWidth + 1};
      }));
      check(r.length && r.every(x => x.onTop && x.whole), `${lang}: map list rows on top and whole: ${r.map(x => x.t + (x.onTop ? '' : ' COVERED') + (x.whole ? '' : ' CUT')).join(', ')}`);
      if (lang === 'zh-Hant') await p.screenshot({path: `${OUT}/${app}-maplist.png`});
      await p.mouse.click(200, 700); await sleep(400);
      const closed = await p.evaluate(() => document.querySelector('.maplay .lay').hidden && !document.querySelector('.mapwrap.layopen'));
      check(closed, `${lang}: tapping the map closes the list and the chips come back`);
    }
    await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); location.hash = ''; }); await p.reload({waitUntil: 'networkidle0'}); await sleep(1500);
    if (app === 'management') {
      // dashboard map, every garden: never 0 trees / empty while coming back to it
      const sites = await p.evaluate(() => App.mySites());
      for (const s of sites) {
        await p.evaluate(s => { App.setSite(s); App.go('dash'); }, s); await sleep(2500);
        const n0 = await p.evaluate(s => (PC.treesNow(s) || []).filter(t => typeof t.lat === 'number').length, s);
        if (!n0) { log('skip', `garden ${s}: no trees with a place in the demo`); continue; }
        const seen = [];
        await p.evaluate(() => App.go('tasks')); await sleep(600);
        // watch the map's tree count from the first moment the dashboard is drawn again
        await p.evaluate(() => { window.__seen = []; const o = new MutationObserver(() => { const c = document.querySelector('.dashmap .mapstat .chip b'); if (c) window.__seen.push(c.textContent); }); o.observe(document.body, {subtree: true, childList: true, characterData: true}); window.__obs = o; });
        await p.evaluate(() => App.go('dash')); await sleep(1500);
        for (let i = 0; i < 4; i++) { await p.click('.dock [data-nav="dash"]'); await sleep(200); }
        seen.push(...await p.evaluate(() => { window.__obs.disconnect(); return window.__seen; }));
        const zeros = seen.filter(x => x.trim() === '0').length;
        check(seen.length && !zeros, `garden ${s}: dashboard map count while coming back and re-tapping: ${[...new Set(seen)].join(',')} (0 shown ${zeros} times)`);
      }
      await p.screenshot({path: `${OUT}/${app}-dash-after.png`});
    }
  } catch (e) { log('ERROR', e.message); bad.push(`${app}: ${e.message}`); }
  await p.close();
}
await b.close();
fs.writeFileSync(`${OUT}/report.txt`, report.join('\n') + `\n\n${bad.length ? 'PROBLEMS:\n' + bad.join('\n') : 'ALL OK'}\n`);
console.log(report.join('\n')); console.log(bad.length ? 'PROBLEMS:\n' + bad.join('\n') : 'ALL OK');
process.exit(bad.length ? 1 : 0);
