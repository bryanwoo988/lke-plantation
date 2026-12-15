// Block drawing check (demo data, no Firebase), on a computer (mouse) and a phone (touch):
// - the outline stays open while corners are added (no shape after the 3rd corner)
// - a tap on a tree adds a corner there and does not open the tree's info
// - tapping the blue first corner closes the block; a + on an edge adds a corner; corners can be dragged
// - an outline that crosses itself is not saved; a good one opens the new-block name sheet
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = [], bad = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const [name, w, h, touch] of [['desktop', 1440, 900, false], ['phone', 390, 844, true]]) {
  const p = await b.newPage();
  try {
  const log = (...a) => report.push(`${name}: ` + a.join(' '));
  const check = (ok, what) => { log(ok ? 'ok' : 'FAIL', what); if (!ok) bad.push(`${name}: ${what}`); };
  await p.setViewport({width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { log('pageerror', e.message); bad.push(`${name}: page error ${e.message}`); });
  await p.goto(`${BASE}/management/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]') && window.L, {timeout: 30000}); await sleep(800);
  await p.evaluate(() => { window.__maps = []; L.Map.addInitHook(function () { window.__maps.push(this); }); });
  const tree = await p.evaluate(async () => { const l = await DPStore.list('trees', {}); const t = l.find(x => typeof x.lat === 'number'); return t && {id: t.id, site: t.site, lat: t.lat, lng: t.lng}; });
  if (!tree) { check(false, 'no demo tree with a location'); await p.close(); continue; }
  await p.evaluate(s => App.go('map', {site: s}), tree.site); await sleep(2500);
  // zoom right in on that tree so it shows as a tree icon
  await p.evaluate(t => { const m = window.__maps[window.__maps.length - 1]; m.setView([t.lat, t.lng], 19, {animate: false}); }, tree); await sleep(1500);
  // open the blocks panel (if it is closed) and press 新增区块
  const openDraw = async () => {
    if (!(await p.evaluate(() => !!document.querySelector('[data-side].open')))) { await p.click('[data-toggle]'); await sleep(600); }
    await p.waitForSelector('[data-side].open [data-draw]', {visible: true, timeout: 8000}); await p.click('[data-side].open [data-draw]'); await sleep(800);
  };
  await openDraw();
  check(await p.evaluate(() => !!document.querySelector('.drawbar') && document.querySelector('.mapbox').classList.contains('drawing')), 'drawing starts');
  const at = (dx, dy) => p.evaluate((t, dx, dy) => { const m = window.__maps[window.__maps.length - 1]; const pt = m.latLngToContainerPoint([t.lat, t.lng]); const r = m.getContainer().getBoundingClientRect(); return {x: r.left + pt.x + dx, y: r.top + pt.y + dy}; }, tree, dx, dy);
  const tap = async (x, y) => { if (touch) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await sleep(350); };
  const state = () => p.evaluate(() => {
    const pane = document.querySelector('.leaflet-dpDraw-pane');
    const paths = pane ? [...pane.querySelectorAll('path')] : [];
    const filled = paths.some(x => x.getAttribute('fill') !== 'none' && (x.getAttribute('d') || '').length > 8);
    return {corners: document.querySelectorAll('.leaflet-dpPts-pane .dpt').length, mids: document.querySelectorAll('.leaflet-dpPts-pane .dmid').length, filled, popup: !!document.querySelector('.leaflet-popup'), bar: (document.querySelector('.drawbar span') || {}).textContent || '', drawing: !!document.querySelector('.drawbar'), sheet: !!document.querySelector('dialog.sheet[open]')};
  });
  // 1) tap right on the tree: a corner, no tree info
  const tp = await at(0, 0);
  const onTree = await p.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return e ? e.className && String(e.className.baseVal ?? e.className) : ''; }, tp.x, tp.y);
  log('under the finger before the tap:', onTree);
  await tap(tp.x, tp.y);
  let s = await state();
  check(s.corners === 1 && !s.popup, `tap on a tree adds a corner, no tree info (corners ${s.corners}, popup ${s.popup})`);
  // 2) two more corners: still open
  for (const [dx, dy] of [[120, 10], [110, 130]]) { const q = await at(dx, dy); await tap(q.x, q.y); }
  s = await state();
  check(s.corners === 3 && !s.filled, `after 3 corners the outline stays open (corners ${s.corners}, filled ${s.filled})`);
  await p.screenshot({path: `${OUT}/${name}-1-open.png`});
  // 3) a 4th corner, still open
  { const q = await at(-20, 140); await tap(q.x, q.y); }
  s = await state();
  check(s.corners === 4 && !s.filled, `4th corner, still open (corners ${s.corners}, filled ${s.filled})`);
  // 4) tap the blue first corner: closes
  { const q = await at(0, 0); await tap(q.x, q.y); }
  s = await state();
  check(s.filled && s.corners === 4 && s.drawing, `tap on the first corner closes the block (filled ${s.filled}, corners ${s.corners})`);
  check(s.mids === 4, `a + on each of the 4 edges (got ${s.mids})`);
  await p.screenshot({path: `${OUT}/${name}-2-closed.png`});
  // the drawing bar's buttons are on screen and nothing covers them
  const covered = await p.evaluate(() => [...document.querySelectorAll('.drawbar button')].filter(x => { const r = x.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.right > innerWidth || r.left < 0 || !e || !x.contains(e); }).map(x => x.textContent.trim() || x.title));
  check(!covered.length, `drawing bar buttons all on screen and not covered (${covered.join(', ') || 'all fine'})`);
  const squeezed = await p.evaluate(() => { const e = document.querySelector('.drawbar span'); return e.getBoundingClientRect().width; });
  check(squeezed > 180, `drawing bar text has room (${Math.round(squeezed)}px wide)`);
  // 5) + on an edge adds a corner
  { const r = await p.evaluate(() => { const e = document.querySelector('.leaflet-dpPts-pane .dmid').getBoundingClientRect(); return {x: e.left + e.width / 2, y: e.top + e.height / 2}; }); await tap(r.x, r.y); }
  s = await state();
  check(s.corners === 5, `+ adds a corner (corners ${s.corners})`);
  // 6) undo takes it back
  await p.click('.drawbar [data-u]'); await sleep(300);
  s = await state();
  check(s.corners === 4 && s.filled, `undo takes the added corner back (corners ${s.corners})`);
  // 7) drag a corner (mouse only; touch drag uses the same Leaflet code)
  if (!touch) {
    const before = await p.evaluate(() => { const e = document.querySelectorAll('.leaflet-dpPts-pane .dpt')[2].getBoundingClientRect(); return {x: e.left + e.width / 2, y: e.top + e.height / 2}; });
    await p.mouse.move(before.x, before.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(before.x + i * 5, before.y + i * 4); await sleep(20); } await p.mouse.up(); await sleep(400);
    const after = await p.evaluate(() => { const e = document.querySelectorAll('.leaflet-dpPts-pane .dpt')[2].getBoundingClientRect(); return {x: e.left + e.width / 2, y: e.top + e.height / 2}; });
    s = await state();
    check(Math.abs(after.x - before.x - 40) < 6 && Math.abs(after.y - before.y - 32) < 6 && s.drawing && s.corners === 4, `drag a corner moves it (moved ${Math.round(after.x - before.x)},${Math.round(after.y - before.y)})`);
  }
  // 8) cancel, then draw a crossed outline (bow tie) and press Done: not saved
  await p.click('.drawbar [data-c]'); await sleep(400);
  check(!(await state()).drawing, 'cancel stops drawing');
  await openDraw();
  for (const [dx, dy] of [[-60, -60], [60, 60], [60, -60], [-60, 60]]) { const q = await at(dx, dy); await tap(q.x, q.y); }
  await p.click('.drawbar [data-d]'); await sleep(500);
  s = await state();
  check(s.drawing && !s.sheet && /交叉/.test(s.bar), `crossed outline is not saved and says why ("${s.bar}")`);
  await p.screenshot({path: `${OUT}/${name}-3-crossed.png`});
  // 9) undo back to an empty start, draw a proper square, Done: name sheet opens
  for (let i = 0; i < 6; i++) { const dis = await p.$eval('.drawbar [data-u]', e => e.disabled).catch(() => true); if (dis) break; await p.click('.drawbar [data-u]'); await sleep(200); }
  s = await state();
  check(s.corners === 0, `undo goes back to no corners (corners ${s.corners})`);
  for (const [dx, dy] of [[-60, -60], [60, -60], [60, 60], [-60, 60]]) { const q = await at(dx, dy); await tap(q.x, q.y); }
  await p.click('.drawbar [data-d]'); await sleep(700);
  s = await state();
  check(!s.drawing && s.sheet, `good outline + Done opens the new block sheet (drawing ${s.drawing}, sheet ${s.sheet})`);
  await p.screenshot({path: `${OUT}/${name}-4-done.png`});
  // 9b) type a name and press Save: the sheet closes and the block is saved (outline kept in a form the database accepts)
  const bname = 'T' + name.slice(0, 3).toUpperCase() + Date.now() % 1000;
  await p.$eval('dialog.sheet[open] [name=n]', e => { e.value = ''; }); await p.type('dialog.sheet[open] [name=n]', bname);
  // pick the yellow line and solid style in the same sheet
  await p.click('dialog.sheet[open] [data-bsw] [data-c="#ffd400"]'); await p.click('dialog.sheet[open] [data-bdash] [data-d="solid"]');
  await p.click('dialog.sheet[open] [data-ok]'); await sleep(900);
  // the demo store refuses a list inside a list just like Firestore, so a block found here passed that rule
  const sv = await p.evaluate(async n => { const b = (await DPStore.list('blocks')).find(x => x.name === n); const t = document.querySelector('.toast');
    return {found: !!b, pts: b && b.poly ? b.poly.length : 0, toast: t ? t.textContent : '', bad: !!(t && t.classList.contains('bad')),
      color: b && b.color, dash: b && b.dash,
      drawn: [...document.querySelectorAll('.leaflet-overlay-pane path')].some(x => x.getAttribute('stroke') === '#ffd400' && !x.getAttribute('stroke-dasharray')),
      casing: [...document.querySelectorAll('.leaflet-overlay-pane path')].some(x => x.getAttribute('stroke') === '#08140f'),
      inApp: App.blocks.some(x => x.name === n), sheet: !!document.querySelector('dialog.sheet[open] [name=n]')}; }, bname);
  check(sv.found && sv.pts === 4 && !sv.bad && !sv.sheet, `Save stores the new block with its 4 corners and closes the name sheet (found ${sv.found}, corners ${sv.pts}, toast "${sv.toast}")`);
  check(sv.inApp, `the new block is in the app's block list (${bname})`);
  check(sv.color === '#ffd400' && sv.dash === 'solid', `the chosen line colour and style are saved with the block (${sv.color}, ${sv.dash})`);
  check(sv.drawn && sv.casing, `the map draws the block in the chosen colour, solid, with a dark edge underneath (drawn ${sv.drawn}, edge ${sv.casing})`);
  await p.screenshot({path: `${OUT}/${name}-5-saved.png`});
  // 10) after drawing, a tap on the tree opens its info again
  await p.keyboard.press('Escape'); await sleep(300);
  await p.evaluate(() => { const x = document.querySelector('.sheet [data-x]'); if (x) x.click(); }); await sleep(500);
  { const q = await at(0, 0); await tap(q.x, q.y); await sleep(400); }
  s = await state();
  check(s.popup, `after drawing, a tap on the tree opens its info again (popup ${s.popup})`);
  const go = await p.evaluate(() => { const a = document.querySelector('.leaflet-popup a.tp-go'); return a ? a.getAttribute('href') : ''; });
  check(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-?\d+\.\d{6},-?\d+\.\d{6}$/.test(go), `tree info has a Google Maps directions button (${go})`);
  } catch (e) { report.push(`${name}: FAIL test stopped: ${e.message}`); bad.push(`${name}: test stopped: ${e.message}`); await p.screenshot({path: `${OUT}/${name}-stopped.png`}).catch(() => {}); }
  await p.close();
}
await b.close();
fs.writeFileSync(`${OUT}/all.txt`, report.join('\n') + '\n');
fs.writeFileSync(`${OUT}/report.txt`, bad.join('\n') + (bad.length ? '\n' : ''));
console.log(report.join('\n'));
if (bad.length) { console.log('PROBLEMS:\n' + bad.join('\n')); process.exitCode = 1; }
