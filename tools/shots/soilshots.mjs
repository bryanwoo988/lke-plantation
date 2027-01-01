// 土壤 design pictures (Bryan 01-01): the menu with 土壤 under 天气, the page comparing gardens (bars, lines), and the page
// with almost no readings. Demo data only (made up), phone and computer, both apps; also checks for page errors.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out'; fs.mkdirSync(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const rep = []; let bad = 0; const chk = (ok, w, x = '') => { if (!ok) bad++; rep.push(`${ok ? 'OK ' : 'BAD'} ${w}${x ? ': ' + x : ''}`); };
async function login(p, app) {
  await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1500);
}
const twelve = p => p.evaluate(async () => { for (const c of 'DEFGHIJKL') if (!App.sites.some(x => x.id === 'Z' + c)) await DPStore.set('sites', 'Z' + c, {name: '示范园 ' + c, order: 10});
  // made-up readings for two more gardens, so that five gardens have lines
  for (const c of 'DE') for (let k = 6; k >= 0; k--) { const d = DP.addDays(DP.today(), -k * 30); await DPStore.add('measurements', {site: 'Z' + c, block: 'Z' + c + '_b1', date: d, values: {ph: +(5.4 + Math.random()).toFixed(1), ec: +(.3 + Math.random() * .6).toFixed(2)}, note: '', by: App.user.uid, at: Date.now()}); } });
const state = p => p.evaluate(() => ({title: (document.querySelector('[data-title]') || {}).textContent, bars: document.querySelectorAll('.mb-row').length, none: [...document.querySelectorAll('.mb-row')].filter(r => /还没有记录/.test(r.textContent)).length,
  lines: document.querySelectorAll('.tc').length, menu: [...document.querySelectorAll('.side nav button, .side nav a')].map(x => x.textContent.trim()).slice(0, 5)}));
for (const [name, w, h, touch] of [['computer', 1440, 900, false], ['phone', 390, 844, true], ['ipad', 820, 1180, true]]) {
  const p = await b.newPage(); const tag = `management ${name}`, pic = n => `${OUT}/mgmt-${name}-${n}.png`;
  await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, 'management'); await twelve(p); await sleep(1000);
    await p.evaluate(() => App.go('measure')); await sleep(1800);
    let s = await state(p);
    chk(s.title === '土壤' && s.bars === 12 && s.none === 7, `${tag} all 12 gardens as bars, 7 without readings say so`, JSON.stringify(s));
    if (name === 'computer') chk(s.menu.join('|').includes('天气|土壤'), `${tag} menu: 土壤 right under 天气`, s.menu.join('|'));
    const tr = await p.evaluate(() => { const r = [...document.querySelectorAll('.mb-track')].map(x => x.getBoundingClientRect()); const bd = [...document.querySelectorAll('.mb-band')].map(x => Math.round(x.getBoundingClientRect().left));
      return {l: new Set(r.map(x => Math.round(x.left))).size, w: new Set(r.map(x => Math.round(x.width))).size, band: new Set(bd).size, scale: (document.querySelector('.ms-scale') || {}).textContent || ''}; });
    chk(tr.l === 1 && tr.w === 1 && tr.band <= 1, `${tag} every bar row has the same track and band place`, JSON.stringify(tr));
    chk(/正常范围/.test(tr.scale) && /不是从 0/.test(tr.scale), `${tag} line above the bars says what the band is and where bars start`, tr.scale);
    await p.screenshot({path: pic('1-bars-all')});
    if (name !== 'computer') await p.screenshot({path: pic('1-bars-all-full'), fullPage: true});
    // three gardens as lines
    await p.evaluate(() => { for (const id of ['DA', 'DB', 'DC']) { const c = document.querySelector(`[data-ms="${id}"]`); if (c) c.click(); } }); await sleep(500);
    await p.$eval('[data-v="line"]', e => e.click()); await sleep(1500);
    s = await state(p); chk(s.lines === 1, `${tag} three gardens as lines in one chart`, JSON.stringify(s));
    const lh = await p.evaluate(() => ({rg: [...document.querySelectorAll('.tc-rng button')].map(x => x.textContent.trim()).join('|'), hl: (document.querySelector('.tc-hl') || {}).textContent || ''}));
    chk(!/7天|30天/.test(lh.rg) && lh.hl === '当月的平均', `${tag} line chart: only 1年 and 全部, big number says it is that month's average`, JSON.stringify(lh));
    await p.evaluate(() => { const c = document.querySelector('.ms-cmp'); if (c) c.scrollIntoView({block: 'start'}); window.scrollBy(0, -90); }); await sleep(500);
    await p.screenshot({path: pic('2-lines-three')});
    // all gardens as lines: a small chart per garden
    await p.$eval('[data-ms=""]', e => e.click()); await sleep(1500);
    s = await state(p); chk(s.lines === 5, `${tag} all gardens as lines: one small chart per garden with readings (5)`, JSON.stringify(s));
    await p.screenshot({path: pic('3-lines-all'), fullPage: name !== 'computer'});
    // tap a garden: its own page with its blocks
    await p.$eval('[data-gs]', e => e.click()); await sleep(1500);
    const one = await p.evaluate(() => ({block: !!document.querySelector('[data-block]'), mode: (document.querySelector('[data-mmode] .on') || {}).textContent}));
    chk(one.block && /一个园地/.test(one.mode || ''), `${tag} tap a garden: one-garden page with its blocks`, JSON.stringify(one));
    await p.screenshot({path: pic('4-one-garden')});
    // almost no readings, like now: 2 readings in one garden, over a year old
    await p.evaluate(async () => { const l = await new Promise(r => { const un = DPStore.watch('measurements', x => { setTimeout(() => un(), 0); r(x); }); });
      const keep = l.filter(x => x.site === 'DA').slice(0, 2).map(x => x.id);
      for (const x of l) if (!keep.includes(x.id)) await DPStore.set('measurements', x.id, {deleted: true});
      for (const id of keep) await DPStore.set('measurements', id, {date: DP.addDays(DP.today(), -400)}); });
    await p.evaluate(() => App.go('measure', {mode: 'cmp'})); await sleep(1200);
    await p.evaluate(() => { const b = document.querySelector('[data-v="bar"]'); if (b) b.click(); }); await sleep(1200);
    s = await state(p); chk(s.bars === 12 && s.none === 11, `${tag} almost no readings: one garden with a figure and its date, 11 say no readings`, JSON.stringify(s));
    await p.screenshot({path: pic('5-few-readings')});
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
// phone: the menu (更多) and the workers app's home tile
for (const app of ['management', 'workers']) {
  const p = await b.newPage(); const tag = `${app} phone menu`;
  await p.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app);
    if (app === 'workers') { await p.evaluate(() => App.go('home')); await sleep(1200); const tile = await p.evaluate(() => { const t = document.querySelector('[data-go="measure"]'); if (t) t.scrollIntoView({block: 'center'}); return t ? t.textContent.trim() : ''; }); await sleep(400);
      chk(tile === '土壤', `${tag}: home tile says 土壤`, tile); await p.screenshot({path: `${OUT}/workers-phone-home-tile.png`}); }
    const more = await p.$('.dock [data-nav="more"]');
    if (more) { await more.click(); await sleep(900); await p.screenshot({path: `${OUT}/${app}-phone-more.png`});
      const txt = await p.evaluate(() => (document.querySelector('.sheet, dialog[open], .sh') || document.body).innerText); chk(/土壤/.test(txt) && !/测量/.test(txt), `${tag}: 更多 shows 土壤, no 测量`);
      const order = await p.evaluate(() => [...document.querySelectorAll('.moreg')].map(g => g.querySelector('h4').textContent + ':' + [...g.querySelectorAll('.t-l')].map(x => x.textContent).join(',')));
      chk(order.some(g => /^报表:/.test(g) && (app === 'management' ? /天气,土壤/.test(g) : /:土壤/.test(g))), `${tag}: 土壤 in 报表${app === 'management' ? ' right after 天气' : ''}`, order.join(' / ')); }
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/soil-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
