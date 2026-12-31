// Rain gauge notice (demo data, no Firebase): the bell line, what opens when it is tapped in both apps (also a photo that arrives
// while it is open), the line in Settings > 通知 and in 我的通知, and the role names that stay under the top bar.
// Run: node tools/shots/rain-notice.mjs [size,...]   (CHROME = the browser, BASE = the demo copy)
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = process.env.BASE || 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: process.env.CHROME ? 'shell' : true, args: ['--no-sandbox', '--disable-dev-shm-usage']});
const report = []; let bad = 0; const sleep = ms => new Promise(r => setTimeout(r, ms));
const sizes = [['phone', 390, 844, true], ['phone-s', 360, 640, true], ['ipad', 820, 1180, true], ['desktop', 1440, 900, false]].filter(s => !process.argv[2] || process.argv[2].split(',').includes(s[0]));
const PX = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#7ab"/></svg>');
const one = async ([name, w, h, touch]) => {
  const c = await b.createBrowserContext(), p = await c.newPage();
  const chk = (what, ok, x = '') => { if (!ok) bad++; report.push(`${name}: ${ok ? 'OK ' : 'BAD'} ${what} ${ok ? '' : JSON.stringify(x)}`); };
  await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { bad++; report.push(`${name}: pageerror ${e.message}`); });
  const login = async (app, n) => {
    await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'load'}); await p.waitForSelector('.lform input[name=p]', {timeout: 30000}); await p.waitForFunction(() => { const s = document.getElementById('splash'); return !s || getComputedStyle(s).visibility === 'hidden' || getComputedStyle(s).display === 'none'; }, {timeout: 20000}); await sleep(300);
    await p.click('.lform input[name=p]', {clickCount: 3}); await p.type('.lform input[name=p]', n); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 40000}); await sleep(900);
    await p.evaluate(() => { document.querySelectorAll('dialog.sheet').forEach(x => x.close()); }); await p.addStyleTag({content: '*{animation:none!important;transition:none!important}'});
  };
  const seed = () => p.evaluate(async () => {   // what the server writes for this person
    const l = (await DPStore.list('rains')).filter(x => x.site === 'DA' && x.d === DP.today()), id = l[0].id, at = Date.now() - 3e5, mg = App.isMgmt();
    await DPStore.set('rains', id, {mm: 12.5, at, photos: DPStore.del()});
    const go = (site, d) => mg ? {page: 'weather', params: {site, day: d}} : {page: 'home', params: {rain: site + '_' + d}}, old = DP.addDays(DP.today(), -40);
    const add = (o, t) => DPStore.add('notifs', {to: App.user.uid, kind: 'rainNew', from: 'u_demo_w1', fromName: 'Aung Ko', at: t, read: false, srv: true, push: 'now', data: o});
    const n1 = await add({s: App.siteName('DA'), mm: 12.5, rat: at, ph: 1, ...go('DA', DP.today())}, Date.now() - 2e5);
    const n2 = await add({s: App.siteName('DB'), mm: 0, rat: at - 864e5, vd: 1, ...go('DB', old)}, Date.now() - 1e5);
    return {id, n1, n2, tm: DPUI.fmt.time(at), dt: DPUI.fmt.dt(at - 864e5), old};
  });
  const bell = async () => { await p.evaluate(() => document.querySelector('[data-bell]').click()); await sleep(400); };
  const over = () => p.evaluate(() => { const o = []; document.querySelectorAll('[data-body] *, dialog[open] *, .nf-set *, [data-mynf] *').forEach(e => { const r = e.getBoundingClientRect(); if (!r.width) return; let s = e.parentElement; while (s && s !== document.body && !/(auto|scroll|hidden)/.test(getComputedStyle(s).overflowX)) s = s.parentElement; if (r.right > innerWidth + 1 && (!s || s === document.body)) o.push(e.className + ' ' + (e.textContent || '').slice(0, 20)); }); return o.slice(0, 5); });
  const shot = async n => { const o = await over(); chk(n + ': nothing past the edge', !o.length, o); await p.screenshot({path: `${OUT}/rn-${name}-${n}.png`}); };

  await p.goto(`${BASE}/management/index.html`); await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); });
  for (const [app, phone] of [['management', '123456789'], ['workers', '120000002']]) {
    await login(app, phone); if (app === 'workers') { await p.evaluate(() => DP.setLang('zh-Hans')); await sleep(500); await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]')); await p.addStyleTag({content: '*{animation:none!important;transition:none!important}'}); }
    const S = await seed(); await sleep(300); await bell();
    const texts = await p.evaluate(() => [...document.querySelectorAll('.nfi-t')].slice(0, 2).map(x => x.textContent));
    chk(app + ' bell: garden, mm, who, when, photo', texts[1] === `示范园 A 雨量 12.5 毫米，Aung Ko ${S.tm} 填，1 张照片`, texts);
    chk(app + ' bell: another day is written with its day', texts[0] === `示范园 B 雨量 0 毫米，Aung Ko ${S.dt} 填，有视频`, texts);
    await shot(app + '-bell');
    await p.evaluate(id => document.querySelector(`[data-nf="${id}"]`).click(), S.n1); await sleep(1500);
    const open = () => p.evaluate(() => { const d = document.querySelector('dialog.sheet[open]'); return {t: d ? d.textContent : '', img: d ? d.querySelectorAll('.r-rec img').length : 0, n: document.querySelectorAll('dialog.sheet[open]').length, hash: location.hash}; });
    let o = await open(); chk(app + ' opens that garden and day', o.n === 1 && o.t.includes('示范园 A') && o.t.includes('12.5 毫米') && o.t.includes('Aung Ko'), o);
    chk(app + ' the address forgets the notice (refresh does not open it again)', !/day=|rain=/.test(o.hash), o.hash);
    await p.evaluate((id, u) => DPStore.set('rains', id, {photos: {a: {url: u, at: 1}}}), S.id, PX); await sleep(500);
    const o2 = await open(); chk(app + ' a photo that arrives shows by itself', o2.img === o.img + 1 && o2.n === 1, [o.img, o2.img, o2.n]);
    await shot(app + '-day'); await p.evaluate(() => document.querySelector('dialog.sheet[open] [data-x]').click()); await sleep(200);
    await bell(); await p.evaluate(id => document.querySelector(`[data-nf="${id}"]`).click(), S.n2); await sleep(1500);
    o = await open(); chk(app + ' an older day opens too', o.n === 1 && o.t.includes('示范园 B') && !o.t.includes('12.5 毫米'), o); await p.evaluate(() => document.querySelector('dialog.sheet[open] [data-x]').click()); await sleep(200);
    chk(app + ' read notices are marked', await p.evaluate(async ids => (await DPStore.list('notifs')).filter(n => ids.includes(n.id)).every(n => n.read), [S.n1, S.n2]));
    // the address a tapped phone alert opens, from a cold start
    await p.goto('about:blank'); await p.goto(`${BASE}/${app}/index.html` + (app === 'workers' ? `#/home?rain=DA_${await today()}` : `#/weather?site=DA&day=${await today()}`)); await p.waitForFunction(() => window.App && App.user && document.querySelector('dialog.sheet[open] .r-rec'), {timeout: 20000}).then(() => chk(app + ' phone alert opens the day from a cold start', true), e => chk(app + ' phone alert opens the day from a cold start', false, e.message));
    await p.evaluate(() => document.querySelectorAll('dialog.sheet[open]').forEach(d => d.close())); await p.addStyleTag({content: '*{animation:none!important;transition:none!important}'});
    if (app === 'management') {   // a real reading typed in with a photo: the photo is in the record from the first write, so the notice can count it
      await p.evaluate(() => { DPRainLog.open({site: 'DC'}); }); await sleep(600); await (await p.$('dialog.sheet[open] input[data-m=lib]')).uploadFile(`${OUT}/rn-${name}-management-bell.png`); await sleep(500);
      await p.type('dialog.sheet[open] [data-in]', '7.5'); await p.click('dialog.sheet[open] [data-save]'); await sleep(1200);
      const r = await p.evaluate(async () => { const y = document.querySelector('dialog[open] [data-a=yes]'); if (y) { y.click(); await new Promise(r => setTimeout(r, 900)); } return (await DPStore.list('rains')).filter(x => x.site === 'DC' && x.mm === 7.5 && x.by === App.user.uid).map(x => [Object.keys(x.photos || {}).length, !!x.video]); });
      chk('a new reading carries its photo', r.length === 1 && r[0][0] === 1 && !r[0][1], r); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    }
    // 我的通知
    await p.evaluate(() => App.go('mynotifs')); await sleep(700);
    chk(app + ' 我的通知 has the switch, on', await p.evaluate(() => { const x = document.querySelector('[data-nk=rainNew]'); return !!x && x.checked && x.closest('.nf-me').textContent.includes('收雨量通知'); }));
    await p.evaluate(() => { const x = document.querySelector('[data-nk=rainNew]'); x.closest('.nf-me').scrollIntoView({block: 'center'}); x.click(); }); await sleep(400);
    chk(app + ' switching it off is kept', await p.evaluate(() => (App.user.notifOff || []).includes('rainNew') && !document.querySelector('[data-nk=rainNew]').checked)); await shot(app + '-my');
    await p.evaluate(() => document.querySelector('[data-nk=rainNew]').click()); await sleep(300);
    if (app === 'management') {
      await p.evaluate(() => App.go('settings', {tab: 'notif'})); await sleep(900);
      const row = await p.evaluate(() => { const r = [...document.querySelectorAll('.nf-row')].find(x => x.textContent.includes('收雨量通知')); r.scrollIntoView({block: 'center'}); return {v: [...r.querySelectorAll('select')].map(x => x.dataset.r + x.value).join(), na: r.querySelectorAll('.nf-na').length}; }); await sleep(300);
      chk('设定 row: managers and management on, workers cannot', row.v === 'manageron,managementon' && row.na === 1, row);
      const hd = await p.evaluate(() => { const r = document.querySelector('.nf-head').getBoundingClientRect(), t = document.querySelector('.top').getBoundingClientRect(), e = document.querySelector('.nf-head b:last-child').getBoundingClientRect(); const at = document.elementFromPoint(e.x + e.width / 2, e.y + e.height / 2); return {top: Math.round(r.top), bar: Math.round(t.bottom), seen: !!at && !!at.closest('.nf-head')}; });
      chk('role names stay under the top bar', hd.seen && Math.abs(hd.top - hd.bar) <= 1, hd); await shot('settings');
    }
    if (app === 'management') { await p.evaluate(() => DP.login.out()); await sleep(600); }
    else if (name === 'phone' || name === 'phone-s') for (const l of ['zh-Hant', 'en', 'ms', 'my', 'id', 'vi', 'th', 'km', 'bn', 'ne']) {   // a manager may use any of the 11 languages
      await p.evaluate(l => DP.setLang(l), l); await sleep(300); await p.waitForFunction(l => window.App && App.user && DP.lang === l && document.querySelector('[data-bell]'), {timeout: 15000}, l); await sleep(500); await p.evaluate(() => App.go('home')); await sleep(300); await bell();
      const x = await p.evaluate(() => [...document.querySelectorAll('.nfi-t')].slice(0, 2).map(e => e.textContent)); chk(l + ' words', x.length === 2 && x.every(s => s.includes('Aung Ko') && !/[{}]|nf_|undefined/.test(s)), x); const ov = await over(); chk(l + ' fits', !ov.length, ov); report.push(`${name}: ${l}: ${x.join(' | ')}`);
      await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    }
  }
  await c.close();
};
const today = async () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
(await Promise.allSettled(sizes.map(one))).forEach((r, i) => { if (r.reason) { bad++; report.push(`${sizes[i][0]}: stopped ${r.reason.message}`); } });
await b.close(); fs.writeFileSync(`${OUT}/rain-notice.txt`, report.join('\n')); console.log(report.join('\n')); console.log(bad ? bad + ' BAD' : 'all ok'); process.exit(bad ? 1 : 0);
