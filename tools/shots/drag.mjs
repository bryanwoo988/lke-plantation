// Dashboard drag check (demo data, no Firebase): drag cards with a finger and a mouse on several screens,
// then check that nothing is left floating, the page scrolled by itself near the edge, and the map hand button keeps the page still.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sizes = [['phone', 390, 844, true], ['phone-s', 360, 780, true], ['fold', 673, 841, true], ['ipad', 820, 1180, true], ['ipad-land', 1180, 820, true], ['desktop', 1440, 900, false]];
for (const [name, w, h, touch] of sizes) {
  const p = await b.newPage();
  const log = (...a) => report.push(`${name}: ` + a.join(' '));
  await p.setViewport({width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => log('pageerror', e.message));
  await p.goto(`${BASE}/management/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hant'); localStorage.setItem('dp.mapLock', '0'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1200);
  await p.evaluate(() => App.go('dash')); await sleep(1500);
  const state = () => p.evaluate(() => {
    const sc = [document.scrollingElement, ...document.querySelectorAll('.content,.main,#root')].filter(Boolean);
    return {order: [...document.querySelectorAll('[data-dash] [data-w]')].map(x => x.dataset.w).join(','), ghosts: document.querySelectorAll('.wghost').length,
      dragging: document.documentElement.classList.contains('wdragging'), ph: document.querySelectorAll('.wph').length, scroll: Math.round(sc.reduce((s, e) => s + e.scrollTop, 0))};
  });
  const centre = sel => p.evaluate(s => { const e = document.querySelectorAll(s)[0]; if (!e) return null; e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return {x: r.left + Math.min(r.width / 2, 80), y: r.top + r.height / 2}; }, sel);
  const down = async (x, y) => { if (touch) await p.touchscreen.touchStart(x, y); else { await p.mouse.move(x, y); await p.mouse.down(); } };
  const mv = async (x, y) => { if (touch) await p.touchscreen.touchMove(x, y); else await p.mouse.move(x, y); };
  const upp = async () => { if (touch) await p.touchscreen.touchEnd(); else await p.mouse.up(); };
  await p.click('[data-edit]'); await sleep(800);
  // 1) drag the first card by its title bar down to the bottom edge, hold there (the page should scroll by itself), let go
  const s0 = await state();
  const a = await centre('[data-dash] [data-w] [data-move]');
  if (!a) { log('no title bar'); await p.close(); continue; }
  const s0b = await state();
  await down(a.x, a.y);
  const bottom = h - (touch && w < 1000 ? 100 : 20);
  for (let i = 1; i <= 15; i++) { await mv(a.x, a.y + (bottom - a.y) * i / 15); await sleep(30); }
  const mid = await state();
  for (let i = 0; i < 20; i++) { await mv(a.x + (i % 2), bottom); await sleep(80); }
  const held = await state();
  await upp(); await sleep(700);
  const s1 = await state();
  log(`drag-down: ghost while dragging ${mid.ghosts}, page scrolled by itself ${held.scroll - s0b.scroll}px, after drop ghosts ${s1.ghosts}, still dragging ${s1.dragging}, placeholder ${s1.ph}, order changed ${s0.order !== s1.order}`);
  // 2) second drag right away (a stuck drag would block it): drag the last card's title bar up to the top
  const c = await p.evaluate(() => { const l = [...document.querySelectorAll('[data-dash] [data-w] [data-move]')]; const e = l[l.length - 1]; e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return {x: r.left + 60, y: r.top + r.height / 2}; });
  const s2a = await state();
  await down(c.x, c.y); for (let i = 1; i <= 15; i++) { await mv(c.x, c.y - (c.y - 200) * i / 15); await sleep(30); }
  const mid2 = await state(); await upp(); await sleep(700);
  const s2 = await state();
  log(`drag-up: ghost while dragging ${mid2.ghosts}, after drop ghosts ${s2.ghosts}, still dragging ${s2.dragging}, order changed ${s2a.order !== s2.order}`);
  // 3) finger on a card body: hold still, then move (touch only)
  if (touch) {
    const d = await p.evaluate(() => { const e = document.querySelectorAll('[data-dash] [data-w] .wbody')[1]; if (!e) return null; e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return {x: r.left + 40, y: r.top + 30}; });
    if (d) { const s3a = await state(); await down(d.x, d.y); await sleep(500); for (let i = 1; i <= 10; i++) { await mv(d.x, d.y + 25 * i); await sleep(30); } const mid3 = await state(); await upp(); await sleep(700); const s3 = await state();
      log(`hold-drag: ghost while dragging ${mid3.ghosts}, after drop ghosts ${s3.ghosts}, still dragging ${s3.dragging}, order changed ${s3a.order !== s3.order}`); }
  }
  // 4) up / down buttons still work
  const s4a = await state(); await p.evaluate(() => document.querySelectorAll('[data-dash] [data-down]')[0].click()); await sleep(400); const s4 = await state();
  log(`down button moves a card ${s4a.order !== s4.order}`);
  // 5) press Done in the middle of a drag, then check nothing is left
  const e5 = await centre('[data-dash] [data-w] [data-move]');
  await down(e5.x, e5.y); for (let i = 1; i <= 5; i++) { await mv(e5.x, e5.y + 20 * i); await sleep(30); }
  await p.evaluate(() => document.querySelector('[data-edit]').click()); await sleep(300);
  if (touch) await p.touchscreen.touchEnd().catch(() => {}); else await p.mouse.up();
  await sleep(600); const s5 = await state();
  log(`done during drag: ghosts ${s5.ghosts}, still dragging ${s5.dragging}, edit mode off ${await p.evaluate(() => !document.querySelector('[data-dash]').classList.contains('editing'))}`);
  await p.screenshot({path: `${OUT}/${name}-after.png`});
  // 6) map hand button on the dashboard: the page must stay where it is
  const hasMap = await p.evaluate(() => { const m = document.querySelector('[data-dash] [data-lock]'); if (!m) return false; m.scrollIntoView({block: 'center'}); return true; });
  if (hasMap) {
    await sleep(600); const m0 = await state();
    await p.evaluate(() => document.querySelector('[data-dash] [data-lock]').click()); await sleep(1200); const m1 = await state();
    await p.evaluate(() => document.querySelector('[data-dash] [data-lock]').click()); await sleep(1200); const m2 = await state();
    log(`map hand: scroll ${m0.scroll} -> ${m1.scroll} -> ${m2.scroll} (should stay)`);
    await p.screenshot({path: `${OUT}/${name}-map.png`});
  } else log('map hand: no map card');
  await p.close();
}
await b.close().catch(() => {});
fs.writeFileSync(`${OUT}/report.txt`, report.join('\n') + '\n');
console.log(report.join('\n'));
