// Shared code for both apps: Firebase start-up, phone-number login, translations, small helpers.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  // ---- translations (more languages are added later; missing words fall back to English) ----
  const T = {
    'zh-Hans': {
      phone: '手机号码', sendCode: '发送验证码', code: '短信验证码', login: '登录', back: '换号码',
      sending: '发送中…', checking: '检查中…', codeSent: '验证码已发到 {p}', notRegistered: '这个号码还没登记，请找管理员。',
      badPhone: '号码不对，请再看一下。', badCode: '验证码不对或已过期。', tooMany: '试太多次了，请等几分钟。',
      netErr: '没有网络，请再试。', demo: '示范模式：还没连 Firebase，用的是示范的树。', logout: '登出',
      onlyRed: '只看红色', allTrees: '全部的树', redCount: '{n} 棵红色', layerStd: '标准', layerStreet: '街道', layerTopo: '地形', layerSat: '卫星',
      tree: '树', block: '区块', variety: '品种', planted: '种植日期', age: '树龄', years: '年', status: '情况', why: '为什么红',
      ok: '没问题', reasonProblem: '有问题报告还没处理', reasonHarvest: '收果比绑果多', reasonDead: '死树或要补种',
      wrongApp: '你的账号请用另一个 App。', version: '版本',
    },
    en: {
      phone: 'Phone number', sendCode: 'Send code', code: 'SMS code', login: 'Log in', back: 'Change number',
      sending: 'Sending…', checking: 'Checking…', codeSent: 'Code sent to {p}', notRegistered: 'This number is not registered. Please ask an admin.',
      badPhone: 'That number does not look right.', badCode: 'Wrong or expired code.', tooMany: 'Too many tries. Please wait a few minutes.',
      netErr: 'No connection. Please try again.', demo: 'Demo mode: Firebase is not connected yet, these are sample trees.', logout: 'Log out',
      onlyRed: 'Only red', allTrees: 'All trees', redCount: '{n} red', layerStd: 'Standard', layerStreet: 'Street', layerTopo: 'Terrain', layerSat: 'Satellite',
      tree: 'Tree', block: 'Block', variety: 'Variety', planted: 'Planted', age: 'Age', years: 'yrs', status: 'Status', why: 'Why red',
      ok: 'No problem', reasonProblem: 'Open problem report', reasonHarvest: 'Harvested more than tied', reasonDead: 'Dead or to replant',
      wrongApp: 'Please use the other app for your account.', version: 'Version',
    },
    ms: {
      phone: 'Nombor telefon', sendCode: 'Hantar kod', code: 'Kod SMS', login: 'Log masuk', back: 'Tukar nombor',
      sending: 'Menghantar…', checking: 'Menyemak…', codeSent: 'Kod dihantar ke {p}', notRegistered: 'Nombor ini belum didaftar. Sila hubungi admin.',
      badPhone: 'Nombor tidak betul.', badCode: 'Kod salah atau tamat tempoh.', tooMany: 'Terlalu banyak cubaan. Sila tunggu beberapa minit.',
      netErr: 'Tiada sambungan. Sila cuba lagi.', demo: 'Mod demo: Firebase belum disambung, ini pokok contoh.', logout: 'Log keluar',
      onlyRed: 'Merah sahaja', allTrees: 'Semua pokok', redCount: '{n} merah', layerStd: 'Biasa', layerStreet: 'Jalan', layerTopo: 'Rupa bumi', layerSat: 'Satelit',
      tree: 'Pokok', block: 'Blok', variety: 'Varieti', planted: 'Ditanam', age: 'Umur', years: 'thn', status: 'Status', why: 'Kenapa merah',
      ok: 'Tiada masalah', reasonProblem: 'Laporan masalah belum selesai', reasonHarvest: 'Tuai lebih dari ikat', reasonDead: 'Mati atau perlu tanam semula',
      wrongApp: 'Sila guna aplikasi yang satu lagi.', version: 'Versi',
    },
  };
  let lang = (() => { try { return localStorage.getItem('dp.lang') || 'zh-Hans'; } catch (e) { return 'zh-Hans'; } })();
  const t = (k, vars) => { let s = (T[lang] && T[lang][k]) || T.en[k] || k; for (const v in vars || {}) s = s.replace('{' + v + '}', vars[v]); return s; };
  const addWords = (l, words) => { T[l] = Object.assign(T[l] || {}, words); };
  const setLang = l => { lang = l; try { localStorage.setItem('dp.lang', l); } catch (e) {} };

  // ---- phone numbers: Malaysian numbers can be typed as 012-3456789; others need +country code ----
  function normPhone(raw) {
    let d = String(raw || '').replace(/[^\d+]/g, '');
    if (d.startsWith('00')) d = '+' + d.slice(2);
    if (!d.startsWith('+')) d = d.startsWith('60') ? '+' + d : d.startsWith('0') ? '+60' + d.slice(1) : '+60' + d;
    return /^\+\d{8,15}$/.test(d) ? d : null;
  }

  // ---- Firebase ----
  const cfg = window.FIREBASE_CONFIG;
  const demo = !cfg;
  let fb = null, auth = null, db = null;
  if (!demo) {
    fb = firebase.initializeApp(cfg);
    auth = firebase.auth(); db = firebase.firestore();
    // keep data on the phone so the app works without signal; writes wait and upload later
    db.enablePersistence({synchronizeTabs: true}).catch(() => {});
  }

  // Calls a Cloud Function made with onCall (same wire format as the Firebase SDK, without loading it).
  async function callFn(name, data) {
    const url = `https://${window.FUNCTIONS_REGION}-${cfg.projectId}.cloudfunctions.net/${name}`;
    const headers = {'Content-Type': 'application/json'};
    if (auth && auth.currentUser) headers.Authorization = 'Bearer ' + await auth.currentUser.getIdToken();
    let r;
    try { r = await fetch(url, {method: 'POST', headers, body: JSON.stringify({data})}); }
    catch (e) { throw Object.assign(new Error('net'), {code: 'net'}); }
    const j = await r.json().catch(() => ({}));
    if (j.error) throw Object.assign(new Error(j.error.message || 'error'), {code: j.error.details?.code || j.error.status || 'error'});
    return j.result;
  }

  // ---- login screen: phone → SMS code → signed in (stays signed in on this phone) ----
  function loginScreen(el, onDone) {
    let phone = null;
    const msg = (s, bad) => { const m = $('.lmsg', el); m.textContent = s || ''; m.classList.toggle('bad', !!bad); };
    const errText = c => ({'not-registered': t('notRegistered'), 'bad-phone': t('badPhone'), 'bad-code': t('badCode'),
      'too-many': t('tooMany'), net: t('netErr')}[c] || t('netErr'));
    const stepPhone = () => {
      el.innerHTML = `<form class="login"><label>${esc(t('phone'))}<input name=p type=tel inputmode=tel autocomplete=tel required placeholder="012-345 6789"></label>
        <button>${esc(t('sendCode'))}</button><p class=lmsg></p></form>`;
      $('form', el).onsubmit = async e => {
        e.preventDefault();
        phone = normPhone(e.target.p.value);
        if (!phone) return msg(t('badPhone'), true);
        const b = $('button', el); b.disabled = true; msg(t('sending'));
        try { await callFn('sendCode', {phone}); stepCode(); }
        catch (err) { msg(errText(err.code), true); b.disabled = false; }
      };
    };
    const stepCode = () => {
      el.innerHTML = `<form class="login"><p>${esc(t('codeSent', {p: phone}))}</p>
        <label>${esc(t('code'))}<input name=c inputmode=numeric autocomplete=one-time-code pattern="\\d{4,8}" required></label>
        <button>${esc(t('login'))}</button><button type=button class=link>${esc(t('back'))}</button><p class=lmsg></p></form>`;
      $('.link', el).onclick = stepPhone;
      $('form', el).onsubmit = async e => {
        e.preventDefault();
        const b = $('button', el); b.disabled = true; msg(t('checking'));
        try {
          const {token} = await callFn('verifyCode', {phone, code: e.target.c.value.trim()});
          await auth.signInWithCustomToken(token);
          onDone && onDone();
        } catch (err) { msg(errText(err.code), true); b.disabled = false; }
      };
    };
    stepPhone();
  }

  // Signed-in user's profile (users/{uid}); null when signed out.
  function onUser(cb) {
    if (demo) return cb({uid: 'demo', name: 'Demo', role: 'superadmin', demo: true});
    let unsub = null;
    auth.onAuthStateChanged(u => {
      if (unsub) { unsub(); unsub = null; }
      if (!u) return cb(null);
      unsub = db.collection('users').doc(u.uid).onSnapshot(s => cb(s.exists ? {uid: u.uid, ...s.data()} : null), () => cb(null));
    });
  }

  // service worker: auto-update; reload once when a new version takes over
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }

  window.DP = {$, esc, t, setLang, addWords, get lang() { return lang; }, normPhone, demo, get auth() { return auth; }, get db() { return db; }, callFn, loginScreen, onUser};
})();
