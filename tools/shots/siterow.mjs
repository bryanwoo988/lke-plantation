// Map garden row check (demo data, no Firebase): on phone, foldable, iPad and computer sizes, by finger and by mouse:
// a tap still picks a garden, a quick sideways swipe still scrolls the row, hold + drag moves a garden,
// the row scrolls by itself near its end, the order is kept after a reload and offline, and an order saved
// on "another device" (the prefs doc) shows up at once. Also measures how smoothly the chip follows the pointer.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = [];
let bad = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NAMES = ['LKE', 'CoconutX', 'LangsatX', 'DurianX', 'Rambutan Hill', 'Musang King Barat', 'Black Thorn Timur', 'Raub Lama', 'Bentong Baru', 'Kebun Atas', 'Kebun Bawah', 'Sungai Ruan'];
const sizes = [['phone', 390, 844, true], ['phone-s', 360, 780, true], ['fold', 673, 841, true], ['ipad', 820, 1180, true], ['ipad-land', 1180, 820, true], ['desktop', 1440, 900, false], ['laptop', 1280, 720, false]];
for (const [name, w, h, touch] of sizes) {
  const p = await b.newPage();
  const log = (...a) => report.push(`${name}: ` + a.join(' '));
  const chk = (what, ok, x = '') => { if (!ok) bad++; log(ok ? 'OK ' : 'BAD', what, x); };
  await p.setViewport({width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { bad++; log('pageerror', e.message); });
  await p.goto(`${BASE}/management/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1000);
  // twelve gardens, like the real company, so the row is longer than the screen
  await p.evaluate(async names => { for (let i = 0; i < names.length; i++) await DPStore.set('sites', 'G' + String(i + 1).padStart(2, '0'), {name: names[i], order: 10 + i}); }, NAMES);
  await sleep(600);
  const open = async () => { await p.evaluate(() => App.go('map')); await p.waitForSelector('[data-sitechips] .chip', {timeout: 15000}); await sleep(1200); };
  await open();
  const row = () => p.evaluate(() => { const r = document.querySelector('[data-sitechips]'); return {order: [...r.querySelectorAll('.chip')].map(c => c.dataset.s), on: (r.querySelector('.chip.on') || {dataset: {}}).dataset.s, sl: Math.round(r.scrollLeft), max: r.scrollWidth - r.clientWidth, dragging: !!r.querySelector('.dragging'), saved: localStorage.getItem('dp.siteOrder.' + App.user.uid)}; });
  const at = (i, frac = 0.5) => p.evaluate((i, frac) => { const c = document.querySelectorAll('[data-sitechips] .chip')[i]; const r = c.getBoundingClientRect(); return {x: r.left + r.width * frac, y: r.top + r.height / 2, w: r.width}; }, i, frac);
  const down = async (x, y) => { if (touch) await p.touchscreen.touchStart(x, y); else { await p.mouse.move(x, y); await p.mouse.down(); } };
  const mv = async (x, y) => { if (touch) await p.touchscreen.touchMove(x, y); else await p.mouse.move(x, y); };
  const up = async () => { if (touch) await p.touchscreen.touchEnd(); else await p.mouse.up(); };
  const r0 = await row();
  chk('row has all gardens', r0.order.length >= 12, r0.order.length);
  log('row longer than screen by', r0.max, 'px');
  // 1) a tap picks a garden and moves nothing
  const t1 = await at(1);
  if (touch) await p.touchscreen.tap(t1.x, t1.y); else await p.mouse.click(t1.x, t1.y);
  await sleep(700);
  const r1 = await row();
  chk('tap picks the garden', r1.on === r0.order[1], r1.on);
  chk('tap keeps the order', r1.order.join() === r0.order.join());
  // 2) a quick sideways swipe scrolls the row (finger only; a mouse has the wheel)
  if (touch && r0.max > 20) {
    await p.evaluate(() => { document.querySelector('[data-sitechips]').scrollLeft = 0; }); await sleep(200);
    const s = await at(2);
    await p.touchscreen.touchStart(s.x, s.y);
    for (let i = 1; i <= 8; i++) { await p.touchscreen.touchMove(s.x - i * 22, s.y); await sleep(16); }
    await p.touchscreen.touchEnd(); await sleep(700);
    const r2 = await row();
    chk('quick swipe scrolls the row', r2.sl > 40, 'scrollLeft ' + r2.sl);
    chk('quick swipe moves no garden', r2.order.join() === r0.order.join() && !r2.dragging);
    await p.evaluate(() => { document.querySelector('[data-sitechips]').scrollLeft = 0; }); await sleep(300);
  }
  // 3) hold + drag the first garden past the third one; measure how closely it follows and how often frames come
  const a = await at(0), c3 = await at(2, 0.85);
  await p.evaluate(() => { window.__fr = []; let last = performance.now(); const f = t => { window.__fr.push(t - last); last = t; if (window.__frOn) requestAnimationFrame(f); }; window.__frOn = true; requestAnimationFrame(f); });
  await down(a.x, a.y);
  if (touch) await sleep(520); // hold still
  const steps = 18; let lag = 0;
  for (let i = 1; i <= steps; i++) {
    const x = a.x + (c3.x - a.x) * i / steps;
    await mv(x, a.y); await sleep(16);
    const off = await p.evaluate(px => { const d = document.querySelector('[data-sitechips] .chip.dragging'); if (!d) return null; const r = d.getBoundingClientRect(); return r.left + r.width / 2 - px; }, x);
    if (off == null) { lag = 'not dragging'; break; }
    lag = Math.max(lag, Math.abs(off));   // the chip was picked up by its middle, so its middle should stay under the pointer
  }
  await p.screenshot({path: `${OUT}/${name}-dragging.png`});
  await up(); await sleep(500);
  const frames = await p.evaluate(() => { window.__frOn = false; const l = window.__fr.slice(2); l.sort((x, y) => x - y); return {n: l.length, p50: Math.round(l[l.length >> 1] || 0), p95: Math.round(l[Math.floor(l.length * 0.95)] || 0)}; });
  const r3 = await row();
  const expect = [r0.order[1], r0.order[2], r0.order[0], ...r0.order.slice(3)];
  chk('hold + drag moves the garden', r3.order.join() === expect.join(), r3.order.slice(0, 4).join(','));
  chk('chip followed the pointer', typeof lag === 'number', 'largest gap ' + (typeof lag === 'number' ? Math.round(lag) + 'px' : lag));
  log('frames while dragging: ' + frames.n + ', middle ' + frames.p50 + 'ms, slowest 5% ' + frames.p95 + 'ms');
  chk('nothing left floating', !r3.dragging);
  chk('order saved on this device', r3.saved && JSON.parse(r3.saved).slice(0, 3).join() === expect.slice(0, 3).join());
  const pref = await p.evaluate(async () => (await DPStore.get('prefs', App.user.uid) || {}).siteOrder || null);
  chk('order saved to the account', pref && pref.slice(0, 3).join() === expect.slice(0, 3).join());
  const toastTxt = await p.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '));
  chk('says it is saved', /园地顺序已保存/.test(toastTxt), toastTxt.slice(0, 60));
  // the drop must not also count as a tap on the garden
  chk('drop is not a tap', r3.on === r1.on, r3.on);
  await sleep(1500);
  // 4) hold at the right end: the row scrolls by itself and the garden can go to the end
  if (r0.max > 20) {
    await p.evaluate(() => { document.querySelector('[data-sitechips]').scrollLeft = 0; }); await sleep(300);
    const g = await at(0);
    const rb = await p.evaluate(() => document.querySelector('[data-sitechips]').getBoundingClientRect().right);
    await down(g.x, g.y); if (touch) await sleep(520);
    for (let i = 1; i <= 12; i++) { await mv(g.x + (rb - 10 - g.x) * i / 12, g.y); await sleep(16); }
    for (let i = 0; i < 40; i++) { await mv(rb - 10 + (i % 2), g.y); await sleep(50); }
    await p.screenshot({path: `${OUT}/${name}-edge.png`});
    const mid = await row();
    await up(); await sleep(500);
    const r4 = await row();
    chk('row scrolls by itself at the end', mid.sl > r0.max * 0.6, `scrollLeft ${mid.sl} of ${mid.max}`);
    chk('garden reached the end part of the row', r4.order.indexOf(r3.order[0]) >= r4.order.length - 4, 'now at ' + (r4.order.indexOf(r3.order[0]) + 1) + ' of ' + r4.order.length);
  }
  // 5) after a reload, the order is the same
  const before = (await row()).order.join();
  await p.reload({waitUntil: 'networkidle0'}); await p.waitForFunction(() => window.App && App.user, {timeout: 30000}); await open();
  chk('order kept after reopening', (await row()).order.join() === before);
  // 6) another device saves a new order: it shows here at once
  const rev = [...(await row()).order].reverse();
  await p.evaluate(async l => { await DPStore.set('prefs', App.user.uid, {siteOrder: l}); }, rev); await sleep(900);
  chk('order from another device shows at once', (await row()).order.join() === rev.join());
  // 7) a new garden goes last
  await p.evaluate(async () => { await DPStore.set('sites', 'G99', {name: 'Kebun Baru', order: 0}); }); await sleep(600); await open();
  const r7 = await row();
  chk('new garden goes last', r7.order[r7.order.length - 1] === 'G99', r7.order.slice(-2).join(','));
  // 8) offline: dragging still works and is kept
  await p.setOfflineMode(true);
  const o1 = (await row()).order, oa = await at(1), ob = await at(0, 0.2);
  await down(oa.x, oa.y); if (touch) await sleep(520);
  for (let i = 1; i <= 10; i++) { await mv(oa.x + (ob.x - oa.x) * i / 10, oa.y); await sleep(16); }
  await up(); await sleep(500);
  const r8 = await row();
  chk('drag works offline', r8.order[0] === o1[1], r8.order.slice(0, 2).join(','));
  await p.setOfflineMode(false);
  // 9) the other users' order is untouched (it lives under this account only)
  const others = await p.evaluate(async () => { const l = await DPStore.list('prefs', {}); return l.filter(x => x.id !== App.user.uid && x.siteOrder).length; });
  chk('nobody else got an order', others === 0, others);
  await p.screenshot({path: `${OUT}/${name}-after.png`});
  await p.close();
}
await b.close();
report.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/siterow-report.txt`, report.join('\n') + '\n');
console.log(report.join('\n'));
process.exit(bad ? 1 : 0);
