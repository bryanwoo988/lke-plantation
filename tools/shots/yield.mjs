// Yield page check (demo data, no Firebase): a span of years, seasons, sites, the three chart types and their memory,
// on phone, tablet and computer. Twelve sites with six years of made-up monthly totals, as the server keeps them,
// one season crossing New Year (Nov 2025 to Jan 2026) to check that years go by the picking day.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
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
const sizes = [['phone', 390, 844, true], ['phone-s', 360, 780, true], ['ipad', 820, 1180, true], ['desktop', 1440, 900, false]];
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
  const t0 = Date.now(); await open(); log('page ready in', Date.now() - t0, 'ms (demo)');
  const read = () => p.evaluate(() => ({y1: +document.querySelector('[data-y1]').value, y2: +document.querySelector('[data-y2]').value,
    rows: [...document.querySelectorAll('.ytbl tbody tr')].map(tr => ({y: +tr.dataset.yr, h: +tr.children[2].textContent.replace(/[^\d]/g, '')})),
    kpi: document.querySelector('.ykpis .kpi b').textContent, axis: [...document.querySelectorAll('.ychart .yt-a')].map(x => x.textContent),
    leg: document.querySelectorAll('[data-leg] [data-hi]').length, type: (document.querySelector('[data-types] .on') || {dataset: {}}).dataset.t,
    bars: document.querySelectorAll('.ychart g.ytap').length, wide: document.documentElement.scrollWidth > innerWidth + 1}));
  let r = await read();
  chk('opens on all years', r.y1 === 2021 && r.y2 === new Date().getFullYear(), `${r.y1}-${r.y2}`);
  chk('every year listed', r.rows.length === r.y2 - r.y1 + 1, r.rows.length);
  const ok = YEARS.every(y => (r.rows.find(x => x.y === y) || {}).h === expYear(y));
  chk('each year has the right total', ok, YEARS.map(y => `${y}:${(r.rows.find(x => x.y === y) || {}).h}/${expYear(y)}`).join(' '));
  chk('January 2026 counts in 2026', (r.rows.find(x => x.y === 2026) || {}).h === expYear(2026));
  chk('axis numbers written in full', r.axis.length && r.axis.every(x => !/k/i.test(x)) && r.axis.some(x => x.includes(',')), r.axis.join(' | '));
  chk('legend has the 12 sites', r.leg === 12, r.leg);
  chk('nothing wider than the screen', !r.wide);
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-bar-chart.png`}); }
  await p.screenshot({path: `${OUT}/${name}-bar.png`, fullPage: false});
  // tap a site in the legend: the others go pale
  await p.evaluate(() => document.querySelectorAll('[data-leg] [data-hi]')[4].click()); await sleep(300);
  chk('tap a site in the legend picks it out', await p.evaluate(() => document.querySelectorAll('[data-leg] .off').length === 11));
  await p.evaluate(() => document.querySelectorAll('[data-leg] [data-hi]')[4].click()); await sleep(300);
  // tap a bar: that year's sites, blocks and trees
  await p.evaluate(() => { const g = [...document.querySelectorAll('.ychart g.ytap')].find(x => x.dataset.y === '2025'); g.dispatchEvent(new MouseEvent('click', {bubbles: true})); }); await sleep(700);
  chk('tap a year shows that year below', await p.evaluate(() => /2025/.test(document.querySelector('.ydh h3').textContent) && !!document.querySelector('.ytbl tr.sel')));
  const d25 = await p.evaluate(() => [...document.querySelectorAll('.ydrill tbody tr')].map(tr => [tr.children[0].textContent, +tr.children[2].textContent.replace(/[^\d]/g, '')]));
  const px = d25.find(x => /PapayaX/.test(x[0]));
  chk('PapayaX 2025 = season 1 + Nov + Dec', px && px[1] === months.filter(m => m.site === 'G05' && m.month.startsWith('2025')).reduce((a, m) => a + m.h, 0), px && px[1]);
  // season 2 picked: the whole season, under 2025
  await p.evaluate(() => [...document.querySelectorAll('[data-seasons] [data-n]')].find(x => x.dataset.n === '2').click());
  await p.waitForFunction(() => document.querySelector('[data-seasons] .chip.on') && document.querySelector('[data-seasons] .chip.on').dataset.n === '2' && document.querySelector('.ytbl'), {timeout: 20000}); await sleep(900);
  const s2 = await p.evaluate(() => [...document.querySelectorAll('.ytbl tbody tr')].map(tr => ({y: +tr.dataset.yr, h: +tr.children[2].textContent.replace(/[^\d]/g, ''), sp: (tr.querySelector('.ysp') || {}).textContent || ''})));
  const s25 = s2.find(x => x.y === 2025);
  chk('season 2 shows whole, under 2025', s25 && s25.h === 1200 + 1321 + 510, s25 && `${s25.h} ${s25.sp}`);
  chk('season 2 says its months', s25 && /2025 年 11 月/.test(s25.sp) && /2026 年 1 月/.test(s25.sp), s25 && s25.sp);
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-season2-chart.png`}); }
  await p.screenshot({path: `${OUT}/${name}-season2.png`});
  await p.evaluate(() => [...document.querySelectorAll('[data-seasons] [data-n]')].find(x => x.dataset.n === '').click());
  await p.waitForFunction(() => document.querySelector('[data-seasons] .chip.on').dataset.n === '' && document.querySelector('.ytbl'), {timeout: 20000}); await sleep(700);
  // line and pie
  await p.evaluate(() => document.querySelector('[data-types] [data-t=line]').click()); await sleep(500);
  chk('line chart drawn', await p.evaluate(() => document.querySelectorAll('.ychart polyline').length === 13), await p.evaluate(() => document.querySelectorAll('.ychart polyline').length));
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-line-chart.png`}); }
  await p.screenshot({path: `${OUT}/${name}-line.png`});
  await p.evaluate(() => document.querySelector('[data-types] [data-t=pie]').click()); await sleep(500);
  chk('pie chart by site', await p.evaluate(() => document.querySelectorAll('.ypie-l .ypr').length === 12));
  const pieSum = await p.evaluate(() => [...document.querySelectorAll('.ypie-l .ypr b')].reduce((a, x) => a + +x.textContent.replace(/[^\d]/g, ''), 0));
  chk('pie adds up to the total', pieSum === months.reduce((a, m) => a + m.h, 0), pieSum);
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-pie-chart.png`}); }
  await p.screenshot({path: `${OUT}/${name}-pie.png`});
  // the pick is kept (this phone and the account)
  await p.reload({waitUntil: 'networkidle0'}); await p.waitForFunction(() => window.App && App.user, {timeout: 30000}); await open();
  chk('chart type kept after reopening', (await read()).type === 'pie');
  chk('chart type saved to the account', await p.evaluate(async () => ((await DPStore.get('prefs', App.user.uid)) || {}).yieldView?.type === 'pie'));
  await p.evaluate(() => document.querySelector('[data-types] [data-t=bar]').click()); await sleep(400);
  // last 3 years, one site, tied
  await p.evaluate(() => document.querySelector('[data-q="3"]').click()); await p.waitForFunction(() => +document.querySelector('[data-y1]').value === new Date().getFullYear() - 2 && document.querySelector('.ytbl'), {timeout: 20000}); await sleep(700);
  chk('last 3 years', (await read()).rows.length === 3);
  await p.evaluate(() => [...document.querySelectorAll('[data-ysites] [data-s]')].find(x => x.textContent === 'PapayaX').click()); await sleep(700);
  chk('one site: path shows it', await p.evaluate(() => /PapayaX/.test(document.querySelector('.crumbs').textContent)));
  await p.evaluate(() => document.querySelector('[data-metric] [data-m=tied]').click()); await sleep(500);
  chk('tied shows', /绑果/.test(await p.evaluate(() => document.querySelector('.ykpis .kpi small').textContent)));
  // range from a later to an earlier year is turned round
  await p.select('[data-y1]', '2025'); await sleep(600); await p.select('[data-y2]', '2022'); await p.waitForFunction(() => +document.querySelector('[data-y1]').value === 2022 && document.querySelector('.ytbl'), {timeout: 20000}); await sleep(600);
  const rr = await read();
  chk('backwards range turned round', rr.y1 === 2022 && rr.y2 === 2025, `${rr.y1}-${rr.y2}`);
  // dark look
  await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await sleep(300);
  await p.screenshot({path: `${OUT}/${name}-dark.png`});
  await p.close();
}
await b.close();
report.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/yield-report.txt`, report.join('\n') + '\n');
console.log(report.join('\n'));
process.exit(bad ? 1 : 0);
