// Every page on every kind of screen (demo data, no Firebase). SIZE picks one screen (the workflow runs them side by side).
// Looks for: anything drawn over the header or bottom bar after scrolling, the page scrolling sideways, something sticking
// out of the screen, text squeezed one letter per line or cut off, and dialogs that do not fit the screen.
// Writes shots-out/<size>/report.txt (problems only), all.txt, and a picture of every page with a problem.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080';
const SIZES = {
  'phone-small': [360, 740, true], 'iphone': [390, 844, true], 'iphone-max': [430, 932, true], 'android': [412, 915, true],
  'fold-closed': [344, 882, true], 'fold-open': [673, 841, true], 'ipad': [820, 1180, true], 'ipad-land': [1180, 820, true],
  'laptop': [1366, 768, false], 'desktop': [1920, 1080, false], 'phone-land': [844, 390, true],
};
// every language: the first one gets the full check (also scrolling under the header), the others the text checks
const LANGS = {management: ['en', 'zh-Hans', 'ms', 'zh-Hant'], workers: ['en', 'zh-Hans', 'ms', 'my', 'km', 'th', 'vi', 'id', 'bn', 'ne', 'zh-Hant']};
const onlyLang = process.env.LANG_ONLY ? process.env.LANG_ONLY.split(',') : null;
const only = process.env.SIZE ? process.env.SIZE.split(',') : Object.keys(SIZES);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
for (const size of only) {
  const [w, h, touch] = SIZES[size];
  const OUT = `shots-out/${size}`; fs.mkdirSync(OUT, {recursive: true});
  const report = [], all = [];
  for (const app of ['management', 'workers']) {
    const p = await b.newPage();
    await p.setViewport({width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
    await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
    try { await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); } catch (e) { report.push(`${app} login form missing`); await p.close(); continue; }
    await sleep(900);
    const loginBad = await p.evaluate(() => { const o = []; if (document.documentElement.scrollWidth > innerWidth + 2) o.push('login page scrolls sideways'); const c = document.querySelector('.login .wcard'); if (c) { const r = c.getBoundingClientRect(); if (r.left < -1 || r.right > innerWidth + 1) o.push('login card cut off'); } return o; });
    if (loginBad.length) { report.push(`${app} login: ` + loginBad.join(' | ')); await p.screenshot({path: `${OUT}/${app}-login.png`}); }
    await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1500);
    const ids = await p.evaluate(() => Object.keys(App.pages).filter(id => !App.pages[id].hidden && !['templates', 'words'].includes(id)));
    const tid = await p.evaluate(async () => { const l = await DPStore.list('trees'); const x = l.find(t => typeof t.lat === 'number'); return x && x.id; });
    const task = await p.evaluate(async () => { const l = await DPStore.list('tasks'); return l[0] && l[0].id; });
    const steps = ids.map(id => [id, {}]);
    if (tid) steps.push(['tree', {id: tid}]);
    if (task) steps.push(['task', {id: task}]);
    for (const tab of ['types', 'words', 'measure', 'units']) if (ids.includes('settings')) steps.push(['settings', {tab}]);
    const langs = LANGS[app].filter(l => !onlyLang || onlyLang.includes(l));
    for (const [li, lang] of langs.entries()) {
    await p.evaluate(l => DP.setLang(l), lang); await sleep(1500);
    for (const [id, params] of steps) {
      const name = id + (params.tab ? '-' + params.tab : '') + '-' + lang;
      errs.length = 0;
      await p.evaluate((id, params) => { try { App.go(id, params); } catch (e) {} window.scrollTo(0, 0); }, id, params); await sleep(1300);
      const check = () => p.evaluate(() => {
        const out = [], W = innerWidth, H = innerHeight;
        const vis = e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05; };
        // sideways
        if (document.documentElement.scrollWidth > W + 2) out.push('page scrolls sideways ' + (document.documentElement.scrollWidth - W) + 'px');
        // text: squeezed, sticking out, cut off
        document.querySelectorAll('#root h1,#root h2,#root h3,#root p,#root button,#root label>span,#root th,#root td,#root .pill,#root .chip,#root small,#root b,#root .l-main>*').forEach(e => {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height || !vis(e)) return;
          if (e.closest('.leaflet-container')) return;
          let sc = e.parentElement; while (sc && sc !== document.body && !/(auto|scroll)/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement;
          const inScroller = sc && sc !== document.body;
          const txt = (e.innerText || '').trim(); if (txt.length < 2) return;
          const short = txt.replace(/\s+/g, ' ').slice(0, 24);
          if (e.children.length <= 1) {
            // count the lines the text really takes (cell padding and row height don't count)
            // only the element's own text, and tops closer than half a letter count as the same line (a badge beside the text is not a new line)
            const fs = parseFloat(getComputedStyle(e).fontSize) || 14, tops = [];
            for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); for (const x of rg.getClientRects()) if (x.width > 0) tops.push(x.top); }
            tops.sort((a, b) => a - b);
            const lines = tops.reduce((n, y, i) => n + (i === 0 || y - tops[i - 1] > fs * 0.6 ? 1 : 0), 0);
            // squeezed: a few letters per line, or 3+ lines in a column narrower than about 6 letters
            if (lines >= 3 && (txt.length / lines <= 3 || r.width < fs * 6)) out.push(`squeezed "${short}" ${lines} lines in ${Math.round(r.width)}px`);
          }
          if (!inScroller && (r.right > W + 2 || r.left < -2)) out.push(`sticks out "${short}" ${Math.round(Math.max(r.right - W, -r.left))}px`);
          const s = getComputedStyle(e);
          // a title or name cut short with … (lists may shorten long text on purpose, titles may not)
          if (/^H[123]$/.test(e.tagName) && s.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 2) out.push(`title cut with … "${short}"`);
          if (e.children.length === 0 && s.overflow === 'hidden' && s.textOverflow !== 'ellipsis' && s.webkitLineClamp === 'none' && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 3)) out.push(`cut off "${short}"`);
        });
        // buttons and fields that stick out
        document.querySelectorAll('#root input,#root select,#root textarea,#root .card').forEach(e => {
          const r = e.getBoundingClientRect(); if (!r.width || !vis(e)) return;
          let sc = e.parentElement; while (sc && sc !== document.body && !/(auto|scroll)/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement;
          if (sc && sc !== document.body) return;
          if (r.right > W + 2 || r.left < -2) out.push(`${e.tagName.toLowerCase()}${e.className ? '.' + String(e.className).split(' ')[0] : ''} sticks out ${Math.round(Math.max(r.right - W, -r.left))}px`);
        });
        return [...new Set(out)];
      });
      // the header and bottom bar must stay on top while the page scrolls
      const over = async () => p.evaluate(() => {
        const out = [];
        for (const sel of ['.top', '.dock']) {
          const bar = document.querySelector(sel); if (!bar || getComputedStyle(bar).display === 'none') continue;
          const r = bar.getBoundingClientRect(); if (r.height < 10) continue;
          for (const f of [0.08, 0.3, 0.5, 0.7, 0.92]) {
            const x = r.left + r.width * f, y = r.top + r.height * (sel === '.top' ? 0.55 : 0.35), e = document.elementFromPoint(x, y);
            if (!e || bar.contains(e)) continue;
            if (e.closest('.fab,.ptr,.menu,dialog,.toast,.side,.banner,.updbar,.wghost')) continue;
            out.push(`${e.closest('.leaflet-container') ? 'map' : (e.className && String(e.className).split(' ')[0]) || e.tagName.toLowerCase()} drawn over ${sel === '.top' ? 'the header' : 'the bottom bar'}`);
          }
        }
        return [...new Set(out)];
      });
      let bad = await check();
      const scrollTo = y => p.evaluate(y => { const c = document.querySelector('.content.full'); if (c) return; window.scrollTo(0, y); for (const s of document.querySelectorAll('.main,.content')) s.scrollTop = y; }, y);
      const maxY = await p.evaluate(() => Math.max(document.scrollingElement.scrollHeight, ...[...document.querySelectorAll('.main,.content')].map(e => e.scrollHeight)) - innerHeight);
      if (li === 0) for (const y of [120, 260, 420, 640, 900].filter(y => y < maxY + 60)) { await scrollTo(y); await sleep(120); bad = bad.concat(await over()); }
      if (maxY > 1000) { await scrollTo(maxY); await sleep(150); bad = bad.concat(li === 0 ? await over() : [], await check()); }
      if (errs.length) bad.push('page error: ' + errs[0]);
      bad = [...new Set(bad)];
      all.push(`${app} #${name}: ${bad.length ? bad.join(' | ') : 'ok'}`);
      if (bad.length) { report.push(`${app} #${name}: ` + bad.slice(0, 10).join(' | ')); await scrollTo(0); await sleep(100); await p.screenshot({path: `${OUT}/${app}-${name}.png`}); }
    }
    }
    // dialogs: the new-task form, a person, the language menu (in English, usually the longest)
    await p.evaluate(() => DP.setLang('en')); await sleep(1000);
    const sheets = app === 'management' ? [['newtask', '[data-ty]'], ['people', '[data-add]'], ['settings-words', '[data-wx]']] : [['report', null]];
    for (const [pg, btn] of sheets) {
      const [id, tab] = pg.split('-');
      await p.evaluate((id, tab) => { try { App.go(id, tab ? {tab} : {}); } catch (e) {} }, id, tab); await sleep(1500);
      if (btn) { await p.evaluate(s => { const e = document.querySelector(s); if (e) e.click(); }, btn); await sleep(1000); }
      const d = await p.evaluate(() => {
        const dl = document.querySelector('dialog[open]'); if (!dl) return null;
        const r = dl.getBoundingClientRect(), o = [];
        if (r.top < -1 || r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) o.push(`dialog does not fit the screen (${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)})`);
        const f = dl.querySelector('.sh-f'); if (f) { const fr = f.getBoundingClientRect(); if (fr.bottom > innerHeight + 1) o.push('dialog buttons below the screen'); }
        dl.querySelectorAll('input,select,button,textarea').forEach(e => { const er = e.getBoundingClientRect(); if (er.width && (er.right > r.right + 1 || er.left < r.left - 1)) o.push(`field sticks out of the dialog`); });
        return [...new Set(o)];
      });
      if (d && d.length) { report.push(`${app} dialog ${pg}: ` + d.join(' | ')); await p.screenshot({path: `${OUT}/${app}-dialog-${pg}.png`}); }
      all.push(`${app} dialog ${pg}: ${d == null ? 'not opened' : d.length ? d.join(' | ') : 'ok'}`);
      await p.evaluate(() => { const dl = document.querySelector('dialog[open]'); if (dl) dl.close(); });
    }
    await p.close();
  }
  fs.writeFileSync(`${OUT}/report.txt`, report.join('\n') + (report.length ? '\n' : ''));
  fs.writeFileSync(`${OUT}/all.txt`, all.join('\n') + '\n');
  console.log(`== ${size} (${w}x${h})\n` + (report.join('\n') || 'no problems'));
}
await b.close().catch(() => {});
