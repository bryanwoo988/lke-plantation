// Design pictures for 「一天几轮」 (Bryan 01-01 call). Demo data only, sample figures.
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
const items = p => p.evaluate(async () => { for (const n of ['505', 'Albarol']) if (!App.stockItems.some(i => i.name === n)) { const id = await DPStore.add('stockItems', {name: n, kind: 'pesticide', unit: 'L', low: null, recipe: ''}); App.stockItems = [...App.stockItems, {id, name: n, kind: 'pesticide', unit: 'L'}]; } });
async function fill(p, rows) {
  for (const [i, n, q] of rows) {
    if (i > 0) { await p.$eval('[data-madd]', e => e.click()); await sleep(300); }
    const r = (await p.$$('.mrow'))[i];
    const mn = await r.$('[data-mn]'); await mn.click(); await mn.type(n); await sleep(400);
    const pick = await r.$('.msug [data-pick]'); if (pick) await pick.click(); await sleep(300);
    const mq = await r.$('[data-mq]'); await mq.click(); await mq.type(q); await sleep(200);
  }
  await p.evaluate(() => document.activeElement && document.activeElement.blur()); await sleep(300);
}
const plus = p => p.evaluate(() => document.querySelector('[data-rd="1"]').click());
const shotBox = async (p, file) => { await p.evaluate(() => document.querySelector('.matsbox').scrollIntoView({block: 'center'})); await sleep(500); await p.screenshot({path: `${OUT}/${file}.png`}); };
const lines = p => p.evaluate(() => [...document.querySelectorAll('[data-mline]')].map(x => x.textContent.trim()).join(' | ') + ' || ' + ((document.querySelector('.mrounds') || {}).textContent || '').replace(/\s+/g, ' '));
for (const [app, name, w, h, touch] of [['workers', 'phone', 390, 844, true], ['management', 'computer', 1440, 900, false]]) {
  const p = await b.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  const tag = `${app} ${name}`;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app); await items(p);
    // A. 新工作, one day, 2 rounds
    await p.evaluate(() => App.go('newtask')); await sleep(1400);
    await p.$eval('[data-ty="spray"]', e => e.click()); await sleep(900);
    await p.evaluate(() => { const a = document.querySelector(`[data-cd="${DP.today()}"]`); if (a) a.click(); const pp = document.querySelector('[data-who] .pp'); if (pp) pp.click(); }); await sleep(500);
    await fill(p, [[0, '505', '2'], [1, 'Albarol', '1.5']]);
    await shotBox(p, `rounds-${app}-${name}-1-one-day-1-round`);
    await plus(p); await sleep(400);
    let l = await lines(p); chk(/每轮 2 升 × 2 轮 = 一天 4 升/.test(l), `${tag} one day, 2 rounds`, l);
    await shotBox(p, `rounds-${app}-${name}-2-one-day-2-rounds`);
    // B. several days (6), per day, 2 rounds
    await p.evaluate(() => { const b = document.querySelector(`[data-cd="${DP.addDays(DP.today(), 5)}"]`); if (b) b.click(); }); await sleep(700);
    l = await lines(p); chk(/× 2 轮 × 6 天 = 24/.test(l), `${tag} 6 days, 2 rounds`, l);
    await shotBox(p, `rounds-${app}-${name}-3-six-days-2-rounds`);
    // C. the same with 整段总量: not multiplied
    await p.evaluate(() => { const b = document.querySelector('[data-e="total"]'); if (b) b.click(); }); await sleep(400);
    l = await lines(p); chk(/整段总量不会乘轮数/.test(l), `${tag} total for all days is not multiplied`, l);
    await shotBox(p, `rounds-${app}-${name}-4-six-days-total`);
    if (app === 'management') {
      // D. an old, finished order: change 1 round to 2
      const tid = await p.evaluate(async () => { const m = JSON.parse(localStorage.getItem('dp.demo.v2') || '{}'), it = App.stockItems.find(i => i.name === '505');
        const id = 'rd_demo_old'; await DPStore.set('tasks', id, {type: 'spray', site: App.sites[0].id, date: DP.addDays(DP.today(), -20), days: 1, assignees: [App.user.uid], status: 'approved', doneDate: DP.addDays(DP.today(), -20), mats: [{item: it.id, qty: 2}], matsEach: 'day', by: App.user.uid, createdAt: Date.now(), matMoves: []}); return id; });
      await p.evaluate(id => App.go('task', {id}), tid); await sleep(1800);
      await p.evaluate(() => { const b = document.querySelector('[data-matedit]'); if (b) { b.scrollIntoView({block: 'center'}); } }); await sleep(300);
      await p.screenshot({path: `${OUT}/rounds-${app}-${name}-5-old-card.png`});
      await p.evaluate(() => document.querySelector('[data-matedit]').click()); await sleep(900);
      await plus(p); await sleep(400);
      l = await lines(p); chk(/原本 2 升/.test(l), `${tag} old finished order, 1 → 2 rounds, shows what it was`, l);
      await p.screenshot({path: `${OUT}/rounds-${app}-${name}-6-old-edit-2-rounds.png`});
      await p.evaluate(() => document.querySelector('dialog[open] [data-save]').click()); await sleep(1800);
      const saved = await p.evaluate(() => { const m = JSON.parse(localStorage.getItem('dp.demo.v2') || '{}'), tk = (m.tasks || {}).rd_demo_old || {};
        const mv = Object.values(m.stockMoves || {}).filter(x => x.task === 'rd_demo_old' && !x.deleted); return {rounds: tk.rounds, sum: mv.reduce((a, x) => a + x.qty, 0), n: mv.length, rv: mv.every(x => x.rv === 2)}; });
      chk(saved.rounds === 2 && saved.sum === 4 && saved.n === 1 && saved.rv, `${tag} saved: the order has 2 rounds and 用量记录 takes 4 L (was 2)`, JSON.stringify(saved));
      await p.screenshot({path: `${OUT}/rounds-${app}-${name}-7-old-after-save.png`});
    } else {
      // E. what the worker sees when finishing the job
      const tid = await p.evaluate(async () => { const it = App.stockItems.find(i => i.name === '505'), it2 = App.stockItems.find(i => i.name === 'Albarol');
        const id = 'rd_demo_w'; await DPStore.set('tasks', id, {type: 'spray', site: App.sites[0].id, date: DP.today(), days: 1, assignees: [App.user.uid], status: 'doing', mats: [{item: it.id, qty: 2}, {item: it2.id, qty: 1.5}], matsEach: 'day', rounds: 2, by: App.user.uid, createdAt: Date.now()}); return id; });
      await p.evaluate(id => App.go('work', {id}), tid); await sleep(1800);
      const has = await p.evaluate(() => !!document.querySelector('.matsbox'));
      chk(has, `${tag} worker's finish form shows 用料 with rounds`);
      if (has) { l = await lines(p); chk(/2 轮/.test(l), `${tag} worker sees 2 rounds`, l); await shotBox(p, `rounds-${app}-${name}-5-worker-finish`); }
      else await p.screenshot({path: `${OUT}/rounds-${app}-${name}-5-worker-page.png`});
    }
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/rounds-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
