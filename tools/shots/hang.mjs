// Bryan 01-01: Safari on his Mac spun for ever on the office Wi-Fi (fine on his phone's hotspot). This copies a network that
// never answers Google's pop-up sign-in helper (apis.google.com, the firebaseapp.com frame) in WebKit, Safari's engine.
// Part A, signed out, real start code: the live site, copies of 1.6.1 and 1.6.3, and the fix. Part B, signed in against the local
// emulators (made-up people only): the fix in both apps, first sign-in, reopen with the saved sign-in, and the database not answering.
import {webkit} from 'playwright';
import fs from 'fs';
const OUT = 'shots-out'; fs.mkdirSync(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rep = []; let bad = 0;
const say = (ok, l) => { if (ok === false) bad++; l = `${ok === true ? 'OK ' : ok === false ? 'BAD' : '-- '} ${l}`; rep.push(l); console.log(l); };
const b = await webkit.launch();
say(null, 'WebKit ' + b.version());
const look = p => p.evaluate(() => ({v: window.APP_VERSION || '', login: !document.querySelector('.boot') && !document.getElementById('splash') && !document.querySelector('[data-me]') && !!document.querySelector('.login, .llogo, button'), shell: !!document.querySelector('[data-me]'), spin: !!document.querySelector('.boot .spin'),
  slow: (document.querySelector('.bootslow:not([hidden])') || {}).textContent || '', gapi: !!document.querySelector('script[src*="apis.google.com"]')})).catch(e => ({err: e.message.slice(0, 80)}));
async function open(c, url, want, ms, hang, tag) {
  const p = await c.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message.slice(0, 150)));
  if (hang.google) await p.route(/apis\.google\.com|firebaseapp\.com/, () => {});   // asked, never answered
  if (hang.db) await p.route(/127\.0\.0\.1:8080|firestore\.googleapis\.com/, () => {});
  const t0 = Date.now(); await p.goto(url, {waitUntil: 'domcontentloaded', timeout: 30000}).catch(e => errs.push('goto ' + e.message.slice(0, 80)));
  let s = {}, at = 0;
  while (Date.now() - t0 < ms) { s = await look(p); if (s[want]) { at = Date.now() - t0; break; } await sleep(500); }
  return {p, s, at, errs, t: ((at || ms) / 1000).toFixed(1)};
}
const hangBoth = {google: true};
// ---- Part A
const A = [['live 1.6.3', 'https://lke-plantation.web.app', 'spin'], ['copy 1.6.1', 'http://localhost:5061', 'spin'], ['copy 1.6.3', 'http://localhost:5063', 'spin'], ['fix', 'http://localhost:5064', 'login']];
for (const [name, base, expect] of A) for (const app of ['/management/', '/workers/']) {
  for (const hang of [{}, hangBoth]) {
    const c = await b.newContext({viewport: {width: 1440, height: 900}});
    const r = await open(c, base + app, 'login', 30000, hang, name);
    const hung = !!hang.google;
    const ok = hung && expect === 'spin' ? null : !!r.at;   // the old copies are expected to spin: shown, not counted
    say(ok, `${name} ${app} signed out, ${hung ? 'Google helper never answers' : 'normal network'}: ${r.at ? 'sign-in page after ' + r.t + ' s' : 'still spinning after 30 s'} ${JSON.stringify(r.s)}${r.errs.length ? ' errors: ' + r.errs.join(' | ') : ''}`);
    if (hung) await r.p.screenshot({path: `${OUT}/A-${(name + app).replace(/[^a-z0-9]+/gi, '_')}.png`, timeout: 8000}).catch(() => {});
    await c.close();
  }
}
// ---- Part B (emulators)
if (process.env.EMU) {
  const {initializeApp} = await import('firebase-admin/app'); const {getFirestore} = await import('firebase-admin/firestore'); const {getAuth} = await import('firebase-admin/auth');
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'; process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  initializeApp({projectId: 'demo-lke'}); const db = getFirestore();
  for (const [id, n] of [['DA', 'Garden A'], ['DB', 'Garden B']]) await db.doc('sites/' + id).set({name: n, order: 1});
  await db.doc('settings/app').set({stockMode: 'usage'});
  const people = {'/management/': ['boss1', {name: 'Test Boss', role: 'superadmin', active: true, sites: [], lang: 'zh-Hans'}], '/workers/': ['mgr1', {name: 'Test Manager', role: 'manager', active: true, sites: ['DA'], lang: 'zh-Hans'}]};
  for (const [uid, u] of Object.values(people)) { await db.doc('users/' + uid).set(u); await db.doc('contacts/' + uid).set({phone: '+6010000000' + uid.length}); }
  for (const app of ['/management/', '/workers/']) {
    const [uid] = people[app], token = await getAuth().createCustomToken(uid);
    const c = await b.newContext({viewport: {width: 1440, height: 900}});
    let r = await open(c, 'http://localhost:5065' + app, 'login', 30000, hangBoth);
    say(!!r.at, `fix ${app} emulators, Google helper never answers, signed out: ${r.at ? 'sign-in page after ' + r.t + ' s' : 'spinning'} ${JSON.stringify(r.s)}`);
    await r.p.evaluate(tk => firebase.auth().signInWithCustomToken(tk), token).catch(e => say(false, 'sign in failed ' + e.message));
    let t0 = Date.now(), s; while (Date.now() - t0 < 30000) { s = await look(r.p); if (s.shell) break; await sleep(500); }
    say(!!s.shell, `fix ${app} sign in with the code's token while Google helper never answers: ${s.shell ? 'app open after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s' : 'not open'} ${JSON.stringify(s)}`);
    await sleep(3000); await r.p.close();
    r = await open(c, 'http://localhost:5065' + app, 'shell', 30000, hangBoth);
    say(!!r.at, `fix ${app} reopened with the saved sign-in, Google helper never answers: ${r.at ? 'app open after ' + r.t + ' s' : 'not open'} ${JSON.stringify(r.s)}${r.errs.length ? ' errors: ' + r.errs.join(' | ') : ''}`);
    await r.p.screenshot({path: `${OUT}/B-open-${app.replace(/\//g, '')}.png`, timeout: 8000}).catch(() => {}); await r.p.close();
    // the database never answers either: must not spin silently
    const c2 = await b.newContext({viewport: {width: 1440, height: 900}});
    r = await open(c2, 'http://localhost:5065' + app, 'login', 30000, hangBoth);
    await r.p.route(/127\.0\.0\.1:8080/, () => {});
    await r.p.evaluate(tk => firebase.auth().signInWithCustomToken(tk), token).catch(() => {});
    t0 = Date.now(); while (Date.now() - t0 < 25000) { s = await look(r.p); if (s.shell || s.slow) break; await sleep(500); }
    say(!!(s.shell || s.slow), `fix ${app} first sign-in while the database never answers: ${s.shell ? 'app open' : s.slow ? 'line shown after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s: ' + s.slow : 'silent spin'} ${JSON.stringify(s)}`);
    await r.p.screenshot({path: `${OUT}/B-nodb-${app.replace(/\//g, '')}.png`, timeout: 8000}).catch(() => {}); await c2.close(); await c.close();
  }
}
await b.close();
rep.push(bad ? `RESULT: ${bad} problem(s)` : 'RESULT: all counted checks passed');
fs.writeFileSync(`${OUT}/hang-report.txt`, rep.join('\n') + '\n'); process.exit(0);
