// Small building blocks used by many pages: tree lists per garden, photo grids and viewer,
// GPS links, charts, date ranges, tree-number input with confirmation.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast} = DPUI;
  const L = DPLogic;
  const C = window.PC = {};

  // ---------- Excel / CSV / KML exports and imports (pages/exports.js) ----------
  // The management app loads that file at the start. The workers app (where only a few people ever export) fetches it
  // the first time something in it is used: until then PX is this stand-in, which loads the file and passes the call on.
  // The file is in the offline store, so it is there without signal too.
  let pxLoad = null;
  C.exportsReady = () => window.PX && !window.PX.__lazy ? Promise.resolve() : pxLoad || (pxLoad = DP.loadScript(DP.BASE + 'pages/exports.js').then(() => { if (window.PX.__lazy) { pxLoad = null; toast(t('impNeedNet'), true); throw new Error('exports not loaded'); } }));
  if (!window.PX) window.PX = new Proxy({__lazy: true,
    // the one thing a page needs at once while drawing (a tree's planting date as it was entered: year, month or day)
    plantedText: tr => !tr.planted ? '' : tr.plantedPrec === 'y' ? tr.planted.slice(0, 4) : tr.plantedPrec === 'm' ? tr.planted.slice(0, 7) : tr.planted,
  }, {get: (o, k) => k in o ? o[k] : k === 'then' || typeof k === 'symbol' ? undefined : (...a) => C.exportsReady().then(() => window.PX[k](...a))});

  // ---------- the manager's note on a task, in the reader's language (Bryan 12-19) ----------
  // The server puts the note into the languages of the people on the task (noteTr.<lang>, noteTrOf = the words it was
  // made from, noteSrc = the language it was written in). Until then, or for its own writer, the words as written.
  // full: the work and task pages, with "translated · see original" like the talk; the small card shows the words only.
  const noteOrig = new Set();
  // (the server keeps the translation for the note without its outer spaces and line ends)
  C.noteTr = tk => { const n = String((tk && tk.note) || '').trim(); return (n && tk.noteTrOf === n && tk.noteTr && tk.noteTr[DP.lang]) || ''; };
  // any words with their translation into this person's language: the translation, and a switch to the original
  // (the same look for a work note, a return reason, a manager's reminder). key: one per text, remembers the switch.
  C.trHtml = (key, text, tr, {cls = '', inline = false} = {}) => {
    const n = String(text || ''); if (!n) return '';
    if (!tr) return inline ? esc(n) : cls ? `<p class="${cls}">${esc(n)}</p>` : esc(n);
    const orig = noteOrig.has(key), sw = `<button type="button" class="nt-sw" data-ntsw>${icon('globe')}<span>${esc(orig ? t('chatShowTr') : t('chatTranslated') + ' · ' + t('chatShowOrig'))}</span></button>`;
    const words = `<span class="nt-tr">${esc(tr)}</span><span class="nt-or">${esc(n)}</span>`;
    return inline ? `<span class="nt nt-in${orig ? ' orig' : ''}" data-nt="${esc(key)}">${words}${sw}</span>`
      : `<div class="nt${orig ? ' orig' : ''}" data-nt="${esc(key)}"><p class="${cls}">${words}</p>${sw}</div>`;
  };
  C.noteHtml = (tk, {cls = '', full = true} = {}) => {
    const n = String((tk && tk.note) || ''); if (!n) return '';
    const tr = C.noteTr(tk);
    if (tr && !full) return `<span class="nt-sm">${icon('globe')}${esc(tr)}</span>`;
    return C.trHtml(tk.id, n, tr, {cls});
  };
  // planned trees as short runs: RA 1–12, RA 20, RB 3–4 (to tell two cards of the same work apart)
  C.treeRange = ids => { const out = []; let a = null, b = null, pre = '';
    const push = () => { if (a != null) out.push(`${pre} ${a}${b > a ? '–' + b : ''}`); };
    for (const id of ids) { const [p, n0] = String(id).split('-'), n = Number(n0);
      if (!/^\d+$/.test(n0 || '')) { push(); a = b = null; pre = ''; out.push(L.treeCode(id)); continue; }   // not a plain number: shown as it is
      if (p === pre && a != null && n === b + 1) { b = n; continue; } push(); pre = p; a = b = n; }
    push(); return out.length > 4 ? out.slice(0, 4).join(', ') + ' …' : out.join(', '); };
  // a return reason / a reminder in this person's language ('' when there is none)
  C.reasonTr = rv => { const r = String((rv && rv.reason) || '').trim(); return (r && String(rv.reasonTrOf || '').trim() === r && rv.reasonTr && rv.reasonTr[DP.lang]) || ''; };
  C.remindTr = r => (r && r.tr && r.tr[DP.lang]) || '';
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ntsw]'); if (!b) return;
    const box = b.closest('[data-nt]'), id = box && box.dataset.nt; if (!id) return;
    e.preventDefault(); e.stopPropagation();
    const orig = !noteOrig.has(id); if (orig) noteOrig.add(id); else noteOrig.delete(id);
    box.classList.toggle('orig', orig);
    b.querySelector('span').textContent = orig ? t('chatShowTr') : t('chatTranslated') + ' · ' + t('chatShowOrig');
  }, true);

  // ---------- contact a worker: WhatsApp and call (permission 'contact'; managers only reach workers of their own gardens) ----------
  const WA = '<svg class="wa-i" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#25D366"/><path d="M16 7.4a8.6 8.6 0 0 0-7.4 13l-1.1 4.2 4.3-1.1A8.6 8.6 0 1 0 16 7.4z" fill="none" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/><path d="M12.8 11.5c.3-.5.6-.6.9-.6h.6c.2 0 .4.1.5.4l.8 1.9c.1.2 0 .4-.1.6l-.6.7c-.1.1-.2.3 0 .5.6 1 1.6 2 2.7 2.6.2.1.4.1.5-.1l.7-.8c.2-.2.3-.2.6-.1l1.8.9c.2.1.3.2.3.4 0 .5-.2 1.2-.8 1.6-.6.4-1.4.6-2.5.3-1.2-.4-2.6-1.2-3.8-2.4-1.1-1.1-1.9-2.4-2.2-3.5-.3-1 0-1.8.4-2.4z" fill="#fff"/></svg>';
  C.waIcon = WA;
  C.canContact = u => {
    if (!u || !u.phone || u.deleted || u.active === false || !App.user || u.id === App.user.uid || !App.can('contact')) return false;
    if (App.isMgmt()) return true;
    if (u.role !== 'worker') return false;
    const s = u.sites || [], mine = App.mySites();
    return !s.length || s.some(x => mine.includes(x));
  };
  // noDm: without the private-message button (inside that talk itself)
  C.contact = (u, {label = false, noDm = false} = {}) => {
    const dm = !noDm && C.dmBtn ? C.dmBtn(u, {label}) : '';
    if (!C.canContact(u)) return dm ? `<span class="cbtns${label ? ' big' : ''}">${dm}</span>` : '';
    const n = DP.uname(u.name), digits = String(u.phone).replace(/\D/g, '');
    return `<span class="cbtns${label ? ' big' : ''}">${dm}<a class="cb wa" href="https://wa.me/${digits}" target="_blank" rel="noopener" title="WhatsApp" aria-label="WhatsApp ${esc(n)}">${WA}${label ? '<span>WhatsApp</span>' : ''}</a><a class="cb tel" href="tel:${esc(u.phone)}" title="${esc(t('call'))}" aria-label="${esc(t('call'))} ${esc(n)}">${icon('phone')}${label ? `<span>${esc(t('call'))}</span>` : ''}</a></span>`;
  };
  C.personLine = id => `<span class="pline"><span>${esc(App.userName(id))}</span>${C.contact(App.userOf(id))}</span>`;
  // a tap on WhatsApp / call opens it and does not also open the row it sits in
  addEventListener('click', e => { if (e.target.closest && e.target.closest('.cbtns')) e.stopPropagation(); }, true);

  // ---------- trees of one garden, loaded once and kept live ----------
  const cache = {};
  C.trees = site => {
    if (!site) return Promise.resolve([]);
    if (cache[site]) return cache[site].ready;
    const c = cache[site] = {list: [], subs: new Set()};
    c.ready = new Promise(res => {
      let first = true;
      c.un = DPStore.watch('trees', l => {
        c.list = l.filter(x => !x.deleted).sort((a, b) => (a.n || 0) - (b.n || 0) || a.id.localeCompare(b.id));
        c.map = Object.fromEntries(c.list.map(x => [x.id, x]));
        if (first) { first = false; res(c.list); }
        c.subs.forEach(f => f(c.list));
      }, {where: [['site', '==', site]]}, () => {
        // the live link broke: forget it, so the next page opens a fresh one instead of showing an old empty list
        if (cache[site] === c) delete cache[site];
        if (first) { first = false; res(c.list); }
      });
    });
    return c.ready;
  };
  // start the garden's tree list again from the database (after a big import)
  C.dropTrees = site => { const c = cache[site]; if (!c) return; delete cache[site]; try { c.un && c.un(); } catch (e) {} };
  C.treesNow = site => cache[site] && cache[site].map ? cache[site].list : null;   // already loaded on this phone, or null
  C.treeNow = (site, id) => cache[site] && cache[site].map ? cache[site].map[id] : null;
  // call cb now and whenever the garden's trees change (stops with the page)
  // returns stop(), so a page that switches garden can drop the old one
  C.liveTrees = (site, cb) => {
    let dead = false;
    const stop = () => { dead = true; if (cache[site]) cache[site].subs.delete(cb); };
    C.trees(site).then(() => { const c = cache[site]; if (dead || !c) { if (!dead && !c) cb([]); return; } c.subs.add(cb); cb(c.list); });
    App.keep(stop);
    return stop;
  };
  C.debounce = (f, ms = 40) => { let tm = null; return (...a) => { clearTimeout(tm); tm = setTimeout(() => f(...a), ms); }; };
  C.findTree = async (raw, site) => {
    const id = L.treeKey(raw, site);
    if (!id) return null;
    const s = id.split('-')[0];
    if (App.sites.some(x => x.id === s)) { await C.trees(s); return C.treeNow(s, id) || null; }
    return null;
  };
  C.treeTitle = tr => tr ? `${L.treeCode(tr.id)}` : '';
  C.treeSub = tr => tr ? [App.siteName(tr.site), tr.block ? App.blockName(tr.block) : '', L.varName(tr.variety) || ''].filter(Boolean).join(' · ') : '';
  C.age = planted => { const a = DPTrees.ageYears(planted); return a == null ? '' : a < 1 ? t('ageMonths', {n: Math.max(1, Math.round(a * 12))}) : t('ageYears', {n: Math.floor(a)}); };

  // ---------- seasons per garden (from the days that had tying or harvest) ----------
  // the server's days of tying and picking where it has them (then a tying stretch goes with the picking after it), else the older days list
  C.seasons = async site => {
    if (App.seasonDaysReady) { const k = await DPStore.get('seasonDays', site).catch(() => null); if (k) return L.seasonsFromKinds(k.t, k.h, App.settings.seasonGapDays); }
    const d = await DPStore.get('siteDays', site);
    return L.seasonsFrom(Object.keys((d && d.days) || {}), App.settings.seasonGapDays);
  };
  // tying and harvest per tree of one season, from the records the server keeps per garden and month (functions/yield.js).
  // null: a month is shared with the season before or after (its days can't be told apart there), so the rows must be read.
  C.seasonMonths = (seasons, s) => {
    const i = seasons.indexOf(s), a = s.start.slice(0, 7), z = s.end.slice(0, 7), prev = seasons[i - 1], next = seasons[i + 1];
    if ((prev && prev.end.slice(0, 7) === a) || (next && next.start.slice(0, 7) === z)) return null;
    const out = [];
    for (let m = a; m <= z; ) { out.push(m); const [y, n] = m.split('-').map(Number); m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`; }
    return out;
  };
  C.addMonth = (out, d) => {
    for (const [f, k] of [['t', 'tied'], ['h', 'harvested']]) for (const [tr, n] of Object.entries((d && d[f]) || {})) if (+n > 0) (out[tr] = out[tr] || {tied: 0, harvested: 0})[k] += +n;
    return out;
  };
  // once: the server works the months out (the app asks while they are missing or of an older kind)
  C.askYield = () => { if (!App.seasonDaysReady && App.isMgmt() && !C._yieldAsked) { C._yieldAsked = true; DP.callFn('rebuildYield', {}).catch(e => console.warn('rebuildYield', e)); } };

  // ---------- tasks with their rows, read once and kept live while the app is open (opening the page again reads nothing) ----------
  // the last two lists asked for are kept; cb gets the list now and after every change. Returns stop().
  const LIVE = new Map();
  C.liveTasks = (q, cb, onErr) => {
    const key = App.user.uid + JSON.stringify(q);
    let c = LIVE.get(key);
    if (c) LIVE.delete(key);   // back to the newest place
    else {
      c = {list: null, subs: new Map(), un: () => {}};
      const mine = c, off = e => { if (LIVE.get(key) === mine) LIVE.delete(key); mine.un(); mine.gone = true; mine.subs.forEach(f => f && f(e)); mine.subs.clear(); };
      const got = l => { mine.list = l; mine.subs.forEach((e, f) => f(l)); };
      mine.un = DPStore.watch('tasks', got, {...q, whole: true}, off);
    }
    LIVE.set(key, c);
    c.subs.set(cb, onErr);
    for (const [k, x] of LIVE) { if (LIVE.size <= 2) break; if (k !== key && !x.subs.size) { x.gone = true; x.un(); LIVE.delete(k); } }
    if (c.list) cb(c.list);
    const mine = c; return () => { mine.subs.delete(cb); };
  };
  C.markDays = (site, dates) => { const days = {}; for (const d of dates) days[d] = DPStore.inc(1); if (dates.length) DPStore.set('siteDays', site, {days}); };

  // ---------- photos ----------
  // Shown as a grid by how many there are (1 big, 2 side by side, 3 = one big + two, 4 = 2x2, 5+ = 2x2 with "+N"),
  // like chat apps. A photo just taken shows at once from the phone, with "uploading" on it, and is swapped quietly
  // for the uploaded one. Tapping a photo opens a full-screen viewer on top of everything: swipe between photos,
  // pinch or double-tap to zoom, swipe down to close, download one or all.
  const photoList = obj => Object.entries((obj && obj.photos) || {}).map(([id, p]) => ({id, ...p})).sort((a, b) => (a.at || 0) - (b.at || 0));
  C.photoList = photoList;
  // a photo still on this phone keeps its own picture (no flash when the upload finishes)
  C.photoSrc = p => DPPhotos.srcNow(p.id) || p.url || '';
  const tileHtml = (p, i, {del, more, small}) => {
    const src = C.photoSrc(p), up = !p.url;
    return `<span class="pt"${small ? '' : ' role="button" tabindex="0"'} data-ph="${esc(p.id)}" data-i="${i}">${src ? `<img loading="lazy" src="${esc(src)}" alt="">` : `<img data-wait="${esc(p.id)}" alt="">`}
      ${up ? `<i class="upl">${small ? '' : `<b class="spin"></b><em>${esc(t(navigator.onLine ? 'uploading' : 'waitNet'))}</em>`}</i>` : ''}
      ${more ? `<i class="more">+${more}</i>` : ''}${p.marks && p.marks.length && !more ? `<i class="mkd" title="${esc(t('mkMarked'))}">${icon('pen')}</i>` : ''}
      ${del && !more ? `<button type="button" class="phx" data-phx="${esc(p.id)}" aria-label="${esc(t('delete'))}">${icon('x')}</button>` : ''}</span>`;
  };
  C.photoGrid = (ps, {del = false, small = false} = {}) => {
    if (!ps.length) return '';
    const shown = ps.slice(0, 4), more = ps.length - 4;
    return `<div class="pgrid n${Math.min(ps.length, 4)}${small ? ' sm' : ''}">${shown.map((p, i) => tileHtml(p, i, {del, small, more: i === 3 && more > 0 ? more : 0})).join('')}</div>`;
  };
  // only 'loose': the photos that belong to no tree row (a tree task's own photos sit on each tree)
  const onlyOf = (ps, only) => only === 'loose' ? ps.filter(p => !p.entry) : ps;
  C.photos = (obj, {add = false, del = false, col = '', id = '', only = ''} = {}) => {
    const ps = onlyOf(photoList(obj), only);
    return `<div class="photos" data-photos="${esc(col)}|${esc(id)}" data-add="${add ? 1 : ''}" data-del="${del ? 1 : ''}" data-only="${esc(only)}">${C.photoGrid(ps, {del})}
      ${add ? `<label class="add wide" title="${esc(t('addPhoto'))}">${icon('camera')}<span>${esc(t('addPhoto'))}</span><input type="file" accept="image/*" multiple hidden></label>` : ''}</div>`;
  };
  // the photo of one tree row: a small picture beside the row; tapping it opens it big
  C.rowPhotos = (obj, eid) => photoList(obj).filter(p => p.entry === eid);
  C.rowPhoto = (obj, eid) => { const p = C.rowPhotos(obj, eid)[0]; if (!p) return ''; const src = C.photoSrc(p);
    return `<button type="button" class="rph" data-rph="${esc(eid)}" aria-label="${esc(t('photos'))}">${src ? `<img src="${esc(src)}" alt="">` : `<img data-wait="${esc(p.id)}" alt="">`}</button>`; };
  C.wireRowPhotos = (root, obj, {title = id => ''} = {}) => {
    fillWaiting(root);
    root.querySelectorAll('[data-rph]').forEach(b => b.onclick = e => { e.stopPropagation(); const ps = C.rowPhotos(obj, b.dataset.rph); if (ps.length) C.viewer(ps, ps[0].id, {title: title(b.dataset.rph)}); });
  };
  const fillWaiting = root => root.querySelectorAll('img[data-wait]').forEach(im => DPPhotos.srcOf(im.dataset.wait).then(u => { if (u) { im.src = u; im.removeAttribute('data-wait'); } }));
  C.fillWaiting = fillWaiting;
  // wire a photos block: viewing, adding, deleting; it follows the record, so uploads finishing elsewhere show up by themselves
  C.wirePhotos = (root, obj, {col, id, onChange} = {}) => {
    fillWaiting(root);
    root.querySelectorAll('[data-photos]').forEach(box => {
      let cur = obj;
      const opts = {add: !!box.dataset.add, del: !!box.dataset.del, col, id, only: box.dataset.only || ''}, list = o => onlyOf(photoList(o), opts.only);
      const wire = () => {
        fillWaiting(box);
        box.onclick = async e => {
          const x = e.target.closest('[data-phx]');
          if (x) { e.stopPropagation(); if (await DPUI.ask(t('deletePhotoAsk'), {danger: true, ok: t('delete')})) { await DPPhotos.remove(col, id, x.dataset.phx); onChange && onChange(); } return; }
          const tile = e.target.closest('[data-ph]'); if (tile) C.viewer(list(cur), tile.dataset.ph, {del: opts.del, mark: opts.add || opts.del, col, id, title: box.dataset.title || '', onChange});
        };
        const inp = box.querySelector('input[type=file]');
        if (inp) inp.onchange = async () => {
          const files = [...inp.files]; inp.value = '';
          for (const f of files) { try { await DPPhotos.add(col, id, f); } catch (e) { toast(t('photoFail'), true); } }
          onChange && onChange();
        };
      };
      wire();
      if (!col || !id) return;
      const sig = o => JSON.stringify(list(o).map(p => [p.id, !!p.url]));
      let last = sig(obj);
      // a page that redraws makes a new photo box each time: stop the listeners of boxes no longer on screen
      const reg = C._photoSubs || (C._photoSubs = []);
      for (let i = reg.length - 1; i >= 0; i--) if (!reg[i].box.isConnected) { reg[i].un(); reg.splice(i, 1); }
      const un = DPStore.watchDoc(col, id, d => {
        if (!box.isConnected) { un && un(); return; }
        if (!d) return;
        const s = sig(d); if (s === last) return; last = s; cur = d;
        const tmp = document.createElement('div'); tmp.innerHTML = C.photos(d, opts);
        box.innerHTML = tmp.firstElementChild.innerHTML; wire();
      });
      reg.push({box, un}); App.keep(un);
    });
  };
  // ---- download / share ----
  // Phones only allow the share menu right after a tap, so the pictures are fetched ahead (when a viewer or
  // report opens) and the tap can share at once. If they were not ready yet, a second tap shares them.
  const fileName = (p, i, base) => `${base || 'LKE'}-${new Date(p.at || Date.now()).toISOString().slice(0, 10)}-${i + 1}.jpg`;
  const blobs = new Map();
  async function blobOf(p) {
    if (blobs.has(p.id)) return blobs.get(p.id);
    const src = C.photoSrc(p) || await DPPhotos.srcOf(p.id); if (!src) throw new Error('nosrc');
    const r = await fetch(src, src.startsWith('blob:') || src.startsWith('data:') ? undefined : {mode: 'cors'});
    if (!r.ok) throw new Error('http ' + r.status);
    const b = await r.blob(); blobs.set(p.id, b); return b;
  }
  const toFiles = (list, base) => list.map((p, i) => new File([blobs.get(p.id)], fileName(p, i, base), {type: 'image/jpeg'}));
  const ready = list => list.every(p => blobs.has(p.id));
  C.prefetchPhotos = list => { list.forEach(p => { if (p.url || DPPhotos.srcNow(p.id)) blobOf(p).catch(() => {}); }); };
  async function filesOf(list, base) {
    for (const p of list) await blobOf(p);
    return toFiles(list, base);
  }
  const canShareFiles = files => !!(navigator.canShare && navigator.share && navigator.canShare({files}));
  const isPhone = () => window.matchMedia && matchMedia('(pointer:coarse)').matches;
  // saves photos: on phones through the share menu (iPhone: "Save Image" puts them in the album), else as downloads
  C.savePhotos = async (list, base) => {
    const quick = ready(list);
    let files;
    try { files = quick ? toFiles(list, base) : await filesOf(list, base); }
    catch (e) { if (list.length === 1 && list[0].url) { window.open(list[0].url, '_blank', 'noopener'); return; } return toast(t('dlFail'), true); }
    if (isPhone() && canShareFiles(files)) {
      try { await navigator.share({files}); }
      catch (e) { if (e && e.name === 'NotAllowedError') toast(t('tapAgain')); else if (e && e.name !== 'AbortError') toast(t('dlFail'), true); }
      return;
    }
    for (const f of files) {
      const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000); await new Promise(r => setTimeout(r, 350));
    }
    toast(t(files.length > 1 ? 'dlDoneN' : 'dlDone', {n: files.length}));
  };
  // shares a text with photos (one share: all photos + the text). Phones that can't share photos get the text only;
  // where nothing can be shared, the text is copied.
  C.shareWith = async (text, list, base) => {
    let files = [];
    if (list.length) { try { files = ready(list) ? toFiles(list, base) : await filesOf(list, base); } catch (e) { files = []; } }
    if (navigator.share) {
      try {
        if (files.length && canShareFiles(files)) await navigator.share({files, text});
        else await navigator.share({text});
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        if (e && e.name === 'NotAllowedError') return toast(t('tapAgain'));
      }
    }
    try { await navigator.clipboard.writeText(text); toast(t('shareCopied')); } catch (e) { toast(t('shareFail'), true); }
  };
  // Google Maps directions from where the person is now to this point (opens the Google Maps app on a phone when it is installed)
  C.dirUrl = g => g && typeof g.lat === 'number' && typeof g.lng === 'number' ? `https://www.google.com/maps/dir/?api=1&destination=${g.lat.toFixed(6)},${g.lng.toFixed(6)}` : '';
  C.mapsLink = C.dirUrl;

  // ---- full-screen viewer (a modal dialog, so it sits above any open sheet) ----
  C.viewer = (list, startId, {del = false, mark = false, col = '', id = '', title = '', onChange = null} = {}) => {
    mark = mark && !!col && !!id && !!window.DPMark;
    list = list.slice(); if (!list.length) return;
    let i = Math.max(0, list.findIndex(p => p.id === startId));
    const d = document.createElement('dialog'); d.className = 'viewer';
    d.innerHTML = `<div class="v-top"><span class="v-n"></span><span class="grow"></span>
        <button class="vb" data-dl title="${esc(t('download'))}" aria-label="${esc(t('download'))}">${icon('download')}</button>
        ${list.length > 1 ? `<button class="vb wide" data-dlall title="${esc(t('downloadAll'))}">${icon('download')}<span>${esc(t('downloadAll'))}</span></button>` : ''}
        ${mark ? `<button class="vb wide" data-mark title="${esc(t('mkMark'))}">${icon('pen')}<span>${esc(t('mkMark'))}</span></button>` : ''}
        ${del ? `<button class="vb" data-del title="${esc(t('delete'))}" aria-label="${esc(t('delete'))}">${icon('trash')}</button>` : ''}
        <button class="vb" data-x title="${esc(t('close'))}" aria-label="${esc(t('close'))}">${icon('x')}</button></div>
      <div class="v-stage"><div class="v-track">${list.map(p => `<div class="v-slide"><img alt="" draggable="false" data-v="${esc(p.id)}"></div>`).join('')}</div></div>
      ${list.length > 1 ? `<button class="vnav l" data-p aria-label="‹">${icon('chevL')}</button><button class="vnav r" data-n aria-label="›">${icon('chevR')}</button>` : ''}
      <div class="vbar"></div>`;
    document.body.appendChild(d); d.showModal(); C.prefetchPhotos(list);
    const track = $('.v-track', d), stage = $('.v-stage', d), imgs = [...d.querySelectorAll('.v-slide img')];
    let zoom = 1, px = 0, py = 0;
    const load = k => { const p = list[k], im = imgs[k]; if (!p || !im || im.getAttribute('src')) return; const s = C.photoSrc(p); if (s) im.src = s; else DPPhotos.srcOf(p.id).then(u => { if (u) im.src = u; }); };
    const setZoom = (z, x = 0, y = 0) => { zoom = z; px = x; py = y; const im = imgs[i]; if (im) im.style.transform = z === 1 ? '' : `translate(${x}px,${y}px) scale(${z})`; d.classList.toggle('zoomed', z > 1); };
    const show = (anim = true) => {
      imgs.forEach((im, k) => { if (k !== i) im.style.transform = ''; });
      zoom = 1; px = py = 0; d.classList.remove('zoomed');
      track.style.transition = anim ? 'transform .28s cubic-bezier(.2,.8,.2,1)' : 'none';
      track.style.transform = `translateX(${-i * 100}%)`;
      [i - 1, i, i + 1].forEach(load);
      const p = list[i];
      $('.v-n', d).textContent = list.length > 1 ? `${i + 1} / ${list.length}` : '';
      $('.vbar', d).textContent = [title, p.at ? fmt.dt(p.at) : '', p.by ? App.userName(p.by) : '', p.marks && p.marks.length ? t('mkMarkedBy', {n: p.marks.length, who: App.userName(p.mby || p.by)}) : ''].filter(Boolean).join(' · ');
      const pb = $('[data-p]', d), nb = $('[data-n]', d); if (pb) pb.hidden = i === 0; if (nb) nb.hidden = i === list.length - 1;
    };
    const go = k => { i = Math.max(0, Math.min(list.length - 1, k)); show(); };
    show(false);
    const close = () => { if (d.open) d.close(); };
    const key = e => { if (e.key === 'ArrowLeft') go(i - 1); if (e.key === 'ArrowRight') go(i + 1); };
    addEventListener('keydown', key);
    d.addEventListener('close', () => { removeEventListener('keydown', key); d.remove(); });
    d.addEventListener('cancel', () => {});
    d.onclick = async e => {
      if (e.target.closest('[data-p]')) return go(i - 1);
      if (e.target.closest('[data-n]')) return go(i + 1);
      if (e.target.closest('[data-x]')) return close();
      if (e.target.closest('[data-dl]')) return C.savePhotos([list[i]], 'LKE');
      if (e.target.closest('[data-dlall]')) return C.savePhotos(list, 'LKE');
      if (e.target.closest('[data-mark]')) {
        // marks are drawn on the original; the viewer then shows the marked copy
        const p = list[i], cur = await DPStore.get(col, id), fresh = cur && cur.photos && cur.photos[p.id] ? {id: p.id, ...cur.photos[p.id]} : p;
        if (!await DPMark.editSaved(col, id, fresh)) return;
        const now = await DPStore.get(col, id), np = now && now.photos && now.photos[p.id];
        if (np) list[i] = {id: p.id, ...np};
        blobs.delete(p.id);
        const s2 = C.photoSrc(list[i]); imgs[i].removeAttribute('src'); if (s2) imgs[i].src = s2; else DPPhotos.srcOf(p.id).then(u => { if (u) imgs[i].src = u; });
        show(false); onChange && onChange(); return;
      }
      if (e.target.closest('[data-del]')) {
        if (!(await DPUI.ask(t('deletePhotoAsk'), {danger: true, ok: t('delete')}))) return;
        await DPPhotos.remove(col, id, list[i].id);
        list.splice(i, 1); imgs[i].parentNode.remove(); imgs.splice(i, 1);
        if (!list.length) return close();
        if (i >= list.length) i = list.length - 1; show(false); return;
      }
      if (e.target === stage || e.target.classList.contains('v-slide')) { if (!moved) close(); }
    };
    // touch: swipe sideways between photos, swipe down to close, pinch or double-tap to zoom, drag to look around when zoomed
    let sx = 0, sy = 0, dx = 0, dy = 0, mode = '', moved = false, pinch0 = 0, z0 = 1, lastTap = 0, ox = 0, oy = 0;
    const dist = t2 => Math.hypot(t2[0].clientX - t2[1].clientX, t2[0].clientY - t2[1].clientY);
    let lastTouch = 0;
    stage.addEventListener('touchstart', e => {
      moved = false; lastTouch = Date.now();
      if (e.touches.length === 2) { mode = 'pinch'; pinch0 = dist(e.touches); z0 = zoom; return; }
      const tt = e.touches[0]; sx = tt.clientX; sy = tt.clientY; dx = dy = 0; ox = px; oy = py; mode = zoom > 1 ? 'pan' : '';
      const now = Date.now(); if (now - lastTap < 280) { setZoom(zoom > 1 ? 1 : 2.5); lastTap = 0; mode = 'done'; } else lastTap = now;
    }, {passive: true});
    stage.addEventListener('touchmove', e => {
      if (mode === 'pinch' && e.touches.length === 2) { e.preventDefault(); setZoom(Math.max(1, Math.min(5, z0 * dist(e.touches) / pinch0)), px, py); moved = true; return; }
      if (mode === 'done' || e.touches.length !== 1) return;
      const tt = e.touches[0]; dx = tt.clientX - sx; dy = tt.clientY - sy;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
      if (mode === 'pan') { e.preventDefault(); setZoom(zoom, ox + dx, oy + dy); return; }
      if (!mode && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) mode = Math.abs(dx) > Math.abs(dy) ? 'swipe' : (dy > 0 ? 'down' : 'none');
      if (mode === 'swipe') { e.preventDefault(); track.style.transition = 'none'; const edge = (i === 0 && dx > 0) || (i === list.length - 1 && dx < 0) ? 0.35 : 1; track.style.transform = `translateX(calc(${-i * 100}% + ${dx * edge}px))`; }
      if (mode === 'down') { e.preventDefault(); stage.style.transform = `translateY(${Math.max(0, dy)}px)`; d.style.setProperty('--vbg', String(Math.max(0.3, 0.94 - dy / 600))); }
    }, {passive: false});
    stage.addEventListener('touchend', e => {
      if (mode === 'pinch') { if (e.touches.length === 0) { if (zoom < 1.05) setZoom(1); mode = ''; } return; }
      if (mode === 'swipe') { const w = stage.clientWidth || innerWidth; if (dx < -w * 0.18) go(i + 1); else if (dx > w * 0.18) go(i - 1); else show(); }
      if (mode === 'down') { stage.style.transition = 'transform .2s'; if (dy > 110) close(); else { stage.style.transform = ''; d.style.removeProperty('--vbg'); setTimeout(() => { stage.style.transition = ''; }, 220); } }
      mode = '';
    });
    // computer: wheel or double-click zooms
    stage.addEventListener('dblclick', () => { if (Date.now() - lastTouch > 800) setZoom(zoom > 1 ? 1 : 2.5); });
  };
  // photos picked before the record exists (new problem report / post)
  C.photoPicker = () => {
    const files = [];
    const html = () => `<div class="photos" data-pick>${files.map((f, i) => `<span class="phw"><img src="${f.url}" alt="" data-mk="${i}"><button type="button" class="phx" data-rm="${i}">${icon('x')}</button>${window.DPMark ? `<button type="button" class="phm${f.marks && f.marks.length ? ' on' : ''}" data-mk="${i}" aria-label="${esc(t('mkMark'))}">${icon('pen')}</button>` : ''}</span>`).join('')}<label class="add">${icon('camera')}<input type="file" accept="image/*" multiple hidden></label></div>`;
    return {files, html, wire(box, redraw) {
      box.onclick = async e => {
        const b = e.target.closest('[data-rm]'); if (b) { e.preventDefault(); { const f0 = files[+b.dataset.rm]; URL.revokeObjectURL(f0.url); if (f0.orig) URL.revokeObjectURL(f0.orig.url); } files.splice(+b.dataset.rm, 1); redraw(); return; }
        // tap a photo (or its pen) to mark it before sending; the original is kept and sent too
        const m = e.target.closest('[data-mk]'); if (!m || !window.DPMark) return;
        e.preventDefault();
        const f = files[+m.dataset.mk]; if (!f) return;
        const r = await DPMark.open(f.orig ? f.orig.url : f.url, f.marks || []); if (!r) return;
        if (!f.orig) f.orig = {file: f.file, url: f.url}; else if (f.url !== f.orig.url) URL.revokeObjectURL(f.url);
        if (r.marks.length) { f.marks = r.marks; f.file = r.blob; f.url = URL.createObjectURL(r.blob); }
        else { f.marks = null; f.file = f.orig.file; f.url = f.orig.url; f.orig = null; }
        redraw();
      };
      const inp = box.querySelector('input'); inp.onchange = () => { for (const f of inp.files) files.push({file: f, url: URL.createObjectURL(f)}); inp.value = ''; redraw(); };
    }, async save(col, id) {
      for (const f of files) {
        try {
          if (f.marks && f.marks.length && f.orig) { const r = await DPPhotos.add(col, id, f.orig.file); await DPPhotos.annotate(col, id, r.id, f.file, f.marks); }
          else await DPPhotos.add(col, id, f.file);
        } catch (e) { console.warn('photo', e); }
      }
    }};
  };

  // a chosen video: its length (over maxSec seconds: {long: true}) and a small picture of it. The iPhone often shows no frame after a seek
  // in a video it does not draw, or draws it black: then it is played a moment, muted; with still no picture, it goes without one
  C.vidMeta = (file, maxSec = 30) => new Promise((res, rej) => {
    const v = document.createElement('video'), url = URL.createObjectURL(file); let done = false, dur = 0, tp = 0, played = false;
    v.dataset.vdmeta = '1';
    v.style.cssText = 'position:fixed;left:0;bottom:0;width:120px;height:120px;opacity:.01;pointer-events:none;z-index:-1';
    const end = (ok, x) => { if (done) return; done = true; clearTimeout(tm); clearTimeout(tp); try { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); } catch (e) {} URL.revokeObjectURL(url); ok ? res(x) : rej(x); };
    const tm = setTimeout(() => end(false, new Error('video')), 15000);   // not even its length
    const out = poster => end(true, {dur, w: v.videoWidth || 0, h: v.videoHeight || 0, poster});
    const shot = () => {   // '' when nothing or only black came out
      try {
        if (!v.videoWidth) return '';
        const k = Math.min(1, 360 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); g.drawImage(v, 0, 0, c.width, c.height);
        const px = g.getImageData(0, 0, c.width, c.height).data; let hi = 0;
        for (let i = 0; i < px.length; i += 4 * 97) hi = Math.max(hi, px[i], px[i + 1], px[i + 2]);
        if (hi < 24) return '';
        const p = c.toDataURL('image/jpeg', 0.6); return p.length < 200000 ? p : '';
      } catch (e) { return ''; }
    };
    const play = () => {   // a frame by playing a moment, muted
      if (done) return; if (played) return out(''); played = true; clearTimeout(tp);
      v.addEventListener('timeupdate', () => { try { v.pause(); } catch (e) {} next(() => out(shot())); }, {once: true});
      try { const p = v.play(); if (p && p.catch) p.catch(() => out('')); } catch (e) { out(''); }
      tp = setTimeout(() => out(''), 3000);
    };
    const next = f => { let once = false; const go = () => { if (!once) { once = true; f(); } }; if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(go); setTimeout(go, v.requestVideoFrameCallback ? 700 : 80); };
    v.muted = true; v.defaultMuted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto';
    v.onloadedmetadata = () => {
      dur = v.duration; if (!isFinite(dur) || !dur) return end(false, new Error('video'));
      if (dur > maxSec + 0.6) return end(true, {dur, long: true});
      tp = setTimeout(play, 2500);   // the seek showed nothing
      try { v.currentTime = Math.min(0.3, dur / 3); } catch (e) {}
    };
    v.onseeked = () => { if (played) return; v.onseeked = null; clearTimeout(tp); next(() => { const p = shot(); if (p) out(p); else play(); }); };
    v.onerror = () => end(false, new Error('video'));
    document.body.appendChild(v); v.src = url; try { v.load(); } catch (e) {}
  });

  // Adding photos: on iPhone/iPad the system menu already offers Take Photo or Photo Library. On Android and other
  // touch phones we show our own two choices first, so the album is always reachable, not only the camera.
  {
    const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const coarse = () => window.matchMedia && matchMedia('(pointer:coarse)').matches;
    let passing = false;
    addEventListener('click', e => {
      if (passing || iOS || !coarse()) return;
      const lab = e.target.closest && e.target.closest('.photos label.add'); if (!lab) return;
      const inp = lab.querySelector('input[type=file]'); if (!inp) return;
      e.preventDefault(); e.stopPropagation();
      DPUI.menu(lab, [{id: 'cam', icon: 'camera', label: t('takePhoto')}, {id: 'lib', icon: 'image', label: t('fromAlbum')}], id => {
        if (id === 'cam') inp.setAttribute('capture', 'environment'); else inp.removeAttribute('capture');
        passing = true; try { inp.click(); } finally { passing = false; }
      });
    }, true);
  }

  // ---------- GPS ----------
  C.gpsLink = g => g && typeof g.lat === 'number' ? `<a class="gps" href="${C.dirUrl(g)}" target="_blank" rel="noopener" title="${esc(t('goHere'))}">${icon('pin')}${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}${g.acc ? ` <small>±${Math.round(g.acc)}m</small>` : ''}</a>` : `<span class="muted">${esc(t('noGps'))}</span>`;
  // one work session: who did it (photo + name) and a location pin on the right
  // blue = inside the block (or no outline to check against), red = outside the block, grey with a line = no location
  C.sessWho = s => { const u = App.userOf(s.by) || {id: s.by, name: App.userName(s.by)}; return `<span class="swho">${DPUI.av(u, 'xs')}<b>${esc(App.userName(s.by))}</b></span>`; };
  C.sessPin = (tk, s) => {
    const g = s.startGps || s.endGps, out = L.sessionFlags(tk, s).some(x => x === 'startOutside' || x === 'endOutside');
    const cls = !g ? 'none' : out ? 'out' : 'in', lab = t(!g ? 'noGps' : out ? 'notInBlock' : 'pinSeeMap');
    return `<button type="button" class="spinbtn ${cls}" data-spin="${esc(s.id)}" ${g ? '' : 'disabled'} aria-label="${esc(lab)}" title="${esc(lab)}">${icon('pin')}</button>`;
  };
  C.wireSessPins = (root, tk) => root.querySelectorAll('[data-spin]').forEach(b => b.onclick = () => {
    const s = L.sessionList(tk).find(x => x.id === b.dataset.spin); if (!s) return;
    C.sessMap(App.userName(s.by) + ' · ' + fmt.dt(s.startAt) + (s.endAt ? ' – ' + fmt.time(s.endAt) : ''), tk, [s]);
  });
  // a small satellite map in a sheet. Waits until the sheet has its size, so it opens at the right place and zoom
  const mapSheet = (title, extra, build) => {
    const s = sheet({title, wide: true, body: `<div class="mapbox" style="height:min(60vh,480px)"></div>${extra || ''}`});
    setTimeout(() => {
      const box = s.q('.mapbox'); if (!box || !box.isConnected) return;
      const map = window.L.map(box, {maxZoom: 21}).setView([3.9, 102.4], 17);
      box.style.position = 'relative'; DPMap.gestures(map, box, {lock: false});
      DPMap.satTiles(map);
      const fit = build(map, s);
      if (fit) { fit(); setTimeout(() => { if (box.isConnected) { map.invalidateSize(); fit(); } }, 320); }
    }, 60);
    return s;
  };
  C.pointsMap = (title, pts, polys = []) => mapSheet(title, '', map => {
    const g = window.L.featureGroup().addTo(map);
    polys.forEach(p => p.poly && p.poly.length > 2 && DPMap.addBlock(g, p));
    pts.forEach(p => window.L.circleMarker([p.lat, p.lng], {radius: 9, color: '#fff', weight: 3, fillColor: p.color || '#2a7cff', fillOpacity: 1}).bindTooltip(esc(p.label || ''), {permanent: !!p.label, direction: 'top', offset: [0, -8]}).addTo(g));
    return () => g.getBounds().isValid() && map.fitBounds(g.getBounds().pad(0.3), {maxZoom: 19});
  });
  // where people started and finished: one colour per worker, start (ring) joined to finish (dot) by a line,
  // each point named with who and when; a red ring = outside the work area (red means that everywhere)
  const SESS_COLORS = ['#2a7cff', '#8b5cf6', '#f59e0b', '#0ea5a4', '#ec4899', '#65a30d', '#a16207', '#4f46e5'];
  C.sessMap = (title, tk, sessions) => {
    const people = [...new Set(sessions.filter(s => s.startGps || s.endGps).map(s => s.by))];
    const col = u => SESS_COLORS[people.indexOf(u) % SESS_COLORS.length];
    const nPts = sessions.reduce((a, s) => a + (s.startGps ? 1 : 0) + (s.endGps ? 1 : 0), 0);
    const legend = `<div class="smlegend">${people.map(u => `<button type="button" class="smrow" data-smu="${esc(u)}"><i style="background:${col(u)}"></i><b>${esc(App.userName(u))}</b><span class="muted">${esc(sessions.filter(s => s.by === u && (s.startGps || s.endGps)).map(s => fmt.time(s.startAt) + (s.endAt ? '–' + fmt.time(s.endAt) : '')).join(', '))}</span></button>`).join('')}
      <p class="muted sm smkey"><span class="k ring"></span>${esc(t('start'))} <span class="k dot"></span>${esc(t('finish'))} <span class="k out"></span>${esc(t('notInBlock'))}</p></div>`;
    return mapSheet(title, legend, (map, sh) => {
      const g = window.L.featureGroup().addTo(map), byU = {}, all = [];
      const ptOf = (s, k) => s[k + 'Gps'] && {lat: s[k + 'Gps'].lat, lng: s[k + 'Gps'].lng};
      for (const s of sessions) {
        const c = col(s.by), fl = L.sessionFlags(tk, s), a = ptOf(s, 'start'), z = ptOf(s, 'end'), who = App.userName(s.by);
        if (a && z) window.L.polyline([[a.lat, a.lng], [z.lat, z.lng]], {color: c, weight: 3, opacity: .9, dashArray: '5 6', interactive: false}).addTo(g);
        for (const [p, k] of [[a, 'start'], [z, 'end']]) {
          if (!p) continue;
          const ll = [p.lat, p.lng]; all.push(ll); (byU[s.by] = byU[s.by] || []).push(ll);
          if (fl.includes(k + 'Outside')) window.L.circleMarker(ll, {radius: 14, color: '#e0393e', weight: 2.5, fill: false, interactive: false}).addTo(g);
          const at = k === 'start' ? s.startAt : s.endAt;
          window.L.circleMarker(ll, k === 'start' ? {radius: 8, color: c, weight: 4, fillColor: '#fff', fillOpacity: 1} : {radius: 8, color: '#fff', weight: 3, fillColor: c, fillOpacity: 1})
            .bindTooltip(`<b>${esc(who)}</b> ${esc(fmt.time(at))} ${esc(t(k === 'start' ? 'start' : 'finish'))}`, {permanent: nPts <= 8, direction: k === 'start' ? 'left' : 'right', offset: [k === 'start' ? -8 : 8, 0], className: 'smtip'}).addTo(g);
        }
      }
      // the outlines: those of the task's gardens that are near the points (so a far block does not zoom the map out)
      const near = all.length ? window.L.latLngBounds(all).pad(2) : null;
      const blocks = App.blocksOfTask(tk).filter(b => b.poly && b.poly.length > 2);
      const lay = window.L.featureGroup().addTo(map); lay.bringToBack && lay.bringToBack();
      let fitB = all.length ? window.L.latLngBounds(all) : null;
      for (const b of blocks) { const bb = window.L.latLngBounds(b.poly); DPMap.addBlock(lay, b); if (near && near.intersects(bb) && (!tk.block || tk.block === b.id)) fitB.extend(bb); else if (tk.block === b.id && fitB) fitB.extend(bb); }
      lay.eachLayer(x => x.bringToBack && x.bringToBack());
      sh.q('.smlegend') && sh.q('.smlegend').querySelectorAll('[data-smu]').forEach(btn => btn.onclick = () => { const l = byU[btn.dataset.smu]; if (l && l.length) map.fitBounds(window.L.latLngBounds(l).pad(0.6), {maxZoom: 19}); });
      return () => fitB && map.fitBounds(fitB.pad(0.15), {maxZoom: 19});
    });
  };

  // ---------- dates ----------
  C.monthOf = d => (d || DP.today()).slice(0, 7);
  C.monthRange = m => { const [y, mo] = m.split('-').map(Number); const end = new Date(y, mo, 0).getDate(); return [`${m}-01`, `${m}-${String(end).padStart(2, '0')}`]; };
  C.monthName = m => DP.intl('DateTimeFormat', {year: 'numeric', month: 'long'}).format(new Date(m + '-15T12:00:00'));
  C.monthSel = (cur, n = 18) => { const out = []; const d = new Date(); d.setDate(15); for (let i = 0; i < n; i++) { const m = DP.ymd(d).slice(0, 7); out.push(`<option value="${m}"${m === cur ? ' selected' : ''}>${esc(C.monthName(m))}</option>`); d.setMonth(d.getMonth() - 1); } return `<select data-month>${out.join('')}</select>`; };
  C.dayLabel = d => d === DP.today() ? t('today') : d === DP.addDays(DP.today(), 1) ? t('tomorrow') : d === DP.addDays(DP.today(), -1) ? t('yesterday') : fmt.day(d);

  // ---------- task bits ----------
  C.typeIcon = id => App.typeOf(id).icon || 'tasks';
  // a state: its own icon + colour + word, never colour alone (PRODUCT.md: not only colour)
  const ST_IC = {todo: 'stTodo', doing: 'play', submitted: 'hourglass', approved: 'check', returned: 'undo', cancelled: 'x'};
  const ipill = (ic, txt, c) => `<span class="pill ${c}">${icon(ic)}${esc(txt)}</span>`;
  // own: on the worker's own card and work page a work not started yet shows no state (the Start button says it)
  C.statusPill = (s0, own) => { if (own && s0 === 'todo') return ''; const s = L.stShow(s0); return ipill(ST_IC[s] || 'info', t('st_' + s), L.statusPill(s) || 'grey'); };
  C.taskWhere = tk => [App.taskSiteNames(tk), tk.block ? App.blockName(tk.block) : tk.kind === 'block' ? t('wholeSite') : '', tk.kind !== 'block' && L.treeCount(tk) ? t('nTrees', {n: L.treeCount(tk)}) : ''].filter(Boolean).join(' · ');
  C.people = uids => `<span class="avs">${(uids || []).slice(0, 4).map(u => DPUI.av(App.userOf(u) || {name: '?', id: u}, 'sm')).join('')}${(uids || []).length > 4 ? `<span class="av sm more">+${uids.length - 4}</span>` : ''}</span>`;
  // start → due: "今天", or "12月15日 → 12月21日" for a task over several days
  C.daysText = tk => L.multiDay(tk) ? C.dayLabel(tk.date) + ' → ' + C.dayLabel(L.dueOf(tk)) : C.dayLabel(tk.date);
  // 逾期未完成 (red) / 逾期完成 (orange); with all, also 准时完成 (green) and 进行中
  // the dates of the work, not a second state: overdue / finished late / on time get their icon; a running work of
  // several days shows its last day in an outlined chip (it read "进行中" next to "待做" before — Bryan 12-19)
  C.timePill = (tk, all = false) => { const s = L.timeState(tk);
    return s === 'overdue' ? ipill('alarm', t('ts_overdue'), 'red') : s === 'late' ? ipill('clock', t('ts_late'), 'amber')
      : all && s === 'ontime' && L.multiDay(tk) ? ipill('calCheck', t('ts_ontime'), 'green')
      : all && s === 'running' && L.multiDay(tk) ? `<span class="pill line">${icon('cal')}${esc(t('dueOn', {d: C.dayLabel(L.dueOf(tk))}))}</span>` : ''; };
  C.taskRow = tk => {
    const flags = L.taskFlags(tk), late = L.timeState(tk) === 'overdue';
    return `<button class="li tap trw" data-task="${esc(tk.id)}"><span class="l-ic ${flags.length || late ? 'red' : 'brand'}">${icon(C.typeIcon(tk.type))}</span>
      <span class="l-main"><b>${esc(App.typeName(tk.type))}${tk.imported ? ` <span class="pill grey sm">${esc(t('importedTag'))}</span>` : ''}${flags.length ? ` <span class="pill red sm">${icon('flag')}${esc(t('flagged'))}</span>` : ''}${(() => { const g = tk.status === 'submitted' && App.typeOf(tk.type).kind === 'tree' && L.planGap(tk); return g && g.missing.length ? ` <span class="pill red sm">${icon('alert')}${esc(t('planShort', {d: g.done, n: g.n}))}</span>` : ''; })()}</b><small>${esc(C.taskWhere(tk))} · ${esc((tk.assignees || []).map(App.userName).join('、') || t('unassigned'))}</small>${L.multiDay(tk) || late ? `<small class="${late ? 'txt-bad' : ''}">${esc(t('dueOn', {d: C.dayLabel(L.dueOf(tk))}))}</small>` : ''}<span class="l-pills">${C.timePill(tk)}${C.statusPill(tk.status)}</span></span>
      <span class="l-end">${C.timePill(tk)}${C.statusPill(tk.status)}${icon('chevR')}</span></button>`;
  };

  // ---------- tree-number box: type a number, see which tree it is ----------
  // returns {el html, wire(root, onTree)}; site is the default prefix
  // tree number: the garden's code stays in front, the worker types only the number on the number keyboard (Bryan
  // 12-19: tree numbers have no letters; the code in front is the garden). With no garden known, the whole code is typed.
  C.treeInput = (name = 'tree', site = '', ph = '') => site
    ? `<div class="treein num"><div class="tinrow"><div class="inwrap"><span class="tin-pre" data-tpre>${esc(site)}</span><input name="${name}" autocomplete="off" inputmode="numeric" pattern="[0-9]*" enterkeyhint="done" maxlength="6"${ph ? ` placeholder="${esc(ph)}"` : ''}></div></div><div class="treeok" data-treeok></div></div>`
    : `<div class="treein"><div class="tinrow"><div class="inwrap">${icon('tree')}<input name="${name}" autocomplete="off" autocapitalize="characters" inputmode="text" placeholder="${esc(ph || t('treeNoPh', {s: 'LG'}))}"></div></div><div class="treeok" data-treeok></div></div>`;
  // tag = {sites(): gardens this box takes, onTag(id)}: where given, people who have it get the photo button (treetag.js)
  C.wireTreeInput = (root, name, getSite, onTree, tag) => {
    const inp = root.querySelector(`[name="${name}"]`), box = inp.closest('.treein'), ok = box.querySelector('[data-treeok]'), pre = box.querySelector('[data-tpre]');
    let tm = null, cur = null, full = null;   // full: a tree tapped in a list, looked up by its whole number (any garden)
    // only digits in a number box (a pasted "RA 12" keeps its 12)
    const val = () => pre ? inp.value.replace(/\D+/g, '') : inp.value.trim();
    const show = (tr, code) => { cur = tr;
      ok.innerHTML = tr ? `<span class="good">${icon('check')}<b>${esc(L.treeCode(tr.id))}</b> · ${esc(C.treeSub(tr) || App.siteName(tr.site))}</span>`
        : `<span class="bad">${icon('alert')}${esc(t('treeNotFound', {id: code}))}</span>`;
      onTree(tr); };
    const check = async () => {
      if (full) { const id = full, tr = await C.findTree(id); if (full === id) show(tr, L.treeCode(id)); return; }
      if (pre && inp.value !== val()) inp.value = val();
      const v = val();
      if (!v) { ok.innerHTML = ''; cur = null; onTree(null); return; }
      const tr = await C.findTree(v, getSite());
      if (val() !== v) return;
      show(tr, L.treeCode(L.treeKey(v, getSite())));
    };
    if (tag && C.tagButton) C.tagButton(box, {sites: tag.sites, site: getSite, onTag: tag.onTag, type: () => { const i = inp.isConnected ? inp : document.querySelector(`.treein [name="${name}"]`); if (i) i.focus(); }});
    inp.oninput = () => { full = null; if (pre && /\D/.test(inp.value)) inp.value = val(); clearTimeout(tm); tm = setTimeout(check, 250); };
    return {get: () => cur, check, clear() { full = null; inp.value = ''; ok.innerHTML = ''; cur = null; },
      // another garden chosen: its code in front, and the number looked up again there
      site() { full = null; if (pre) pre.textContent = getSite() || ''; if (val()) check(); },
      // a tree tapped in a list (planned or just done): its number in the box, checked at once
      // it is looked up by its whole number, so a tree of another garden (or one with a letter) is never swapped for another tree
      put(id) { const s = L.siteOfTree(id), no = String(id).split('-').slice(1).join('-'); full = id; inp.value = pre ? no : L.treeCode(id); if (pre && s) pre.textContent = s; return check(); }};
  };

  // ---------- trend charts (interactive SVG, drawn at real pixel size) ----------
  // Colours come from the theme, so the chart follows the chosen appearance.
  const PAL = ['var(--accent)', 'var(--info)', '#a855f7', '#14b8a6', 'var(--warn)', '#ec4899', '#84cc16', '#f97316'];
  C.PAL = PAL;
  const TC = new Map(); let tcSeq = 0;
  const RANGES = [['7', 7], ['30', 30], ['365', 365], ['all', 0]];
  const rangeLabel = {'7': 'tc_r7', '30': 'tc_r30', '365': 'tc_r1y', all: 'tc_all'};
  const tcPref = {};
  const numFmt = v => { const a = Math.abs(v); return DP.intl('NumberFormat', {}).format(+v.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : 2)); };
  const dFmt = (ms, withYear) => { try { return DP.intl('DateTimeFormat', withYear ? {year: 'numeric', month: 'short', day: 'numeric'} : {month: 'short', day: 'numeric'}).format(new Date(ms)); } catch (e) { return fmt.date(ms); } };
  const isOut = (b, y) => !!b && ((b.min != null && b.min !== '' && y < +b.min) || (b.max != null && b.max !== '' && y > +b.max));
  // monotone cubic path (no overshoot), like the smooth lines in weather / health apps
  function smooth(p) {
    if (p.length < 2) return p.length ? `M${p[0][0]},${p[0][1]}` : '';
    if (p.length === 2) return `M${p[0][0]},${p[0][1]}L${p[1][0]},${p[1][1]}`;
    const n = p.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / ((p[i + 1][0] - p[i][0]) || 1e-6));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b; if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; } }
    let s = `M${p[0][0]},${p[0][1]}`;
    for (let i = 0; i < n - 1; i++) { const h = (p[i + 1][0] - p[i][0]) / 3; s += `C${p[i][0] + h},${p[i][1] + m[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - m[i] * h} ${p[i + 1][0]},${p[i + 1][1]}`; }
    return s;
  }
  const niceTicks = (a, b, n = 3) => {
    const span = b - a || 1, raw = span / (n - 1), mag = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw) || raw;
    const out = []; for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) out.push(+v.toFixed(6)); return out;
  };
  // series: [{name, color, pts: [{x: ms, y}]}]; opts: {band: {min, max}, unit, title, h, key}
  C.lineChart = (series, opts = {}) => {
    series = (series || []).map((s, i) => ({...s, c: s.color || PAL[i % PAL.length], pts: (s.pts || []).filter(p => isFinite(p.x) && isFinite(p.y)).sort((a, b) => a.x - b.x)})).filter(s => s.pts.length);
    if (!series.length) return '';
    const id = 'tc' + (++tcSeq);
    TC.set(id, {series, o: opts}); if (TC.size > 300) TC.delete(TC.keys().next().value);
    return `<div class="tc" data-tc="${id}"><div class="tc-top"></div><div class="tc-plot"></div><div class="tc-leg"></div></div>`;
  };
  function tcMount(el) {
    const d = TC.get(el.dataset.tc); if (!d) return; TC.delete(el.dataset.tc);
    el.dataset.on = '1';
    const {series, o} = d, band = o.band && (o.band.min != null && o.band.min !== '' || o.band.max != null && o.band.max !== '') ? o.band : null, unit = o.unit || '';
    const all = series.flatMap(s => s.pts), first = Math.min(...all.map(p => p.x)), last = Math.max(...all.map(p => p.x));
    const span = (Date.now() - first) / 864e5;
    const key = o.key || o.title || '';
    const enough = r => !r || series.some(s => s.pts.filter(p => p.x >= Date.now() - r * 864e5).length >= 2);
    const RG = o.ranges ? RANGES.filter(r => o.ranges.includes(r[0])) : RANGES;
    const st = {range: (tcPref[key] && RG.some(r => r[0] === tcPref[key]) ? tcPref[key] : null) || (o.range && enough(+o.range) ? o.range : null) || (['30', '365'].find(r => enough(+r)) || 'all'), focus: series.length === 1 ? 0 : -1, anim: true, hover: null};
    const showRanges = span > 8 && all.length > 2 && RG.length > 1;
    const top = el.querySelector('.tc-top'), plot = el.querySelector('.tc-plot'), leg = el.querySelector('.tc-leg');
    const vis = () => { const r = +(RANGES.find(x => x[0] === st.range) || [0, 0])[1], from = r ? Date.now() - r * 864e5 : -Infinity; return series.map((s, i) => ({...s, i, pts: s.pts.filter(p => p.x >= from)})); };
    function head(hv) {
      const v = vis(), fs = st.focus >= 0 ? [v[st.focus]] : v;
      let cur, prev, sname = '';
      if (hv) { cur = hv.p; sname = series.length > 1 ? hv.s.name : (o.place || ''); const sp = series[hv.s.i].pts, k = sp.indexOf(hv.p); prev = k > 0 ? sp[k - 1] : null; }
      else { let best = null; fs.forEach(s => { const sp = series[s.i].pts, p = sp[sp.length - 1]; if (!best || p.x > best.p.x) best = {p, s, prev: sp[sp.length - 2] || null}; }); cur = best.p; prev = best.prev; sname = series.length > 1 ? best.s.name : (o.place || ''); }
      const out = isOut(band, cur.y), dv = prev ? cur.y - prev.y : null;
      const chg = dv == null ? '' : `<span class="tc-chg">${dv > 0 ? '▲' : dv < 0 ? '▼' : '='} ${dv ? numFmt(Math.abs(dv)) : ''} <small>${esc(t('tc_vsPrev'))}</small></span>`;
      const state = band ? `<span class="tc-st ${out ? 'bad' : 'good'}"><i></i>${esc(out ? t('tc_out') : t('tc_ok'))}</span>` : '';
      return `<div class="tc-v"><span class="tc-big num">${esc(numFmt(cur.y))}</span>${unit ? `<span class="tc-u">${esc(unit)}</span>` : ''}${chg}</div>
        <div class="tc-sub">${state}<span>${esc(dFmt(cur.x, true))}${sname ? ' · ' + esc(sname) : ''}</span>${o.headLabel ? `<span class="tc-hl">${esc(o.headLabel)}</span>` : ''}</div>`;
    }
    function drawTop(hv) {
      const rng = showRanges ? `<div class="tc-rng" role="group">${RG.map(([k]) => `<button type="button" data-rg="${k}" class="${k === st.range ? 'on' : ''}">${esc(t(rangeLabel[k]))}</button>`).join('')}</div>` : '';
      const title = o.title ? `<div class="tc-t"><b>${esc(o.title)}</b>${band ? `<small>${esc(t('normalRange'))} ${band.min ?? '…'}–${band.max ?? '…'}${unit ? ' ' + esc(unit) : ''}</small>` : ''}</div>` : (band && !o.noBandTitle ? `<div class="tc-t"><small>${esc(t('normalRange'))} ${band.min ?? '…'}–${band.max ?? '…'}</small></div>` : '<div class="tc-t"></div>');
      top.innerHTML = `<div class="tc-row">${title}${rng}</div>${o.head === false ? '' : `<div class="tc-head">${head(hv)}</div>`}`;
    }
    const headOnly = hv => { const h = top.querySelector('.tc-head'); if (h) h.innerHTML = head(hv); else showPt(hv); };
    function drawLeg() {
      leg.innerHTML = series.length > 1 ? `<button type="button" data-fc="-1" class="${st.focus < 0 ? 'on' : ''}">${esc(t('tc_all'))}</button>${series.map((s, i) => `<button type="button" data-fc="${i}" class="${st.focus === i ? 'on' : ''}" style="--c:${s.c}"><i></i>${esc(s.name)}</button>`).join('')}` : '';
    }
    let geo = null;
    function drawPlot(w0) {
      const W = Math.max(220, Math.round(w0 || plot.clientWidth || el.clientWidth || 320)), H = o.h || (W < 420 ? 128 : 150);
      const v = vis(), pts = v.flatMap(s => s.pts);
      if (!pts.length) { plot.innerHTML = `<div class="tc-empty">${esc(t('tc_none'))}</div>`; geo = null; return; }
      const P = {l: 6, r: 38, t: 10, b: 22};
      let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x)); const oneDay = x0 === x1; if (oneDay) { x0 -= 864e5; x1 += 864e5; }
      let y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
      if (band) { if (band.min != null && band.min !== '') { y0 = Math.min(y0, +band.min); y1 = Math.max(y1, +band.min); } if (band.max != null && band.max !== '') { y0 = Math.min(y0, +band.max); y1 = Math.max(y1, +band.max); } }
      const pad = (y1 - y0) * 0.18 || Math.abs(y1) * 0.1 || 1; y0 -= pad; y1 += pad;
      const X = x => P.l + (x - x0) / (x1 - x0) * (W - P.l - P.r), Y = y => P.t + (1 - (y - y0) / (y1 - y0)) * (H - P.t - P.b);
      const gid = el.dataset.tc + 'g';
      let s = `<svg class="tcsvg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title || '')}"><defs>${v.map(sr => `<linearGradient id="${gid}${sr.i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${sr.c};stop-opacity:.26"/><stop offset="1" style="stop-color:${sr.c};stop-opacity:0"/></linearGradient>`).join('')}</defs>`;
      const bandTicks = band ? [band.min, band.max].filter(x => x != null && x !== '').map(Number) : [];
      bandTicks.forEach(tv => { s += `<text class="tc-ax tc-axb" x="${W - 2}" y="${Y(tv) + 3.5}" text-anchor="end">${esc(numFmt(tv))}</text>`; });
      niceTicks(y0, y1).forEach(tv => { const y = Y(tv); if (y < P.t - 2 || y > H - P.b + 2) return; if (bandTicks.some(b => Math.abs(Y(b) - y) < 13)) return; s += `<line class="tc-grid" x1="${P.l}" x2="${W - P.r + 4}" y1="${y}" y2="${y}"/><text class="tc-ax" x="${W - 2}" y="${y + 3.5}" text-anchor="end">${esc(numFmt(tv))}</text>`; });
      if (band) {
        const a = Y(band.max != null && band.max !== '' ? +band.max : y1), b = Y(band.min != null && band.min !== '' ? +band.min : y0);
        s += `<rect class="tc-band" x="${P.l}" y="${Math.min(a, b)}" width="${W - P.l - P.r}" height="${Math.abs(b - a)}" rx="3"/>`;
        if (band.max != null && band.max !== '') s += `<line class="tc-bl" x1="${P.l}" x2="${W - P.r}" y1="${a}" y2="${a}"/>`;
        if (band.min != null && band.min !== '') s += `<line class="tc-bl" x1="${P.l}" x2="${W - P.r}" y1="${b}" y2="${b}"/>`;
      }
      const yr = new Date(x0).getFullYear() !== new Date(x1).getFullYear();
      s += oneDay ? `<text class="tc-ax" x="${X(x0 + 864e5)}" y="${H - 5}" text-anchor="middle">${esc(dFmt(x0 + 864e5, true))}</text>`
        : `<text class="tc-ax" x="${P.l}" y="${H - 5}">${esc(dFmt(x0, yr))}</text><text class="tc-ax" x="${W - P.r}" y="${H - 5}" text-anchor="end">${esc(dFmt(x1, yr))}</text>`;
      const anim = st.anim && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
      v.forEach(sr => {
        if (!sr.pts.length) return;
        const dim = st.focus >= 0 && st.focus !== sr.i, main = st.focus === sr.i || (series.length === 1);
        const xy = sr.pts.map(p => [+X(p.x).toFixed(1), +Y(p.y).toFixed(1)]), path = smooth(xy);
        s += `<g class="tc-s${dim ? ' dim' : ''}${anim ? ' anim' : ''}" style="--c:${sr.c}">`;
        if (main && xy.length > 1) s += `<path class="tc-area" d="${path}L${xy[xy.length - 1][0]},${H - P.b}L${xy[0][0]},${H - P.b}Z" fill="url(#${gid}${sr.i})"/>`;
        s += `<path class="tc-line${main ? ' main' : ''}" d="${path}" pathLength="1"/>`;
        sr.pts.forEach((p, k) => { const bad = isOut(band, p.y), lastPt = k === sr.pts.length - 1;
          if (bad && !dim) s += `<circle class="tc-halo" cx="${xy[k][0]}" cy="${xy[k][1]}" r="7"/><circle class="tc-bad" cx="${xy[k][0]}" cy="${xy[k][1]}" r="3.6"/>`;
          else if (lastPt && !dim) s += `<circle class="tc-end" cx="${xy[k][0]}" cy="${xy[k][1]}" r="3.6"/>`;
          else if (sr.pts.length <= 16 && !dim) s += `<circle class="tc-dot" cx="${xy[k][0]}" cy="${xy[k][1]}" r="2.3"/>`; });
        s += '</g>';
      });
      s += `<g class="tc-cur" style="display:none"><line class="tc-cl" x1="0" x2="0" y1="${P.t - 4}" y2="${H - P.b}"/></g></svg><div class="tc-tip" hidden></div>`;
      plot.innerHTML = s;
      geo = {X, Y, W, H, P, v};
      st.anim = false;
    }
    function hoverAt(clientX) {
      if (!geo) return;
      const r = plot.getBoundingClientRect(), px = clientX - r.left;
      const cands = geo.v.filter(sr => st.focus < 0 || sr.i === st.focus).flatMap(sr => sr.pts.map(p => ({p, s: sr, d: Math.abs(geo.X(p.x) - px)})));
      if (!cands.length) return;
      const best = cands.reduce((a, b) => b.d < a.d ? b : a), x = best.p.x, cx = geo.X(x);
      const same = cands.filter(c => c.p.x === x);
      const g = plot.querySelector('.tc-cur'); if (!g) return;
      g.style.display = '';
      g.querySelector('line').setAttribute('x1', cx); g.querySelector('line').setAttribute('x2', cx);
      g.querySelectorAll('circle').forEach(c => c.remove());
      same.forEach(c => { const ci = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); ci.setAttribute('cx', cx); ci.setAttribute('cy', geo.Y(c.p.y)); ci.setAttribute('r', 5); ci.setAttribute('class', 'tc-hp' + (isOut(band, c.p.y) ? ' bad' : '')); ci.setAttribute('style', '--c:' + c.s.c); g.appendChild(ci); });
      const tip = plot.querySelector('.tc-tip');
      if (series.length > 1 && st.focus < 0) {
        tip.innerHTML = `<b>${esc(dFmt(x, true))}</b>${same.map(c => `<span style="--c:${c.s.c}"><i></i>${esc(c.s.name)}<em class="num${isOut(band, c.p.y) ? ' bad' : ''}">${esc(numFmt(c.p.y))}</em></span>`).join('')}`;
        tip.hidden = false;
        const tw = tip.offsetWidth || 120; tip.style.left = Math.max(0, Math.min(geo.W - tw, cx > geo.W / 2 ? cx - tw - 10 : cx + 10)) + 'px';
      } else if (o.head !== false) tip.hidden = true;
      if (st.hover !== best.p) { st.hover = best.p; headOnly(best); }
    }
    function showPt(hv) {
      const tip = plot.querySelector('.tc-tip'); if (!tip || !hv || (series.length > 1 && st.focus < 0)) return;
      tip.innerHTML = `<b>${esc(dFmt(hv.p.x, true))}</b><span><em class="num${isOut(band, hv.p.y) ? ' bad' : ''}">${esc(numFmt(hv.p.y))}${unit ? ' ' + esc(unit) : ''}</em></span>`;
      tip.hidden = false; const cx = geo.X(hv.p.x), tw = tip.offsetWidth || 110; tip.style.left = Math.max(0, Math.min(geo.W - tw, cx > geo.W / 2 ? cx - tw - 10 : cx + 10)) + 'px';
    }
    function hoverOff() { if (!geo) return; const g = plot.querySelector('.tc-cur'); if (g) g.style.display = 'none'; const tip = plot.querySelector('.tc-tip'); if (tip) tip.hidden = true; if (st.hover) { st.hover = null; headOnly(null); } }
    let touching = false;
    plot.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { touching = true; try { plot.setPointerCapture(e.pointerId); } catch (x) {} } hoverAt(e.clientX); });
    plot.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || touching) hoverAt(e.clientX); });
    plot.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hoverOff(); });
    ['pointerup', 'pointercancel'].forEach(ev => plot.addEventListener(ev, e => { if (e.pointerType !== 'mouse') { touching = false; setTimeout(hoverOff, ev === 'pointerup' ? 1400 : 0); } }));
    el.addEventListener('click', e => {
      const rg = e.target.closest('[data-rg]'); if (rg) { st.range = rg.dataset.rg; if (key) tcPref[key] = st.range; st.anim = true; st.hover = null; drawTop(); drawPlot(); return; }
      const fc = e.target.closest('[data-fc]'); if (fc) { st.focus = +fc.dataset.fc; st.anim = true; st.hover = null; drawTop(); drawLeg(); drawPlot(); }
    });
    drawTop(); drawLeg();
    // the plot is drawn in a second step, once every new chart on the page is in, so their widths are measured together
    return {w: () => plot.clientWidth, draw: w => { drawPlot(w); watchSize(w); }};
    function watchSize(lw) { if (window.ResizeObserver) new ResizeObserver(() => { const w = plot.clientWidth; if (w && Math.abs(w - lw) > 2) { lw = w; drawPlot(); } }).observe(plot); }
  }
  const tcScan = () => {
    const ms = [...document.querySelectorAll('.tc[data-tc]:not([data-on])')].map(tcMount).filter(Boolean);
    const ws = ms.map(m => m.w()); ms.forEach((m, i) => m.draw(ws[i]));
  };
  if (window.MutationObserver) new MutationObserver(tcScan).observe(document.documentElement, {childList: true, subtree: true});
  C.mountCharts = tcScan;
  // rows: [{label, a, b}] two bars (e.g. tied / harvested)
  C.bars = (rows, {a = '', b = '', fmtN = n => fmt.n(n), click} = {}) => {
    const max = Math.max(1, ...rows.map(r => Math.max(r.a || 0, r.b || 0)));
    return `${a ? `<div class="legend" style="margin-bottom:8px"><span><i style="background:var(--gold)"></i>${esc(a)}</span>${b ? `<span><i style="background:var(--accent)"></i>${esc(b)}</span>` : ''}</div>` : ''}
      ${rows.map(r => `<div class="hbar2 ${click ? 'tap' : ''}" ${r.key != null ? `data-k="${esc(r.key)}"` : ''}><span title="${esc(r.label)}">${esc(r.label)}</span><div class="t2"><i style="width:${(r.a || 0) / max * 100}%"></i>${b ? `<i class="b2" style="width:${(r.b || 0) / max * 100}%"></i>` : ''}</div><b class="num">${fmtN(r.a || 0)}${b ? `<small> / ${fmtN(r.b || 0)}</small>` : ''}</b></div>`).join('')}`;
  };

  // ---------- misc ----------
  C.searchBox = (ph, v = '') => `<div class="inwrap grow">${icon('search')}<input type="search" data-q placeholder="${esc(ph)}" value="${esc(v)}"></div>`;
  C.kv = rows => `<dl class="kv">${rows.filter(r => r && r[1] !== undefined && r[1] !== null && r[1] !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  C.wireSite = (el, cb) => {
    el.querySelectorAll('[data-sitechips]').forEach(box => box.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; App.setSite(b.dataset.s); cb(b.dataset.s); });
    el.querySelectorAll('select[data-site]').forEach(s => s.onchange = () => { App.setSite(s.value); cb(s.value); });
  };
  // export button (management and Super Admin only); pages wire [data-xp] to a PX export
  C.xbtn = (label = t('x_export')) => App.isMgmt() ? `<button class="btn line" data-xp>${icon('download')}${esc(label)}</button>` : '';
  C.wireX = (el, f) => { const b = el.querySelector('[data-xp]'); if (b) b.onclick = f; };
  C.downloadName = base => `LKE-${base}-${DP.today()}.xlsx`;
  // work a worker moved away from / to (Bryan 12-18): one line each, with a link to the other task.
  // page: the page that opens a task for this person ('task' for those who give out work, 'work' otherwise)
  C.moveNotes = (tk, page) => {
    const {esc, t} = DP, {icon, fmt} = DPUI, L = DPLogic;
    const out = (tk.moves || []).map(m => `<div class="note amber movenote">${icon('move')}<span>${esc(t('movedOut', {who: DP.uname(m.name) || App.userName(m.by), s: App.siteName(m.site) + (m.block ? ' · ' + App.blockName(m.block) : ''), t: fmt.dt(m.at), type: App.typeName(m.type)}))}${m.trees ? ' · ' + esc(t('movedTrees', {n: m.trees})) : ''}</span><a class="btn sm line" href="#/${page}?id=${esc(m.to)}">${esc(t('openMoved'))}</a></div>`);
    const f = tk.movedFrom;
    if (f) {
      const sn = (f.sites || [f.site]).filter(Boolean).map(App.siteName).join(', ') + (f.block ? ' · ' + App.blockName(f.block) : '');
      out.push(`<div class="note info movenote">${icon('move')}<span>${esc(t('movedIn', {who: DP.uname(f.name) || App.userName(f.by), s: sn, t: fmt.dt(f.at), type: App.typeName(f.type)}))}</span><a class="btn sm line" href="#/${page}?id=${esc(f.task)}">${esc(t('openOrig'))}</a></div>`);
      // where the phone was when they pressed (only a warning: GPS can be off by a lot)
      const w = tk.moveWhere, nm = App.siteName(tk.site);
      if (App.isManager() && !tk.moveGps) out.push(`<div class="note red">${icon('flag')}<span>${esc(t('moveNoGps'))}</span></div>`);
      else if (App.isManager() && w && !w.inside && w.dist > 50) out.push(`<div class="note red">${icon('flag')}<span>${esc(t('moveGpsOut', {s: nm}))} (${esc(fmt.n(w.dist))} m)</span></div>`);
    }
    return out.join('');
  };

  // talk under a task (Bryan 12-18): text and photos, newest at the bottom; follows the messages live.
  // One per page: make it in render(), put chat.html() in the page and call chat.mount(el) after each draw.
  // getTask (optional) gives the task, for the ticks: ✓ sent, ✓✓ someone saw it, blue ✓✓ everyone on the task saw it.
  // Tap or hold a message for the menu: emoji, copy, edit (own, 15 min), who saw it (own), delete (own; it stays as "deleted").
  const CHAT_EMO = ['👍', '❤️', '😂', '😮', '🙏', '✅'], EDIT_MS = 15 * 60000;
  // o (private talk, Bryan 12-19): col / seenCol = where the messages and the seen marks are kept, key = the field that
  // ties a message to its talk, extra = more fields on each new message, where = more for the list (the rules need it),
  // need(m) = who should see a message, title = the card's title ('' for none)
  C.chat = (taskId, getTask, o = {}) => {
    const {esc, t} = DP, {icon, fmt, toast, sheet, ask, menu} = DPUI;
    const COL = o.col || 'taskMsgs', SEEN = o.seenCol || 'chatSeen', KEY = o.key || 'task', EXTRA = o.extra || {};
    let msgs = null, seen = {}, draft = '', files = [], root = null, showAll = false, sentNow = false, seenSent = 0, seenT = null;
    // the reader's place in the list and whether they were typing: kept when the page around the talk is drawn again
    let pos = null, typing = false, newBelow = false, sending = false, selId = null;
    // translation (Bryan 12-18): the server puts each message into the languages of the people around it (tr.<lang>);
    // others' messages show in my language, with "original" to switch back. showOrig / trBusy / trSame: per message id
    const showOrig = {}, trBusy = {}, trSame = {};
    // voice: rec = the recording going on; player = the message playing now (one at a time)
    let rec = null, player = null;
    const MAXPH = 10, MAXVD = 3, VD_SEC = 30, VD_MB = 100;
    // video (Bryan 12-19): 30 seconds at most, sent like a voice message (kept on the phone until it is up); the server
    // takes the file away after 90 days. video = {id, url, path, mime, dur, w, h, poster (a small picture, data url)}
    const vidMeta = f => C.vidMeta(f, VD_SEC);
    const dropFile = i => { for (const f of (i == null ? files : [files[i]])) try { URL.revokeObjectURL(f.url); } catch (e) {} if (i == null) files = []; else files.splice(i, 1); };
    App.keep(() => dropFile());
    App.keep(DPStore.watch(COL, l => { msgs = l.slice().sort((a, b) => (a.at || 0) - (b.at || 0)); paint(); }, {where: [[KEY, '==', taskId], ...(o.where || [])]}, () => { msgs = msgs || []; paint(); }));
    App.keep(DPStore.watchDoc(SEEN, taskId, d => { seen = (d && d.seen) || {}; paint(); }, () => {}));
    const me = () => App.user.uid;
    const nameOf = (uid, nm) => DP.uname(nm) || App.userName(uid);
    // who should see a message: the workers on the task and the one who gave it out (not the writer)
    const need = m => { if (o.need) return o.need(m); const tk = getTask && getTask(); return tk ? [...new Set([...(tk.assignees || []), tk.by].filter(u => u && u !== m.by))] : []; };
    // who saw a message: their "seen" mark, or anything they did in the talk at or after it (a reply, an emoji),
    // which also covers phones still on an older app that does not send "seen" yet. → {uid: when, or 0 if not known}
    const sawMap = m => {
      const out = {}, at = m.at || 0;
      for (const u in seen) if (seen[u] && (seen[u].at || 0) >= at) out[u] = seen[u].t || 0;
      for (const x of msgs || []) {
        if ((x.at || 0) < at || x.id === m.id && !x.rx) continue;
        if (x.id !== m.id && x.by && !(x.by in out)) out[x.by] = x.at || 0;
        for (const u in x.rx || {}) if (x.rx[u] && !(u in out)) out[u] = 0;
      }
      delete out[m.by]; return out;
    };
    const sawIt = m => Object.keys(sawMap(m));
    const tick = m => {
      if (m._pend) return `<span class="cm-tk" title="${esc(t('chatSending'))}">${icon('clock')}</span>`;
      const saw = sawIt(m), n = need(m), all = n.length && n.every(u => saw.includes(u));
      return all ? `<span class="cm-tk all" title="${esc(t('chatSeenAll'))}">${icon('check2')}</span>`
        : saw.length ? `<span class="cm-tk" title="${esc(t('chatSeenSome'))}">${icon('check2')}</span>`
        : `<span class="cm-tk" title="${esc(t('chatSent'))}">${icon('check')}</span>`;
    };
    const rxLine = m => {
      const rx = m.rx || {}, by = {};
      for (const u in rx) if (rx[u]) (by[rx[u]] = by[rx[u]] || []).push(u);
      const keys = Object.keys(by); if (!keys.length) return '';
      return `<button type="button" class="cm-rx" data-cmrx="${esc(m.id)}">${keys.map(e => `<span class="${by[e].includes(me()) ? 'on' : ''}">${esc(e)}${by[e].length > 1 ? ` ${by[e].length}` : ''}</span>`).join('')}</button>`;
    };
    const myLang = () => DP.lang;
    const trNow = m => (m.text && m.trOf === m.text && m.tr && m.tr[myLang()]) || '';
    // looks like my own language already (no answer from the server yet): Chinese characters for a Chinese reader
    const looksMine = m => /^zh/.test(myLang()) && /[\u4e00-\u9fff]/.test(m.text || '');
    const textHtml = (m, mine) => {
      if (mine) return `<p>${esc(m.text)}</p>`;
      const tr = trNow(m), orig = showOrig[m.id];
      if (tr) return `<p>${esc(orig ? m.text : tr)}</p><button type="button" class="cm-tr" data-cmtr="${orig ? 'tr' : 'orig'}">${icon('globe')}${esc(orig ? t('chatShowTr') : t('chatTranslated') + ' · ' + t('chatShowOrig'))}</button>`;
      const same = trSame[m.id] || (m.trOf === m.text && m.src && m.src === myLang()) || looksMine(m) || !/\p{L}{2}/u.test(m.text);
      return `<p>${esc(m.text)}</p>${same ? '' : `<button type="button" class="cm-tr" data-cmtr="ask"${trBusy[m.id] ? ' disabled' : ''}>${icon('globe')}${esc(trBusy[m.id] ? t('chatTranslating') : t('chatTranslate'))}</button>`}`;
    };
    const mmss = sec => { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
    const voiceHtml = m => {
      const on = player && player.id === m.id, a = on && player.audio, dur = (m.voice && m.voice.dur) || 0;
      const pct = a && a.duration && isFinite(a.duration) ? Math.min(100, a.currentTime / a.duration * 100) : 0;
      return `<div class="cm-vc"><button type="button" class="cm-play" data-cmplay aria-label="${esc(t('chatPlay'))}">${icon(on && !a.paused ? 'pause' : 'play')}</button>
        <span class="cm-bar" data-cmseek><i style="width:${pct}%"></i></span><span class="cm-dur">${mmss(on && a.currentTime ? a.currentTime : dur)}</span></div>`;
    };
    const videoHtml = m => {
      const v = m.video || {}, ar = v.w && v.h ? `aspect-ratio:${v.w}/${v.h}` : 'aspect-ratio:16/9';
      if (v.exp) return `<div class="cm-vd exp">${icon('video')}<span>${esc(t('chatVideoExp'))}</span></div>`;
      const src = v.url || DPPhotos.srcNow(v.id);
      if (!src) return `<div class="cm-vd wait" style="${ar}">${v.poster ? `<img src="${esc(v.poster)}" alt="">` : ''}<span>${icon('clock')}${esc(t('chatVideoWait'))}</span></div>`;
      return `<div class="cm-vd${m.keep ? ' kept' : ''}" style="${ar}"><video data-cmvd="${esc(m.id)}" src="${esc(v.poster ? src : src + '#t=0.1')}"${v.poster ? ` poster="${esc(v.poster)}"` : ''} controls playsinline preload="metadata"></video><i class="cm-vhold" data-cmvh aria-hidden="true"></i></div>`;   // over the picture, not the video's buttons: tap plays, hold opens the menu (「保留」)
    };
    const bubble = m => {
      const mine = m.by === me(), ps = m.gone ? [] : photoList(m);
      const head = mine ? '' : `<b class="cm-n">${esc(nameOf(m.by, m.name))}</b>`;
      if (m.gone) return `<div class="cm gone${mine ? ' mine' : ''}" data-cm="${esc(m.id)}">${head}<p>${icon('x')} ${esc(t('chatGone'))}</p><small>${esc(fmt.dt(m.at))}</small></div>`;
      return `<div class="cm${mine ? ' mine' : ''}" data-cm="${esc(m.id)}">${head}
        ${ps.length ? `<div class="cm-ph${ps.length > 1 ? ' many' : ''}">${ps.map(p => { const src = C.photoSrc(p); return `<button type="button" class="cm-img" data-cmph="${esc(p.id)}">${src ? `<img src="${esc(src)}" alt="">` : `<img data-wait="${esc(p.id)}" alt="">`}</button>`; }).join('')}</div>` : ''}
        ${m.voice ? voiceHtml(m) : ''}${m.video ? videoHtml(m) : ''}${m.text ? textHtml(m, mine) : ''}<small>${m.keep && m.vd ? `<i class="cm-kept" title="${esc(t('chatKeptBy', {n: App.userName(m.keep.by)}))}">${icon('check')}${esc(t('chatKept'))}</i>` : ''}${m.edited ? `<i>${esc(t('chatEdited'))}</i>` : ''}${esc(fmt.dt(m.at))}${mine ? tick(m) : ''}</small>${rxLine(m)}</div>`;
    };
    // the talk is drawn in parts, so a change redraws only its part: a new message adds one bubble, and the
    // writing box (with the phone's keyboard on it) is never drawn again while it is on the screen
    const shownList = () => { const l = msgs || []; return showAll ? l : l.slice(-60); };
    const headH = () => { const l = msgs || []; return o.title === '' ? '' : `<div class="card-h"><h3>${icon('chat')} ${esc(o.title || t('chatTitle'))}</h3>${l.length ? `<span class="pill">${l.length}</span>` : ''}</div>`; };
    const allH = () => (msgs || []).length > shownList().length ? `<button type="button" class="btn sm line" data-cmall>${esc(t('showAll'))}</button>` : '';
    const listH = () => msgs === null ? '<div class="spin"></div>' : msgs.length ? '' : `<p class="muted sm">${esc(t('chatEmpty'))}</p>`;   // '' = the bubbles
    const newH = () => newBelow ? `<button type="button" class="cm-new" data-cmnew>${esc(t('chatNew'))} ${icon('chevD')}</button>` : '';
    const formCls = () => 'cmform' + (draft.trim() || files.length ? ' has' : '') + (rec ? ' rec' : '');
    const recH = () => rec ? `<div class="cmrow cmrec"><button type="button" class="btn line ico" data-cmrx0 aria-label="${esc(t('cancel'))}">${icon('trash')}</button>
          <span class="cm-recl"><i class="cm-dot"></i>${esc(t('chatRecording'))} <b data-recT>${mmss((Date.now() - rec.start) / 1000)}</b><small>${esc(t('chatRecMax'))}</small></span>
          <button type="button" class="btn primary ico" data-cmrsend aria-label="${esc(t('chatSend'))}">${icon('send')}</button></div>` : '';
    const filesH = () => files.length ? `<div class="cmfiles">${files.map((f, i) => `<span class="cmfile${f.vd ? ' vd' : ''}">${f.vd ? f.vd.wait ? `<i class="cmvd0 wait" role="img" aria-label="${esc(t('loading'))}">${icon('refresh')}</i>` : `${f.vd.poster ? `<img src="${esc(f.vd.poster)}" alt="">` : `<i class="cmvd0">${icon('video')}</i>`}<b class="cmvdt">${icon('video')}${mmss(f.vd.dur)}</b>` : `<img src="${esc(f.url)}" alt="">`}<button type="button" class="phx" data-cmfx="${i}" aria-label="${esc(t('delete'))}">${icon('x')}</button></span>`).join('')}</div>` : '';
    const fullHtml = () => `<div class="card chat${o.cls ? ' ' + o.cls : ''}" data-chat>${headH()}
        ${allH()}
        <p class="cm-note muted sm">${icon('video')}<span>${esc(t('chatVideoNote'))}</span></p>
        <div class="cmwrap"><div class="cms">${listH() || shownList().map(bubble).join('')}</div>${newH()}</div>
        <form class="${formCls()}" novalidate>${recH()}${filesH()}
          <div class="cmrow"><label class="btn line ico cmcam" aria-label="${esc(t('addMedia'))}">${icon('camera')}<input type="file" accept="image/*,video/*" multiple hidden data-cmin></label>
          <textarea name="cm" rows="1" maxlength="1000" placeholder="${esc(t('chatPh'))}">${esc(draft)}</textarea>
          <button class="btn primary ico cm-send" data-cmsend${sending ? ' disabled' : ''} aria-label="${esc(t('chatSend'))}">${icon('send')}</button>
          <button type="button" class="btn primary ico cm-mic" data-cmmic aria-label="${esc(t('chatMic'))}">${icon('mic')}</button></div></form></div>`;
    // the page around the talk may be drawn again (new data): it then gets a place-holder, and the talk as it is
    // (words being written, chosen photos, the place in the list) goes back into it
    let node = null;
    const html = () => node ? '<div data-chatslot></div>' : fullHtml();
    // drawn parts: the html each was made from, to tell when it changed
    const made = new WeakMap();
    const mk = str => { const tp = document.createElement('template'); tp.innerHTML = str.trim(); const n = tp.content.firstElementChild; made.set(n, str); return n; };
    // one part, by selector among parent's children: added, taken away or redrawn as str says. → the new element, or null
    const put = (parent, sel, str, place) => {
      const cur = [...parent.children].find(c => c.matches(sel));
      if (!str) { if (cur) cur.remove(); return null; }
      if (cur && made.get(cur) === str) return null;
      const n = mk(str); if (cur) cur.replaceWith(n); else place(n); return n;
    };
    const vdOn = el => [...el.querySelectorAll('video')].some(v => !v.paused || v.webkitDisplayingFullscreen || document.fullscreenElement === v);
    const cmsBox = () => root && root.querySelector('[data-chat] .cms');
    const keepPos = () => { const b = cmsBox(); if (b && b.clientHeight) pos = {top: b.scrollTop, end: b.scrollHeight - b.scrollTop - b.clientHeight < 40}; };
    const toBottom = () => { const b = cmsBox(); if (b) b.scrollTop = b.scrollHeight; };
    let lastCount = -1;
    let paintLater = false;
    function paint() {
      const box = root && root.querySelector('[data-chat]'); if (!box) return;
      const cms = box.querySelector('.cms'), form = box.querySelector('.cmform');
      if (!cms || !form) return full(box);
      // keep the reader's place: go to the bottom only when they were there already or just sent; a message coming in
      // while they read further up shows "new messages ↓" instead of pulling the list away
      const atEnd = cms.scrollHeight - cms.scrollTop - cms.clientHeight < 40, top = cms.scrollTop;
      const n = (msgs || []).length, grew = lastCount >= 0 && n > lastCount; lastCount = n;
      if (grew && !atEnd && !sentNow) newBelow = true;
      if (atEnd || sentNow) newBelow = false;
      put(box, '.card-h', headH(), x => box.prepend(x));
      const all = put(box, '[data-cmall]', allH(), x => box.insertBefore(x, box.querySelector('.cmwrap')));
      if (all) all.onclick = () => { showAll = true; paint(); };
      paintLater = !paintList(cms);
      const nb = put(box.querySelector('.cmwrap'), '[data-cmnew]', newH(), x => box.querySelector('.cmwrap').appendChild(x));
      if (nb) nb.onclick = () => { newBelow = false; nb.remove(); toBottom(); keepPos(); };
      paintForm(box);
      if (atEnd || sentNow) toBottom(); else cms.scrollTop = top;
      sentNow = false; keepPos();
      markSeen();
    }
    // the bubbles: each one is drawn again only when it changed; one with its video playing waits until the video stops
    // (drawing it would stop the video) → false when one waits
    function paintList(cms) {
      const fixed = listH();
      if (fixed) { if (made.get(cms) !== fixed) { cms.innerHTML = fixed; made.set(cms, fixed); } return true; }
      if (made.get(cms)) { cms.innerHTML = ''; made.delete(cms); }
      const old = new Map(); [...cms.children].forEach(c => { if (c.dataset.cm) old.set(c.dataset.cm, c); else c.remove(); });
      let prev = null, held = false; const fresh = [];
      for (const m of shownList()) {
        const str = bubble(m); let el = old.get(m.id); old.delete(m.id);
        if (!el || made.get(el) !== str) {
          if (el && vdOn(el)) held = true;
          else { const x = mk(str); if (el) el.replaceWith(x); el = x; fresh.push(x); }
        }
        const want = prev ? prev.nextElementSibling : cms.firstElementChild;
        if (want !== el) cms.insertBefore(el, want);
        prev = el;
      }
      old.forEach(el => el.remove());
      fresh.forEach(x => { wireBubble(x); if (x.dataset.cm === selId) x.classList.add('sel'); });   // the message whose menu is open
      return !held;
    }
    // the writing box: only what changed (its class, the recording line, the chosen photos, the send button)
    function paintForm(box) {
      const form = box.querySelector('.cmform'), row = form.querySelector(':scope > .cmrow:not(.cmrec)'), ta = form.querySelector('textarea');
      const c = formCls(); if (form.className !== c) form.className = c;
      const r = put(form, '.cmrec', recH(), x => form.prepend(x)); if (r) wireRec(r);
      const f = put(form, '.cmfiles', filesH(), x => form.insertBefore(x, row)); if (f) wireFiles(f);
      const sb = form.querySelector('[data-cmsend]'); if (sb && sb.disabled !== sending) sb.disabled = sending;
      if (ta && document.activeElement !== ta && ta.value !== draft) ta.value = draft;
    }
    // the whole talk again (first drawing, or its parts are not there)
    function full(box) {
      const ta = box.querySelector('textarea'), focused = ta && document.activeElement === ta;
      const ob = box.querySelector('.cms'), atEnd = !ob || ob.scrollHeight - ob.scrollTop - ob.clientHeight < 40, top = ob ? ob.scrollTop : 0;
      lastCount = (msgs || []).length;
      box.outerHTML = fullHtml(); wire();
      if (atEnd || sentNow) toBottom(); else { const b = cmsBox(); if (b) b.scrollTop = top; }
      sentNow = false; keepPos();
      if (focused) { const x = root.querySelector('[data-chat] textarea'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }
      markSeen();
    }
    // seen: the talk is on the screen while the app is open; written once per newer message
    function markSeen() {
      clearTimeout(seenT);
      seenT = setTimeout(() => {
        const b = cmsBox(); if (!b || !msgs || !msgs.length || document.visibilityState !== 'visible') return;
        const r = b.getBoundingClientRect(); if (r.bottom < 40 || r.top > innerHeight - 40) return;
        const newest = Math.max(...msgs.filter(m => !m._pend).map(m => m.at || 0)), mine = (seen[me()] && seen[me()].at) || 0;
        if (!newest || newest <= mine || newest <= seenSent) return;
        seenSent = newest;
        DPStore.set(SEEN, taskId, {seen: {[me()]: {at: newest, t: Date.now()}}}).catch(() => { seenSent = 0; });
      }, 600);
    }
    const onLook = () => markSeen();
    addEventListener('scroll', onLook, true); document.addEventListener('visibilitychange', onLook);
    App.keep(() => { removeEventListener('scroll', onLook, true); document.removeEventListener('visibilitychange', onLook); clearTimeout(seenT); });

    const find = id => (msgs || []).find(x => x.id === id);
    const copyText = async txt => {
      try { await navigator.clipboard.writeText(txt); }
      catch (e) { const a = document.createElement('textarea'); a.value = txt; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (er) {} a.remove(); }
      toast(t('chatCopied'));
    };
    function editSheet(m) {
      const s = sheet({title: t('chatEditTitle'), body: `<textarea name="et" rows="4" maxlength="1000" class="cm-edit">${esc(m.text || '')}</textarea><p class="muted sm">${esc(t('chatEditNote'))}</p>`,
        foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go>${esc(t('save'))}</button>`});
      const ta = s.q('[name=et]'); setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 60);
      s.q('[data-go]').onclick = () => {
        const text = ta.value.trim();
        if (!text && !photoList(m).length) return ta.focus();
        if (Date.now() - (m.at || 0) > EDIT_MS) { s.close(); return toast(t('chatEditLate'), true); }
        s.close();
        if (text !== (m.text || '')) DPStore.set(COL, m.id, {text, edited: Date.now()}).catch(() => toast(t('saveFail'), true));
      };
    }
    function seenSheet(m) {
      const sm = sawMap(m), saw = Object.keys(sm).sort((a, b) => (sm[a] || Infinity) - (sm[b] || Infinity)), not = need(m).filter(u => !saw.includes(u));
      const row = (u, sub) => `<div class="li"><span class="l-main"><b>${esc(App.userName(u))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></div>`;
      sheet({title: t('chatSeenBy'), body: `<div class="stack">
        <div class="field"><span>${icon('check2')} ${esc(t('chatSeenList'))} (${saw.length})</span><div class="list">${saw.length ? saw.map(u => row(u, sm[u] ? fmt.dt(sm[u]) : '')).join('') : `<p class="muted sm">${esc(t('chatSeenNone'))}</p>`}</div></div>
        ${not.length ? `<div class="field"><span>${esc(t('chatNotSeen'))} (${not.length})</span><div class="list">${not.map(u => row(u)).join('')}</div></div>` : ''}</div>`});
    }
    function rxSheet(m) {
      const rx = m.rx || {}, who = Object.keys(rx).filter(u => rx[u]);
      sheet({title: t('chatReacts'), body: `<div class="list">${who.map(u => `<div class="li"><span class="cm-rxe">${esc(rx[u])}</span><span class="l-main"><b>${esc(App.userName(u))}</b></span></div>`).join('')}</div>`});
    }
    function openMenu(el, m) {
      if (!m || m.gone) return;
      const mine = m.by === me(), cur = (m.rx || {})[me()];
      const items = [{html: `<div class="cm-emo">${CHAT_EMO.map(e => `<button type="button" data-id="rx:${e}" class="${cur === e ? 'on' : ''}">${e}</button>`).join('')}</div>`}];
      if (m.text) items.push({id: 'copy', icon: 'copy', label: t('chatCopy')});
      if (mine && m.text && !m._pend && Date.now() - (m.at || 0) < EDIT_MS) items.push({id: 'edit', icon: 'edit', label: t('edit')});
      if (mine && !m._pend) items.push({id: 'seen', icon: 'check2', label: t('chatSeenBy')});
      // 「保留」 (Bryan 01-01): a video that is not deleted after 90 days. The sender, managers and above keep it; only managers and above undo it (the server checks the same)
      const staff = ['superadmin', 'management', 'manager'].includes(App.user && App.user.role);
      if (m.vd === true && m.video && !m.video.exp && !m._pend) {
        if (!m.keep && (mine || staff)) items.push({id: 'keep', icon: 'check', label: t('chatKeep')});
        else if (m.keep && staff) items.push({id: 'unkeep', icon: 'x', label: t('chatUnkeep')});
      }
      if (mine) items.push({sep: true}, {id: 'del', icon: 'trash', label: t('delete'), danger: true});
      // the message the menu is for stays marked while the menu is open
      root && root.querySelectorAll('.cm.sel').forEach(x => x.classList.remove('sel'));
      const markSel = () => { const b = root && root.querySelector(`[data-cm="${CSS.escape(m.id)}"]`); if (b) b.classList.add('sel'); };
      const mm = menu(el, items, async id => {
        if (id.startsWith('rx:')) { const e = id.slice(3); return DPStore.set(COL, m.id, {rx: {[me()]: cur === e ? DPStore.del() : e}}).catch(() => toast(t('saveFail'), true)); }
        if (id === 'copy') return copyText(m.by !== me() && trNow(m) && !showOrig[m.id] ? trNow(m) : m.text);
        if (id === 'edit') return editSheet(m);
        if (id === 'seen') return seenSheet(m);
        if (id === 'keep') return DPStore.set(COL, m.id, {keep: {by: me(), at: DPStore.serverNow()}}).catch(() => toast(t('saveFail'), true));
        if (id === 'unkeep') { if (Date.now() - (m.at || 0) >= 90 * 864e5 && !await ask(t('chatUnkeepOld'), {danger: true, ok: t('chatUnkeep'), cancel: t('chatKeep')})) return;
          return DPStore.set(COL, m.id, {keep: DPStore.del()}).catch(() => toast(t('saveFail'), true)); }
        if (id === 'del' && await ask(t('chatDelAsk'), {danger: true, ok: t('delete')}))
          DPStore.set(COL, m.id, {gone: true, text: '', photos: DPStore.del(), ph: DPStore.del(), rx: DPStore.del(), edited: DPStore.del(), voice: DPStore.del(), vc: DPStore.del(), video: DPStore.del(), vd: DPStore.del(), tr: DPStore.del(), trOf: DPStore.del(), src: DPStore.del()}).catch(() => toast(t('saveFail'), true));
      });
      if (!mm) return;
      selId = m.id; markSel();
      const iv = setInterval(() => { if (mm.isConnected) return markSel(); clearInterval(iv); selId = null; root && root.querySelectorAll('.cm.sel').forEach(x => x.classList.remove('sel')); }, 150);
      App.keep(() => clearInterval(iv));
    }
    // ---- translate ----
    async function trClick(m, what) {
      if (what === 'orig') { showOrig[m.id] = true; return paint(); }
      if (what === 'tr') { delete showOrig[m.id]; return paint(); }
      if (trBusy[m.id]) return;
      trBusy[m.id] = true; paint();
      try {
        const r = await DP.callFn('translateMsg', {id: m.id, lang: myLang(), ...(COL === 'taskMsgs' ? {} : {col: COL})});
        if (!r || !r.t) trSame[m.id] = true;   // already in my language (the server keeps the translation on the message otherwise)
      } catch (e) { toast(t(e && e.code === 'net' ? 'remindNet' : 'chatTrFail'), true); }
      delete trBusy[m.id]; paint();
    }
    // ---- voice: tap the microphone, talk, tap send (or the bin to throw it away); 2 minutes at most ----
    const MIMES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    const recTick = () => { if (!rec) return; const sec = (Date.now() - rec.start) / 1000, el = root && root.querySelector('[data-recT]'); if (el) el.textContent = mmss(sec); if (sec >= 120) stopRec(true); };
    async function startRec() {
      if (rec || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { if (!rec) toast(t('chatMicNo'), true); return; }
      if (player) stopPlay();
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}}); }
      catch (e) { return toast(t('chatMicNo'), true); }
      const want = MIMES.find(x => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(x)) || '';
      let mr; try { mr = new MediaRecorder(stream, want ? {mimeType: want, audioBitsPerSecond: 32000} : undefined); } catch (e) { stream.getTracks().forEach(x => x.stop()); return toast(t('chatMicNo'), true); }
      const r = {mr, stream, chunks: [], start: Date.now(), mime: mr.mimeType || want || 'audio/webm'};
      mr.ondataavailable = e => { if (e.data && e.data.size) r.chunks.push(e.data); };
      mr.start(1000); rec = r; r.timer = setInterval(recTick, 250);
      if (navigator.vibrate) try { navigator.vibrate(20); } catch (e) {}
      paint();
    }
    function stopRec(send) {
      const r = rec; if (!r) return; rec = null; clearInterval(r.timer);
      const dur = Math.round((Date.now() - r.start) / 1000);
      r.mr.onstop = () => {
        r.stream.getTracks().forEach(x => x.stop());
        if (!send) return;
        if (dur < 1 || !r.chunks.length) return toast(t('chatRecShort'), true);
        sendVoice(new Blob(r.chunks, {type: r.mime.split(';')[0]}), r.mime.split(';')[0], dur);
      };
      try { r.mr.state === 'inactive' ? r.mr.onstop() : r.mr.stop(); } catch (e) { r.stream.getTracks().forEach(x => x.stop()); }
      paint();
    }
    App.keep(() => stopRec(false));
    async function sendVoice(blob, type, dur) {
      const id = DP.newId(), vid = DP.newId(), ext = /webm/.test(type) ? 'webm' : /ogg/.test(type) ? 'ogg' : 'm4a';
      const path = `voice/${new Date().getFullYear()}/${COL}/${id}/${vid}.${ext}`;
      try {
        await DPStore.set(COL, id, {[KEY]: taskId, ...EXTRA, by: me(), name: App.user.name || '', at: Date.now(), text: '', vc: true, voice: {id: vid, url: '', path, mime: type, dur}});
        DPPhotos.queueFile({id: vid, col: COL, docId: id, path, blob, type, field: 'voice'}).catch(() => toast(t('chatFail'), true));   // kept on the phone until sent
      } catch (e) { return toast(t('chatFail'), true); }
      sentNow = true; paint();
    }
    async function sendVideo(f) {
      const id = DP.newId(), vid = DP.newId(), type = f.file.type || 'video/mp4', ext = /quicktime/.test(type) ? 'mov' : /webm/.test(type) ? 'webm' : 'mp4';
      const path = `videos/${new Date().getFullYear()}/${COL}/${id}/${vid}.${ext}`, d = f.vd;
      await DPStore.set(COL, id, {[KEY]: taskId, ...EXTRA, by: me(), name: App.user.name || '', at: Date.now(), text: '', vd: true,
        video: {id: vid, url: '', path, mime: type, dur: Math.round(d.dur * 10) / 10, w: d.w || 0, h: d.h || 0, size: f.file.size, poster: d.poster || ''}});
      DPPhotos.queueFile({id: vid, col: COL, docId: id, path, blob: f.file, type, field: 'video'}).catch(() => toast(t('chatFail'), true));
    }
    // ---- play ----
    const vcBox = id => root && root.querySelector(`[data-cm="${CSS.escape(id)}"] .cm-vc`);
    function showPlay() {
      if (!player) return; const box = vcBox(player.id); if (!box) return;
      const a = player.audio, d = a.duration && isFinite(a.duration) ? a.duration : player.dur;
      box.querySelector('.cm-bar i').style.width = (d ? Math.min(100, a.currentTime / d * 100) : 0) + '%';
      box.querySelector('.cm-dur').textContent = mmss(a.currentTime || 0);
      box.querySelector('[data-cmplay]').innerHTML = icon(a.paused ? 'play' : 'pause');
    }
    function stopPlay() { if (!player) return; const p = player; player = null; try { p.audio.pause(); } catch (e) {} paint(); }
    App.keep(() => { if (player) try { player.audio.pause(); } catch (e) {} player = null; });
    async function play(m) {
      if (player && player.id === m.id) { const a = player.audio; if (a.paused) a.play().catch(() => {}); else a.pause(); return showPlay(); }
      if (player) stopPlay();
      const v = m.voice || {};
      const src = v.url || DPPhotos.srcNow(v.id) || await DPPhotos.srcOf(v.id, {});
      if (!src) return toast(t('chatVoiceWait'), true);
      const a = new Audio(); a.preload = 'auto'; a.src = src;
      player = {id: m.id, audio: a, dur: v.dur || 0};
      ['timeupdate', 'play', 'pause'].forEach(k => a.addEventListener(k, showPlay));
      a.addEventListener('ended', () => { if (player && player.audio === a) { player = null; paint(); } });
      a.addEventListener('error', () => { if (player && player.audio === a) { player = null; paint(); toast(t('chatVoiceBad'), true); } });
      a.play().catch(() => {}); showPlay();
    }
    function seek(m, bar, e) {
      if (!player || player.id !== m.id) return play(m);
      const r = bar.getBoundingClientRect(), a = player.audio, d = a.duration && isFinite(a.duration) ? a.duration : player.dur;
      if (d) a.currentTime = Math.max(0, Math.min(d, (e.clientX - r.left) / r.width * d)); showPlay();
    }
    function wireBubble(el) {
      C.fillWaiting(el);
      el.querySelectorAll('video[data-cmvd]').forEach(v => { const go = () => { if (paintLater) setTimeout(() => { if (paintLater) paint(); }, 50); }; ['pause', 'ended', 'webkitendfullscreen'].forEach(k => v.addEventListener(k, go)); });
    }
    function wireRec(r) {
      const rx0 = r.querySelector('[data-cmrx0]'); if (rx0) rx0.onclick = () => stopRec(false);
      const rsend = r.querySelector('[data-cmrsend]'); if (rsend) rsend.onclick = () => stopRec(true);
    }
    function wireFiles(f) { f.querySelectorAll('[data-cmfx]').forEach(b => b.onclick = () => { dropFile(+b.dataset.cmfx); paint(); }); }
    function wire() {
      const box = root && root.querySelector('[data-chat]'); if (!box) return;
      node = box;
      box.querySelectorAll('.cms > [data-cm]').forEach(el => made.set(el, null));
      { const cms = box.querySelector('.cms'), fixed = listH(); if (fixed) made.set(cms, fixed); else { const l = shownList(); [...cms.children].forEach((el, i) => { if (l[i] && el.dataset.cm === l[i].id) made.set(el, bubble(l[i])); }); } }
      const hd = box.querySelector(':scope > .card-h'); if (hd) made.set(hd, headH());
      box.querySelectorAll('.cms > [data-cm]').forEach(wireBubble);
      const ta = box.querySelector('textarea');
      const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; };
      const form = box.querySelector('.cmform');
      ta.oninput = () => { draft = ta.value; grow(); form.classList.toggle('has', !!(draft.trim() || files.length)); }; grow();
      const mic = box.querySelector('[data-cmmic]'); if (mic) mic.onclick = () => startRec();
      const rr = box.querySelector('.cmrec'); if (rr) { made.set(rr, recH()); wireRec(rr); }
      const ff = box.querySelector('.cmfiles'); if (ff) { made.set(ff, filesH()); wireFiles(ff); }
      const al = box.querySelector('[data-cmall]'); if (al) made.set(al, allH());
      const nw = box.querySelector('[data-cmnew]'); if (nw) made.set(nw, newH());
      ta.onfocus = () => { typing = true; }; ta.onblur = () => { setTimeout(() => { if (!document.activeElement || !document.activeElement.closest || !document.activeElement.closest('[data-chat]')) typing = false; }, 0); };
      const all = box.querySelector('[data-cmall]'); if (all) all.onclick = () => { showAll = true; paint(); };
      box.querySelector('[data-cmin]').onchange = e => {
        const pick = [...(e.target.files || [])]; e.target.value = ''; if (!pick.length) return;
        const isVd = f => /^video\//.test(f.type) || /\.(mov|mp4|m4v|webm|3gp)$/i.test(f.name || '');
        const add = pick.filter(f => !isVd(f)), vds = pick.filter(isVd);
        const room = MAXPH - files.filter(x => !x.vd).length; if (add.length > room) toast(t('chatMaxPh', {n: MAXPH}), true);
        for (const f of add.slice(0, Math.max(0, room))) { let url = ''; try { url = URL.createObjectURL(f); } catch (er) {} files.push({file: f, url}); }
        if (add.length) paint();
        (async () => {
          for (const f of vds) {
            if (files.filter(x => x.vd).length >= MAXVD) { toast(t('chatMaxVd', {n: MAXVD}), true); break; }
            if (f.size > VD_MB * 1024 * 1024) { toast(t('chatVideoBig'), true); continue; }
            const x = {file: f, url: '', vd: {wait: true}}; files.push(x); paint();   // shown at once, "reading" until its length is known
            let d; try { x.ready = vidMeta(f); d = await x.ready; } catch (er) { d = null; }
            delete x.ready; const i = files.indexOf(x);
            if (!d || d.long) { if (i >= 0) files.splice(i, 1); toast(t(d ? 'chatVideoLong' : 'chatVideoBad'), true); }
            else x.vd = d;
            paint();
          }
        })();
      };
      // messages: a photo opens the viewer, the emoji line lists who; anything else on a message opens its menu (tap, hold or right-click)
      const cms = box.querySelector('.cms'); let hold = null, sx = 0, sy = 0, swallow = 0;
      cms.addEventListener('scroll', () => { keepPos(); if (newBelow && pos && pos.end) { newBelow = false; const nb = box.querySelector('[data-cmnew]'); if (nb) nb.remove(); } }, {passive: true});
      const nb = box.querySelector('[data-cmnew]'); if (nb) nb.onclick = () => { newBelow = false; nb.remove(); toBottom(); keepPos(); };
      const stop = () => { clearTimeout(hold); hold = null; };
      cms.addEventListener('pointerdown', e => {
        const b = e.target.closest('[data-cm]'); if (!b || e.target.closest('[data-cmrx],[data-cmplay],[data-cmseek],[data-cmtr]')) return;   // holding a photo or a video opens the menu too (a photo-only or video-only message has nothing else)
        sx = e.clientX; sy = e.clientY; stop();
        hold = setTimeout(() => { hold = null; if (Date.now() < swallow) return; swallow = Date.now() + 800; if (navigator.vibrate) try { navigator.vibrate(15); } catch (er) {} openMenu(b, find(b.dataset.cm)); }, 450);
      }, true);   // capture: a video's own buttons keep the press to themselves, and holding a video must still open the menu
      cms.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) stop(); }, true);
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => cms.addEventListener(k, stop, true));
      cms.addEventListener('contextmenu', e => { const b = e.target.closest('[data-cm]'); if (!b) return; e.preventDefault(); stop(); if (Date.now() < swallow) return; swallow = Date.now() + 800; openMenu(b, find(b.dataset.cm)); });
      cms.addEventListener('click', e => {
        const ph = e.target.closest('[data-cmph]'), rx = e.target.closest('[data-cmrx]'), b = e.target.closest('[data-cm]');
        if (!b) return;
        const m = find(b.dataset.cm); if (!m) return;
        if (Date.now() < swallow) return;   // the click that ends a hold
        const vh = e.target.closest('[data-cmvh]');
        if (vh) { const v = vh.parentNode.querySelector('video'); if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); } return; }
        if (e.target.closest('[data-cmvd],.cm-vd')) return;   // the video's own controls
        if (e.target.closest('[data-cmplay]')) return play(m);
        const sk = e.target.closest('[data-cmseek]'); if (sk) return seek(m, sk, e);
        const tb = e.target.closest('[data-cmtr]'); if (tb) return trClick(m, tb.dataset.cmtr);
        if (ph) return C.viewer(photoList(m), ph.dataset.cmph, {title: nameOf(m.by, m.name)});
        if (rx) return rxSheet(m);
        openMenu(b, m);
      });
      box.querySelector('.cmform').onsubmit = async e => {
        e.preventDefault();
        const text = ta.value.trim(); if (!text && !files.length) return ta.focus();
        if (sending) return;
        const reading = files.filter(x => x.ready).map(x => x.ready.catch(() => {}));
        if (reading.length) { sending = true; paintForm(box); await Promise.all(reading); sending = false; paintForm(box); if (!ta.value.trim() && !files.length) return; }   // a video still being read goes with the rest
        const id = DP.newId(), fs = files.filter(x => !x.vd).map(x => x.file), vds = files.filter(x => x.vd); sending = true; paintForm(box);
        try {
          if (text || fs.length) await DPStore.set(COL, id, {[KEY]: taskId, ...EXTRA, by: me(), name: App.user.name || '', at: Date.now(), text, ...(fs.length ? {ph: true} : {})});
          if (fs.length) (async () => { for (const f of fs) await DPPhotos.add(COL, id, f).catch(() => toast(t('photoFail'), true)); })();   // in order, in the background, also without signal
          for (const f of vds) await sendVideo(f);   // each video is a message of its own
        } catch (er) { sending = false; paintForm(box); return toast(t('chatFail'), true); }
        sending = false; dropFile();
        const now = root && root.querySelector('[data-chat] textarea') || ta;   // words written while it went stay
        if (now.value.trim() === text) now.value = ''; draft = now.value;
        now.style.height = 'auto'; sentNow = true; paint();
      };
    }
    return {html, mount(r) {
      root = r;
      const slot = r.querySelector('[data-chatslot]');
      if (slot && node) {
        const back = typing, p = pos; slot.replaceWith(node);
        const b = cmsBox(); if (b) { if (!p || p.end) toBottom(); else b.scrollTop = p.top; }
        paint();
        if (back) { const x = node.querySelector('textarea'); if (x && document.activeElement !== x) { x.focus({preventScroll: true}); x.setSelectionRange(x.value.length, x.value.length); } }
        return;
      }
      if (slot) slot.outerHTML = fullHtml();
      wire();
      const b = cmsBox(); if (b) { if (!pos || pos.end) toBottom(); else b.scrollTop = pos.top; }
      if (msgs) lastCount = msgs.length;
      keepPos();
      if (typing) { const x = root.querySelector('[data-chat] textarea'); if (x && document.activeElement !== x) { x.focus({preventScroll: true}); x.setSelectionRange(x.value.length, x.value.length); } }
      markSeen();
    }, focus() { const b = root && root.querySelector('[data-chat]'); if (b) b.scrollIntoView({block: 'start'}); }};
  };
})();
