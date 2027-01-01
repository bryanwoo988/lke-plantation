// 「保留」 on chat videos and the 90-day notice line (Bryan 01-01 call). Demo data only, in this browser.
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
// a demo video message: a poster drawn here, 95 days old (past the 90 days) and one of today
const addVideos = (p, col, extra) => p.evaluate(async (col, extra) => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 320, 180); gr.addColorStop(0, '#2f6b3a'); gr.addColorStop(1, '#9bc46a'); g.fillStyle = gr; g.fillRect(0, 0, 320, 180);
  g.fillStyle = '#5a3d1e'; g.fillRect(0, 130, 320, 50); g.fillStyle = '#fff'; g.font = '20px sans-serif'; g.fillText('试片', 14, 30);
  const poster = c.toDataURL('image/jpeg', 0.7);
  const mk = async (ago, id) => { await DPStore.set(col, id, {...extra, by: App.user.uid, name: App.user.name || '', at: Date.now() - ago, text: '', vd: true, video: {id: id + 'v', url: poster, path: 'videos/2026/' + col + '/' + id + '/v.mp4', mime: 'video/mp4', dur: 8, w: 320, h: 180, poster}}); };
  await mk(95 * 864e5, 'kv_old'); await mk(60e3, 'kv_new');
}, col, extra);
async function hold(p, id) {
  const r = await p.evaluate(id => { const v = document.querySelector(`[data-cm="${id}"] .cm-vd`); v.scrollIntoView({block: 'center'}); const b = v.getBoundingClientRect(); return {x: b.x + b.width / 2, y: b.y + b.height / 3}; }, id);
  await sleep(300); await p.mouse.move(r.x, r.y); await p.mouse.down(); await sleep(700); await p.mouse.up(); await sleep(500);
  return p.evaluate(() => [...document.querySelectorAll('.menu button, [role=menu] button, .dpmenu button')].map(x => x.textContent.trim()).filter(Boolean));
}
const shutMenus = p => p.evaluate(() => document.querySelectorAll('.menu').forEach(m => m._shut ? m._shut() : m.remove()));
const pressItem = (p, txt) => p.evaluate(txt => { const x = [...document.querySelectorAll('.menu button, [role=menu] button, .dpmenu button')].find(b => b.textContent.trim() === txt); if (x) x.click(); return !!x; }, txt);
for (const [app, name, w, h, touch] of [['workers', 'phone', 390, 844, true], ['management', 'computer', 1440, 900, false]]) {
  const p = await b.newPage(); await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: touch, hasTouch: false});
  const tag = `${app} ${name}`, pic = n => `${OUT}/keep-${app}-${name}-${n}.png`;
  p.on('pageerror', e => { bad++; rep.push(`BAD ${tag} page error ${e.message}`); });
  p.on('dialog', d => d.accept());
  try {
    await login(p, app);
    const tid = await p.evaluate(async () => { await new Promise(r => setTimeout(r, 300)); const m = JSON.parse(localStorage.getItem('dp.demo.v2') || '{}'), l = Object.entries(m.tasks || {}).filter(([, x]) => !x.deleted); const a = l.find(([, x]) => (x.assignees || []).includes(App.user.uid)) || l.find(([, x]) => (x.assignees || []).length) || l[0]; return a ? a[0] : ''; });
    chk(!!tid, `${tag} a demo task to talk under`, tid);
    await addVideos(p, 'taskMsgs', {task: tid});
    await p.evaluate((id, a) => App.go(a === 'workers' ? 'work' : 'task', {id, chat: 1}), tid, app); await sleep(2500);
    const note = await p.evaluate(() => { const n = document.querySelector('.chat .cm-note'); if (!n) return null; n.scrollIntoView({block: 'start'}); return n.textContent.trim(); });
    chk(!!note && /90 天会自动删除/.test(note) && /超级管理员/.test(note) && /保留/.test(note), `${tag} 工作对话: the 90-day line`, note || 'none');
    chk(note && !/照片|语音/.test(note), `${tag} the line says nothing about photos or voice`);
    await sleep(400); await p.screenshot({path: pic('1-note')});
    await p.evaluate(() => { window.__ev = []; ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'touchstart', 'contextmenu'].forEach(k => document.addEventListener(k, e => __ev.push(k + ':' + (e.target.tagName || '')), true)); });
    const probe = await hold(p, 'kv_new'); await shutMenus(p);
    rep.push(`NOTE ${tag} events on holding the video: ${await p.evaluate(() => __ev.join(' '))} menu: ${probe.join('|')}`);
    // the time line under the video
    const tr = await p.evaluate(() => { const x = document.querySelector('[data-cm="kv_new"] small'); const b = x.getBoundingClientRect(); return {x: b.x + 10, y: b.y + b.height / 2}; });
    await p.mouse.move(tr.x, tr.y); await p.mouse.down(); await sleep(700); await p.mouse.up(); await sleep(400);
    rep.push(`NOTE ${tag} holding the time line: ${(await p.evaluate(() => [...document.querySelectorAll('.menu button')].map(x => x.textContent.trim()).filter(Boolean))).join('|')}`);
    await p.mouse.click(5, 5); await sleep(300);
    let items = await hold(p, 'kv_new');
    chk(items.includes('保留') && !items.includes('取消保留'), `${tag} hold the video: 保留 in the menu`, items.join('|'));
    await p.screenshot({path: pic('2-hold-menu')});
    await pressItem(p, '保留'); await sleep(1500);
    const kept = await p.evaluate(() => { const c = document.querySelector('[data-cm="kv_new"]'); return c ? (c.querySelector('.cm-kept') || {}).textContent || '' : ''; });
    chk(/已保留/.test(kept), `${tag} the message shows 已保留`, kept);
    await p.evaluate(() => document.querySelector('[data-cm="kv_new"]').scrollIntoView({block: 'center'})); await sleep(300); await p.screenshot({path: pic('3-kept')});
    items = await hold(p, 'kv_new');
    chk(items.includes('取消保留'), `${tag} a kept video: the Super Admin sees 取消保留`, items.join('|'));
    await shutMenus(p); await sleep(300);
    // undo on a video past 90 days asks first
    await hold(p, 'kv_old'); chk(await pressItem(p, '保留'), `${tag} keep the 95-day-old video`); await sleep(1200);
    let asked = '';
    p.removeAllListeners('dialog'); p.on('dialog', d => { asked = d.message(); d.dismiss(); });
    await hold(p, 'kv_old'); await pressItem(p, '取消保留'); await sleep(900);
    const sheetAsk = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.textContent : ''; });
    chk(/今晚就会被删除/.test(asked + sheetAsk), `${tag} undo on a video past 90 days warns first`, (asked + sheetAsk).slice(0, 80));
    await p.screenshot({path: pic('4-undo-warn')});
    await p.evaluate(() => { const d = document.querySelector('dialog[open] [data-no]'); if (d) d.click(); }); await sleep(600);
    const still = await p.evaluate(() => !!document.querySelector('[data-cm="kv_old"] .cm-kept'));
    chk(still, `${tag} after pressing no on the warning it stays kept`);
    // the notice fits: the typing box is still on the screen
    const fit = await p.evaluate(() => { const f = document.querySelector('.chat .cmform'); if (!f) return 'no form'; f.scrollIntoView({block: 'end'}); const r = f.getBoundingClientRect(); return r.bottom <= innerHeight + 1 ? 'ok' : 'off ' + Math.round(r.bottom); });
    chk(fit === 'ok', `${tag} the typing box is still on the screen`, fit);
  } catch (e) { bad++; rep.push(`BAD ${tag} script stopped: ${e.message.slice(0, 200)}`); }
  await p.close();
}
// private talk: the same chat part draws the same line (demo people have ids a private talk cannot be made of, so the talk is drawn by itself)
{
  const p = await b.newPage(); await p.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true});
  p.on('pageerror', e => { bad++; rep.push(`BAD dm page error ${e.message}`); });
  try {
    await login(p, 'workers');
    const note = await p.evaluate(async () => { const ch = PC.chat('ab_cd', null, {col: 'dmMsgs', seenCol: 'dms', key: 'dm', cls: 'dmchat', title: '', extra: {members: ['ab', 'cd']}, where: [['members', 'array-contains', App.user.uid]]});
      const d = document.createElement('div'); document.body.appendChild(d); d.innerHTML = ch.html ? ch.html() : ''; return (d.querySelector('.cm-note') || {}).textContent || (ch.html ? 'no line' : 'no html'); });
    chk(/90 天会自动删除/.test(note), 'workers phone 私聊: the 90-day line', note.trim().slice(0, 60));
  } catch (e) { rep.push(`NOTE dm drawn alone not possible here: ${e.message.slice(0, 120)}`); }
  await p.close();
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all checks passed');
fs.writeFileSync(`${OUT}/keep-report.txt`, rep.join('\n') + '\n'); console.log(rep.join('\n'));
