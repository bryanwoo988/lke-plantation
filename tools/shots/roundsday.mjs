// 一天几轮 on a ONE-day order while the phone remembers 整段总量 (the switch is hidden on one-day orders): the records
// written to 用量记录 must still be amount × rounds. Demo data only.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out'; fs.mkdirSync(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const rep = []; let bad = 0; const chk = (ok, w, x = '') => { if (!ok) bad++; rep.push(`${ok ? 'OK ' : 'BAD'} ${w}${x ? ': ' + x : ''}`); };
const p = await b.newPage(); await p.setViewport({width: 1440, height: 900});
p.on('pageerror', e => { bad++; rep.push(`BAD page error ${e.message}`); });
try {
  await p.goto(`${BASE}/management/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dp.lang', 'zh-Hans'); }); await p.reload({waitUntil: 'networkidle0'});
  await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); await sleep(800);
  await p.type('.lform input[name=p]', '123456789'); await p.click('.lform button.primary');
  await p.waitForSelector('.otp input', {timeout: 15000}); await p.type('.otp input', '123456');
  await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 30000}); await sleep(1500);
  const r = await p.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    DP.ls.set('dp.matsEach', 'total');   // someone pressed 整段总量 on an earlier order
    let it = App.stockItems.find(i => i.name === '505'); if (!it) { const id = await DPStore.add('stockItems', {name: '505', kind: 'pesticide', unit: 'L', low: null, recipe: ''}); it = {id, name: '505', kind: 'pesticide', unit: 'L'}; App.stockItems = [...App.stockItems, it]; }
    const out = {};
    // 1. the editor on a one-day 新工作, 2 rounds
    const box = document.createElement('div'); document.body.appendChild(box);
    const ed = TaskMats.editor(box, {type: 'spray', mats: [{item: it.id, qty: 2}], rounds: 2}, () => ({days: 1, blocks: 1}));
    const v = ed.get(); out.each = v.each; out.line = box.querySelector('[data-mline]').textContent.trim();
    // 2. 补录 of that order: the records it writes
    const day = DP.addDays(DP.today(), -3);
    const id = await TaskOps.create({type: 'spray', site: App.sites[0].id, date: day, due: day, assignees: [App.user.uid], mats: v.mats, matsEach: v.each, rounds: v.rounds, done: true});
    await sleep(500);
    const mem = JSON.parse(localStorage.getItem('dp.demo.v2') || '{}'), tk = mem.tasks[id];
    const mv = Object.values(mem.stockMoves || {}).filter(x => x.task === id && !x.deleted);
    out.saved = {matsEach: tk.matsEach, rounds: tk.rounds, sum: mv.reduce((a, x) => a + x.qty, 0)};
    out.text = TaskMats.text(tk.mats, tk.matsEach, TaskMats.roundsOf(tk));
    // 3. a true 整段总量 of 6 days, 2 rounds, finished on its first day: still the total, not multiplied
    const d6 = DP.addDays(DP.today(), -10);
    const id6 = await TaskOps.create({type: 'spray', site: App.sites[0].id, date: d6, due: DP.addDays(d6, 5), assignees: [App.user.uid], mats: [{item: it.id, qty: 12}], matsEach: 'total', rounds: 2});
    await sleep(300);
    const t6 = JSON.parse(localStorage.getItem('dp.demo.v2')).tasks[id6];
    const rows6 = TaskMats.rowsOf({...t6, id: id6, doneDate: d6}, t6.mats, 'total');
    out.total6 = rows6.reduce((a, x) => a + x.qty, 0);
    // 4. shortening a 6-day 整段总量 order to one day: the one-day order then counts per day × rounds
    const rows1 = TaskMats.rowsOf({...t6, id: id6, due: d6}, t6.mats, 'total');
    out.short = rows1.reduce((a, x) => a + x.qty, 0);
    return out;
  });
  chk(r.each === 'day', 'one-day order: the editor gives 每天的量 even when the phone remembers 整段总量', r.each);
  chk(/一天 4/.test(r.line), 'one-day order: the line says 一天 4', r.line);
  chk(r.saved.matsEach === 'day' && r.saved.rounds === 2 && r.saved.sum === 4, 'one-day 补录: saved as 每天的量, 2 rounds, 用量记录 4 L', JSON.stringify(r.saved));
  chk(!/整段总量/.test(r.text), 'one-day order: the text does not say 整段总量', r.text);
  chk(r.total6 === 12, 'six-day 整段总量 finished on day one: still 12 L, not multiplied', String(r.total6));
  chk(r.short === 24, 'six-day 整段总量 shortened to one day: 12 L a round × 2 rounds = 24 L', String(r.short));
} catch (e) { bad++; rep.push(`BAD script stopped: ${e.message.slice(0, 200)}`); }
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/roundsday-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
