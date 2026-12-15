// Refresh check (demo data, no Firebase): the header refresh button and pull-down refresh on many screens, both apps.
// Checks the header fits, the "new version" bar, that pulling reloads only from the top of a normal page
// (not on the map, in a dialog, or when the page is scrolled down), and that the button reloads.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sizes = [['small', 320, 640, true], ['phone-s', 360, 780, true], ['phone', 390, 844, true], ['android', 412, 915, true], ['fold', 673, 841, true], ['ipad', 820, 1180, true], ['ipad-land', 1180, 820, true], ['desktop', 1440, 900, false]];
for (const app of ['management', 'workers']) for (const [name, w, h, touch] of sizes) {
  const p = await b.newPage();
  const log = (...a) => report.push(`${app} ${name}: ` + a.join(' '));
  await p.setViewport({width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => log('pageerror', e.message));
  await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => localStorage.setItem('dp.lang', 'zh-Hans')); await p.reload({waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
  try {
    await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
    await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1500);
  } catch (e) { log('login failed', e.message); await p.close(); continue; }
  // header fits: every button fully on screen, nothing overlapping
  const hdr = await p.evaluate(() => {
    const out = [], els = [...document.querySelectorAll('.top>.brand, .top .t-title, .top-act>*')].filter(e => e.getBoundingClientRect().width > 0);
    const rs = els.map(e => [e, e.getBoundingClientRect()]);
    for (const [e, r] of rs) { if (r.right > innerWidth + 1 || r.left < -1) out.push('off screen ' + e.className); }
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i][1], c = rs[j][1]; if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) out.push('overlap ' + rs[i][0].className + ' / ' + rs[j][0].className); }
    if (document.querySelector('.top [data-refresh]')) out.push('refresh button still in the header');
    const rb = document.querySelector('.hello [data-refresh], .dash-h [data-refresh]'), h1 = document.querySelector('.hello h1, .dash-h h1');
    if (!rb || !rb.getBoundingClientRect().width) out.push('no refresh button in greeting row');
    else { const r = rb.getBoundingClientRect(), hr = h1.getBoundingClientRect(); if (r.right > innerWidth + 1) out.push('refresh off screen'); if (r.bottom < hr.top - 4 || r.top > hr.bottom + 30) out.push('refresh not on the greeting line (btn ' + Math.round(r.top) + ' h1 ' + Math.round(hr.top) + ')'); }
    return out;
  });
  if (hdr.length) log('header:', hdr.join(' | '));
  await p.screenshot({path: `${OUT}/${app}-${name}-top.png`, clip: {x: 0, y: 0, width: w, height: Math.min(h, 300)}});
  // contact buttons: people page (management), my workers (workers app), a task's assignees, a person sheet
  const cpage = app === 'management' ? 'people' : 'team';
  await p.evaluate(id => App.go(id), cpage); await sleep(1200);
  const nC = await p.evaluate(() => document.querySelectorAll('#content .cbtns').length);
  if (!nC) log('no WhatsApp buttons on ' + cpage);
  await p.screenshot({path: `${OUT}/${app}-${name}-${cpage}.png`});
  const wa = await p.evaluate(() => { const a = document.querySelector('#content .cb.wa'); return a ? a.getAttribute('href') : ''; });
  if (nC && !/^https:\/\/wa\.me\/\d{8,15}$/.test(wa)) log('bad WhatsApp link ' + wa);
  if (app === 'management') {
    // tapping the WhatsApp button must not open the person sheet
    await p.evaluate(() => { const a = document.querySelector('#content .cb.wa'); if (a) { a.removeAttribute('href'); a.click(); } }); await sleep(500);
    if (await p.evaluate(() => !!document.querySelector('dialog[open]'))) log('WhatsApp tap also opened the person');
    await p.evaluate(() => { const r = [...document.querySelectorAll('[data-u]')].find(x => x.querySelector('.cbtns')); r && r.click(); }); await sleep(700);
    if (!(await p.evaluate(() => !!document.querySelector('dialog[open] .crow .cb.wa')))) log('no big WhatsApp button in person sheet');
    await p.screenshot({path: `${OUT}/${app}-${name}-person.png`});
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await sleep(300);
  }
  const tid = await p.evaluate(async () => { const l = await DPStore.list('tasks'); const x = l.find(t => (t.assignees || []).some(u => PC.canContact(App.userOf(u)))); return x && x.id; });
  if (tid) { await p.evaluate(id => App.go('task', {id}), tid); await sleep(1200); if (!(await p.evaluate(() => document.querySelectorAll('#content .cbtns').length))) log('no WhatsApp next to task workers'); await p.screenshot({path: `${OUT}/${app}-${name}-task.png`}); }
  else log('no demo task with a contactable worker');
  // adding photos: touch phones get "take photo / from album"; the album choice has no capture, takes several, and the photo shows
  await p.evaluate(() => App.go('report')); await sleep(1200);
  if (!fs.existsSync('/tmp/t.jpg')) { const d = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#2a7'; g.fillRect(0, 0, 400, 300); return c.toDataURL('image/jpeg', .8); }); fs.writeFileSync('/tmp/t.jpg', Buffer.from(d.split(',')[1], 'base64')); }
  try {
    if (touch) {
      await p.evaluate(() => document.querySelector('.photos label.add').scrollIntoView({block: 'center'})); await sleep(300); await p.tap('.photos label.add'); await sleep(500);
      const items = await p.evaluate(() => [...document.querySelectorAll('.menu [data-id]')].map(x => x.dataset.id + ':' + x.textContent.trim()));
      if (items.length !== 2) log('photo menu items', JSON.stringify(items));
      else {
        await p.screenshot({path: `${OUT}/${app}-${name}-photomenu.png`});
        const [fc] = await Promise.all([p.waitForFileChooser({timeout: 5000}), p.click('.menu [data-id=lib]')]);
        const cap = await p.evaluate(() => document.querySelector('.photos label.add input').getAttribute('capture'));
        if (cap) log('album choice still has capture=' + cap);
        if (!fc.isMultiple()) log('album choice not multiple');
        await fc.accept(['/tmp/t.jpg', '/tmp/t.jpg']); await sleep(800);
        const n = await p.evaluate(() => document.querySelectorAll('.photos .phw img').length);
        if (n !== 2) log('album photos shown: ' + n);
        await p.evaluate(() => document.querySelector('.photos label.add').scrollIntoView({block: 'center'})); await sleep(300); await p.tap('.photos label.add'); await sleep(500);
        const [fc2] = await Promise.all([p.waitForFileChooser({timeout: 5000}), p.click('.menu [data-id=cam]')]);
        const cap2 = await p.evaluate(() => document.querySelector('.photos label.add input').getAttribute('capture'));
        if (cap2 !== 'environment') log('camera choice capture=' + cap2);
        await fc2.cancel(); await sleep(300);
        await p.screenshot({path: `${OUT}/${app}-${name}-photos.png`});
      }
    } else {
      const [fc] = await Promise.all([p.waitForFileChooser({timeout: 5000}), p.click('.photos label.add')]);
      if (await p.evaluate(() => !!document.querySelector('.menu'))) log('desktop shows photo menu');
      await fc.cancel();
    }
  } catch (e) { log('photo add failed', e.message); }
  await p.evaluate(() => App.go(App.cfg.home(App.user))); await sleep(1200);
  // the "new version" bar
  await p.evaluate(() => { DP.sw.ready = true; DP.sw.listeners.forEach(f => f()); }); await sleep(400);
  await p.screenshot({path: `${OUT}/${app}-${name}-bar.png`, clip: {x: 0, y: 0, width: w, height: 190}});
  const barOk = await p.evaluate(() => { const e = document.querySelector('[data-upbar]'); const r = e.getBoundingClientRect(); return !e.hidden && r.width > 0 && r.right <= innerWidth + 1 && r.height < 80; });
  if (!barOk) log('update bar not shown well');
  await p.evaluate(() => { DP.sw.ready = false; document.querySelector('[data-upbar]').hidden = true; });
  const mark = () => p.evaluate(() => { window.__m = 1; });
  const stayed = () => p.evaluate(() => window.__m === 1);
  const toastTxt = () => p.evaluate(() => (document.querySelector('.toast') || {}).textContent || '');
  const pull = async (x, y0, dist, shot) => {
    await p.touchscreen.touchStart(x, y0);
    for (let i = 1; i <= 12; i++) { await p.touchscreen.touchMove(x, y0 + dist * i / 12); await sleep(16); }
    if (shot) await p.screenshot({path: `${OUT}/${app}-${name}-pull.png`, clip: {x: 0, y: 0, width: w, height: 260}});
    await p.touchscreen.touchEnd();
  };
  if (touch) {
    const home = await p.evaluate(() => App.cur.id);
    // 1) pull at the top of the home page: reloads, then says "refreshed"
    await mark(); await p.evaluate(() => scrollTo(0, 0));
    const nav = p.waitForNavigation({timeout: 8000}).catch(() => null);
    await pull(w / 2, 220, 260, true);
    const went = await nav;
    if (!went) log('pull at top did not reload');
    else { await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}).catch(() => {}); await sleep(1500); const tt = await toastTxt(); if (!/已刷新/.test(tt)) log('no refreshed note after pull, toast=' + tt); if (await p.evaluate(() => App.cur.id) !== home) log('page changed after refresh'); }
    // 2) pull with the page scrolled down: nothing
    await p.evaluate(() => App.go('tasks')); await sleep(900);
    const canScroll = await p.evaluate(() => { scrollTo(0, 300); return scrollY > 0; });
    if (canScroll) { await mark(); await pull(w / 2, 220, 260); await sleep(1500); if (!(await stayed())) log('pull while scrolled down reloaded'); }
    // 3) pull on the map: nothing (the map pans)
    await p.evaluate(() => App.go('map')); await sleep(2000); await mark();
    const mc = await p.evaluate(() => { const e = document.querySelector('.leaflet-container'); if (!e) return null; const r = e.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + Math.min(120, r.height / 3)}; });
    if (mc) { await pull(mc.x, mc.y, 260); await sleep(1500); if (!(await stayed())) log('pull on map reloaded'); } else log('no map found');
    // 4) pull with a dialog open: nothing
    await p.evaluate(() => { App.go(App.cfg.home(App.user)); }); await sleep(900); await mark();
    await p.evaluate(() => { scrollTo(0, 0); DPUI.sheet({title: 'x', body: '<p>test</p>'}); }); await sleep(400);
    await pull(w / 2, h / 2, 260); await sleep(1500); if (!(await stayed())) log('pull with dialog reloaded');
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await sleep(300);
    // 5) dashboard arranging (management): nothing
    if (app === 'management') {
      await p.evaluate(() => App.go('dash')); await sleep(1200); await p.evaluate(() => { const b = document.querySelector('[data-edit]'); b && b.click(); scrollTo(0, 0); }); await sleep(600); await mark();
      await pull(w / 2, 240, 260); await sleep(1500); if (!(await stayed())) log('pull while arranging dashboard reloaded');
      await p.evaluate(() => { const b = document.querySelector('[data-edit]'); b && b.click(); }); await sleep(400);
    }
    // 6) busy saving: a note, no reload
    await p.evaluate(() => { window.DP_BUSY = true; scrollTo(0, 0); }); await mark();
    await p.evaluate(() => document.querySelector('[data-refresh]').click()); await sleep(800);
    if (!(await stayed())) log('refresh while busy reloaded'); else if (!/正在保存/.test(await toastTxt())) log('no busy note, toast=' + await toastTxt());
    await p.evaluate(() => { window.DP_BUSY = false; });
  }
  // 7) the button reloads
  await mark();
  const nav2 = p.waitForNavigation({timeout: 8000}).catch(() => null);
  await p.evaluate(() => document.querySelector('[data-refresh]').click());
  if (!(await nav2)) log('button did not reload');
  else { await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}).catch(() => {}); await sleep(1500); const tt = await toastTxt(); if (!/已刷新/.test(tt)) log('no refreshed note after button, toast=' + tt); }
  if (await p.evaluate(() => document.documentElement.classList.contains('quick') ? false : true)) log('launch screen not skipped after refresh');
  await p.close();
}
// iPhone: no menu of ours, the system menu (take photo / photo library) opens straight away
{
  const p = await b.newPage();
  await p.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  await p.setViewport({width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true});
  p.on('pageerror', e => report.push('iphone pageerror ' + e.message));
  try {
    await p.goto(`${BASE}/workers/index.html`, {waitUntil: 'networkidle0'});
    await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
    await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
    await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1500);
    await p.evaluate(() => App.go('report')); await sleep(1200);
    const [fc] = await Promise.all([p.waitForFileChooser({timeout: 5000}), p.tap('.photos label.add')]);
    if (await p.evaluate(() => !!document.querySelector('.menu'))) report.push('iphone: our photo menu showed');
    if (await p.evaluate(() => document.querySelector('.photos label.add input').hasAttribute('capture'))) report.push('iphone: input has capture');
    if (!fc.isMultiple()) report.push('iphone: not multiple');
    await fc.cancel();
  } catch (e) { report.push('iphone photo check failed ' + e.message); }
  await p.close();
}
await b.close().catch(() => {});
fs.writeFileSync(`${OUT}/report.txt`, report.join('\n') + '\n');
console.log(report.join('\n') || 'refresh check: all fine');
