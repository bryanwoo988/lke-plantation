// 「地图」 permission (Bryan 01-01 call): managers and workers see no map until switched on one by one; Management and the
// Super Admin keep it. Demo data only: the demo Super Admin is turned into a manager or a worker inside this browser.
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
const be = (p, role, permOver) => p.evaluate(async (role, permOver) => { App.user = {...App.user, role, permOver, roleId: null}; App.rebuild(); App.go('home'); await new Promise(r => setTimeout(r, 1200)); }, role, permOver);
const look = p => p.evaluate(() => ({
  nav: [...document.querySelectorAll('[data-nav],[data-id]')].some(x => (x.dataset.nav || x.dataset.id) === 'map' && x.offsetParent),
  dock: [...document.querySelectorAll('.dock [data-nav], .dock [data-id], .dock button')].map(x => x.dataset.nav || x.dataset.id || '').filter(Boolean).join(','),
  tile: !!document.querySelector('[data-go="map"]'),
  can: App.can('map')}));
const open = async p => { await p.evaluate(() => App.go('map')); await sleep(1200); return p.evaluate(() => App.cur && App.cur.id); };
for (const [app, name, w, h, touch] of [['workers', 'phone', 390, 844, true], ['management', 'computer', 1440, 900, false]]) {
  const p = await b.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  const tag = `${app} ${name}`;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app);
    let s = await look(p); chk(s.can, `${tag} Super Admin: map allowed`);
    await be(p, 'management', {}); s = await look(p); chk(s.can && await open(p) === 'map', `${tag} Management: map stays`);
    await be(p, 'manager', {}); s = await look(p);
    chk(!s.can && !s.tile, `${tag} manager, nothing set: no map, no map tile`, JSON.stringify(s));
    chk(await open(p) !== 'map', `${tag} manager, nothing set: the map page does not open`);
    await p.screenshot({path: `${OUT}/mapperm-${app}-${name}-1-manager-off.png`});
    await be(p, 'manager', {map: true}); s = await look(p);
    chk(s.can && await open(p) === 'map', `${tag} manager switched on: the map opens`, JSON.stringify(s));
    if (app === 'workers') {
      await be(p, 'worker', {}); s = await look(p);
      chk(!s.can && !s.dock.split(',').includes('map'), `${tag} worker, nothing set: no map in the bottom bar`, s.dock);
      chk(await open(p) !== 'map', `${tag} worker, nothing set: the map page does not open`);
      await p.evaluate(() => App.go('home')); await sleep(900);
      await p.screenshot({path: `${OUT}/mapperm-${app}-${name}-2-worker-off.png`});
      await be(p, 'worker', {map: true}); s = await look(p);
      chk(s.can && s.dock.split(',').includes('map'), `${tag} worker switched on: map back in the bottom bar`, s.dock);
    } else {
      // 人员: a worker shows only the 地图 switch; a manager shows 地图 beside 报表
      await be(p, 'superadmin', {});
      const ids = await p.evaluate(() => { const m = JSON.parse(localStorage.getItem('dp.demo.v2') || '{}'), u = Object.entries(m.users || {}); return {w: (u.find(([, x]) => x.role === 'worker') || [])[0], m: (u.find(([, x]) => x.role === 'manager') || [])[0]}; });
      for (const [k, want] of [['w', 'worker'], ['m', 'manager']]) {
        await p.evaluate(() => App.go('people')); await sleep(1500);
        const opened = await p.evaluate(id => { const x = document.querySelector(`[data-u="${id}"], [data-id="${id}"], [data-person="${id}"]`); if (x) x.click(); return !!x; }, ids[k]); await sleep(1200);
        const rows = await p.evaluate(() => [...document.querySelectorAll('dialog[open] [data-po]')].map(x => x.dataset.po));
        if (want === 'worker') chk(rows.join() === 'map', `${tag} 人员 > a worker: only the 地图 switch`, opened + ' ' + rows.join());
        else chk(rows.includes('map') && rows.includes('reports') && rows.indexOf('map') === rows.indexOf('reports') + 1, `${tag} 人员 > a manager: 地图 right after 报表`, rows.join());
        await p.evaluate(() => { const d = document.querySelector('dialog[open] [data-po="map"]'); if (d) d.scrollIntoView({block: 'center'}); }); await sleep(300);
        await p.screenshot({path: `${OUT}/mapperm-${app}-${name}-${want}-perms.png`});
        await p.keyboard.press('Escape'); await sleep(400);
      }
    }
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/mapperm-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
