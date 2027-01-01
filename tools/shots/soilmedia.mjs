// 土壤 readings take photos and a video (Bryan 01-01 call: "跟那个雨量的一样"), videos at most 10 seconds, and 填雨量 videos are
// 10 seconds now too. Demo data only: fill in a reading with a photo, then open it again and see the photo; the list marks it.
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
for (const [app, name, w, h, touch] of [['management', 'computer', 1440, 900, false], ['workers', 'phone', 390, 844, true]]) {
  const p = await b.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  const tag = `${app} ${name}`, pic = n => `${OUT}/soilmedia-${app}-${name}-${n}.png`;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app);
    const img = `${OUT}/tiny-${app}.png`; await p.screenshot({path: img, clip: {x: 0, y: 0, width: 120, height: 90}});
    await p.evaluate(() => App.go('measure', {mode: 'one', site: 'DA'})); await sleep(1500);
    await p.$eval('[data-add]', e => e.click()); await sleep(900);
    let m = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); const x = d && d.querySelector('[data-med]'); return {box: !!x, hint: x ? x.textContent : '', inputs: x ? x.querySelectorAll('input[type=file]').length : 0}; });
    chk(m.box && /10 秒/.test(m.hint) && m.inputs >= 1, `${tag} 新增记录: photo and video box, video 10 seconds at most`, JSON.stringify(m));
    const inp = await p.$('dialog[open] [data-med] input[data-m="lib"]'); await inp.uploadFile(img); await sleep(1500);
    m = await p.evaluate(() => document.querySelectorAll('dialog[open] [data-med] .th img').length);
    chk(m === 1, `${tag} the picked photo shows before saving`, String(m));
    await p.evaluate(() => { const d = document.querySelector('dialog[open]'); const i = d.querySelector('input[name^="v_"]'); i.value = '6.1'; i.dispatchEvent(new Event('input', {bubbles: true})); d.querySelector('[name=note]').value = '照片测试'; });
    await p.evaluate(() => { const d = document.querySelector('dialog[open]'); d.scrollTop = 0; }); await p.screenshot({path: pic('1-new-with-photo')});
    await p.$eval('dialog[open] [data-ok]', e => e.click()); await sleep(2500);
    const row = await p.evaluate(() => { const r = [...document.querySelectorAll('[data-r]')].find(x => x.querySelector('.ms-media')); return r ? r.dataset.r : ''; });
    chk(!!row, `${tag} the list marks the reading that has a photo`, row);
    if (row) { await p.evaluate(id => document.querySelector(`[data-r="${id}"]`).click(), row); await sleep(1200);
      const o = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.querySelectorAll('img').length : -1; });
      chk(o >= 1, `${tag} opening the reading again shows its photo`, String(o));
      await p.screenshot({path: pic('2-open-with-photo')}); await p.keyboard.press('Escape'); await sleep(500); }
    // 填雨量: 10 seconds too
    await p.evaluate(() => App.go('rain')); await sleep(1800);
    const rh = await p.evaluate(() => { const x = document.querySelector('.r-med'); return x ? x.textContent : ''; });
    chk(/10 秒/.test(rh) && !/15 秒/.test(rh), `${tag} 填雨量: video 10 seconds at most`, rh.slice(0, 60));
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/soilmedia-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
