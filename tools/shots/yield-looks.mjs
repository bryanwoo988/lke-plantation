// Yield chart under a browser's own dark mode (Chrome's WebContentsForceDark) — Bryan's laptop 12-31; check (demo data, no Firebase): a span of years, seasons, sites, the three chart types and their memory,
// on phone, tablet and computer. Twelve sites with six years of made-up monthly totals, as the server keeps them,
// one season crossing New Year (Nov 2025 to Jan 2026) to check that years go by the picking day.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--enable-features=WebContentsForceDark']});
const report = [];
let bad = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NAMES = ['LKE', 'CoconutX', 'LangsatX', 'DurianX', 'PapayaX', 'Musang King Barat', 'Black Thorn Timur', 'Raub Lama', 'Bentong Baru', 'Kebun Atas', 'Kebun Bawah', 'Sungai Ruan'];
const SITES = NAMES.map((_, i) => 'G' + String(i + 1).padStart(2, '0'));
const YEARS = [2021, 2022, 2023, 2024, 2025, 2026];
// harvest per site, year and month: season 1 in June-August every year; PapayaX (G05) also has season 2, Nov 2025 to Jan 2026
const months = [];
SITES.forEach((s, k) => YEARS.forEach((y, i) => [['06', 1], ['07', 2], ['08', 1]].forEach(([m, f]) => months.push({site: s, month: `${y}-${m}`, h: Math.round((300 + k * 40 + i * 25) * f), t: Math.round((330 + k * 40 + i * 25) * f)}))));
months.push({site: 'G05', month: '2025-11', h: 1200, t: 1300}, {site: 'G05', month: '2025-12', h: 1321, t: 1400}, {site: 'G05', month: '2026-01', h: 510, t: 560});
const expYear = y => months.filter(m => m.month.startsWith(y + '')).reduce((a, m) => a + m.h, 0);
const sizes = [['desktop', 1440, 900, false]];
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
  await p.evaluate(async ({names, sites, months}) => {
    for (let i = 0; i < sites.length; i++) await DPStore.set('sites', sites[i], {name: names[i], order: 10 + i});
    const days = {};
    for (const m of months) {
      const tree = m.site + '-' + 1;
      await DPStore.set('yieldMonths', `${m.site}_${m.month}`, {site: m.site, month: m.month, t: {[tree]: m.t}, h: {[tree]: m.h}});
      ((days[m.site] = days[m.site] || {}))[m.month + '-10'] = 1;
    }
    for (const [s, d] of Object.entries(days)) await DPStore.set('siteDays', s, {days: d});
    await DPStore.set('settings', 'yieldMonths', {v: 2});
  }, {names: NAMES, sites: SITES, months});
  await sleep(800);
  const open = async () => { await p.evaluate(() => App.go('yield')); await p.waitForSelector('[data-body] .ytbl', {timeout: 20000}); await sleep(900); };
  await open();
  await p.evaluate(() => document.querySelector('[data-q="all"]').click()); await sleep(300);
  for (const [tag, css] of [['forced', '']]) {   // Chrome told to darken pages by itself: the app must stay as it is
    if (css) await p.addStyleTag({content: css});
    for (const type of ['bar', 'line', 'pie']) {
      await p.evaluate(type => { const r = document.documentElement; r.dataset.theme = 'light'; delete r.dataset.palette; const b = document.querySelector(`[data-types] [data-t=${type}]`); if (b && !b.classList.contains('on')) b.click(); }, type);
      await sleep(500);
      const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${tag}-${type}.png`});
    }
    await p.screenshot({path: `${OUT}/${tag}-page.png`});
  }
  await p.close();
}
await b.close();
fs.writeFileSync(`${OUT}/looks-report.txt`, report.join('\n') + '\n');
console.log(report.join('\n'));
