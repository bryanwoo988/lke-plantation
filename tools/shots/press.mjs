// Press every button (demo data, no Firebase). SIZE picks the screen, APP the app.
// On every page: buttons and fields covered by something else, tap targets too small on phones,
// then each different button is pressed once: page errors, dialogs that don't fit, buttons covered inside dialogs,
// and one level of buttons inside each dialog (never a red/danger button, so nothing is deleted or signed out).
// Writes shots-out/report.txt (problems), all.txt (every press), and pictures of pages and dialogs (SHOTS=1).
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
const SIZES = {iphone: [390, 844, true], small: [360, 740, true], android: [412, 915, true], ipad: [820, 1180, true], desktop: [1440, 900, false]};
const size = process.env.SIZE || 'iphone', app = process.env.APP || 'management', LANG = process.env.LANG_UI || 'zh-Hans';
const SHOTS = process.env.SHOTS === '1';
const [W, H, touch] = SIZES[size];
fs.mkdirSync(`${OUT}/pages`, {recursive: true}); fs.mkdirSync(`${OUT}/dlg`, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const report = [], all = [];
const flush = () => { try { fs.writeFileSync(`${OUT}/report.txt`, report.join('\n') + '\n'); fs.writeFileSync(`${OUT}/all.txt`, all.join('\n') + '\n'); } catch (e) {} };
const note = s => { report.push(s); console.log(s); flush(); };
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const p = await b.newPage();
await p.setViewport({width: W, height: H, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|net::|Failed to load resource|tile/i.test(m.text())) errs.push('console: ' + m.text()); });
p.on('dialog', d => d.dismiss().catch(() => {}));
await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
await p.evaluate(l => { localStorage.setItem('dp.lang', l); localStorage.removeItem('dp.demo.session'); }, LANG); await p.reload({waitUntil: 'networkidle0'});
await p.waitForSelector('.lform input[name=p]', {timeout: 30000}); await sleep(800);
await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
const ready = () => p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 60000});
await ready(); await sleep(2500);
const ids = await p.evaluate(() => Object.keys(App.pages).filter(id => !App.pages[id].hidden));
const tid = await p.evaluate(async () => { const l = await DPStore.list('trees'); const x = l.find(t => typeof t.lat === 'number'); return x && x.id; });
const task = await p.evaluate(async () => { const l = await DPStore.list('tasks'); const x = l.find(t => t.entries && Object.keys(t.entries).length) || l[0]; return x && x.id; });
const steps = ids.map(id => [id, {}]);
if (tid) steps.push(['tree', {id: tid}]);
if (task) steps.push(['task', {id: task}]);
if (ids.includes('settings')) for (const tab of ['types', 'words', 'measure', 'units', 'sites', 'problems', 'general', 'varieties']) steps.push(['settings', {tab}]);
const ONLY = process.env.PAGES ? process.env.PAGES.split(',') : null;
// SHARD=k/n: this job takes every n-th page starting at k (the workflow runs the shards side by side)
const [SK, SN] = (process.env.SHARD || '0/1').split('/').map(Number);

// what covers a point: a short readable name
const inPage = {
  // every visible clickable thing in a box, with a signature so rows of the same button are pressed once
  list: (rootSel) => {
    const root = rootSel ? document.querySelector(rootSel) : document.getElementById('root');
    if (!root) return [];
    const vis = e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
    const els = [...root.querySelectorAll('button,a[href],[role=button],.chip,[data-go],select,input:not([type=hidden]),textarea,label.sw,.tab')].filter(e => vis(e) && !e.disabled && !e.closest('.leaflet-container .leaflet-pane'));
    return els;
  },
  sig: e => {
    const ds = Object.keys(e.dataset || {}).sort().join(',');
    const txt = (e.innerText || e.value || e.getAttribute('aria-label') || e.title || '').trim().replace(/\d+/g, '#').slice(0, 30);
    return e.tagName + '|' + ds + '|' + txt + '|' + (e.type || '');
  },
};
const covered = (rootSel) => p.evaluate((rootSel, touch) => {
  const out = [], small = [];
  const root = rootSel ? document.querySelector(rootSel) : document.getElementById('root'); if (!root) return {out, small};
  const name = e => { if (!e) return 'nothing'; const c = e.closest('.leaflet-container') ? 'map' : ''; return c || (e.id ? '#' + e.id : '') || (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase()); };
  const label = e => (e.innerText || e.value || e.placeholder || e.getAttribute('aria-label') || e.title || e.name || e.className || e.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 26);
  const top = document.querySelector('.top'), dock = document.querySelector('.dock');
  const inDlg = !!rootSel;
  const tb = !inDlg && top && getComputedStyle(top).display !== 'none' ? top.getBoundingClientRect().bottom : 0;
  const db = !inDlg && dock && getComputedStyle(dock).display !== 'none' && dock.getBoundingClientRect().height > 10 ? dock.getBoundingClientRect().top : innerHeight;
  const vis = e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  const els = [...root.querySelectorAll('button,a[href],[role=button],.chip,select,input:not([type=hidden]):not([type=file]),textarea')].filter(e => vis(e) && !e.closest('.leaflet-container .leaflet-pane'));
  for (const e of els) {
    const r = e.getBoundingClientRect();
    if (r.top < tb + 1 || r.bottom > db - 1 || r.left < 0 || r.right > innerWidth) continue; // off screen or under the bars: the scroll covers it
    // is the element inside a scroll box that hides it?
    let hiddenByScroll = false; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll|hidden)/.test(s.overflow + s.overflowX + s.overflowY)) { const ar = a.getBoundingClientRect(); if (r.left < ar.left - 1 || r.right > ar.right + 1 || r.top < ar.top - 1 || r.bottom > ar.bottom + 1) { hiddenByScroll = true; break; } } }
    if (hiddenByScroll) continue;
    const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + Math.min(6, r.width / 3), r.top + r.height / 2], [r.right - Math.min(6, r.width / 3), r.top + r.height / 2]];
    let bad = 0, by = null;
    for (const [x, y] of pts) {
      const h = document.elementFromPoint(x, y);
      if (!h) continue;
      if (e.contains(h) || h.contains(e)) continue;
      const lab = h.closest('label'); if (lab && (lab.contains(e) || lab.htmlFor === e.id)) continue;
      if (e.closest('label') && e.closest('label').contains(h)) continue;
      if (h.closest('.toast,.ptr')) continue;
      bad++; by = h;
    }
    if (bad >= 2 || (bad === 1 && r.width < 60)) out.push(`"${label(e)}" covered by ${name(by)}`);
    if (touch && (r.width < 26 || r.height < 26) && !['checkbox', 'radio'].includes(e.type) && !e.closest('.leaflet-control-attribution')) small.push(`"${label(e)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return {out: [...new Set(out)], small: [...new Set(small)]};
}, rootSel, touch);
// look at the whole page by scrolling a screen at a time
const coveredPage = async () => {
  const out = new Set(), small = new Set();
  const maxY = await p.evaluate(() => Math.max(document.scrollingElement.scrollHeight, ...[...document.querySelectorAll('.main,.content')].map(e => e.scrollHeight)) - innerHeight);
  for (let y = 0; y <= Math.max(0, maxY) && y < 6000; y += Math.round(H * 0.6)) {
    await p.evaluate(y => { window.scrollTo(0, y); for (const s of document.querySelectorAll('.main,.content')) s.scrollTop = y; }, y); await sleep(150);
    const c = await covered(null); c.out.forEach(x => out.add(x)); c.small.forEach(x => small.add(x));
  }
  await p.evaluate(() => { window.scrollTo(0, 0); for (const s of document.querySelectorAll('.main,.content')) s.scrollTop = 0; });
  return {out: [...out], small: [...small]};
};
const dlgCheck = () => p.evaluate(() => {
  const dl = [...document.querySelectorAll('dialog[open]')].pop(); if (!dl) return null;
  const r = dl.getBoundingClientRect(), o = [];
  if (r.top < -1 || r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) o.push(`dialog does not fit (${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)})`);
  const f = dl.querySelector('.sh-f'); if (f) { const fr = f.getBoundingClientRect(); if (fr.bottom > innerHeight + 1) o.push('dialog buttons below the screen'); }
  dl.querySelectorAll('input,select,button,textarea').forEach(e => { const er = e.getBoundingClientRect(); if (er.width && (er.right > r.right + 1 || er.left < r.left - 1)) o.push(`"${(e.innerText || e.name || e.placeholder || '').trim().slice(0, 20)}" sticks out of the dialog`); });
  if (dl.scrollWidth > dl.clientWidth + 2) o.push('dialog scrolls sideways');
  const title = (dl.querySelector('h2,h3,.sh-h') || {}).innerText || '';
  return {o: [...new Set(o)], title: title.trim().slice(0, 30), id: dl.id || ''};
});
const closeAll = () => p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch (e) {} d.remove && d.classList.contains('sheet') && 0; }); document.querySelectorAll('.menu,.pop').forEach(m => m.remove()); });
const reset = async (id, params) => {
  if (!(await p.evaluate(() => !!(window.App && App.user)))) { try { await ready(); } catch (e) {} }
  await closeAll();
  await p.evaluate((id, params, L) => { if (DP.lang !== L) DP.setLang(L); try { App.go(id, params); } catch (e) {} window.scrollTo(0, 0); }, id, params, LANG);
  await sleep(700);
};
let pressed = 0;
const MAXP = +(process.env.MAXP || 45);
for (const [id, params] of steps) {
  const name = id + (params.tab ? '-' + params.tab : '');
  flush(); console.log('page ' + name);
  if (ONLY && !ONLY.includes(id)) continue;
  if (steps.findIndex(x => x[0] === id && x[1] === params) % SN !== SK) continue;
  errs.length = 0;
  await reset(id, params); await sleep(500);
  if (errs.length) note(`#${name} opening: page error ${errs[0]}`);
  const cov = await coveredPage();
  if (cov.out.length) note(`#${name} covered: ` + cov.out.slice(0, 8).join(' | '));
  if (cov.small.length) all.push(`#${name} small tap targets: ` + cov.small.slice(0, 12).join(' | '));
  if (SHOTS) await p.screenshot({path: `${OUT}/pages/${app}-${name}.png`, fullPage: true});
  // the buttons on this page, one of each kind
  const sigs = await p.evaluate(() => { const L = (window.__pl = window.__pl || {}); const vis = e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none'; };
    const els = [...document.querySelectorAll('#root button,#root a[href]:not([href^="http"]):not([href^="tel"]):not([href^="mailto"]),#root [role=button],#root .chip,#root [data-go],#root label.sw,#root .tab')].filter(e => vis(e) && !e.disabled && !e.closest('.leaflet-pane'));
    const seen = new Set(), out = [];
    els.forEach((e, i) => { const ds = Object.keys(e.dataset || {}).sort().join(','); const txt = (e.innerText || e.getAttribute('aria-label') || e.title || '').trim().replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').slice(0, 30); const s = e.tagName + '|' + ds + '|' + txt; if (seen.has(s)) return; seen.add(s); out.push({i, s, txt, danger: e.classList.contains('danger') || /logout|退出|登出/.test(txt), file: e.tagName === 'LABEL' && !!e.querySelector('input[type=file]')}); });
    return out; });
  for (const sg of sigs.slice(0, MAXP)) {
    if (sg.file) continue;
    if (/data-out|logout/i.test(sg.s) || /退出登录|登出|Log ?out|Sign ?out/i.test(sg.txt)) continue;
    errs.length = 0;
    await reset(id, params);
    const ok = await p.evaluate(s => { const vis = e => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none'; };
      const els = [...document.querySelectorAll('#root button,#root a[href]:not([href^="http"]):not([href^="tel"]):not([href^="mailto"]),#root [role=button],#root .chip,#root [data-go],#root label.sw,#root .tab')].filter(e => vis(e) && !e.disabled && !e.closest('.leaflet-pane'));
      const e = els.find(e => { const ds = Object.keys(e.dataset || {}).sort().join(','); const txt = (e.innerText || e.getAttribute('aria-label') || e.title || '').trim().replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').slice(0, 30); return e.tagName + '|' + ds + '|' + txt === s; });
      if (!e) return false; window.__h0 = location.hash; e.scrollIntoView({block: 'center'}); e.click(); return true; }, sg.s);
    if (!ok) { all.push(`#${name} [${sg.txt || sg.s}] not found after reload`); continue; }
    pressed++;
    await sleep(900);
    if (!(await p.evaluate(() => !!(window.App && App.user)))) { await ready().catch(() => {}); await sleep(1500); all.push(`#${name} [${sg.txt}] reloaded the app`); }
    const res = [];
    const hash = await p.evaluate(() => location.hash !== window.__h0 ? location.hash : '');
    if (hash) res.push('opens ' + decodeURIComponent(hash).slice(0, 40));
    const d = await dlgCheck();
    if (d) {
      res.push(`dialog "${d.title}"`);
      if (d.o.length) note(`#${name} [${sg.txt}] dialog "${d.title}": ` + d.o.join(' | '));
      const dc = await covered('dialog[open]:last-of-type');
      if (dc.out.length) note(`#${name} [${sg.txt}] dialog "${d.title}" covered: ` + dc.out.slice(0, 6).join(' | '));
      if (SHOTS) await p.screenshot({path: `${OUT}/dlg/${app}-${name}-${pressed}.png`});
      // one level deeper: each different button inside the dialog, never a danger one
      const inner = await p.evaluate(() => { const dl = [...document.querySelectorAll('dialog[open]')].pop(); const seen = new Set(), out = [];
        [...dl.querySelectorAll('button,.chip,[role=button],label.sw,.tab')].forEach(e => { const r = e.getBoundingClientRect(); if (!r.width || e.disabled) return; const txt = (e.innerText || e.getAttribute('aria-label') || e.title || '').trim().replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').slice(0, 30); const s = Object.keys(e.dataset || {}).sort().join(',') + '|' + txt; if (seen.has(s)) return; seen.add(s); out.push({s, txt, danger: e.classList.contains('danger')}); });
        return out; });
      for (const ib of inner.slice(0, +(process.env.MAXI || 8))) {
        if (ib.danger || /取消|关闭|Cancel|Close/.test(ib.txt)) continue;
        errs.length = 0;
        // reopen the dialog the same way
        await reset(id, params);
        await p.evaluate(s => { const vis = e => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none'; };
          const els = [...document.querySelectorAll('#root button,#root a[href]:not([href^="http"]):not([href^="tel"]):not([href^="mailto"]),#root [role=button],#root .chip,#root [data-go],#root label.sw,#root .tab')].filter(e => vis(e) && !e.disabled && !e.closest('.leaflet-pane'));
          const e = els.find(e => { const ds = Object.keys(e.dataset || {}).sort().join(','); const txt = (e.innerText || e.getAttribute('aria-label') || e.title || '').trim().replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').slice(0, 30); return e.tagName + '|' + ds + '|' + txt === s; });
          if (e) { e.scrollIntoView({block: 'center'}); e.click(); } }, sg.s);
        await sleep(800);
        const hit = await p.evaluate(s => { const dl = [...document.querySelectorAll('dialog[open]')].pop(); if (!dl) return false;
          const e = [...dl.querySelectorAll('button,.chip,[role=button],label.sw,.tab')].find(e => { const txt = (e.innerText || e.getAttribute('aria-label') || e.title || '').trim().replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').slice(0, 30); return Object.keys(e.dataset || {}).sort().join(',') + '|' + txt === s; });
          if (!e || e.disabled) return false; e.scrollIntoView({block: 'center'}); e.click(); return true; }, ib.s);
        if (!hit) continue;
        await sleep(900);
        if (!(await p.evaluate(() => !!(window.App && App.user)))) { await ready().catch(() => {}); await sleep(1500); }
        const d2 = await dlgCheck();
        if (d2 && d2.o.length) note(`#${name} [${sg.txt}] > [${ib.txt}] dialog "${d2.title}": ` + d2.o.join(' | '));
        if (d2 && d2.title !== d.title) { const c2 = await covered('dialog[open]:last-of-type'); if (c2.out.length) note(`#${name} [${sg.txt}] > [${ib.txt}] dialog "${d2.title}" covered: ` + c2.out.slice(0, 6).join(' | ')); if (SHOTS) await p.screenshot({path: `${OUT}/dlg/${app}-${name}-${pressed}-${ib.txt.replace(/[^\w一-鿿]/g, '').slice(0, 10) || 'x'}.png`}); }
        const toast = await p.evaluate(() => { const t = document.querySelector('.toast'); return t ? t.innerText.trim().slice(0, 60) : ''; });
        if (errs.length) note(`#${name} [${sg.txt}] > [${ib.txt}]: page error ${errs[0]}`);
        all.push(`#${name} [${sg.txt}] > [${ib.txt}]: ${d2 ? 'dialog "' + d2.title + '"' : 'closed'}${toast ? ' toast "' + toast + '"' : ''}`);
      }
    }
    const toast = await p.evaluate(() => { const t = document.querySelector('.toast'); return t ? t.innerText.trim().slice(0, 60) : ''; });
    if (toast) res.push(`toast "${toast}"`);
    if (errs.length) note(`#${name} [${sg.txt}]: page error ${errs[0]}`);
    all.push(`#${name} [${sg.txt || sg.s}]: ${res.join(' · ') || 'no visible change'}`);
  }
}
await closeAll();
fs.writeFileSync(`${OUT}/report.txt`, `${app} ${size} ${LANG}: ${pressed} buttons pressed\n` + report.join('\n') + '\n');
fs.writeFileSync(`${OUT}/all.txt`, all.join('\n') + '\n');
console.log(`done: ${pressed} pressed, ${report.length} problems`);
await b.close().catch(() => {});
