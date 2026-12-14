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
  let lang = ls.get('dp.lang') || 'zh-Hans';
  if (!LANGS.some(x => x.id === lang)) lang = 'zh-Hans';
  const t = (k, vars) => {
    let s = (T[lang] && T[lang][k]) ?? (T.en && T.en[k]) ?? k;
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

  // ---------- theme: follows the phone unless chosen in settings ----------
  const themeOf = () => ls.get('dp.theme') || 'auto';
  const applyTheme = () => {
    const m = themeOf(), dark = m === 'dark' || (m === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = dark ? '#0d1311' : '#f3f6f4';
  };
  const setTheme = m => { ls.set('dp.theme', m); applyTheme(); };
  // Launch screen (#splash in index.html): shown at least ~0.8 s from page start, then fades out.
  const splashDone = () => {
    const sp = document.getElementById('splash'); if (!sp || sp.dataset.done) return; sp.dataset.done = 1;
    const t0 = window.performance ? performance.now() : 800;
    setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 450); }, Math.max(0, 800 - t0));
  };
  applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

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
    if (firebase.storage) storage = firebase.storage();
    // keep data on the phone so the app works without signal; writes wait and upload later
    db.enablePersistence({synchronizeTabs: true}).catch(() => {});
  }
  async function callFn(name, data) {
    const url = `https://${window.FUNCTIONS_REGION}-${cfg.projectId}.cloudfunctions.net/${name}`;
    const headers = {'Content-Type': 'application/json'};
    if (auth && auth.currentUser) headers.Authorization = 'Bearer ' + await auth.currentUser.getIdToken();
    let r;
    try { r = await fetch(url, {method: 'POST', headers, body: JSON.stringify({data})}); }
    catch (e) { throw Object.assign(new Error('net'), {code: 'net'}); }
    const j = await r.json().catch(() => ({}));
    if (j.error) throw Object.assign(new Error(j.error.message || 'error'), {code: (j.error.details && j.error.details.code) || j.error.status || 'error'});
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
      if (!demo) { const {token} = await callFn('verifyCode', {phone, code}); await auth.signInWithCustomToken(token); return; }
      if (code !== DEMO_CODE) throw Object.assign(new Error('x'), {code: 'bad-code'});
      const us = await demoUsers();
      let u = us.find(x => x.phone === phone && x.active !== false);
      if (!u && !us.length) { u = {id: 'u_' + newId(), name: 'Super Admin', phone, role: 'superadmin', active: true, lang, sites: []}; await DPStore.set('users', u.id, u, false); }
      if (!u) throw Object.assign(new Error('x'), {code: 'not-registered'});
      ls.set('dp.demo.session', u.id); demoAuthChanged();
    },
    async out() { if (demo) { ls.set('dp.demo.session', null); demoAuthChanged(); } else await auth.signOut(); },
  };
  let demoAuthChanged = () => {};

  // Signed-in person's profile (users/{uid}), kept live; null when signed out.
  function onUser(cb) {
    const emit = u => { cur.user = u; if (u && u.lang && u.lang !== lang) setLang(u.lang, false).then(() => cb(u)); else cb(u); };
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
    let unsub = null;
    auth.onAuthStateChanged(u => {
      if (unsub) { unsub(); unsub = null; }
      if (!u) return emit(null);
      unsub = db.collection('users').doc(u.uid).onSnapshot(s => emit(s.exists && s.data().active !== false ? {uid: u.uid, ...s.data()} : null), () => emit(null));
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

  // service worker: auto-update; the app decides when to reload (not in the middle of unsent work)
  const swState = {waiting: false};
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !/claudeusercontent|claude\.ai/.test(location.host)) {
    navigator.serviceWorker.register('sw.js').then(r => {
      setInterval(() => r.update().catch(() => {}), 30 * 60e3);
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && !window.DP_BUSY) { reloaded = true; location.reload(); } });
  }

  window.DP = {$, $$, esc, ls, t, words, LANGS, setLang, loadLang, onLang: f => langListeners.push(f), get lang() { return lang; },
    setTheme, themeOf, applyTheme, splashDone, normPhone, showPhone, COUNTRIES, ROLES, LEVEL, levelOf, isMgmt, isManager,
    demo, DEMO_CODE, get auth() { return auth; }, get db() { return db; }, get storage() { return storage; }, callFn, login, onUser, cur,
    readGps, logLogin, newId, ymd, today, addDays, toMs, BASE,
    ready: Promise.all([loadLang('en'), loadLang(lang)]).then(() => { document.documentElement.lang = lang; })};
})();
