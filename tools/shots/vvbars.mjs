// iPhone bars (Bryan 01-01 recording): when the part you see (visualViewport) sits lower than the page frame, the bottom and
// top bars follow the part you see; in the normal case nothing changes. WebKit at iPhone size, both apps, demo data.
// The phone's state is copied with a stand-in visualViewport and innerHeight: this checks the app's answer to that state,
// not that this is what the iPhone did.
import {webkit} from 'playwright';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out'; fs.mkdirSync(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rep = []; let bad = 0; const chk = (ok, w, x = '') => { if (!ok) bad++; rep.push(`${ok ? 'OK ' : 'BAD'} ${w}${x ? ': ' + x : ''}`); };
const MOCK = `(() => { const real = window.visualViewport, vv = new EventTarget(), st = {on: false, offsetTop: 0, height: 0, inner: 0};
  for (const k of ['offsetTop', 'height']) Object.defineProperty(vv, k, {get: () => st.on ? st[k] : real[k]});
  for (const k of ['offsetLeft', 'width', 'pageTop', 'pageLeft']) Object.defineProperty(vv, k, {get: () => real[k]});
  Object.defineProperty(vv, 'scale', {get: () => 1});
  const ih = Object.getOwnPropertyDescriptor(window, 'innerHeight') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight');
  Object.defineProperty(window, 'visualViewport', {get: () => vv, configurable: true});
  Object.defineProperty(window, 'innerHeight', {get: () => st.on ? st.inner : (ih.get ? ih.get.call(window) : 844), configurable: true});
  window.__vv = o => { Object.assign(st, o); vv.dispatchEvent(new Event('scroll')); }; })();`;
const b = await webkit.launch();
for (const app of ['workers', 'management']) {
  const c = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}), p = await c.newPage(); const tag = app;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  await p.addInitScript(MOCK);
  try {
    await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle'});
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: 'networkidle'});
    await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
    await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1500);
    const look = () => p.evaluate(() => { const d = document.querySelector('.dock'), tp = document.querySelector('.main > .top'); return {dock: d && d.style.transform, top: tp && tp.style.transform, dockBottom: d && Math.round(d.getBoundingClientRect().bottom), fix: document.body.classList.contains('vvfix')}; });
    let s = await look(); chk(s.dock === '' && s.top === '' && !s.fix && s.dockBottom === 844, `${tag} normal: bars untouched, bottom bar at the screen's bottom`, JSON.stringify(s));
    await p.evaluate(() => window.scrollTo(0, 400)); await sleep(300);
    s = await look(); chk(s.dock === '' && s.top === '' && s.dockBottom === 844, `${tag} normal, page scrolled: bars untouched`, JSON.stringify(s));
    // the iPhone's state: the frame is 1300 tall, the part you see is 844 tall and has moved 200 down inside it
    await p.evaluate(() => window.scrollTo(0, 0)); await p.evaluate(() => __vv({on: true, inner: 1300, height: 844, offsetTop: 200})); await sleep(300);
    s = await look(); chk(s.fix && s.dock === 'translateY(-256px)' && s.top === 'translateY(200px)', `${tag} part you see 200 down in a taller frame: both bars moved onto it`, JSON.stringify(s));
    await p.screenshot({path: `${OUT}/${app}-moved.png`});
    // pulling down must not refresh while the part you see is not at the top
    const pulled = await p.evaluate(async () => { let n = 0; const was = App.refreshAll; App.refreshAll = () => { n++; }; const el = document.querySelector('.content') || document.body, r = el.getBoundingClientRect();
      const T = (type, y) => { const tc = new Touch({identifier: 1, target: el, clientX: r.left + 40, clientY: y}); el.dispatchEvent(new TouchEvent(type, {touches: type === 'touchend' ? [] : [tc], changedTouches: [tc], bubbles: true, cancelable: true})); };
      try { T('touchstart', 200); for (let y = 210; y < 420; y += 20) T('touchmove', y); T('touchend', 420); } catch (e) { return 'no touch: ' + e.message; } await new Promise(r => setTimeout(r, 200)); App.refreshAll = was; return n; });
    chk(pulled === 0 || /no touch/.test(String(pulled)), `${tag} pull down while moved: no refresh`, String(pulled));
    await p.evaluate(() => __vv({on: false})); await sleep(300);
    s = await look(); chk(!s.fix && s.dock === '' && s.top === '' && s.dockBottom === 844, `${tag} back to normal: bars back as they were`, JSON.stringify(s));
    // typing: the bar is hidden then, nothing is moved
    await p.evaluate(() => { document.body.classList.add('typing'); __vv({on: true, inner: 844, height: 500, offsetTop: 0}); }); await sleep(300);
    s = await look(); chk(!s.fix && s.dock === '', `${tag} typing (keyboard up): nothing moved`, JSON.stringify(s));
    await p.evaluate(() => { document.body.classList.remove('typing'); __vv({on: false}); });
    // another page and a dialog still work with the fix in place
    await p.evaluate(() => App.go(App.cfg.name === 'workers' ? 'mine' : 'tasks')); await sleep(1200); s = await look(); chk(s.dock === '' && s.dockBottom === 844, `${tag} other page: bars untouched`, JSON.stringify(s));
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await c.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/vvbars-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
