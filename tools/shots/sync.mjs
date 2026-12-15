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
    // changing the language keeps the page, the place on it and the chosen tab
    {
      const pg = app === 'workers' ? 'more' : 'tasks';
      await p.evaluate(pg => App.go(pg, pg === 'tasks' ? {range: 'quarter'} : {}), pg); await sleep(1500);
      const tab = await p.evaluate(() => { const c = [...document.querySelectorAll('[data-tabs] [data-tab]')].find(b => b.dataset.tab !== 'all' && !b.classList.contains('on')); if (c) c.click(); return c ? c.dataset.tab : ''; }); await sleep(600);
      await p.evaluate(() => { const st = document.createElement('style'); st.id = 'padtest'; st.textContent = '#content{padding-bottom:1600px!important}'; document.head.appendChild(st); scrollTo(0, 500); }); await sleep(400);
      const y0 = await p.evaluate(() => scrollY), h0 = await p.evaluate(() => location.hash);
      await p.evaluate(() => DP.setLang('en')); await sleep(1600);
      const r = await p.evaluate(() => ({y: scrollY, h: location.hash, tab: (document.querySelector('[data-tabs] .on') || {dataset: {}}).dataset.tab || '', en: /[A-Za-z]{3}/.test(document.querySelector('.dock').innerText)}));
      check(r.en && r.h === h0 && Math.abs(r.y - y0) < 40 && (!tab || r.tab === tab), `language change on ${pg}: page ${r.h} (was ${h0}), place ${r.y} (was ${y0}), tab "${r.tab}" (was "${tab}")`);
      await p.evaluate(() => { DP.setLang('zh-Hans'); document.getElementById('padtest').remove(); }); await sleep(1200);
    }
    // map page: the background-map list is on top of the garden chips and nothing covers any of its rows, in every language
    for (const lang of (app === 'workers' ? ['zh-Hant', 'en', 'ms', 'my', 'km', 'th', 'vi', 'id', 'bn', 'ne', 'zh-Hans'] : ['zh-Hant', 'en', 'ms', 'zh-Hans'])) {
      await p.evaluate(l => DP.setLang(l), lang); await sleep(1200);
      await p.evaluate(() => App.go('map')); await sleep(1800);
      if (!await p.$('[data-laybtn]')) { check(false, `${lang}: map page has the background-map button`); continue; }
      await p.click('[data-laybtn]'); await sleep(500);
      const r = await p.evaluate(() => [...document.querySelectorAll('.maplay .lay button')].map(b => {
        const q = b.getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width * 0.25, q.top + q.height / 2);
        const d = hit ? (hit.tagName + '.' + String(hit.className && hit.className.baseVal != null ? hit.className.baseVal : hit.className).slice(0, 40)) : 'nothing';
        return {t: b.textContent + (b.contains(hit) ? '' : ' under ' + d), onTop: !!(hit && b.contains(hit)), whole: b.scrollWidth <= b.clientWidth + 1};
      }));
      check(r.length && r.every(x => x.onTop && x.whole), `${lang}: map list rows on top and whole: ${r.map(x => x.t + (x.onTop ? '' : ' COVERED') + (x.whole ? '' : ' CUT')).join(', ')}`);
      if (lang === 'zh-Hant') await p.screenshot({path: `${OUT}/${app}-maplist.png`});
      await p.mouse.click(200, 700); await sleep(400);
      const closed = await p.evaluate(() => document.querySelector('.maplay .lay').hidden && !document.querySelector('.mapwrap.layopen'));
      check(closed, `${lang}: tapping the map closes the list and the chips come back`);
    }
    await p.evaluate(() => DP.setLang('zh-Hans')); await sleep(1200);
    if (app === 'management') {
      // settings: the add button is right under the title, green and full width; in every template card Save is a full-width green bar set apart from "add field"
      for (const lang of ['zh-Hans', 'zh-Hant', 'en', 'ms']) {
        await p.evaluate(l => DP.setLang(l), lang); await sleep(1200);
        await p.evaluate(() => App.go('settings', {tab: 'types'})); await sleep(1500);
        const r = await p.evaluate(() => {
          const h = document.querySelector('[data-body] .sec-h'), add = document.querySelector('[data-addtype]'), card = document.querySelector('.tcard');
          const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
          const R = e => e.getBoundingClientRect();
          const cards = [...document.querySelectorAll('.tcard')].map(c => { const s = c.querySelector('[data-savety]'), f = c.querySelector('[data-cfadd]'), bar = s.closest('.savebar'); return {name: c.querySelector('h3').innerText.trim(), gap: Math.round(R(s).top - R(f).bottom), w: Math.round(R(s).width / (R(c).width - 2 * parseFloat(getComputedStyle(c).paddingLeft)) * 100), line: !!bar && parseFloat(getComputedStyle(bar).borderTopWidth) > 0}; });
          return {underTitle: Math.round(R(add).top - R(h).bottom), aboveCards: R(add).bottom < R(card).top, green: add.classList.contains('primary') && acc.length > 0, full: Math.round(R(add).width) >= Math.round(R(document.querySelector('[data-body]')).width) - 2, text: add.innerText.trim(), cards};
        });
        check(r.underTitle >= 0 && r.underTitle < 40 && r.aboveCards && r.green && r.full, `${lang}: "${r.text}" is ${r.underTitle}px under the title, above the templates, green, full width`);
        check(r.cards.length && r.cards.every(c => c.gap >= 24 && c.w >= 95 && c.line), `${lang}: Save in ${r.cards.length} template cards is full width with a line above it: ` + r.cards.map(c => `${c.name} gap ${c.gap}px width ${c.w}%${c.line ? '' : ' NO LINE'}`).join(', '));
        if (lang === 'zh-Hans') { await p.screenshot({path: `${OUT}/${app}-templates-top.png`}); const c = await p.$('.tcard'); await c.screenshot({path: `${OUT}/${app}-template-card.png`}); }
        for (const tab of ['sites', 'varieties', 'problems', 'measure', 'units']) {
          await p.evaluate(tab => App.go('settings', {tab}), tab); await sleep(900);
          const first = await p.evaluate(() => { const h = document.querySelector('[data-body] .sec-h'), n = h && h.nextElementSibling; const lists = [...document.querySelectorAll('[data-body] form[data-addf]')]; return lists.length ? lists.every(f => f.matches('.addtop') && !f.previousElementSibling) && (!!n && (n.matches('.addtop') || !!n.querySelector('.addtop'))) : !!n && (n.matches('.addtop') || !!n.querySelector(':scope > .addtop')); });
          check(first, `${lang}: ${tab} has its add at the top, right under the title`);
        }
      }
      await p.evaluate(() => DP.setLang('zh-Hans')); await sleep(1200);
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
