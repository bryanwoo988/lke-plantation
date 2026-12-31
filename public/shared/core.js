// Shared base for both apps: helpers, translations, theme, Firebase start-up, login (phone + SMS code).
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const ls = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
              set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }};
  const BASE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // ---------- dates (local time, YYYY-MM-DD) ----------
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
  const toMs = v => v == null ? null : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : Date.parse(v);

  // ---------- translations ----------
  // One word file per language in shared/i18n/<lang>.js. Missing words fall back to English.
  const T = {};
  const LANGS = [
    {id: 'zh-Hans', short: '简', name: '简体中文'}, {id: 'zh-Hant', short: '繁', name: '繁體中文'},
    {id: 'en', short: 'EN', name: 'English'}, {id: 'ms', short: 'BM', name: 'Bahasa Melayu'},
    {id: 'my', short: 'MY', name: 'မြန်မာ'}, {id: 'id', short: 'ID', name: 'Bahasa Indonesia'},
    {id: 'vi', short: 'VI', name: 'Tiếng Việt'}, {id: 'th', short: 'TH', name: 'ไทย'},
    {id: 'km', short: 'KM', name: 'ខ្មែរ'}, {id: 'bn', short: 'BN', name: 'বাংলা'}, {id: 'ne', short: 'NE', name: 'नेपाली'},
  ];
  const words = (l, w) => { T[l] = Object.assign(T[l] || {}, w); };
  // first time on this phone (nothing chosen yet): the phone's own language, if this app has it; the login page then
  // asks once with a full page of languages, each in its own script (Bryan 12-19: a Burmese worker first saw Chinese)
  const appLangs = () => (window.APP_CFG && APP_CFG.langs) || LANGS.map(x => x.id);
  const phoneLang = () => {
    const ok = appLangs(), all = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']);
    for (const raw of all) {
      const s = String(raw || '').toLowerCase(); if (!s) continue;
      let id = /^zh/.test(s) ? (/hant|-tw|-hk|-mo/.test(s) ? 'zh-Hant' : 'zh-Hans') : s.split(/[-_]/)[0];
      if (id === 'in') id = 'id';   // the old code for Indonesian
      if (ok.includes(id)) return id;
    }
    return null;
  };
  let lang = ls.get('dp.lang') || phoneLang() || 'zh-Hans';
  if (!LANGS.some(x => x.id === lang)) lang = 'zh-Hans';
  // company-wide word changes from Settings > 用语与翻译 (management): {lang: {key: text}}; empty = built-in word
  let O = {};
  try { O = JSON.parse(ls.get('dp.words') || '{}') || {}; } catch (e) { O = {}; }
  const own = (l, k) => { const v = O[l] && O[l][k]; return typeof v === 'string' && v.trim() ? v : null; };
  const builtIn = (l, k) => (T[l] && T[l][k]) ?? (T.en && T.en[k]) ?? k;
  const tIn = (l, k) => own(l, k) ?? builtIn(l, k);
  const setWords = w => { const n = w && typeof w === 'object' ? w : {}; const same = JSON.stringify(n) === JSON.stringify(O); O = n; ls.set('dp.words', JSON.stringify(n)); return !same; };
  const t = (k, vars) => {
    let s = own(lang, k) ?? (T[lang] && T[lang][k]) ?? (T.en && T.en[k]) ?? k;
    for (const v in vars || {}) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  };
  const loaded = {};
  const loadScript = src => new Promise(res => { const s = document.createElement('script'); s.src = src; s.onload = s.onerror = () => res(); document.head.appendChild(s); });
  const loadLang = l => loaded[l] || (loaded[l] = T[l] ? Promise.resolve() : loadScript(BASE + 'i18n/' + l + '.js'));
  const langListeners = [];
  async function setLang(l, save = true) {
    if (!LANGS.some(x => x.id === l)) return;
    await loadLang(l);
    lang = l; ls.set('dp.lang', l);
    document.documentElement.lang = l;
    if (save && cur.user && !cur.user.demoGuest) window.DPStore && DPStore.set('users', cur.user.uid, {lang: l}).catch(() => {});
    langListeners.forEach(f => f(l));
  }

  // a language's name in the language now shown; pickers add the name in its own script so people find their own
  const langLabel = id => { const l = LANGS.find(x => x.id === id); if (!l) return '—'; const v = t('ln_' + id); return v && v !== 'ln_' + id ? v : l.name; };
  const langBoth = id => { const l = LANGS.find(x => x.id === id); if (!l) return '—'; const a = langLabel(id); return a === l.name || id === lang ? l.name : l.name + ' · ' + a; };

  // ---------- theme: light / dark / follow the phone, plus a look for each side (like Bryan's Bible app) ----------
  // 'lke' and 'lkedark' are the company look; the rest come from the Bible app. Saved on this phone and on the account.
  const LOOKS = {light: ['lke', 'classic', 'paper', 'mint', 'lavender'], dark: ['lkedark', 'midnight', 'oled', 'slate', 'grape']};
  const LOOK_COLOURS = {lke: ['#f2f5f3', '#ffffff', '#0a5440', '#013f30'], classic: ['#faf8f3', '#ffffff', '#8a5a2b', '#4a321c'], paper: ['#f6f1e7', '#fffdf8', '#a8571a', '#5a3416'],
    mint: ['#eef7f3', '#ffffff', '#0b7f62', '#0b6650'], lavender: ['#f5f3fc', '#ffffff', '#5b45c4', '#43339f'], lkedark: ['#0b1310', '#141e1a', '#ffd600', '#06281f'],
    midnight: ['#16171a', '#1f2024', '#d9a86c', '#1f2024'], oled: ['#000000', '#0d0d0d', '#d9a86c', '#0a0a0a'], slate: ['#23272f', '#2c313b', '#8cbcea', '#2c313b'], grape: ['#17121f', '#221a2e', '#b89dff', '#221a2e']};
  const themeOf = () => ls.get('dp.theme') || 'auto';
  const lookOf = side => { const v = ls.get('dp.look.' + side); return LOOKS[side].includes(v) ? v : LOOKS[side][0]; };
  const isDark = () => { const m = themeOf(); return m === 'dark' || (m === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); };
  // the sign-in screen always wears the company look (green, with the green phone bar on top), whatever look the
  // person picked for the app: a cream card and brown button on the green page looked like two apps
  let loginOn = false;
  const applyTheme = () => {
    const dark = isDark(), look = lookOf(dark ? 'dark' : 'light'), r = document.documentElement;
    r.dataset.theme = dark ? 'dark' : 'light';
    if (loginOn || look === 'lke' || look === 'lkedark') delete r.dataset.palette; else r.dataset.palette = look;
    const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = loginOn ? '#013f30' : LOOK_COLOURS[look][0];
  };
  const loginLook = on => { loginOn = !!on; applyTheme(); };
  const saveTheme = () => { if (cur.user && !cur.user.demoGuest && window.DPStore) DPStore.set('users', cur.user.uid, {theme: {mode: themeOf(), light: lookOf('light'), dark: lookOf('dark')}}).catch(() => {}); };
  const setTheme = m => { ls.set('dp.theme', m); applyTheme(); saveTheme(); };
  // picking a look also switches to its side, unless the app follows the phone
  const setLook = (side, n) => { if (!LOOKS[side].includes(n)) return; ls.set('dp.look.' + side, n); if (themeOf() !== 'auto' && themeOf() !== side) ls.set('dp.theme', side); applyTheme(); saveTheme(); };
  // the account's saved choice wins when it logs in on a new phone
  const takeTheme = th => { if (!th || typeof th !== 'object') return; if (['auto', 'light', 'dark'].includes(th.mode)) ls.set('dp.theme', th.mode); if (LOOKS.light.includes(th.light)) ls.set('dp.look.light', th.light); if (LOOKS.dark.includes(th.dark)) ls.set('dp.look.dark', th.dark); };
  // Launch screen (#splash in index.html): shown at least ~0.8 s from page start, then fades out.
  const splashDone = () => {
    const sp = document.getElementById('splash'); if (!sp || sp.dataset.done) return; sp.dataset.done = 1;
    const t0 = window.performance ? performance.now() : 800;
    setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 450); }, Math.max(0, 800 - t0));
  };
  applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

  // ---------- lock page zoom (iPhone home-screen apps ignore user-scalable=no) ----------
  // pinch and double-tap zoom stay on for the map only
  const onMap = e => e.target && e.target.closest && e.target.closest('.leaflet-container');
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => { if (!onMap(e)) e.preventDefault(); }, {passive: false}));
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !onMap(e)) e.preventDefault(); }, {passive: false});
  let lastTouch = 0;
  document.addEventListener('touchend', e => { const n = Date.now(); if (n - lastTouch < 300 && !onMap(e) && !(e.target.closest && e.target.closest('input,textarea,select,[contenteditable]'))) e.preventDefault(); lastTouch = n; }, {passive: false});

  // no long-press picture/link menus or dragging pictures, outside fields where people type
  document.addEventListener('contextmenu', e => { if (!(e.target.closest && e.target.closest('input,textarea,[contenteditable]'))) e.preventDefault(); });
  document.addEventListener('dragstart', e => { if (e.target && (e.target.tagName === 'IMG' || e.target.tagName === 'A')) e.preventDefault(); });

  // ---------- phone numbers ----------
  const COUNTRIES = [['+60', 'MY'], ['+65', 'SG'], ['+62', 'ID'], ['+95', 'MM'], ['+84', 'VN'], ['+66', 'TH'], ['+855', 'KH'],
    ['+880', 'BD'], ['+977', 'NP'], ['+86', 'CN'], ['+886', 'TW'], ['+852', 'HK'], ['+63', 'PH'], ['+91', 'IN']];
  function normPhone(raw, cc = '+60') {
    let d = String(raw || '').replace(/[^\d+]/g, '');
    if (d.startsWith('00')) d = '+' + d.slice(2);
    if (!d.startsWith('+')) { d = d.replace(/^0+/, ''); if (cc === '+60' && d.startsWith('60')) d = d.slice(2); d = cc + d; }
    return /^\+\d{8,15}$/.test(d) ? d : null;
  }
  const showPhone = p => { const m = String(p || '').match(/^\+60(\d{2})(\d{3,4})(\d{4})$/); return m ? `+60 ${m[1]}-${m[2]} ${m[3]}` : (p || ''); };

  // ---------- roles ----------
  const ROLES = ['superadmin', 'management', 'manager', 'worker'];
  const LEVEL = {superadmin: 1, management: 2, manager: 3, worker: 4};
  const levelOf = u => LEVEL[u && u.role] || 4;
  const isMgmt = u => levelOf(u) <= 2, isManager = u => levelOf(u) <= 3;

  // ---------- Firebase ----------
  const cfg = window.FIREBASE_CONFIG;
  const demo = !cfg;
  let auth = null, db = null, storage = null;
  if (!demo) {
    firebase.initializeApp(cfg);
    auth = firebase.auth(); db = firebase.firestore();
    // On Safari (computers too) Firebase first loads Google's pop-up sign-in helper (a script from apis.google.com, then a
    // frame) and only then says who is signed in. That load has no time limit, so a network that never answers it kept the
    // start screen spinning for ever (Bryan's office Wi-Fi, 01-01). This app signs in only with the SMS code, never with a
    // Google pop-up, so the helper now starts only if it is ever needed, the same as on Chrome. Sign-ins and saved data stay.
    try { const pr = auth._delegate && auth._delegate._popupRedirectResolver; if (pr) Object.defineProperty(pr, '_shouldInitProactively', {value: false, configurable: true}); } catch (e) {}
    // test copies only (tools/shots/live.mjs): the local Firebase emulators instead of the real project
    if (window.DP_EMU) { db.useEmulator('127.0.0.1', 8080); auth.useEmulator('http://127.0.0.1:9099', {disableWarnings: true}); }
    if (firebase.storage) storage = firebase.storage();
    // keep data on the phone so the app works without signal; writes wait and upload later
    try { db.settings({cacheSizeBytes: 100 * 1048576, merge: true}); } catch (e) {}   // room for a busy season (the default is 40 MB)
    db.enablePersistence({synchronizeTabs: true}).catch(e => { window.DP_NOCACHE = String((e && (e.code || e.message)) || e).slice(0, 80); });   // kept so the app can report that this phone runs without its own copy
  }
  async function callFn(name, data) {
    const url = `https://${window.FUNCTIONS_REGION}-${cfg.projectId}.cloudfunctions.net/${name}`;
    const headers = {'Content-Type': 'application/json'};
    if (auth && auth.currentUser) headers.Authorization = 'Bearer ' + await auth.currentUser.getIdToken();
    let r;
    try { r = await fetch(url, {method: 'POST', headers, body: JSON.stringify({data})}); }
    catch (e) { throw Object.assign(new Error('net'), {code: 'net'}); }
    const j = await r.json().catch(() => ({}));
    if (j.error) throw Object.assign(new Error(j.error.message || 'error'), {code: (j.error.details && j.error.details.code) || j.error.status || 'error', ref: j.error.details && j.error.details.ref});
    if (!r.ok) throw Object.assign(new Error('http ' + r.status), {code: 'http-' + r.status});
    return j.result;
  }

  // ---------- login ----------
  // Real: Cloud Functions sendCode/verifyCode (Twilio Verify) → custom token.
  // Demo (no Firebase yet): no SMS is sent; the code is always 123456. The first number to log in
  // while nobody is registered becomes the Super Admin, same as the real start-up.
  const DEMO_CODE = '123456';
  const cur = {user: null};
  const demoUsers = () => new Promise(res => { const un = DPStore.watch('users', l => { setTimeout(() => un(), 0); res(l); }); });
  const login = {
    async send(phone) {
      if (!demo) return callFn('sendCode', {phone});
      const us = await demoUsers();
      if (us.length && !us.some(u => u.phone === phone && u.active !== false)) throw Object.assign(new Error('x'), {code: 'not-registered'});
      await new Promise(r => setTimeout(r, 500));
    },
    async verify(phone, code) {
      if (!demo) {
        const {token} = await callFn('verifyCode', {phone, code});
        try { await auth.signInWithCustomToken(token); }
        catch (e) { throw Object.assign(new Error('signin'), {code: e.code === 'auth/network-request-failed' ? 'net' : (e.code || 'signin')}); }
        return;
      }
      if (code !== DEMO_CODE) throw Object.assign(new Error('x'), {code: 'bad-code'});
      const us = await demoUsers();
      let u = us.find(x => x.phone === phone && x.active !== false);
      if (!u && !us.length) { u = {id: 'u_' + newId(), name: t('superAdminName'), phone, role: 'superadmin', active: true, lang, sites: []}; await DPStore.set('users', u.id, u, false); }
      if (!u) throw Object.assign(new Error('x'), {code: 'not-registered'});
      ls.set('dp.demo.session', u.id); demoAuthChanged();
    },
    async out() { if (demo) { ls.set('dp.demo.session', null); demoAuthChanged(); } else await auth.signOut(); },
  };
  let demoAuthChanged = () => {};

  // Signed-in person's profile (users/{uid}), kept live; null when signed out.
  function onUser(cb) {
    const emit = u => { cur.user = u; if (u && u.theme) { takeTheme(u.theme); if (!document.querySelector('.login')) applyTheme(); } if (u && u.lang && u.lang !== lang) setLang(u.lang, false).then(() => cb(u)); else { if (u && u.lang && !ls.get('dp.lang')) ls.set('dp.lang', u.lang); cb(u); } };
    if (demo) {
      let unsub = null;
      const check = () => {
        if (unsub) { unsub(); unsub = null; }
        const id = ls.get('dp.demo.session');
        if (!id) return emit(null);
        unsub = DPStore.watch('users', l => { const u = l.find(x => x.id === id); emit(u && u.active !== false ? {uid: u.id, ...u, demo: true} : null); });
      };
      demoAuthChanged = check; check();
      return;
    }
    let unsub = null, unsubC = null;
    auth.onAuthStateChanged(u => {
      if (unsub) { unsub(); unsub = null; }
      if (unsubC) { unsubC(); unsubC = null; }
      if (!u) return emit(null);
      // the own phone number is kept in contacts/{uid} (only a few people may read others' numbers)
      let prof, phone = '';
      const out = () => emit(prof ? {...prof, phone: phone || prof.phone || ''} : null);
      // a read that fails because access was taken away signs out; any other failure (the phone's database link
      // stopped) keeps the person signed in and lets the app open itself again
      const lost = e => { const c = (e && e.code) || ''; if (!prof || c === 'permission-denied' || c === 'unauthenticated') return emit(null); try { window.DPStore && DPStore.onWatchErr && DPStore.onWatchErr(e, 'users'); } catch (x) {} };
      try {
        unsub = db.collection('users').doc(u.uid).onSnapshot(s => { prof = s.exists && s.data().active !== false ? {uid: u.uid, ...s.data()} : null; out(); }, lost);
        unsubC = db.collection('contacts').doc(u.uid).onSnapshot(s => { const p = s.exists ? s.data().phone || '' : ''; if (p === phone) return; phone = p; if (prof) out(); }, () => {});
      } catch (e) { lost(e); }
    });
  }

  // GPS: best reading within maxWait, stops early at ≤ 8 m.
  function readGps(maxWait = 12000) {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej(new Error('nogps'));
      let best = null, id = null;
      const done = () => { navigator.geolocation.clearWatch(id); clearTimeout(tm); best ? res(best) : rej(new Error('nogps')); };
      const tm = setTimeout(done, maxWait);
      id = navigator.geolocation.watchPosition(p => {
        const c = p.coords, g = {lat: c.latitude, lng: c.longitude, alt: c.altitude, acc: c.accuracy, at: Date.now()};
        if (!best || g.acc < best.acc) best = g;
        if (g.acc <= 8) done();
      }, e => { if (!best) { navigator.geolocation.clearWatch(id); clearTimeout(tm); rej(e); } }, {enableHighAccuracy: true, maximumAge: 0, timeout: maxWait});
    });
  }

  // Record each login with time and GPS (the GPS part only if the phone allows it).
  async function logLogin(user, app) {
    const key = 'dp.loginlogged.' + user.uid;
    if (ls.get(key) === (demo ? ls.get('dp.demo.session') : 'y')) return;
    ls.set(key, demo ? ls.get('dp.demo.session') : 'y');
    let g = null; try { g = await readGps(8000); } catch (e) {}
    await DPStore.add('logins', {uid: user.uid, name: user.name || '', role: user.role, app, at: Date.now(),
      lat: g ? g.lat : null, lng: g ? g.lng : null, acc: g ? Math.round(g.acc) : null, ua: navigator.userAgent.slice(0, 160)}).catch(() => {});
  }

  // service worker: auto-update. A new version reloads the app by itself only when nothing is being typed or saved;
  // otherwise the app shows a small "new version" bar (DP.sw.onReady) and the person taps it or Refresh.
  const sw = {reg: null, ready: false, listeners: [], onReady: f => sw.listeners.push(f)};
  let reloadedNow = () => false;
  const busyNow = () => !!(window.DP_BUSY || document.querySelector('dialog[open]') || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) || document.querySelector('.dash.editing'));
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !/claudeusercontent|claude\.ai/.test(location.host)) {
    navigator.serviceWorker.register('sw.js').then(r => {
      sw.reg = r;
      setInterval(() => r.update().catch(() => {}), 30 * 60e3);
      // phone apps come back from the background without reloading: look for a new version then too
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { r.update().catch(() => {}); sw.checkLive(); } });
    }).catch(() => {});
    let reloaded = false;
    reloadedNow = () => reloaded;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || !hadController) return;   // the very first install is not an update
      if (!busyNow() || sw.wanted) { reloaded = true; sessionStorage.setItem('dp.refreshed', '1'); location.reload(); return; }
      sw.ready = true; sw.listeners.forEach(f => f());
    });
  }
  sw.busyNow = busyNow;
  // Is this copy the version that is live? Asks the server directly (never a saved copy). If the server has a newer
  // version and the normal update does not bring it within a few seconds, the saved copies are dropped and the app
  // opens again once (no launch screen). Returns 'new' (updating), 'same' or 'unknown' (no signal).
  const vnum = v => String(v || '').split('.').map(n => +n || 0).reduce((a, n) => a * 1000 + n, 0);
  sw.checkLive = async () => {
    if (!navigator.onLine || !('fetch' in window)) return 'unknown';
    let live = '';
    try { const r = await fetch('../shared/config.js?live=' + Date.now(), {cache: 'no-store'}); live = ((await r.text()).match(/APP_VERSION = '([^']+)'/) || [])[1] || ''; } catch (e) { return 'unknown'; }
    if (!live || vnum(live) <= vnum(window.APP_VERSION)) return 'same';
    if (sw.reg) await Promise.race([sw.reg.update().catch(() => {}), new Promise(r => setTimeout(r, 6000))]);
    setTimeout(async () => {
      if (reloadedNow()) return;
      if (busyNow()) { sw.ready = true; sw.listeners.forEach(f => f()); return; }
      try { if (sessionStorage.getItem('dp.healed') === live) return; sessionStorage.setItem('dp.healed', live); } catch (e) {}
      try { const ks = await caches.keys(); await Promise.all(ks.filter(k => k.startsWith('dp-')).map(k => caches.delete(k))); } catch (e) {}
      sessionStorage.setItem('dp.refreshed', '1'); location.reload();
    }, 4000);
    return 'new';
  };
  if (location.protocol === 'https:' && 'serviceWorker' in navigator && !/claudeusercontent|claude\.ai/.test(location.host)) setTimeout(() => sw.checkLive(), 5000);

  // the first person's stand-in name ("Super Admin" in any language) is shown in the language in use
  const DEF_NAMES = new Set(['超级管理员', '超級管理員', 'Super Admin', 'Pentadbir Super', 'প্রধান অ্যাডমিন', 'Admin Utama', 'អ្នកគ្រប់គ្រងកំពូល', 'အဓိက အက်ဒမင်', 'मुख्य एडमिन', 'ผู้ดูแลสูงสุด', 'Quản trị chính']);
  const uname = n => { const s = String(n || '').trim(); return DEF_NAMES.has(s) ? t('superAdminName') : n; };
  const firstName = n => { const s = String(n || '').trim(); return DEF_NAMES.has(s) ? t('superAdminName') : s.split(' ')[0]; };
  window.DP = {$, $$, esc, uname, firstName, ls, t, words, LANGS, langLabel, langBoth, setLang, loadLang, loadScript, BASE, phoneLang, get langChosen() { return !!ls.get('dp.lang'); }, tIn, builtIn, setWords, wordKeys: () => Object.keys(T.en || {}), onLang: f => langListeners.push(f), get lang() { return lang; },
    setTheme, themeOf, applyTheme, loginLook, setLook, lookOf, LOOKS, LOOK_COLOURS, splashDone, normPhone, showPhone, COUNTRIES, ROLES, LEVEL, levelOf, isMgmt, isManager,
    demo, DEMO_CODE, get auth() { return auth; }, get db() { return db; }, get storage() { return storage; }, callFn, login, onUser, cur,
    readGps, logLogin, newId, ymd, today, addDays, toMs, BASE, sw,
    ready: Promise.all([loadLang('en'), loadLang(lang)]).then(() => { document.documentElement.lang = lang; })};
})();
