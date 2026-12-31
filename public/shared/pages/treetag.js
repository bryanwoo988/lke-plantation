// Photograph a tree's number tag to fill in the tree number (Bryan 12-31). Only for people the Super Admin switched it on
// for (Settings > 拍照认树编号, App.feat('treeTag')); nobody else sees the button or downloads anything.
// Reading happens on the phone itself (vendor/ocr), so it works without internet once its files are on the phone.
// A wrong reading is nearly always the number of another real tree, so the tree list can't catch it: the number is
// only filled in after the person has compared it with the photo and tapped "the same".
(function () {
  const {esc, t} = DP;
  const {icon} = DPUI;
  const L = DPLogic, C = window.PC;
  const FEAT = 'treeTag';
  const touch = () => !!(window.matchMedia && matchMedia('(pointer:coarse)').matches);   // phones and tablets; a computer has no camera to point at a tag
  const may = () => App.feat(FEAT) && touch();

  // ---------- the reader and its files ----------
  // Kept in a store of their own (not the app's, which is emptied at every new version), so they are fetched only once.
  const STORE = 'lke-ocr-7.0.0', DIR = DP.BASE + 'vendor/ocr/';
  // some old phones lack the faster kind of instructions (SIMD): they get the plain engine
  const simd = (() => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } })();
  const FILES = [['tesseract.min.js', .01], ['worker.min.js', .01], [simd ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js', .33], ['eng.traineddata.gz', .65]];
  const store = async () => { try { return await caches.open(STORE); } catch (e) { return null; } };
  const kept = async () => { const c = await store(); if (!c) return false; for (const [f] of FILES) if (!(await c.match(DIR + f))) return false; return true; };
  let getting = null, share = 0; const onShare = new Set();
  // fetches what is missing; several callers share one download
  const get = () => getting || (getting = (async () => {
    const c = await store(), out = []; let done = 0;
    if (c) for (const k of await caches.keys()) if (/^lke-ocr-/.test(k) && k !== STORE) caches.delete(k);
    for (const [f, part] of FILES) {
      let r = c && await c.match(DIR + f);
      if (!r) { r = await fetch(DIR + f, {cache: 'no-store'}); if (!r.ok) throw new Error('ocr-file ' + r.status); const b = await r.blob(); if (c) { try { await c.put(DIR + f, new Response(b)); } catch (e) { /* the phone is full: used now, fetched again next time */ } } r = new Response(b); }
      out.push(await r.blob()); done += part; share = Math.min(1, done); onShare.forEach(x => x(share));
    }
    return out;
  })().finally(() => { getting = null; }));

  let reader = null, idle = null;
  // the files are handed over from here, so the reader itself never needs the internet
  const start = () => reader || (reader = (async () => {
    const [lib, wk, core, data] = await get(), js = b => URL.createObjectURL(new Blob([b], {type: 'text/javascript'}));
    if (!window.Tesseract) { const u = js(lib); await DP.loadScript(u); URL.revokeObjectURL(u); }
    if (!window.Tesseract) throw new Error('ocr-lib');
    // the reader asks for its letter data by address: that one request is answered with the copy kept here
    const ud = URL.createObjectURL(data), uc = js(core), uw = js(new Blob([`{const f=self.fetch.bind(self);self.fetch=(u,o)=>/eng\\.traineddata/.test(String(u))?f(${JSON.stringify(ud)}):f(u,o);}\n`, wk]));
    try {
      const w = await Tesseract.createWorker('eng', 1, {workerPath: uw, workerBlobURL: false, corePath: uc + '#.js', langPath: location.origin + '/ocr', cacheMethod: 'none', errorHandler: () => {}});
      await w.setParameters({tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ', user_defined_dpi: '150'});
      return w;
    } finally { [ud, uc, uw].forEach(u => URL.revokeObjectURL(u)); }
  })().catch(e => { reader = null; throw e; }));
  // the reader takes memory: put away a minute after the camera is closed
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => { const r = reader; reader = null; if (r) r.then(w => w.terminate()).catch(() => {}); }, 60e3); };

  // ---------- from a picture to a number ----------
  // grey, stretched to full contrast, turned a little (tags hang crooked), brought to one height
  function prep(src, h, deg) {
    const s = h / src.height, c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.width * s)); c.height = h;
    const g = c.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high';
    if (deg) { g.fillStyle = '#777'; g.fillRect(0, 0, c.width, h); g.translate(c.width / 2, h / 2); g.rotate(deg * Math.PI / 180); g.translate(-c.width / 2, -h / 2); }
    g.drawImage(src, 0, 0, c.width, h);
    const d = g.getImageData(0, 0, c.width, h), a = d.data, n = a.length / 4, hist = new Uint32Array(256);
    for (let i = 0; i < a.length; i += 4) { const v = (a[i] * 77 + a[i + 1] * 150 + a[i + 2] * 29) >> 8; a[i] = v; hist[v]++; }
    let lo = 0, hi = 255, q = 0; while ((q += hist[lo]) < n * .01) lo++; q = 0; while ((q += hist[hi]) < n * .05) hi--;
    const k = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = Math.max(0, Math.min(255, (a[i] - lo) * k));
    g.putImageData(d, 0, 0); return c;
  }
  // the tree number in what was read: one of our garden codes and up to 4 digits, at the end of a line.
  // The company names on the tag (LKE GROUP, AGRIONEX) never fit that. A line of digits alone is a weak hint for the garden in use.
  const DIGIT = {O: '0', Q: '0', I: '1', L: '1', S: '5', B: '8', Z: '2'};
  function pick(txt, codes, site) {
    const lines = String(txt || '').toUpperCase().split('\n').map(l => l.replace(/[^A-Z0-9]/g, '')).filter(Boolean);
    const re = new RegExp('(' + codes.join('|') + ')([0-9OQILSBZ]{1,4})$');
    for (const l of lines) { const m = codes.length && l.match(re); if (m && /\d/.test(m[2])) { const n = Number(m[2].replace(/\D/g, x => DIGIT[x])); if (n) return {id: m[1] + '-' + n}; } }
    for (const l of lines) if (site && /^\d{1,4}$/.test(l) && Number(l)) return {id: site + '-' + Number(l), weak: true};
    return null;
  }
  // closer in on where the number stands: for reading a small, far tag again, and for the photo shown beside the number (easy to compare)
  function closer(src, at) {
    const w = Math.min(src.width, Math.max(at.w * src.width * 2.6, at.h * src.height * 5 * 1.62)), h = Math.min(src.height, w / 1.62); if (w > src.width * .85) return null;
    const x = Math.max(0, Math.min(src.width - w, (at.x + at.w / 2) * src.width - w / 2)), y = Math.max(0, Math.min(src.height - h, (at.y + at.h / 2) * src.height - h / 2));
    const c = document.createElement('canvas'), k = Math.max(1, 900 / w); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height); return c;
  }
  // Several looks at the same picture. Two looks that agree: sure. Otherwise everything seen is offered to choose from.
  const LOOKS = [[330, '11', 0], [420, '6', 0], [250, '11', 0], [330, '11', -11], [330, '11', 11], [380, '6', -7], [380, '6', 7]];
  async function read(src, o, looks = LOOKS, ms = 9000) {
    const w = await start(), t0 = Date.now(), seen = new Map(), spot = new Map(); let near = null;   // near: once a small number is found, the next looks go close up to it
    for (const [h, mode, deg] of looks) {
      if (o.dead && o.dead()) break;
      await w.setParameters({tessedit_pageseg_mode: mode});
      const pic = prep(near || src, h, deg), {data} = await w.recognize(pic, {}, {text: true, blocks: !deg && !near}), r = pick(data.text, o.codes, o.site);
      if (r && !deg && !near && !spot.has(r.id)) for (const b of data.blocks || []) for (const g of b.paragraphs) for (const l of g.lines) { const x = pick(l.text, o.codes, o.site); if (x && x.id === r.id) spot.set(r.id, {x: l.bbox.x0 / pic.width, y: l.bbox.y0 / h, w: (l.bbox.x1 - l.bbox.x0) / pic.width, h: (l.bbox.y1 - l.bbox.y0) / h}); }
      if (r) { const n = (seen.get(r.id) || 0) + (r.weak ? .5 : 1); seen.set(r.id, n); if (n >= 2) return {sure: r.id, all: [...seen.keys()], at: spot.get(r.id) || [...spot.values()][0]}; if (!near && spot.has(r.id)) near = closer(src, spot.get(r.id)); }
      if (Date.now() - t0 > ms) break;   // a slow phone: work with what there is
    }
    return {sure: '', all: [...seen.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0])};
  }
  // a photo from the phone has no frame: the whole picture first, then closer and closer to its middle
  async function readPhoto(img, o) {
    const all = new Set();
    for (const part of [1, .6, .35]) {
      const w = img.width * part, h = img.height * part, c = document.createElement('canvas'), s = Math.min(1, 2400 / Math.max(w, h)); c.width = Math.round(w * s); c.height = Math.round(h * s);
      c.getContext('2d').drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, c.width, c.height);
      const H = part === 1 ? 1400 : part === .6 ? 1000 : 640, r = await read(c, o, [[H, '11', 0], [Math.round(H * .7), '11', 0], [Math.round(H * .8), '11', -9], [Math.round(H * .8), '11', 9]], 12000);
      if (r.sure) { if (r.at) r.at = {x: (1 - part) / 2 + r.at.x * part, y: (1 - part) / 2 + r.at.y * part, w: r.at.w * part, h: r.at.h * part}; return r; } r.all.forEach(x => all.add(x)); if (o.dead()) break;
    }
    return {sure: '', all: [...all]};
  }

  // ---------- camera ----------
  // o = {sites(): gardens this box takes, site(): the garden in use, onTag(id): fill it in, type(): the person types it instead}
  function open(o) {
    const d = document.createElement('dialog'); d.className = 'tagcam'; const q = s => d.querySelector(s);
    d.innerHTML = `<div class="tg-live"><video playsinline muted autoplay></video>
        <div class="tg-box" data-box><i></i><i></i><i></i><i></i></div><div class="tg-hint" data-hint></div>
        <div class="tg-top"><button type="button" class="tg-round" data-x aria-label="${esc(t('close'))}">${icon('x')}</button><b>${esc(t('tagTitle'))}</b><span class="tg-round none"></span></div>
        <div class="tg-ctl"><div class="tg-zoom" data-zoom hidden><button type="button" class="tg-round" data-z="-1" aria-label="${esc(t('tagFarther'))}">${icon('minus')}</button><input type="range" min="0" max="100" step="1" value="0" aria-label="${esc(t('tagCloser'))}"><button type="button" class="tg-round" data-z="1" aria-label="${esc(t('tagCloser'))}">${icon('plus')}</button><b class="num" data-zn>1×</b></div>
          <div class="tg-row"><label class="tg-side">${icon('image')}<span>${esc(t('tagPick'))}</span><input type="file" accept="image/*" hidden></label><button type="button" class="tg-shot" data-shot disabled aria-label="${esc(t('takePhoto'))}"><i></i></button><button type="button" class="tg-side" data-light hidden aria-pressed="false"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8v4l-2 3v10a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V10L8 7zM8 7h8M12 13v2"/></svg><span>${esc(t('tagLight'))}</span></button><span class="tg-side none" data-nolight></span></div></div></div>
      <div class="tg-res" data-res hidden></div>`;
    document.body.appendChild(d);
    const video = q('video'), box = q('[data-box]'), hint = q('[data-hint]'), shot = q('[data-shot]'), res = q('[data-res]'), range = q('input[type=range]');
    let dead = false, stream = null, track = null, me = null, photoUrl = '', turn = 0, busy = false, probeT = null, slow = 0;
    const codes = App.sites.map(s => s.id).filter(x => /^[A-Z]+$/.test(x)).sort((a, b) => b.length - a.length);
    const ro = my => ({codes, site: o.site(), dead: () => dead || my !== turn});
    const stop = () => { clearTimeout(probeT); if (stream) stream.getTracks().forEach(x => x.stop()); stream = track = null; video.srcObject = null; };
    const close = () => { if (d.open) d.close(); };
    d.addEventListener('close', () => { dead = true; stop(); rest(); removeEventListener('hashchange', close); document.removeEventListener('visibilitychange', vis); onShare.delete(loading); if (photoUrl) URL.revokeObjectURL(photoUrl); d.remove(); });
    addEventListener('hashchange', close);
    const say = (txt, ic = 'search', ok = false) => { hint.className = 'tg-hint' + (ok ? ' ok' : ''); hint.innerHTML = `${icon(ic)}<span>${esc(txt)}</span>`; box.classList.toggle('ok', ok); };

    // ---- zoom: the camera's own first (it really brings the tag closer), then the picture is enlarged
    const Z = {max: 1, hwBase: 1, hwMax: 1, now: 1, dig: 1};
    const setZoom = v => {
      Z.now = Math.max(1, Math.min(Z.max, v)); const hw = Math.min(Z.now, Z.hwMax); Z.dig = Z.now / hw;
      if (track && Z.hwMax > 1) { clearTimeout(Z.t); Z.t = setTimeout(() => { if (track) track.applyConstraints({advanced: [{zoom: Z.hwBase * hw}]}).catch(() => {}); }, 40); }
      video.style.transform = Z.dig > 1.001 ? `scale(${Z.dig})` : '';
      range.value = Z.max > 1 ? Math.round(Math.log(Z.now) / Math.log(Z.max) * 100) : 0; range.style.setProperty('--p', range.value + '%');
      q('[data-zn]').textContent = (Z.now < 9.95 ? Math.round(Z.now * 10) / 10 : Math.round(Z.now)) + '×';
      if (!busy) aim();
    };
    range.oninput = () => setZoom(Math.pow(Z.max, range.value / 100));
    // + and -: a step at once, and on while held (the app drops a second quick tap, so this does not wait for the click)
    d.querySelectorAll('[data-z]').forEach(b => { let tm = null; const step = k => setZoom(Z.now * (b.dataset.z > 0 ? k : 1 / k)), off = () => { clearInterval(tm); tm = null; };
      b.onpointerdown = e => { e.preventDefault(); off(); step(1.4); const t0 = Date.now(); tm = setInterval(() => { if (dead) off(); else if (Date.now() - t0 > 350) step(1.06); }, 50); };
      b.onpointerup = b.onpointercancel = b.onpointerleave = off; b.onclick = e => { if (!e.detail) step(1.4); }; });
    { let p0 = 0, z0 = 1; const live = q('.tg-live'), dist = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      live.addEventListener('touchstart', e => { if (e.touches.length === 2) { p0 = dist(e); z0 = Z.now; } }, {passive: true});
      live.addEventListener('touchmove', e => { if (e.touches.length === 2 && p0) { e.preventDefault(); setZoom(z0 * dist(e) / p0); } }, {passive: false});
      live.addEventListener('touchend', e => { if (e.touches.length < 2) p0 = 0; }, {passive: true}); }

    const aim = () => say(t('tagAim'));
    async function camera() {
      stop(); shot.disabled = true;
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
        const s = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 2560}, height: {ideal: 1440}}});
        if (dead || !res.hidden) return s.getTracks().forEach(x => x.stop());
        stream = s; track = s.getVideoTracks()[0]; video.srcObject = s; await video.play().catch(() => {});
      } catch (e) { if (!dead) result('nocam'); return; }
      const cap = track.getCapabilities ? track.getCapabilities() : {}, set = track.getSettings ? track.getSettings() : {}, z = cap.zoom;
      Z.hwBase = 1; Z.hwMax = 1;
      if (z && z.max > z.min) { Z.hwBase = Math.max(z.min, Math.min(z.max, set.zoom || (z.min <= 1 && z.max >= 1 ? 1 : z.min))) || 1; Z.hwMax = Math.min(8, z.max / Z.hwBase); }
      Z.max = Z.hwMax > 1 ? Math.min(12, Z.hwMax * 2) : 4;
      q('[data-zoom]').hidden = false; setZoom(1);
      const light = q('[data-light]'); light.hidden = !cap.torch; q('[data-nolight]').hidden = !!cap.torch; light.setAttribute('aria-pressed', 'false'); light.classList.remove('on');
      light.onclick = () => { const on = light.getAttribute('aria-pressed') !== 'true'; track.applyConstraints({advanced: [{torch: on}]}).then(() => { light.setAttribute('aria-pressed', on); light.classList.toggle('on', on); }).catch(() => {}); };
      shot.disabled = false; probe();
    }
    // the part of the camera picture inside the frame, at the camera's full detail
    function grab(more = 0, maxW = 1600) {
      const vw = video.videoWidth, vh = video.videoHeight, r = q('.tg-live').getBoundingClientRect(), b = box.getBoundingClientRect(); if (!vw || !vh) return null;
      const s = Math.max(r.width / vw, r.height / vh) * Z.dig;   // screen points per camera pixel (the picture covers the screen)
      let w = b.width * (1 + more) / s, h = b.height * (1 + more) / s; w = Math.min(w, vw); h = Math.min(h, vh);
      const cx = vw / 2 + (b.left + b.width / 2 - r.left - r.width / 2) / s, cy = vh / 2 + (b.top + b.height / 2 - r.top - r.height / 2) / s;
      const x = Math.max(0, Math.min(vw - w, cx - w / 2)), y = Math.max(0, Math.min(vh - h, cy - h / 2)), k = Math.min(1, maxW / w);
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(video, x, y, w, h, 0, 0, c.width, c.height); return c;
    }
    // while aiming: one quick look now and then, only to tell the person when the number can be read. A phone that is too slow for it skips this.
    const probe = () => { clearTimeout(probeT); if (dead || slow > 1) return; probeT = setTimeout(async () => {
      if (dead || busy || !stream || !reader) return probe();
      const my = turn, t0 = Date.now(), c = grab(0, 900);
      try { const r = c && await read(c, ro(my), [LOOKS[0]]); if (dead || busy || my !== turn) return; if (Date.now() - t0 > 1500) slow++;
        if (r && r.all[0] && /[A-Z]/.test(r.all[0])) say(t('tagSeen', {id: L.treeCode(r.all[0])}), 'check', true); else aim(); } catch (e) { slow = 9; }
      probe(); }, 700); };

    // ---- after the photo
    const away = tr => (me && DPTrees.hasLoc(tr || {}) && me.acc <= 60) ? Math.round(DPTrees.metres(me, tr)) : null;
    const loading = p => { const x = q('[data-load]'); if (x) x.textContent = t('tagLoading', {p: Math.round(p * 100)}); };
    onShare.add(loading);
    async function look(src, whole) {
      const my = ++turn; busy = true; clearTimeout(probeT);
      const showPic = async c => { const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .86)); if (dead || my !== turn) return false; if (photoUrl) URL.revokeObjectURL(photoUrl); photoUrl = URL.createObjectURL(blob); return true; };
      if (!(await showPic(src))) return; stop(); result('reading');
      try {
        if (!reader && !(await kept())) { if (navigator.onLine === false) return result('neednet'); result('loading'); await start(); if (my !== turn) return; result('reading'); }
        const r = whole ? await readPhoto(src, ro(my)) : await read(src, ro(my));
        if (dead || my !== turn) return;
        if (r.sure && r.at) { const c = closer(src, r.at); if (c && !(await showPic(c))) return; }
        // only trees that exist can be filled in; the nearest to where the person stands first
        const ids = r.sure ? [r.sure] : r.all, trees = (await Promise.all(ids.map(id => C.findTree(id)))).map((tr, i) => ({id: ids[i], tr}));
        if (dead || my !== turn) return;
        const ok = x => x.tr && o.sites().includes(x.tr.site);
        if (r.sure) { const x = trees[0]; return result(!x.tr ? 'none' : !ok(x) ? 'other' : 'good', x); }
        const can = trees.filter(ok).slice(0, 3); result(can.length ? 'unsure' : 'nothing', can);
      } catch (e) { console.warn('tag', e); if (!dead && my === turn) result(navigator.onLine === false && !(await kept()) ? 'neednet' : 'fail'); }
    }
    const again = () => { turn++; busy = false; res.hidden = true; d.classList.remove('has-res'); aim(); camera(); };
    function result(kind, x) {
      if (dead) return;
      const pic = photoUrl && kind !== 'nocam' ? `<div class="tg-photo"><img src="${photoUrl}" alt=""></div>` : '';
      const msg = (cls, ic, a, b) => `<div class="tg-msg ${cls}">${icon(ic)}<span><b>${esc(a)}</b>${b ? `<small>${esc(b)}</small>` : ''}</span></div>`;
      const two = first => `<div class="tg-two"><button type="button" class="btn lg ${first ? 'primary' : 'line'}" data-again>${icon('camera')}${esc(t('tagAgain'))}</button><button type="button" class="btn line lg" data-type>${icon('edit')}${esc(t('tagType'))}</button></div>`;
      const where = tr => { const m = away(tr), far = m != null && m > Math.max(60, me.acc * 3); return {m, far}; };
      let h = '';
      if (kind === 'reading' || kind === 'loading') h = `<div class="tg-wait"><div class="spin"></div><b ${kind === 'loading' ? 'data-load' : ''}>${esc(kind === 'loading' ? t('tagLoading', {p: Math.round(share * 100)}) : t('tagReading'))}</b></div><button type="button" class="btn line lg block" data-type>${icon('edit')}${esc(t('tagType'))}</button>`;
      else if (kind === 'good') { const w = where(x.tr);
        h = `<div class="tg-good"><small>${esc(t('tagFound'))}</small><b class="num">${esc(L.treeCode(x.id))}</b><p>${icon('pin')}<span>${esc([App.siteName(x.tr.site), x.tr.block ? App.blockName(x.tr.block) : ''].filter(Boolean).join(' · '))}${w.m != null && !w.far ? ' · ' + esc(t('tagAway', {m: w.m})) : ''}</span></p></div>
          ${w.far ? msg('warn', 'alert', t('tagFar', {m: w.m})) : ''}<h3>${esc(t('tagSame'))}</h3>
          <button type="button" class="btn primary lg block" data-id="${esc(x.id)}">${icon('check')}${esc(t('tagYes'))}</button>${two(false)}`; }
      else if (kind === 'unsure') { const l = x.map(y => ({...y, ...where(y.tr)})), near = l.filter(y => y.m != null).sort((a, b) => a.m - b.m)[0];
        h = `${msg('warn', 'alert', t('tagUnsure'), t('tagUnsureHint'))}<div class="tg-cand">${l.map(y => `<button type="button" class="${y === near && l.length > 1 && !y.far ? 'near' : ''}" data-id="${esc(y.id)}"><b class="num">${esc(L.treeCode(y.id))}</b>${y.m != null ? `<small>${esc(t('tagAway', {m: y.m}))}</small>` : ''}</button>`).join('')}</div>${two(true)}`; }
      else h = {
        nothing: () => msg('warn', 'alert', t('tagNothing'), t('tagNothingHint')),
        none: () => msg('bad', 'alert', t('tagNotIn', {id: L.treeCode(x.id)}), t('tagNotInHint')),
        other: () => msg('bad', 'alert', t('tagOther', {id: L.treeCode(x.id)}), t('tagOtherHint', {s: o.sites().map(App.siteName).slice(0, 3).join('、')})),
        neednet: () => msg('warn', 'wifi', t('tagNeedNet'), t('tagNeedNetHint')),
        nocam: () => msg('warn', 'camera', t('tagNoCam'), t('tagNoCamHint')) + `<button type="button" class="btn primary lg block" data-album>${icon('image')}${esc(t('tagPick'))}</button>`,
        fail: () => msg('bad', 'alert', t('tagFail')),
      }[kind]() + two(kind !== 'nocam');
      res.innerHTML = `<div class="tg-sheet" data-kind="${kind}">${pic}${h}</div>`; res.hidden = false; d.classList.add('has-res');
      const on = (s, f) => res.querySelectorAll(s).forEach(b => b.onclick = () => f(b));
      on('[data-again]', again); on('[data-type]', () => { close(); o.type(); }); on('[data-id]', b => { const id = b.dataset.id; close(); o.onTag(id); }); on('[data-album]', () => q('input[type=file]').click());
    }
    shot.onclick = () => { const c = !busy && grab(.08); if (c) look(c); };
    q('input[type=file]').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      const u = URL.createObjectURL(f), im = new Image(); im.src = u;
      try { await im.decode(); const k = Math.min(1, 4000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); look(c, true); }
      catch (x) { turn++; busy = true; stop(); result('nothing'); } finally { URL.revokeObjectURL(u); } };
    q('.tg-top [data-x]').onclick = close;
    // the phone takes the camera away while the app is in the background
    const vis = () => { if (document.visibilityState === 'hidden') stop(); else if (!dead && res.hidden && !busy) camera(); };
    document.addEventListener('visibilitychange', vis);
    d.showModal(); aim(); clearTimeout(idle); camera();
    DP.readGps(10000).then(g => { me = g; }).catch(() => {});
    kept().then(k => { if (k || navigator.onLine !== false) start().catch(() => {}); });   // ready by the time the photo is taken
  }

  // ---------- the button beside a tree number box ----------
  // kept right on every page: switched on or off for me while the page is open, it comes or goes at once
  const boxes = new Set();
  const show = b => {
    const row = b.el.querySelector('.tinrow'), have = row && row.querySelector('.tagbtn'); if (!row) return;
    if (!may()) { if (have) have.remove(); return; }
    if (have) return;
    const x = document.createElement('button'); x.type = 'button'; x.className = 'tagbtn'; x.innerHTML = `${icon('camera')}<span>${esc(t('tagBtn'))}</span>`;
    x.onclick = e => { e.preventDefault(); open(b.o); }; row.append(x);
  };
  C.tagButton = (el, o) => { for (const b of boxes) if (!b.el.isConnected && b.el !== el) boxes.delete(b); const b = {el, o}; boxes.add(b); show(b); };
  let ahead = false;
  addEventListener('dp-access', () => {
    boxes.forEach(show);
    // fetched ahead while there is internet, so it already works at a tree without signal
    if (!ahead && may() && navigator.onLine !== false) { ahead = true; setTimeout(() => { kept().then(k => { if (!k && may()) get().catch(() => { ahead = false; }); }); }, 6000); }
  });
  C.tagRead = {read, readPhoto, pick, kept, get, LOOKS};   // for the automatic checks
})();
