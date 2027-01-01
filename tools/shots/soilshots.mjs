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
    await p.evaluate(() => { localStorage.removeItem('dp.soilCmp'); App.go('measure'); }); await sleep(1800);
    const pk = () => p.evaluate(() => ({slots: [...document.querySelectorAll('[data-slot]')].map(x => x.textContent.trim()), add: !!document.querySelector('[data-addsite]'), chips: document.querySelectorAll('[data-ms]').length}));
    const pickIn = async (slot, id) => { await p.$eval(`[data-slot="${slot}"]`, e => e.click()); await sleep(400); await p.$eval(`.menu [data-id="${id}"]`, e => e.click()); await sleep(900); };
    // 0. nothing added yet: one list that says 全部园地, all gardens as bars
    let s = await state(p), k = await pk();
    chk(s.title === '土壤' && s.bars === 12 && s.none === 7 && k.slots.join('|') === '全部园地' && !k.add && !k.chips, `${tag} nothing added yet: one list says 全部园地, all 12 gardens as bars, 7 without readings say so`, JSON.stringify({s, k}));
    if (name === 'computer') chk(s.menu.join('|').includes('天气|土壤'), `${tag} menu: 土壤 right under 天气`, s.menu.join('|'));
    const tr = await p.evaluate(() => { const r = [...document.querySelectorAll('.mb-track')].map(x => x.getBoundingClientRect()); const bd = [...document.querySelectorAll('.mb-band')].map(x => Math.round(x.getBoundingClientRect().left));
      return {l: new Set(r.map(x => Math.round(x.left))).size, w: new Set(r.map(x => Math.round(x.width))).size, band: new Set(bd).size, scale: (document.querySelector('.ms-scale') || {}).textContent || ''}; });
    chk(tr.l === 1 && tr.w === 1 && tr.band <= 1 && /正常范围/.test(tr.scale) && /不是从 0/.test(tr.scale), `${tag} every bar row has the same track; the line says what the band is and where bars start`, JSON.stringify(tr));
    await p.screenshot({path: pic('0-nothing-added')});
    // 1. the list open: 全部园地 first, then the gardens in the dragged order
    await p.$eval('[data-slot="0"]', e => e.click()); await sleep(500);
    const mn = await p.evaluate(() => [...document.querySelectorAll('.menu [data-id]')].map(x => x.textContent.trim()));
    chk(mn.length === 13 && mn[0] === '全部园地', `${tag} list open: 全部园地 then 12 gardens`, mn.slice(0, 4).join('|'));
    const ml = await p.evaluate(() => { const m = document.querySelector('.menu').getBoundingClientRect(), b = document.querySelector('[data-slot="0"]').getBoundingClientRect(), sd = document.querySelector('.side'); return {m: Math.round(m.left), b: Math.round(b.left), side: sd ? Math.round(sd.getBoundingClientRect().right) : 0}; });
    chk(Math.abs(ml.m - ml.b) <= 1 || ml.m === 8, `${tag} list opens at the button's left edge, not over the side menu`, JSON.stringify(ml));
    await p.screenshot({path: pic('1-list-open')});
    await p.$eval('.menu [data-id="DA"]', e => e.click()); await sleep(900);
    // 2. one garden
    s = await state(p); k = await pk();
    chk(s.bars === 1 && k.add && k.slots.length === 1 && k.slots[0] === '示范园 A', `${tag} one garden chosen: one bar, 「加一个园地」 shown`, JSON.stringify({s, k}));
    await p.screenshot({path: pic('2-one-garden')});
    // 3. three gardens: 加一个园地 twice; a garden already chosen is not offered again
    await p.$eval('[data-addsite]', e => e.click()); await sleep(500);
    const mn2 = await p.evaluate(() => [...document.querySelectorAll('.menu [data-id]')].map(x => x.textContent.trim()));
    chk(!mn2.includes('示范园 A') && !mn2.includes('全部园地') && mn2.length === 11, `${tag} second list: 示范园 A and 全部园地 not offered`, mn2.length + ' ' + mn2.slice(0, 3).join('|'));
    await p.$eval('.menu [data-id="DB"]', e => e.click()); await sleep(900);
    await p.$eval('[data-addsite]', e => e.click()); await sleep(500); await p.$eval('.menu [data-id="DC"]', e => e.click()); await sleep(900);
    s = await state(p); k = await pk();
    chk(s.bars === 3 && k.slots.join('|') === '示范园 A|示范园 B|示范园 C' && k.add, `${tag} three gardens chosen: three bars`, JSON.stringify({s, k}));
    const lg = await p.evaluate(() => ({key: document.querySelectorAll('.mb-key').length, scale: (document.querySelector('.ms-scale') || {}).textContent || ''}));
    chk(!lg.key && /正常范围/.test(lg.scale) && /超出范围/.test(lg.scale), `${tag} normal range told once, above the bars, with 超出范围`, JSON.stringify(lg));
    // the period: from which day to which day; the bars follow it
    await p.$eval('[data-perbtn]', e => e.click()); await sleep(600);
    await p.evaluate(() => { const d = document.querySelector('dialog[open]'); const f = d.querySelector('[data-f]'), t2 = d.querySelector('[data-t]'); f.value = DP.addDays(DP.today(), -75); t2.value = DP.addDays(DP.today(), -20); });
    await p.screenshot({path: pic('3b-period-sheet')});
    await p.$eval('dialog[open] [data-ok]', e => e.click()); await sleep(1000);
    const pr = await p.evaluate(() => ({txt: document.querySelector('[data-perbtn]').textContent, dates: [...document.querySelectorAll('.mb-v small')].map(x => x.textContent.slice(0, 12)), lead: document.querySelector('.ms-how').textContent, bars: document.querySelectorAll('.mb-row').length}));
    chk(/至/.test(pr.txt) && pr.bars === 3 && /所选时间/.test(pr.lead), `${tag} period chosen: button shows the dates, bars follow, line says 所选时间`, JSON.stringify(pr));
    await p.screenshot({path: pic('3c-period-bars')});
    // the export: the chosen gardens and period filled in
    if (await p.$('[data-xp]')) {
      await p.$eval('[data-xp]', e => e.click()); await sleep(900);
      const xp = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return {on: [...d.querySelectorAll('[data-sites] .chip.on')].map(x => x.textContent.trim()).join('|'), from: d.querySelector('[data-range] [data-f]').value, to: d.querySelector('[data-range] [data-t]').value, fmt: [...d.querySelectorAll('button')].map(x => x.textContent.trim()).filter(x => /Excel|CSV/.test(x)).join('|')}; });
      const want = await p.evaluate(() => [DP.addDays(DP.today(), -75), DP.addDays(DP.today(), -20)]);
      chk(xp.on === '示范园 A|示范园 B|示范园 C' && xp.from === want[0] && xp.to === want[1] && /Excel/.test(xp.fmt) && /CSV/.test(xp.fmt), `${tag} 导出资料: the 3 chosen gardens and the period are filled in, Excel and CSV offered`, JSON.stringify(xp));
      await p.screenshot({path: pic('3d-export')});
      await p.keyboard.press('Escape'); await sleep(500);
    } else chk(false, `${tag} 导出资料 button on 比较园地`);
    await p.$eval('[data-perclr]', e => e.click()); await sleep(800);
    chk(/全部时间/.test(await p.$eval('[data-perbtn]', e => e.textContent)), `${tag} 全部时间 again`);
    await p.screenshot({path: pic('3-three-gardens')});
    // × takes one out
    await p.$eval('[data-rm="1"]', e => e.click()); await sleep(800); k = await pk(); s = await state(p);
    chk(k.slots.join('|') === '示范园 A|示范园 C' && s.bars === 2, `${tag} × takes 示范园 B out`, JSON.stringify(k));
    await p.$eval('[data-addsite]', e => e.click()); await sleep(500); await p.$eval('.menu [data-id="DB"]', e => e.click()); await sleep(900);
    // 4. three gardens as lines
    await p.$eval('[data-v="line"]', e => e.click()); await sleep(1500);
    s = await state(p); chk(s.lines === 1, `${tag} three gardens as lines in one chart`, JSON.stringify(s));
    const lh = await p.evaluate(() => ({rg: [...document.querySelectorAll('.tc-rng button')].map(x => x.textContent.trim()).join('|'), hl: (document.querySelector('.tc-hl') || {}).textContent || ''}));
    chk(!lh.rg && lh.hl === '当月的平均', `${tag} line chart: no second period switch (the page's period counts), big number says it is that month's average`, JSON.stringify(lh));
    // the chart answers a mouse or a finger: moving over it shows that point's figure and date
    const h0 = await p.$eval('.tc-head', e => e.textContent);
    const pb = await p.$eval('.tc-plot svg', e => { const r = e.getBoundingClientRect(); return {x: r.left + r.width * 0.3, y: r.top + r.height / 2}; });
    await p.mouse.move(pb.x, pb.y); await sleep(400);
    const h1 = await p.$eval('.tc-head', e => e.textContent);
    chk(h1 !== h0, `${tag} line chart: moving over it shows another point's figure and date`, h1.slice(0, 60));
    await p.evaluate(() => { const c = document.querySelector('.ms-cmp'); if (c) c.scrollIntoView({block: 'start'}); window.scrollBy(0, -150); }); await sleep(500);
    await p.screenshot({path: pic('4-lines-three')});
    // 5. all gardens as lines: 全部园地 in the first list
    await p.evaluate(() => window.scrollTo(0, 0)); await sleep(300);
    await pickIn(0, ''); await sleep(700); s = await state(p); k = await pk();
    chk(s.lines === 5 && k.slots.join('|') === '全部园地', `${tag} 全部园地 again: one small chart per garden with readings (5)`, JSON.stringify({s, k}));
    await p.screenshot({path: pic('5-lines-all'), fullPage: name !== 'computer'});
    // 6. tap a garden: its own page with its blocks
    await p.$eval('[data-gs]', e => e.click()); await sleep(1500);
    const one = await p.evaluate(() => ({block: !!document.querySelector('[data-block]'), mode: (document.querySelector('[data-mmode] .on') || {}).textContent}));
    chk(one.block && /一个园地/.test(one.mode || ''), `${tag} tap a garden: one-garden page with its blocks`, JSON.stringify(one));
    // 7. 8 soil items with long names (his own added in 设定 show the same way): the switch, both charts, the form, the one-garden page
    await p.evaluate(() => { App.settings.measureItems = [...App.settings.measureItems.slice(0, 2),
      ...['土壤湿度 (Soil moisture)', '土壤温度 (Soil temperature)', '氮含量 (Nitrogen)', '磷含量 (Phosphorus)', '钾含量 (Potassium)', '有机质含量 (Organic matter)'].map((n, i) => ({id: 'x' + i, name: n, unit: i < 2 ? (i ? '°C' : '%') : 'mg/kg', min: null, max: null}))];
      App.go('measure', {mode: 'cmp'}); }); await sleep(1500);
    await p.evaluate(() => { const b = document.querySelector('[data-v="bar"]'); if (b) b.click(); }); await sleep(900);
    const mi = await p.evaluate(() => { const c = document.querySelector('.ms-cmp').getBoundingClientRect(); const out = [...document.querySelectorAll('.ms-tools *')].filter(x => { const r = x.getBoundingClientRect(); return r.width && (r.right > c.right + 1 || r.left < c.left - 1); }).length; return {items: document.querySelectorAll('[data-mitem] [data-it]').length, over: out > 0 || document.documentElement.scrollWidth > innerWidth + 1}; });
    chk(mi.items === 8 && !mi.over, `${tag} 8 soil items with long names: all in the switch, nothing runs off the card`, JSON.stringify(mi));
    await p.$eval('[data-mitem] [data-it="x4"]', e => e.click()); await sleep(900);
    s = await state(p); chk(s.bars === 12, `${tag} an added item (钾含量) as bars`, JSON.stringify(s));
    await p.screenshot({path: pic('7-many-items')});
    await p.$eval('[data-v="line"]', e => e.click()); await sleep(900);
    const ln = await p.evaluate(() => ({lines: document.querySelectorAll('.tc').length, empty: (document.querySelector('.yz-empty') || {}).textContent || ''}));
    chk(ln.lines === 0 && /还没有记录/.test(ln.empty), `${tag} an added item with no readings yet: line view says 还没有记录`, JSON.stringify(ln));
    await p.$eval('[data-add]', e => e.click()); await sleep(900);
    const fm = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.querySelectorAll('input[name^="v_"]').length : 0; });
    chk(fm === 8, `${tag} 新增记录 form has a box for each of the 8 items`, String(fm));
    await p.keyboard.press('Escape'); await sleep(500);
    await p.evaluate(() => App.go('measure', {mode: 'one', site: 'DA'})); await sleep(1500);
    const oc = await p.evaluate(() => document.querySelectorAll('.mcard').length);
    chk(oc === 8, `${tag} one-garden page: a chart card for each of the 8 items`, String(oc));
    await p.evaluate(() => { App.settings.measureItems = App.settings.measureItems.slice(0, 2); }); await sleep(300);
    // 8. almost no readings, like now: 2 readings in one garden, over a year old
    await p.evaluate(async () => { const l = await new Promise(r => { const un = DPStore.watch('measurements', x => { setTimeout(() => un(), 0); r(x); }); });
      const keep = l.filter(x => x.site === 'DA').slice(0, 2).map(x => x.id);
      for (const x of l) if (!keep.includes(x.id)) await DPStore.set('measurements', x.id, {deleted: true});
      for (const id of keep) await DPStore.set('measurements', id, {date: DP.addDays(DP.today(), -400)}); });
    await p.evaluate(() => App.go('measure', {mode: 'cmp'})); await sleep(1200);
    await p.evaluate(() => { const b = document.querySelector('[data-v="bar"]'); if (b) b.click(); }); await sleep(1200);
    s = await state(p); chk(s.bars === 12 && s.none === 11, `${tag} almost no readings: one garden with a figure and its date, 11 say no readings`, JSON.stringify(s));
    await p.screenshot({path: pic('8-few-readings')});
    // 9. 设定: the tab is 土壤项目 with the soil icon
    await p.evaluate(() => App.go('settings', {tab: 'measure'})); await sleep(1500);
    const stt = await p.evaluate(() => ({tab: ((document.querySelector('.snav [data-t="measure"]') || {}).textContent || '').trim(), h: ((document.querySelector('.sec-h h2') || {}).textContent || ''), add: ((document.querySelector('[data-addm]') || {}).textContent || '').trim(), lbl: ((document.querySelector('.mitem .field span') || {}).textContent || '').trim(), any: /测量/.test(document.body.innerText)}));
    chk(stt.tab === '土壤项目' && stt.h === '土壤项目' && stt.add === '新增土壤项目' && stt.lbl === '项目名称' && !stt.any, `${tag} 设定 tab says 土壤项目, button 新增土壤项目, no 测量 on the page`, JSON.stringify(stt));
    await p.evaluate(() => { const b = document.querySelector('.snav [data-t="measure"]'); if (b) b.scrollIntoView({block: 'nearest', inline: 'center'}); }); await sleep(300);
    await p.screenshot({path: pic('9-settings')});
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
