// 补录 work on 工作详情 (Bryan 01-01): the history and 提交时间 show who filled it in and when, not the worker and the last day at
// 17:00; an approved job has no 「还没提交，可以先看目前进度。」 line; 准时完成 stays. Both apps, phone and computer. Demo data only.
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
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1200);
}
for (const app of ['management', 'workers']) for (const [name, w, h, touch] of [['phone', 390, 844, true], ['computer', 1440, 900, false]]) {
  const p = await b.newPage(); const tag = `${app} ${name}`;
  await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  try {
    await login(p, app);
    const id = await p.evaluate(async () => { const site = App.mySites()[0], other = App.workersOf(site).find(u => u.id !== App.user.uid) || App.user;
      return TaskOps.create({type: 'spray', site, date: DP.addDays(DP.today(), -6), due: DP.addDays(DP.today(), -3), assignees: [other.id], done: true}); });
    await sleep(800);
    await p.evaluate(i => App.go('task', {id: i}), id); await sleep(1600);
    const r = await p.evaluate(() => { const tl = [...document.querySelectorAll('.timeline .tl-b')].map(x => x.textContent.trim()), rows = [...document.querySelectorAll('.kv, dl, .rows')].map(x => x.textContent).join(' ');
      const page = document.body.innerText; const me = App.user.name, nowD = DP.ymd(new Date());
      return {tl, me, early: page.includes('还没提交，可以先看目前进度'), ontime: page.includes('准时完成'), sentTime: (page.match(/提交时间\s*\n?\s*([^\n]+)/) || [])[1] || ''}; });
    chk(r.tl.length >= 3, `${tag} history has the steps`, JSON.stringify(r.tl));
    const sent = r.tl.find(x => x.includes('提交')) || '';
    chk(sent.includes(r.me) && !/17:00/.test(sent), `${tag} 提交 by the person who filled it in, at the time they did`, sent);
    chk(!/17:00/.test(r.sentTime), `${tag} 提交时间 row is the time it was filled in`, r.sentTime);
    chk(!r.early, `${tag} approved job has no 还没提交 line`);
    chk(r.ontime, `${tag} 准时完成 stays`);
    await p.evaluate(() => { const c = [...document.querySelectorAll('.card')].find(x => /历史/.test(x.textContent) && x.querySelector('.timeline')); if (c) c.scrollIntoView({block: 'center'}); }); await sleep(400);
    await p.screenshot({path: `${OUT}/${app}-${name}-history.png`});
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/backfill-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
