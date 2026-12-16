// Look check: phone pictures of the 用量记录 card (bars, settings, circle, by day), new task step 3, the task list and the people list (demo data).
import puppeteer from 'puppeteer-core';
import fs from 'fs';
fs.mkdirSync('shots-out', {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const p = await b.newPage();
await p.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
p.on('pageerror', e => console.log('pageerror', e.message));
await p.goto('http://localhost:8080/management/index.html', {waitUntil: 'networkidle0'});
await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
await p.type('.lform input[name=p]', '120000011'); await p.click('.lform button.primary');
await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1000);
await p.evaluate(async () => { const site = App.mySites()[0], it = App.stockItems, t = DP.today(), m = t.slice(0, 7);
  for (const [i, q, d] of [[0, 22, t], [0, 5, m + '-02'], [1, 9, m + '-05'], [2, 6, t], [3, 3, m + '-03']]) await DPStore.add('stockMoves', {item: it[i].id, qty: q, dir: 'out', date: d, site, at: Date.now()});
  await DPStore.set('users', App.user.uid, {}); });
await p.evaluate(() => App.go('people')); await sleep(1500); await p.screenshot({path: 'shots-out/people.png'});
await p.evaluate(() => App.go('dash')); await sleep(2000);
const shotCard = async n => { const e = await p.$('[data-w="stock"]'); await e.evaluate(x => x.scrollIntoView({block: 'start'})); await sleep(300); await e.screenshot({path: `shots-out/${n}.png`}); };
await shotCard('u-bar');
const tap = async sel => { await p.waitForSelector(sel, {timeout: 8000}); await p.$eval(sel, e => e.click()); };
await tap('[data-ucfg]'); await sleep(300); await shotCard('u-cfg');
await tap('[data-ut="ring"]'); await sleep(300); await tap('[data-ucfg]'); await sleep(300); await shotCard('u-ring');
await tap('[data-ucfg]'); await sleep(200); await tap('[data-ut="day"]'); await sleep(200); await tap('[data-uc="multi"]'); await sleep(200); await tap('[data-ucfg]'); await sleep(300); await shotCard('u-day');
await p.evaluate(() => App.go('newtask')); await sleep(1200); await p.click('[data-ty="water"]'); await sleep(800);
const s3 = await p.$('[data-step="3"]'); await s3.evaluate(x => x.scrollIntoView({block: 'start'})); await sleep(300); await s3.screenshot({path: 'shots-out/step3.png'});
await p.evaluate(() => App.go('tasks', {range: 'week'})); await sleep(1500); await p.screenshot({path: 'shots-out/tasks.png'});
// 375-wide phone (Bryan's iPhone): usage card with a set height (it scrolls inside), and the task list's first day row
await p.setViewport({width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
await p.evaluate(() => App.go('dash')); await sleep(2000);
await p.evaluate(() => { const c = document.querySelector('[data-w="stock"]'); c.classList.add('fixed'); c.style.height = '460px'; c.scrollIntoView({block: 'start'}); window.scrollBy(0, -70); });
await sleep(500); await p.screenshot({path: 'shots-out/u-fixed.png'});
await p.evaluate(() => App.go('tasks', {range: 'week'})); await sleep(1500); await p.screenshot({path: 'shots-out/tasks375.png'});
// materials editor (English, like Bryan's phone): list open with nothing typed, then after typing
await p.evaluate(async () => { for (const n of ['Alika', 'Carbit C', 'Boroplus', 'Alitte']) { const id = await DPStore.add('stockItems', {name: n, kind: 'pesticide', unit: 'bottle', low: null, recipe: ''}); App.stockItems = [...App.stockItems, {id, name: n, kind: 'pesticide', unit: 'bottle'}]; }
  await DP.setLang('en'); TaskMats.editSheet({id: 'look', type: 'spray', date: DP.today(), mats: []}); });
await sleep(800); await p.click('[data-mn]'); await sleep(900); await p.screenshot({path: 'shots-out/mats-open.png'});
await p.type('[data-mn]', 'al'); await sleep(500); await p.screenshot({path: 'shots-out/mats-typed.png'});
await p.click('.msug [data-pick]'); await sleep(500); await p.screenshot({path: 'shots-out/mats-picked.png'});
// 用量记录 bars (Bryan 20:43: must look good on every device): purple like his phone, numbers on and off, phone / tablet / desktop
await p.keyboard.press('Escape'); await sleep(300);
await p.evaluate(async () => { await DP.setLang('zh-Hans'); const k = 'dp.usageView.' + App.user.uid; const v = {type: 'bar', color: 'purple', nums: true}; localStorage.setItem(k, JSON.stringify(v)); await DPStore.set('prefs', App.user.uid, {usageView: v}); });
for (const [w, h, n] of [[375, 812, 'ub-phone'], [820, 1180, 'ub-tablet'], [1366, 900, 'ub-desk']]) {
  await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: w < 1000, hasTouch: w < 1000});
  await p.evaluate(() => App.go('dash')); await sleep(1800); await shotCard(n);
}
await p.setViewport({width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
await p.evaluate(async () => { const k = 'dp.usageView.' + App.user.uid, v = {type: 'bar', color: 'multi', nums: false}; localStorage.setItem(k, JSON.stringify(v)); await DPStore.set('prefs', App.user.uid, {usageView: v}); App.go('dash'); }); await sleep(1800); await shotCard('ub-nonum');
// 新工作 page on a 375-wide phone (a check flagged a possible overlap: type buttons, month buttons, names)
for (const lg of ['zh-Hans', 'en']) {
  await p.setViewport({width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  await p.evaluate(async l => { await DP.setLang(l); App.go('newtask'); }, lg); await sleep(1500);
  await p.screenshot({path: `shots-out/nt-${lg}-1.png`, fullPage: true});
  await tap('[data-ty="spray"]'); await sleep(900);
  await p.screenshot({path: `shots-out/nt-${lg}-2.png`, fullPage: true});
}
await b.close();
