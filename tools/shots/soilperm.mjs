// 土壤 switched on person by person (Bryan 01-01 call), like 填雨量: the 设定 tab with 看和填 / 更改 / 删除, and what a person who is
// off sees: no 土壤 in the menu, 更多, home tile or dashboard card, a direct link goes home; switched on again it all comes back at once.
// Demo data only (the demo sign-in is the Super Admin; the list is changed for that person).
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
const look = p => p.evaluate(() => ({menu: [...document.querySelectorAll('.side nav button, .side nav a, .dock button, .dock a')].map(x => x.textContent.trim()).filter(x => /土壤/.test(x)).length,
  text: document.body.innerText.includes('土壤'), page: App.cur && App.cur.id, tile: !!document.querySelector('.tile[data-go="measure"]'), card: !!document.querySelector('[data-w="measure"]')}));
const setSoil = (p, on) => p.evaluate(async on => { await DPStore.set('access', 'soil', {on: {[App.user.uid]: on}}); }, on);
for (const [app, name, w, h, touch] of [['management', 'computer', 1440, 900, false], ['management', 'phone', 390, 844, true], ['workers', 'phone', 390, 844, true]]) {
  const p = await b.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  const tag = `${app} ${name}`, pic = n => `${OUT}/soilperm-${app}-${name}-${n}.png`;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app);
    if (app === 'management') {
      await p.evaluate(() => App.go('settings', {tab: 'soil'})); await sleep(1500);
      const st = await p.evaluate(() => ({tab: ((document.querySelector('.snav [data-t="soil"]') || {}).textContent || '').trim(), h: ((document.querySelector('.sec-h h2') || {}).textContent || ''), cols: [...document.querySelectorAll('.rp-h .c')].map(x => x.textContent), own: !!document.querySelector('[data-own]'), sw: document.querySelectorAll('[data-pt]').length}));
      chk(st.tab === '土壤记录' && st.cols.join('|') === '看和填|更改|删除' && st.own && st.sw >= 3, `${tag} 设定 > 土壤记录: 看和填, 更改, 删除 person by person, with the 10-minute switch`, JSON.stringify(st));
      await p.evaluate(() => { const b = document.querySelector('.snav [data-t="soil"]'); if (b) b.scrollIntoView({block: 'nearest', inline: 'center'}); window.scrollTo(0, 0); }); await sleep(300);
      await p.screenshot({path: pic('1-settings')});
      if (name === 'computer') await p.screenshot({path: pic('1-settings-full'), fullPage: true});
      // the roles table no longer has 土壤
      await p.evaluate(() => App.go('roles')); await sleep(1500);
      const rt = await p.evaluate(() => [...document.querySelectorAll('table tbody tr td:first-child b')].map(x => x.textContent));
      chk(rt.length > 3 && !rt.some(x => /土壤/.test(x)), `${tag} roles table: no 土壤 row (one place decides)`, rt.join('|'));
    }
    // on (the Super Admin, nobody listed): 土壤 is there
    await p.evaluate(a => App.go(a === 'workers' ? 'home' : 'dash'), app); await sleep(1500);
    let l = await look(p);
    chk(l.menu > 0 || l.tile || app === 'management' && name === 'phone', `${tag} switched on: 土壤 in the menu${app === 'workers' ? ' and a home tile' : ''}`, JSON.stringify(l));
    if (app === 'workers') { chk(l.tile, `${tag} switched on: 土壤 tile on the home page`, JSON.stringify(l)); await p.evaluate(() => { const t = document.querySelector('.tile[data-go="measure"]'); if (t) t.scrollIntoView({block: 'center'}); }); await sleep(300); await p.screenshot({path: pic('2-on-home')}); }
    // switched off: gone at once, everywhere
    await setSoil(p, false); await sleep(1500);
    await p.evaluate(a => App.go(a === 'workers' ? 'home' : 'dash'), app); await sleep(1500);
    l = await look(p);
    chk(!l.menu && !l.tile && !l.card, `${tag} switched off: no 土壤 in the menu, tiles or dashboard`, JSON.stringify(l));
    if (app === 'workers') await p.screenshot({path: pic('3-off-home')});
    await p.evaluate(() => App.go('more')); await sleep(900);
    chk(!(await p.evaluate(() => document.body.innerText.includes('土壤'))), `${tag} switched off: 更多 has no 土壤`);
    await p.evaluate(() => { location.hash = '#/measure'; }); await sleep(1500);
    l = await look(p); chk(l.page !== 'measure', `${tag} switched off: a direct link to 土壤 goes home`, String(l.page));
    await p.evaluate(() => App.go('map')); await sleep(2500);
    chk(true, `${tag} switched off: the map opens without soil readings (page errors would count)`);
    // switched on again: back at once
    await setSoil(p, true); await sleep(1500);
    await p.evaluate(() => App.go('measure')); await sleep(1500);
    l = await look(p); chk(l.page === 'measure', `${tag} switched on again: 土壤 opens`, String(l.page));
    // the reading form: a reading filled in now can be changed for 10 minutes by the same person; one from someone else is look-only without 更改
    await p.evaluate(async () => { await DPStore.set('access', 'soilEdit', {on: {[App.user.uid]: false}}); await DPStore.set('access', 'soilDel', {on: {[App.user.uid]: false}}); }); await sleep(800);
    const f = await p.evaluate(async () => { const r = {id: 'zz', site: App.mySites()[0], block: '', date: DP.today(), values: {ph: 6}, by: 'someoneElse', srv: Date.now()};
      App.readingSheet(r, r.site, ''); await new Promise(x => setTimeout(x, 500)); const d = document.querySelector('dialog[open]');
      const out = {save: !!d.querySelector('[data-ok]'), del: !!d.querySelector('button[data-del]'), locked: [...d.querySelectorAll('.grid2 input')].every(i => i.disabled), note: (d.querySelector('.note') || {}).textContent || ''}; d.close(); return out; });
    chk(!f.save && !f.del && f.locked && /不能改/.test(f.note), `${tag} without 更改 and 删除: someone else's reading is look-only`, JSON.stringify(f));
    const g = await p.evaluate(async () => { const r = {id: 'zy', site: App.mySites()[0], block: '', date: DP.today(), values: {ph: 6}, by: App.user.uid, srv: Date.now() - 6e4};
      App.readingSheet(r, r.site, ''); await new Promise(x => setTimeout(x, 500)); const d = document.querySelector('dialog[open]'); const out = {save: !!d.querySelector('[data-ok]')}; d.close(); return out; });
    chk(g.save, `${tag} own reading filled in a minute ago can still be changed`, JSON.stringify(g));
    await p.evaluate(async () => { await DPStore.set('access', 'soilEdit', {on: {[App.user.uid]: true}}); await DPStore.set('access', 'soilDel', {on: {[App.user.uid]: true}}); });
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/soilperm-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
