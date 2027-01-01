// The box where a question for 「问我」 is typed (Bryan 01-01: new lines). Demo gardens, the AI is a stand-in, both apps, phone, tablet, computer.
//   node tools/check/ask-box.mjs            Chrome, or  ENGINE=webkit  for Safari's engine
import * as pw from 'playwright';
import fs from 'fs';
const EN = process.env.ENGINE || 'chromium', OUT = 'shots-out', BASE = process.env.BASE || 'http://localhost:8080'; fs.mkdirSync(OUT, {recursive: true});
const b = await pw[EN].launch(process.env.CHROME ? {executablePath: process.env.CHROME, args: (process.env.CARGS || '--no-sandbox').split(' ')} : {});
const w = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const rep = [];
const sizes = [['phone', 402, 874, true], ['ipad', 820, 1180, true], ['ipadwide', 1180, 820, true], ['computer', 1440, 900, false], ['narrow', 640, 800, false]];
for (const app of ['management', 'workers']) for (const [name, W, H, touch] of sizes) {
  const c = await b.newContext({viewport: {width: W, height: H}, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch}), p = await c.newPage(), tag = `${EN} ${app} ${name}`;
  const is = (n, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); if (!ok) bad++; rep.push(`${ok ? 'OK ' : 'BAD'} ${tag}: ${n}${ok ? '' : ' ' + JSON.stringify(a) + ' wanted ' + JSON.stringify(e)}`); };
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag}: page error ${e.message}`); });
  await p.addInitScript(() => { window.__n = []; window.DPAskCall = async d => { if (d.op === 'read') { window.__ph = d.photos; return {orders: [{date: '3/4-12', garden: '示范园 A', work: '喷药', rounds: '', items: [{name: '707', amount: '3', unit: 'liter', per: '一天'}]}], other: ''}; } if (d.op === 'ask') window.__n.push(d.q); return {calls: [{name: 'cannot', args: {why: 'hello', say: '回答 ' + window.__n.length + '。' + '这是一段比较长的回答，'.repeat(6)}}]}; }; });
  await p.goto(`${BASE}/${app}/index.html`); await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload();
  await p.waitForSelector('.lform input[name=p]', {timeout: 30000}); await w(900); await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary'); await p.waitForSelector('.otp input'); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), null, {timeout: 40000}); await w(1200);
  await p.addStyleTag({content: '.demo-note,.demobar,.demo-strip,dialog.version{display:none!important}'});
  await p.evaluate(async () => { await App.setFeats('askMe', {[App.user.uid]: true}); await App.setFeats('askData', {[App.user.uid]: true}); }); await w(500);
  await p.click('.qa-pill'); await p.waitForSelector('.qa-box textarea'); await w(400);
  const T = '.qa-box textarea', val = () => p.inputValue(T), sent = () => p.evaluate(() => window.__n.length), hi = () => p.evaluate(() => { const t = document.querySelector('.qa-box textarea'), x = document.querySelector('.qa-box'), g = x.querySelector('[type=submit]').getBoundingClientRect(), r = x.getBoundingClientRect(); return {h: t.offsetHeight, box: Math.round(r.height), low: Math.round(r.bottom - g.bottom), scroll: t.scrollHeight > t.clientHeight + 1, in: r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1}; });
  is('one line at first', await hi(), {h: 42, box: 52, low: 5, scroll: false, in: true});
  await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-0.png`});
  await p.click(T); await p.keyboard.type('现在几度？'); await p.keyboard.press('Shift+Enter'); await p.keyboard.type('明天会下雨吗？');
  is('Shift + Enter makes a new line', await val(), '现在几度？\n明天会下雨吗？'); is('not sent', await sent(), 0); is('two lines high', (await hi()).h, 64);
  // picking a word in an input method: that Enter never sends
  await p.evaluate(() => { const t = document.querySelector('.qa-box textarea'), k = o => { const e = new KeyboardEvent('keydown', {key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, ...o}); if (o.kc) Object.defineProperty(e, 'keyCode', {get: () => o.kc}); return t.dispatchEvent(e); };
    t.dispatchEvent(new CompositionEvent('compositionstart', {bubbles: true})); window.__a = [k({isComposing: true}), (t.dispatchEvent(new CompositionEvent('compositionend', {bubbles: true, data: '雨'})), k({kc: 229}))]; });
  is('Enter that picks a word is left alone', [await p.evaluate(() => window.__a), await sent()], [[true, true], 0]);
  if (EN === 'chromium') { const s = await c.newCDPSession(p); await s.send('Input.imeSetComposition', {text: 'ming', selectionStart: 4, selectionEnd: 4}); await s.send('Input.dispatchKeyEvent', {type: 'rawKeyDown', key: 'Process', code: 'Enter', windowsVirtualKeyCode: 229}); await s.send('Input.insertText', {text: '明'}); is('a real input method: not sent, the word is in', [(await val()).endsWith('明'), await sent()], [true, 0]); await p.keyboard.press('Backspace'); }
  if (touch) { await p.keyboard.press('Enter'); is('return key: a new line', [(await val()).split('\n').length, await sent()], [3, 0]); await p.keyboard.type('后天呢？'); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-1.png`}); await p.tap('.qa-box [type=submit]'); }
  else { await p.keyboard.type('后天呢？'); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-1.png`}); await p.keyboard.press('Enter'); }
  await w(500); is('sent once, one line for the AI', await p.evaluate(() => window.__n), [touch ? '现在几度？ 明天会下雨吗？ 后天呢？' : '现在几度？ 明天会下雨吗？后天呢？']);
  is('empty and one line again', [await val(), (await hi()).h], ['', 42]); is('shown with its lines', await p.evaluate(() => [...document.querySelectorAll('.qa-u')].pop().innerText.split('\n').length), touch ? 3 : 2);
  // nothing typed, or only empty lines: nothing goes out
  await p.click(T); if (!touch) { await p.keyboard.press('Enter'); is('Enter on an empty box does nothing', [await val(), await sent()], ['', 1]); }
  await p.keyboard.press('Shift+Enter'); await p.keyboard.press('Shift+Enter'); await p.keyboard.press('Control+Enter'); is('only empty lines: not sent', await sent(), 1); await p.fill(T, '');
  // a long talk, then a long question: about five lines, then it scrolls inside; the last answer stays in sight
  for (let i = 0; i < 5; i++) { await p.evaluate(i => DPAskUI.ask('问题 ' + i), i); } await p.evaluate(() => { const e = document.querySelector('.qa-b'); e.scrollTop = e.scrollHeight; }); await p.click(T);
  const gap = () => p.evaluate(() => { const r = [...document.querySelectorAll('.qa-b .qa-r')].pop().getBoundingClientRect(), f = document.querySelector('.qa-f').getBoundingClientRect(); return f.top >= r.bottom - 1; });
  for (let i = 1; i < 9; i++) { await p.keyboard.type('第 ' + i + ' 行'); await p.keyboard.press('Shift+Enter'); } await w(100);
  const l = await hi(); is('five lines and a bit, scrolls inside, button at the bottom', [l.h, l.scroll, l.low, l.in], [130, true, 5, true]); is('the last answer is still in sight', await gap(), true);
  is('the line being typed is in sight', await p.evaluate(() => { const t = document.querySelector('.qa-box textarea'); return t.scrollTop + t.clientHeight >= t.scrollHeight - 12; }), true); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-2.png`});
  if (name === 'phone') {   // the phone's keyboard (336 high) comes up under the full box
    await p.evaluate(() => { document.querySelector('.qa-b').scrollTop = 1e6; Object.defineProperty(visualViewport, 'height', {configurable: true, get: () => window.__kb ? innerHeight - 336 : innerHeight}); window.__kb = 1; visualViewport.dispatchEvent(new Event('resize')); }); await w(200);
    is('above the keyboard, with the last answer', await p.evaluate(() => { const f = document.querySelector('.qa-f').getBoundingClientRect(), r = [...document.querySelectorAll('.qa-b .qa-r')].pop().getBoundingClientRect(), b = document.querySelector('.qa-b').getBoundingClientRect(); return [f.bottom <= innerHeight - 335, r.bottom <= f.top + 1, b.height > 60]; }), [true, true, true]); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-3.png`});
    await p.evaluate(() => { window.__kb = 0; visualViewport.dispatchEvent(new Event('resize')); }); await w(200);
  }
  await p.fill(T, '字'.repeat(299)); await p.click(T); await p.keyboard.press('End'); await p.keyboard.press('Shift+Enter'); await p.keyboard.type('多'); is('300 characters at most', (await val()).length, 300);
  await p.keyboard.press(EN === 'webkit' ? 'Meta+Enter' : 'Control+Enter'); await w(400); is('Ctrl or Command + Enter sends too', [await sent(), await val()], [7, '']);
  // photos (Bryan 01-01): chosen, one taken out, sent, read, 新工作 filled in; this engine really makes them smaller
  { const big = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1500; c.height = 3200; const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, 1500, 3200); g.fillStyle = '#fff'; g.font = '90px sans-serif'; g.fillText('3/4-12 707 3liter', 60, 300); return c.toDataURL('image/png').split(',')[1]; }), f = {name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(big, 'base64')};
    if (touch) { await p.tap('.qa-add'); is('menu of the camera', await p.evaluate(() => [...document.querySelectorAll('.qa-mn label')].filter(x => x.getClientRects().length).length), 2); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-5menu.png`}); await p.tap('.qa-h b'); } else is('no menu on a computer', await p.evaluate(() => getComputedStyle(document.querySelector('.qa-mn')).display), 'none');
    await p.setInputFiles('.qa-mn [data-lib]', [f, f]); await p.waitForFunction(() => document.querySelectorAll('.qa-ths .th img').length === 2, null, {timeout: 20000}); await w(200); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-6photos.png`}); await p.click('.qa-ths .rm'); is('one taken out', await p.evaluate(() => document.querySelectorAll('.qa-ths .th').length), 1);
    is('the row of photos stays inside', await p.evaluate(() => { const r = document.querySelector('.qa-ths').getBoundingClientRect(), x = document.querySelector('.qa-f').getBoundingClientRect(); return r.right <= x.right && r.left >= x.left; }), true);
    await p.click('.qa-box [type=submit]'); await p.waitForFunction(() => !DPAskUI.busy() && DPAskUI.talk().slice(-1)[0].orders, null, {timeout: 15000}); await w(400);
    is('sent as one JPEG, made smaller', await p.evaluate(() => new Promise(r => { const i = new Image(); i.onload = () => r([window.__ph.length, window.__ph[0].slice(0, 4), i.height]); i.src = 'data:image/jpeg;base64,' + window.__ph[0]; })), [1, '/9j/', 1600]); is('the row is gone, the photo is in the talk', await p.evaluate(() => [document.querySelector('.qa-ths').hidden, document.querySelectorAll('.qa-up img').length]), [true, 1]); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-7read.png`});
    is('kept on this device', await p.evaluate(() => new Promise(r => { const q = indexedDB.open('dp-ask'); q.onsuccess = () => { const g = q.result.transaction('talk').objectStore('talk').getAll(); g.onsuccess = () => r(g.result.filter(x => x.pics && x.orders).length); }; })), 1);
  }
  await p.evaluate(() => DPAskUI.shut()); await p.click('.qa-pill'); await w(300);
  if (app === 'management' && name === 'phone') for (const g of ['en', 'ms', 'zh-Hant']) { await p.evaluate(l => DP.setLang(l), g); await w(900); if (!await p.$('.qa-box')) await p.evaluate(() => DPAskUI.open()); await w(300); is('one line in ' + g, (await hi()).h, 42); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-${g}.png`}); }
  if (app === 'workers' && name === 'phone') for (const g of ['my', 'km', 'th', 'ne', 'bn', 'vi', 'id']) { await p.evaluate(l => DP.setLang(l), g); await w(900); if (!await p.$('.qa-box')) await p.evaluate(() => DPAskUI.open()); await w(300); is('one line in ' + g, (await hi()).h, 42); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-${g}.png`}); }
  // how to use the app: the button goes to the place, with the yellow ring around what has to be pressed
  await p.evaluate(() => DP.setLang('zh-Hans')); await w(900);
  for (const [a, where] of app === 'management' ? [[{topic: 'person_add'}, ''], [{topic: 'person_permission', person: 'Ali', permission: 'map'}, 'dialog[open] [data-po="map"]'], [{topic: 'role_permissions', role: 'manager', permission: 'reports'}, '[data-p="reports"][data-r="manager"]'], [{topic: 'ask_limit'}, '.qa-lim .qa-st']] : [[{topic: 'my_language'}, 'select'], [{topic: 'problem_report'}, '']]) {
    await p.evaluate(a => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); App.go(App.cfg.home(App.user)); window.DPAskCall = async () => ({calls: [{name: 'how_to', args: a}], left: 9}); }, a); await w(300);
    await p.evaluate(async () => { if (!document.querySelector('.qa-b')) DPAskUI.open(); await DPAskUI.ask('怎样做？'); }); await w(300); await p.evaluate(() => [...document.querySelectorAll('[data-how]')].pop().click()); await w(2500);
    const o = await p.evaluate(() => { const r = document.querySelector('.qa-ring:not([hidden])'), q = r && r.getBoundingClientRect(), g = r && document.querySelector('.qa-tag').getBoundingClientRect(); return {ring: !!r, in: !!r && q.top > -12 && q.bottom < innerHeight + 12 && q.left > -12 && q.right < innerWidth + 12 && g.left >= 0 && g.right <= innerWidth && g.top >= 0 && g.bottom <= innerHeight, dlg: !!document.querySelector('dialog[open]:not(.qa)')}; });
    if (where) is('ring for ' + a.topic, [o.ring, o.in], [true, true]); else is('opened for ' + a.topic, o.dlg || o.ring || await p.evaluate(() => location.hash !== '#/home'), true); await p.screenshot({path: `${OUT}/${EN}-${app}-${name}-how-${a.topic}.png`});
  }
  await c.close();
}
await b.close(); rep.push(bad ? bad + ' bad' : 'ask box ok'); fs.writeFileSync(`${OUT}/ask-box-${EN}.txt`, rep.join('\n') + '\n'); console.log(rep.filter(x => !x.startsWith('OK')).join('\n')); process.exit(bad ? 1 : 0);
