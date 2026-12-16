// Live check: the real Firebase code (Firestore with on-phone cache) against the local emulators, made-up data only.
// Bryan's report 12-16: after a task with 用料, tapping the 用量记录 chart and/or pulling down to refresh, the dashboard
// showed the default layout and no usage until the app was opened again. This walks those paths and prints what shows.
import puppeteer from 'puppeteer-core';
import {initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
initializeApp({projectId: 'demo-lke'});
const db = getFirestore();
const BASE = 'http://localhost:5050';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ymd = d => d.toISOString().slice(0, 10);
const today = new Date(Date.now() + 8 * 3600e3), day = n => ymd(new Date(today.getTime() - n * 864e5));
const UID = 'boss1', ORDER = ['map', 'kpis', 'stock', 'today', 'review', 'season', 'problems', 'rank', 'measure', 'news'];
const bad = [];
let STOPPED = false;   // after the database link is stopped on purpose, reads that fail with "terminated" are expected
// ---- made-up data
await db.doc('users/' + UID).set({name: 'Test Boss', role: 'superadmin', active: true, sites: [], lang: 'zh-Hans'});
await db.doc('contacts/' + UID).set({phone: '+60100000000'});
await db.doc('settings/app').set({stockMode: 'usage', units: ['bag', 'kg', 'L', 'bottle']});
await db.doc('sites/DX').set({name: 'DX test', order: 1});
for (const [id, kind, unit] of [['i1', 'pesticide', 'L'], ['i2', 'pesticide', 'bottle'], ['i3', 'fertilizer', 'bag']]) await db.doc('stockItems/' + id).set({name: 'Item ' + id, kind, unit});
await db.doc('prefs/' + UID).set({dash: {order: ORDER, hidden: [], lay: {lg: {size: {map: {w: 12, h: 544}}}, ph: {size: {map: {w: 6, h: 472}}}}}, mapLock: true, updatedAt: Date.now()});

const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const token = await getAuth().createCustomToken(UID);
async function openApp(tag, size) {
  const p = await b.newPage();
  const [w, h, touch] = size;
  await p.setViewport({width: w, height: h, isMobile: touch, hasTouch: touch});
  p.on('pageerror', e => { console.log(`  [${tag} PAGEERROR] ${(e.stack || e.message).replace(/\s+/g, ' ').slice(0, 700)}`); if (!(STOPPED && /terminated/.test(e.message))) bad.push(`${tag} pageerror ${e.message}`); });
  p.on('framenavigated', fr => { if (fr === p.mainFrame()) console.log(`  [${tag} navigated] ${fr.url()}`); });
  p.on('console', async m => { if (!['warning', 'error'].includes(m.type())) return; let txt = m.text();
    if (/JSHandle@/.test(txt)) txt = (await Promise.all(m.args().map(a => a.evaluate(x => x && x.stack ? x.stack : String(x)).catch(() => '?')))).join(' | ');
    console.log(`  [${tag} console ${m.type()}] ${txt.replace(/\s+/g, ' ').slice(0, 600)}`); });
  await p.goto(`${BASE}/management/index.html#/dash`, {waitUntil: 'domcontentloaded'});
  await p.waitForFunction(() => window.firebase && firebase.apps.length, {timeout: 20000});
  await p.evaluate(tk => firebase.auth().signInWithCustomToken(tk), token);
  await p.waitForFunction(() => window.App && App.user && App.cur, {timeout: 30000});
  return p;
}
const look = (p) => p.evaluate(() => { const cs = [...document.querySelectorAll('[data-w]')], r = cs.map(x => x.getBoundingClientRect()); let over = '';
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const w = Math.min(r[i].right, r[j].right) - Math.max(r[i].left, r[j].left), h = Math.min(r[i].bottom, r[j].bottom) - Math.max(r[i].top, r[j].top); if (w > 4 && h > 4) over = cs[i].dataset.w + '/' + cs[j].dataset.w; }
  return {page: App.cur && App.cur.id, order: cs.map(x => x.dataset.w), bars: document.querySelectorAll('.ubar').length, over}; });
async function check(p, tag, wantBars, wait = 2500) {
  await sleep(wait);
  const s = await look(p);
  const ok = s.page === 'dash' && s.order[0] === 'map' && (!wantBars || s.bars > 0) && !s.over;
  console.log(`${ok ? 'OK ' : 'BAD'} ${tag}: page ${s.page}, first card ${s.order[0]}, bars ${s.bars}${s.over ? ', cards on top of each other ' + s.over : ''}`);
  if (!ok) bad.push(`${tag}: page ${s.page} order ${s.order.join(',')} bars ${s.bars}`);
  return s;
}
for (const [name, size] of [['phone', [390, 844, true]], ['computer', [1440, 900, false]]]) {
  console.log('== ' + name);
  const p = await openApp(name, size);
  await check(p, name + ' first open', false, 4000);
  // Bryan's way: a 补录 spray task with 用料, made through the app's own code
  await p.evaluate(async (d0, d1) => {
    await TaskOps.create({type: 'spray', site: 'DX', block: null, date: d0, due: d1, assignees: [App.user.uid], done: true, mats: [{item: 'i1', qty: 2}, {item: 'i2', qty: 2}], matsEach: 'day'});
    App.go('dash');
  }, day(9), day(5));
  await check(p, name + ' after the task', true);
  // tap a bar, then its 全部, then back
  await p.evaluate(() => document.querySelector('.ubar').click()); await check(p, name + ' after tapping a bar', true, 800);
  await p.evaluate(() => document.querySelector('.ubar-d [data-go]').click()); await sleep(1500);
  console.log('   用量记录 page rows', await p.evaluate(() => document.querySelectorAll('#content [data-m], #content .li').length));
  await p.goBack(); await check(p, name + ' back from 用量记录', true);
  await p.evaluate(() => App.go('dash')); await check(p, name + ' dash tab again', true);
  // pull-down refresh (the same code the pull and the header button run)
  await p.evaluate(() => App.refreshAll()); await check(p, name + ' after refresh', true, 3000);
  await check(p, name + ' 10 s after refresh', true, 7000);
  await p.evaluate(() => App.refreshAll()); await check(p, name + ' after a second refresh', true, 3000);
  // a second copy open at the same time (another tab / the home-screen app and a browser tab)
  const p2 = await openApp(name + '-2', size);
  await check(p2, name + ' second copy', true, 4000);
  await p2.evaluate(() => App.refreshAll()); await check(p2, name + ' second copy after refresh', true, 3000);
  await p.bringToFront(); await check(p, name + ' first copy after the second refreshed', true, 1500);
  await p.evaluate(() => App.refreshAll()); await check(p, name + ' first copy refresh with two open', true, 3000);
  await p2.close();
  // the phone's database link stops answering (as on Bryan's iPhone): stopped here on purpose, then the dashboard is opened
  await p.evaluate(() => App.go('stock')); await sleep(1200);
  STOPPED = true; await p.evaluate(() => firebase.firestore().terminate());
  await p.evaluate(() => App.go('dash')); await sleep(300);
  const s0 = await look(p).catch(e => { console.log('  look failed: ' + e.message); return {order: []}; });
  console.log(`${s0.order[0] === 'map' ? 'OK ' : 'BAD'} ${name} link stopped: layout kept right away (first card ${s0.order[0]})`);
  if (s0.order[0] !== 'map') console.log('  page shows: ' + await p.evaluate(() => document.querySelector('.content') ? document.querySelector('.content').innerText.slice(0, 300).replace(/\s+/g, ' ') : '-').catch(e => e.message));
  if (s0.order[0] !== 'map') bad.push(name + ' link stopped: layout fell back to ' + s0.order.join(','));
  await sleep(6000);
  await p.waitForFunction(() => window.App && App.user && App.cur, {timeout: 30000}).catch(async e => {
    const st = await p.evaluate(() => ({url: location.href, user: !!(window.App && App.user), cur: window.App && App.cur && App.cur.id, txt: document.body.innerText.slice(0, 300)})).catch(x => ({err: x.message}));
    console.log('  stuck after link stopped: ' + JSON.stringify(st)); throw e; });
  const again = await p.evaluate(() => !!sessionStorage.getItem('dp.dbReopen'));
  console.log(`${again ? 'OK ' : 'BAD'} ${name} link stopped: app opened itself again`);
  if (!again) bad.push(name + ' link stopped: app did not open again');
  await check(p, name + ' after opening again by itself', true, 3000); STOPPED = false;
  await p.close();
  await db.collection('tasks').get().then(s => Promise.all(s.docs.map(d => d.ref.delete())));
  await db.collection('stockMoves').get().then(s => Promise.all(s.docs.map(d => d.ref.delete())));
}
await b.close();
console.log(bad.length ? 'PROBLEMS\n' + bad.join('\n') : 'ALL OK');
process.exit(bad.length ? 1 : 0);
