// Photo marking (标注) in a real browser, at phone size, demo data (no Firebase):
//  management app: a problem report with a photo → open the photo → 标注 → circle, arrow and text → 完成:
//   the record keeps the marks and the original, the photo now shows the marked copy; open again: the marks come back
//   and can be changed (delete, undo, redo); clear all → the original photo is back
//  workers app: a new problem report → pick a photo → mark it before sending → send: the report's photo has the marks
// ENGINE=webkit (Safari's engine, iPhone) or chromium
import {webkit, chromium} from 'playwright';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const ENGINE = process.env.ENGINE || 'webkit';
const report = [], bad = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await (ENGINE === 'chromium' ? chromium : webkit).launch();

// a test photo: sky, ground and a "trunk", 1200 x 900
const makePhoto = () => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 900); gr.addColorStop(0, '#9fd3f0'); gr.addColorStop(0.6, '#5d9b4a'); gr.addColorStop(1, '#3f6b2f'); g.fillStyle = gr; g.fillRect(0, 0, 1200, 900);
  g.fillStyle = '#6b4a2b'; g.fillRect(540, 150, 120, 750); g.fillStyle = '#2b1a0c'; g.beginPath(); g.arc(600, 420, 22, 0, 7); g.fill();
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)); };

async function login(p) {
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(600);
  await p.fill('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.locator('.otp input').first().click(); await p.keyboard.type('123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), null, {timeout: 30000}); await sleep(1200);
}
// draws on the editor: from (x1,y1) to (x2,y2), parts of the photo
async function drag(p, a, z) {
  const r = await p.evaluate(() => { const l = document.querySelector('dialog.mk [data-layer]').getBoundingClientRect(); return {x: l.left, y: l.top, w: l.width, h: l.height}; });
  const X = u => r.x + u * r.w, Y = v => r.y + v * r.h;
  await p.mouse.move(X(a[0]), Y(a[1])); await p.mouse.down();
  for (let k = 1; k <= 8; k++) await p.mouse.move(X(a[0] + (z[0] - a[0]) * k / 8), Y(a[1] + (z[1] - a[1]) * k / 8));
  await p.mouse.up(); await sleep(150);
}
const marksOf = (p, id, pid) => p.evaluate(async ([id, pid]) => { const d = await DPStore.get('problems', id); const x = d && d.photos && d.photos[pid]; return x ? {n: (x.marks || []).length, marks: x.marks, hasOrig: !!(x.orig && x.orig.url), same: x.orig ? x.url === x.orig.url : null, url: (x.url || '').slice(0, 30)} : null; }, [id, pid]);

for (const app of ['management', 'workers']) {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: ENGINE !== 'webkit' ? true : undefined, hasTouch: true, geolocation: {latitude: 3.9, longitude: 102.4}, permissions: ['geolocation']});
  const p = await ctx.newPage();
  const log = (...a) => report.push(`${ENGINE} ${app}: ` + a.join(' '));
  const check = (ok, what) => { log(ok ? 'ok' : 'FAIL', what); if (!ok) bad.push(`${ENGINE} ${app}: ${what}`); };
  p.on('pageerror', e => { log('pageerror', e.message); bad.push(`${ENGINE} ${app}: page error ${e.message}`); });
  p.on('dialog', d => d.accept());
  p.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') log('console', m.type(), m.text().slice(0, 300)); });
  try {
    await p.goto(`${BASE}/${app}/index.html`);
    await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload();
    await login(p);
    const shot = n => p.screenshot({path: `${OUT}/${ENGINE}-${app}-${n}.png`});
    if (app === 'management') {
      // a report with one photo
      const {id, pid} = await p.evaluate(async src => {
        const blob = await (new Function('return ' + src)())();
        const id = await DPStore.add('problems', {site: App.mySites()[0], tree: null, kind: 'pest', note: '测试标注', by: App.user.uid, byName: App.user.name, at: Date.now(), status: 'open'});
        const r = await DPPhotos.add('problems', id, new File([blob], 'a.jpg', {type: 'image/jpeg'}));
        return {id, pid: r.id};
      }, makePhoto.toString());
      await p.evaluate(async id => problemDetail({id, ...(await DPStore.get('problems', id))}), id); await sleep(800);
      await p.click('dialog[open] .pt[data-ph]'); await sleep(700);
      check(await p.isVisible('dialog.viewer [data-mark]'), 'photo viewer has the 标注 button');
      await p.click('dialog.viewer [data-mark]');
      await p.waitForFunction(() => { const i = document.querySelector('dialog.mk img'); return i && i.naturalWidth > 0 && !document.querySelector('dialog.mk .mk-load'); }, null, {timeout: 15000});
      await sleep(300); await shot('1-editor-empty');
      await drag(p, [0.42, 0.38], [0.58, 0.56]);                               // circle (the default tool)
      await p.click('dialog.mk [data-t="arrow"]'); await drag(p, [0.85, 0.15], [0.6, 0.42]);
      await p.click('dialog.mk [data-c="#1e88e5"]'); await p.click('dialog.mk [data-t="text"]');
      const r = await p.evaluate(() => { const l = document.querySelector('dialog.mk [data-layer]').getBoundingClientRect(); return {x: l.left + l.width * 0.08, y: l.top + l.height * 0.8}; });
      await p.mouse.click(r.x, r.y); await p.waitForSelector('dialog.mk .mk-ask input'); await p.fill('dialog.mk .mk-ask input', '钻心虫洞'); await p.keyboard.press('Enter'); await sleep(300);
      const n1 = await p.evaluate(() => document.querySelectorAll('dialog.mk .mk-item').length);
      check(n1 === 3, `3 marks in the list after circle, arrow and text (${n1})`);
      await shot('2-editor-marked');
      await p.click('dialog.mk [data-done]');
      await p.waitForFunction(() => !document.querySelector('dialog.mk'), null, {timeout: 15000}); await sleep(800);
      let m = await marksOf(p, id, pid);
      check(m && m.n === 3 && m.hasOrig && m.same === false, `saved: 3 marks, original kept, photo shows the marked copy (${JSON.stringify(m && {n: m.n, hasOrig: m.hasOrig, same: m.same})})`);
      check(m && m.marks.some(x => x.t === 'text' && x.s === '钻心虫洞'), 'the text mark keeps its words');
      check(m && m.marks.every(x => Array.isArray(x.p) && !x.p.some(Array.isArray)), 'marks are saved without a list inside a list (Firestore refuses those)');
      await shot('3-viewer-marked');
      // open again: marks come back; delete one, undo, redo, then done
      await p.click('dialog.viewer [data-mark]');
      await p.waitForFunction(() => { const i = document.querySelector('dialog.mk img'); return i && i.naturalWidth > 0; }, null, {timeout: 15000}); await sleep(300);
      const n2 = await p.evaluate(() => document.querySelectorAll('dialog.mk .mk-item').length);
      check(n2 === 3, `open again: the 3 marks come back (${n2})`);
      await p.click('dialog.mk .mk-item [data-del="1"]'); await p.click('dialog.mk [data-undo]'); await p.click('dialog.mk [data-redo]');
      const n3 = await p.evaluate(() => document.querySelectorAll('dialog.mk .mk-item').length);
      check(n3 === 2, `delete, undo, redo: 2 marks (${n3})`);
      await p.click('dialog.mk [data-done]'); await p.waitForFunction(() => !document.querySelector('dialog.mk'), null, {timeout: 15000}); await sleep(600);
      m = await marksOf(p, id, pid);
      check(m && m.n === 2 && m.marks.every(x => x.t !== 'arrow'), `changed marks saved (${m && m.n})`);
      // the photo grid shows the pen badge
      // clear all: back to the original
      await p.click('dialog.viewer [data-mark]'); await p.waitForSelector('dialog.mk [data-clear]'); await sleep(400);
      await p.click('dialog.mk [data-clear]'); await p.click('dialog[open] [data-ok]'); await sleep(200);
      await p.click('dialog.mk [data-done]'); await p.waitForFunction(() => !document.querySelector('dialog.mk'), null, {timeout: 15000}); await sleep(600);
      m = await marksOf(p, id, pid);
      check(m && m.n === 0 && m.same === true, `clear all: no marks, the original photo is back (${JSON.stringify(m && {n: m.n, same: m.same})})`);
      // cancel with changes asks first; nothing saved
      await p.click('dialog.viewer [data-mark]'); await p.waitForFunction(() => { const i = document.querySelector('dialog.mk img'); return i && i.naturalWidth > 0; }, null, {timeout: 15000}); await sleep(300);
      await drag(p, [0.2, 0.2], [0.4, 0.4]);
      await p.click('dialog.mk [data-cancel]'); await p.waitForSelector('dialog[open] [data-ok]'); await p.click('dialog[open] [data-ok]'); await sleep(500);
      m = await marksOf(p, id, pid);
      check(!(await p.$('dialog.mk')) && m.n === 0, 'cancel after drawing asks, then leaves without saving');
      await p.click('dialog.viewer [data-x]'); await sleep(400);
      await shot('4-report');
    } else {
      // new report from the workers app, photo marked before sending
      await p.evaluate(() => App.go('report')); await sleep(900);
      const buf = Buffer.from(await p.evaluate(async src => { const b = await (new Function('return ' + src)())(); return [...new Uint8Array(await b.arrayBuffer())]; }, makePhoto.toString()));
      await p.setInputFiles('[data-pick] input[type=file]', {name: 'tree.jpg', mimeType: 'image/jpeg', buffer: buf}); await sleep(600);
      check(await p.isVisible('[data-pick] .phm'), 'picked photo has the pen button');
      await shot('1-picked');
      await p.click('[data-pick] .phm');
      await p.waitForFunction(() => { const i = document.querySelector('dialog.mk img'); return i && i.naturalWidth > 0 && !document.querySelector('dialog.mk .mk-load'); }, null, {timeout: 15000});
      await p.click('dialog.mk [data-t="rect"]'); await drag(p, [0.4, 0.3], [0.62, 0.6]);
      await shot('2-editor');
      await p.click('dialog.mk [data-done]'); await p.waitForFunction(() => !document.querySelector('dialog.mk'), null, {timeout: 15000}); await sleep(400);
      check(await p.isVisible('[data-pick] .phm.on'), 'after marking, the pen shows the photo is marked');
      await shot('3-marked');
      await p.click('[data-kinds] [data-k]'); await p.click('form button.primary.lg');
      await p.waitForFunction(() => location.hash.indexOf('report') < 0, null, {timeout: 20000}); await sleep(1200);
      const got = await p.evaluate(async () => { const l = await DPStore.list('problems'); const x = l.sort((a, b) => b.at - a.at)[0]; const ph = Object.values(x.photos || {})[0]; return ph ? {n: (ph.marks || []).length, orig: !!(ph.orig && ph.orig.url), diff: ph.orig ? ph.orig.url !== ph.url : false} : null; });
      check(got && got.n === 1 && got.orig && got.diff, `sent report: its photo has the mark, the marked copy and the original (${JSON.stringify(got)})`);
    }
  } catch (e) { log('ERROR', e.message); bad.push(`${ENGINE} ${app}: ${e.message}`); try { await p.screenshot({path: `${OUT}/${ENGINE}-${app}-error.png`}); } catch (x) {} }
  await ctx.close();
}
await b.close();
fs.appendFileSync(`${OUT}/report.txt`, report.join('\n') + '\n' + (bad.length ? `${ENGINE}: ${bad.length} FAILED\n` + bad.join('\n') : `${ENGINE}: all ok`) + '\n');
console.log(report.join('\n')); console.log(bad.length ? 'FAILED ' + bad.length : 'all ok');
process.exit(bad.length ? 1 : 0);
