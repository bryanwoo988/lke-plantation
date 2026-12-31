// Season chart check (demo data, no Firebase): the new way seasons are worked out (a tying stretch goes with the picking
// after it, Bryan 12-31), the 「季节」 chart on the yield page with its i, key and tapped season, on phone, tablet and computer.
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
const add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const span = (a, z, step, n) => { const o = {}; for (let d = a; d <= z; d = add(d, step)) o[d] = n; return o; };
// each site: tying Feb–Mar, a 75-day wait, picking Jun–Jul (old rule: two seasons; new: one), and again Aug–Jan; PapayaX: picking only
const KD = {};
SITES.forEach((s, i) => {
  if (s === 'G05') { KD[s] = {t: {}, h: span('2025-11-10', '2026-01-21', 3, 40)}; return; }
  const t = {...span(add('2025-02-08', i * 3), add('2025-03-10', i * 3), 4, 60), ...span(add('2025-09-20', i * 2), add('2025-10-06', i * 2), 4, 30), ...span(add('2026-03-25', i * 2), add('2026-04-10', i * 2), 4, 70)};
  const h = {...span(add('2025-05-25', i * 2), add('2025-07-12', i * 2), 3, 50), ...span(add('2025-11-15', i * 2), add('2026-01-10', i * 2), 3, 25), ...span(add('2026-06-20', i * 2), add('2026-08-01', i * 2), 3, 55)};
  if (i % 3 === 0) Object.assign(t, span('2026-11-20', '2026-12-05', 5, 30));   // tied, not picked yet
  KD[s] = {t, h};
});
const sizes = [['phone', 390, 844, true], ['phone-s', 360, 780, true], ['ipad', 820, 1180, true], ['desktop', 1440, 900, false]];
for (const [name, w, h, touch] of sizes) {
  const p = await b.newPage();
  const log = (...a) => report.push(`${name}: ` + a.join(' '));
  const chk = (what, ok, x = '') => { if (!ok) bad++; log(ok ? 'OK ' : 'BAD', what, x); };
  await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { bad++; log('pageerror', e.message); });
  await p.goto(`${BASE}/management/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1000);
  if (name === 'phone') {   // the rule itself
    const u = await p.evaluate(() => {
      const L = DPLogic, f = (t, h, g) => L.seasonsFromKinds(Object.fromEntries(t.map(d => [d, 5])), Object.fromEntries(h.map(d => [d, 5])), g || 60);
      const wait = f(['2025-02-01', '2025-02-20'], ['2025-05-10', '2025-06-20']);
      const pickGap = f([], ['2025-01-05', '2025-01-20', '2025-04-01']);
      const tieTwice = f(['2025-01-05', '2025-04-01'], []);
      const tooLong = f(['2025-01-05'], ['2025-09-01']);
      const old = L.seasonsFrom(['2025-02-01', '2025-02-20', '2025-05-10', '2025-06-20'], 60);
      return {wait: wait.map(s => [s.start, s.tie1, s.pick1, s.end, s.tied, s.harvested].join(' ')), pickGap: pickGap.length, tieTwice: tieTwice.length, tooLong: tooLong.length, old: old.length, n: wait[0] && wait[0].n};
    });
    chk('a tying stretch and the picking 79 days later are one season', u.wait.length === 1 && u.wait[0] === '2025-02-01 2025-02-01 2025-05-10 2025-06-20 10 10', u.wait.join(' | '));
    chk('(the old rule made two)', u.old === 2, u.old);
    chk('picking stopped over 60 days: a new season', u.pickGap === 2, u.pickGap);
    chk('tying again after 60 days with no picking: a new season', u.tieTwice === 2, u.tieTwice);
    chk('picking over 180 days after tying: a new season', u.tooLong === 2, u.tooLong);
  }
  await p.evaluate(async ({names, sites, kd}) => {
    for (let i = 0; i < sites.length; i++) await DPStore.set('sites', sites[i], {name: names[i], order: 10 + i});
    for (const [s, d] of Object.entries(kd)) {
      await DPStore.set('seasonDays', s, {site: s, ...d});
      const by = {};
      for (const [f, o] of [['t', d.t], ['h', d.h]]) for (const [day, n] of Object.entries(o)) { const m = day.slice(0, 7), x = by[m] = by[m] || {t: {}, h: {}}; x[f][s + '-1'] = (x[f][s + '-1'] || 0) + n; }
      for (const [m, x] of Object.entries(by)) await DPStore.set('yieldMonths', `${s}_${m}`, {site: s, month: m, ...x});
      await DPStore.set('siteDays', s, {days: Object.fromEntries([...Object.keys(d.t), ...Object.keys(d.h)].map(x => [x, 1]))});
    }
    await DPStore.set('settings', 'yieldMonths', {v: 3});
  }, {names: NAMES, sites: SITES, kd: KD});
  await sleep(800);
  const open = async () => { await p.evaluate(() => App.go('yield')); await p.waitForSelector('[data-body] .ytbl', {timeout: 20000}); await sleep(900); };
  await open();
  chk('four chart buttons', await p.evaluate(() => document.querySelectorAll('[data-types] [data-t]').length === 4));
  chk('i sits left of the chart buttons', await p.evaluate(() => { const i = document.querySelector('[data-info]').getBoundingClientRect(), s = document.querySelector('[data-types]').getBoundingClientRect(); return i.right <= s.left + 1 && Math.abs((i.top + i.bottom) / 2 - (s.top + s.bottom) / 2) < 12; }));
  await p.evaluate(() => document.querySelector('[data-types] [data-t=season]').click()); await sleep(700);
  const r = await p.evaluate(() => ({title: document.querySelector('.ychartcard h3').textContent, rows: document.querySelectorAll('.yz-names .yz-n').length,
    names: [...document.querySelectorAll('.yz-names .yz-n')].map(x => x.textContent), tie: document.querySelectorAll('.ychart rect[fill="url(#yztie)"]').length,
    leg: document.querySelectorAll('.yz-leg .yz-k').length, legT: document.querySelector('.yz-leg') && document.querySelector('.yz-leg').textContent,
    wide: document.documentElement.scrollWidth > innerWidth + 1, note: !!document.querySelector('.ychartcard .ynote')}));
  chk('season chart: one row per site', r.rows >= 12 && SITES.every((_, i) => r.names.includes(NAMES[i])), r.rows);
  chk('title', r.title === '每个园地的季节', r.title);
  chk('key under the chart, always there', r.leg === 2 && /绑果期/.test(r.legT) && /采收期/.test(r.legT), r.legT);
  chk('nothing wider than the screen', !r.wide);
  // PapayaX: picking only, one season
  const px = await p.evaluate(() => { const i = [...document.querySelectorAll('.yz-names .yz-n')].findIndex(x => x.textContent === 'PapayaX'); return [...document.querySelectorAll('[data-sk^="G05|"]')].map(g => g.querySelectorAll('rect[fill="url(#yztie)"]').length + '/' + g.querySelectorAll('rect[fill="var(--ysz-pick)"]').length); });
  chk('PapayaX: one season, picking only', px.length === 1 && px[0] === '0/1', px.join(' '));
  // LKE: the long wait does not split: 2025 season 1 starts with tying and ends in July
  const lke = await p.evaluate(async () => (await PC.seasons('G01')).map(s => `${s.year}-${s.n} ${s.tie1}>${s.pick1}>${s.end}`));
  chk('LKE seasons: 4, the first from tying in February to picking in July', lke.length === 4 && /^2025-1 2025-02-08>2025-05-25>2025-07-1/.test(lke[0]), lke.join(' | '));
  chk('LKE last season: tied, not picked yet', /2026-11-20>null>/.test(lke[3] || ''), lke[3]);
  chk('chart shows the same seasons the map and tree pages use', await p.evaluate(n => document.querySelectorAll('[data-sk^="G01|"]').length === n, lke.length));
  // i: how to read
  await p.evaluate(() => document.querySelector('[data-info]').click()); await sleep(400);
  const info = await p.evaluate(() => (document.querySelector('.yz-info') || {}).textContent || '');
  chk('i opens the explanation', /怎么看这张图/.test(info) && /绑果期/.test(info) && /60 天/.test(info), info.slice(0, 60));
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-season-info.png`}); }
  await p.evaluate(() => document.querySelector('[data-info]').click()); await sleep(300);
  chk('i closes again', await p.evaluate(() => !document.querySelector('.yz-info')));
  // tap a season: its days and counts
  await p.evaluate(() => { const g = document.querySelector('[data-sk^="G01|2025-02"]'); g.dispatchEvent(new MouseEvent('click', {bubbles: true})); }); await sleep(500);
  const tip = await p.evaluate(() => { const x = document.querySelector('[data-tip]'); if (!x) return null; const a = x.getBoundingClientRect(), n = document.querySelector('.yz-names').getBoundingClientRect(); return {txt: x.textContent, covers: a.top < n.bottom && a.bottom > n.top && a.left < n.right && a.right > n.left, out: a.right > innerWidth + 1 || a.left < -1}; });
  chk('tap a season: its dates and counts', tip && /开始绑果/.test(tip.txt) && /开始采收/.test(tip.txt) && /最后采收/.test(tip.txt) && /绑果 \d/.test(tip.txt), tip && tip.txt);
  chk('the box does not cover the site names', tip && !tip.covers);
  chk('the box stays on the screen', tip && !tip.out);
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-season-tap.png`}); }
  await p.screenshot({path: `${OUT}/${name}-season.png`});
  await p.evaluate(() => document.querySelector('[data-tipx]').click()); await sleep(300);
  chk('the box closes', await p.evaluate(() => !document.querySelector('[data-tip]')));
  // one site
  await p.evaluate(() => [...document.querySelectorAll('[data-ysites] [data-s]')].find(x => x.textContent === 'LKE').click()); await sleep(700);
  const one = await p.evaluate(() => ({title: document.querySelector('.ychartcard h3').textContent, d: [...document.querySelectorAll('.ychart .yz-ds')].map(x => x.textContent)}));
  chk('one site: its seasons with their days', one.title === 'LKE 的每一季' && one.d.includes('开始绑果') && one.d.includes('开始采收') && one.d.includes('还没有采收'), one.title + ' ' + [...new Set(one.d)].join(','));
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-season-one.png`}); }
  // season 2 only
  await p.evaluate(() => [...document.querySelectorAll('[data-ysites] [data-s]')].find(x => x.dataset.s === '').click()); await sleep(500);
  await p.evaluate(() => [...document.querySelectorAll('[data-seasons] [data-n]')].find(x => x.dataset.n === '2').click());
  await p.waitForFunction(() => document.querySelector('[data-seasons] .chip.on') && document.querySelector('[data-seasons] .chip.on').dataset.n === '2' && document.querySelector('.ytbl'), {timeout: 20000}); await sleep(800);
  chk('season 2 picked: only those seasons', await p.evaluate(async () => { const n = document.querySelectorAll('[data-sk]').length, want = (await Promise.all(App.mySites().map(s => PC.seasons(s)))).flat().filter(s => s.n === 2).length; return n === want && n > 0; }));
  // dark look
  await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await sleep(300);
  chk('dark look: picking colour changes', await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ysz-pick').trim() === '#e3b847'));
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-season-dark.png`}); }
  await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  // kept after reopening
  await p.reload({waitUntil: 'networkidle0'}); await p.waitForFunction(() => window.App && App.user, {timeout: 30000}); await open();
  chk('season chart kept after reopening', await p.evaluate(() => !!document.querySelector('[data-types] [data-t=season].on') && !!document.querySelector('.yz-wrap')));
  // English words fit
  await p.evaluate(() => { localStorage.setItem('dp.lang', 'en'); }); await p.reload({waitUntil: 'networkidle0'}); await p.waitForFunction(() => window.App && App.user, {timeout: 30000}); await open();
  chk('English: nothing wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  { const c = await p.$('.ychartcard'); if (c) await c.screenshot({path: `${OUT}/${name}-season-en.png`}); }
  await p.close();
}
await b.close();
report.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/season-report.txt`, report.join('\n') + '\n');
console.log(report.join('\n'));
process.exit(bad ? 1 : 0);
