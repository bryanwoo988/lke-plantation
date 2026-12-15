// New task that starts on a later day (demo data, no Firebase), made on a phone and on a computer:
// after saving, the task list shows it, and the home page of the person it was given to shows it under 接下来的工作.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const report = [], bad = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const [name, w, h, touch] of [['phone', 390, 844, true], ['desktop', 1440, 900, false]]) {
  const p = await b.newPage();
  const log = (...a) => report.push(`${name}: ` + a.join(' '));
  const check = (ok, what) => { log(ok ? 'ok' : 'FAIL', what); if (!ok) bad.push(`${name}: ${what}`); };
  try {
    await p.setViewport({width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch});
    p.on('pageerror', e => { log('pageerror', e.message); bad.push(`${name}: page error ${e.message}`); });
    await p.goto(`${BASE}/management/index.html`, {waitUntil: 'networkidle0'});
    await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); }); await p.reload({waitUntil: 'networkidle0'});
    await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
    await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
    await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
    await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(800);
    await p.evaluate(() => App.go('newtask')); await sleep(1200);
    await p.click('[data-ty="water"]'); await sleep(600);
    const start = await p.evaluate(() => { const s = DP.addDays(DP.today(), 3), f = document.querySelector('form'); f.elements.date.value = s; f.elements.date.dispatchEvent(new Event('change')); return s; });
    await p.click('[data-n="3"]');
    for (const s of ['[data-b]', '[data-u]']) { const e = await p.$(s); if (e) { await e.evaluate(x => x.scrollIntoView({block: 'center'})); await e.click(); } }
    const save = await p.$('form button.btn.primary.lg');
    if (save) { await save.evaluate(x => x.scrollIntoView({block: 'center'})); await save.click(); } else await p.evaluate(() => document.querySelector('form').requestSubmit());
    await sleep(2200);
    const tk = await p.evaluate(async () => (await DPStore.list('tasks', {})).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0]);
    check(tk && tk.date === start, `saved, starts ${tk && tk.date}`);
    const inList = await p.evaluate(id => !!document.querySelector(`[data-task="${id}"]`), tk.id);
    await p.screenshot({path: `${OUT}/${name}-list.png`});
    check(inList, `after saving, the task list shows it (${await p.evaluate(() => location.hash)})`);
    // on Today, a line says how many start later, and tapping it opens Upcoming
    await p.evaluate(() => App.go('tasks', {range: 'today'})); await sleep(1500);
    const up = await p.evaluate(() => { const b = document.querySelector('.upline'); return b ? b.textContent.trim() : ''; });
    check(/\d/.test(up), `Today shows the coming-up line ("${up}")`);
    if (up) { await p.click('.upline'); await sleep(1500); }
    const onUp = await p.evaluate(id => !!document.querySelector('[data-r="upcoming"].on') && !!document.querySelector(`[data-task="${id}"]`), tk.id);
    check(onUp, 'tapping it opens Upcoming with the task');
    // every range tab: shows exactly the tasks whose dates fall in it, earliest day first (近3个月 newest first)
    for (const r of ['today', 'tomorrow', 'upcoming', 'week', 'month', 'quarter']) {
      await p.evaluate(r => App.go('tasks', {range: r, tab: 'all', site: ''}), r); await sleep(1300);
      const res = await p.evaluate(async r => {
        const all = await DPStore.list('tasks', {}), today = DP.today();
        const dow = (new Date(today + 'T12:00:00').getDay() + 6) % 7, mon = DP.addDays(today, -dow);
        const last = new Date(+today.slice(0, 4), +today.slice(5, 7), 0).getDate();
        const R = {today: [today, today], tomorrow: [DP.addDays(today, 1), DP.addDays(today, 1)], upcoming: [DP.addDays(today, 1), DP.addDays(today, 120)],
          week: [mon, DP.addDays(mon, 6)], month: [today.slice(0, 8) + '01', today.slice(0, 8) + String(last).padStart(2, '0')], quarter: [DP.addDays(today, -92), DP.addDays(today, 7)]}[r];
        const want = all.filter(x => x.status !== 'cancelled' && DPLogic.inRange(x, R[0], R[1])).map(x => x.id).sort();
        const shown = [...document.querySelectorAll('[data-list] [data-task]')].map(e => e.dataset.task);
        const dates = shown.map(id => (all.find(x => x.id === id) || {}).date);
        const asc = dates.every((d, i) => !i || (r === 'quarter' ? dates[i - 1] >= d : dates[i - 1] <= d));
        return {want: want.length, shown: shown.length, same: JSON.stringify(want) === JSON.stringify([...shown].sort()), asc, range: R};
      }, r);
      check(res.same && res.asc, `range ${r} ${res.range.join('..')}: shows ${res.shown} of ${res.want} tasks in it, order ok ${res.asc}`);
    }
    await p.evaluate(u => { App.user = {...App.user, uid: u}; App.go('home'); }, tk.assignees[0]); await sleep(1800);
    const home = await p.evaluate(id => ({sec: /接下来的工作/.test(document.body.textContent), card: !!document.querySelector(`[data-work="${id}"]`)}), tk.id);
    await p.screenshot({path: `${OUT}/${name}-home.png`});
    check(home.sec && home.card, `home of the person it was given to shows it under 接下来的工作 (${JSON.stringify(home)})`);
  } catch (e) { report.push(`${name}: FAIL test stopped: ${e.message}`); bad.push(`${name}: test stopped: ${e.message}`); await p.screenshot({path: `${OUT}/${name}-stopped.png`}).catch(() => {}); }
  await p.close();
}
await b.close();
fs.writeFileSync(`${OUT}/all.txt`, report.join('\n') + '\n');
fs.writeFileSync(`${OUT}/report.txt`, bad.join('\n') + (bad.length ? '\n' : ''));
console.log(report.join('\n'));
if (bad.length) { console.log('PROBLEMS:\n' + bad.join('\n')); process.exitCode = 1; }
