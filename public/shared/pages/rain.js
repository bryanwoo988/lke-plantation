// 填雨量 (Bryan 12-31): read the garden's rain gauge and fill in the figure. Not a task: anyone the Super Admin has switched on
// (Settings > 填雨量, App.feat('rainLog')) can do it any time, in both apps, also without a signal. The garden is found by GPS or picked;
// a photo or a short video may go with it; after saving, the person is told to pour the water out and put the gauge back.
// Changing a reading and deleting one are switched on person by person too (App.feat 'rainEdit', 'rainDel', same tab in Settings). The one who
// filled it in may change it for 10 minutes, unless the Super Admin switched that off (access/rainEdit.own). firestore.rules says the same.
// rains/{id} = {site, d: day it was read, sd: site_day, at, mm: rain since the last reading, raw / carry: what the gauge showed and how much
//   of it was still there from last time (only when it was not poured out), gps, how: 'gps' | 'pick', emptied, photos, video, by, byName, edits, deleted, deletedBy, deletedAt,
//   srv: when the server got it (the 10 minutes run from there)}
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, ask, menu} = DPUI;
  const VD_SEC = 10, VD_MB = 100, BACK = 14;   // 10 seconds (Bryan 01-01, was 15); videos already saved or waiting to go up stay as they are   // BACK: how many days of readings the form and the home card look at
  const on = () => !!(App.feat && App.feat('rainLog'));
  const mmText = v => `${fmt.n(v, 1)} ${t('rn_mm')}`;
  const live = l => l.filter(x => !x.deleted).sort((a, b) => (a.at || 0) - (b.at || 0));
  const q = () => ({where: [['d', '>=', DP.addDays(DP.today(), -BACK)]]});
  const lastOf = (list, site) => live(list).filter(x => x.site === site).pop() || null;
  const todayOf = (list, site) => live(list).filter(x => x.site === site && x.d === DP.today());
  const whenOf = x => `${PC.dayLabel(x.d)} ${fmt.time(x.at)}`;
  const nameOf = x => DP.uname(x.byName) || App.userName(x.by);
  const OWN_MIN = 10, hasEdit = () => !!(App.feat && App.feat('rainEdit')), hasDel = () => !!(App.feat && App.feat('rainDel')), any = () => on() || hasEdit() || hasDel();
  // how long the person may still change their own reading (ms), 0 = not
  const ownLeft = x => { if (!on() || x.by !== App.user.uid || (App.access.rainEdit || {}).own === false) return 0; const l = (x.createdAt || 0) + OWN_MIN * 6e4 - Date.now(); return l > 0 && l <= OWN_MIN * 6e4 + 6e4 ? l : 0; };
  const canEdit = x => !x.deleted && (hasEdit() || ownLeft(x) > 0), canDel = x => !x.deleted && hasDel();
  // the people to ask when someone can't change a reading themselves
  const askWho = () => { const l = App.users.filter(u => u.active !== false && !u.deleted && u.id !== App.user.uid && App.feat('rainEdit', u)).map(u => DP.uname(u.name)); return l.slice(0, 3).join(/^zh/.test(DP.lang) ? '、' : ', ') || t('role_superadmin'); };
  async function remove(x, after) {
    if (!canDel(x) || !(await ask(t('rn_deleteAsk', {v: mmText(x.mm), t: whenOf(x)}), {ok: t('delete'), danger: true}))) return;
    await DPStore.set('rains', x.id, {deleted: true, deletedBy: App.user.uid, deletedAt: Date.now()}); App.audit('rainDelete', App.siteName(x.site), {mm: x.mm, date: x.d}); toast(t('saved')); after && after();
  }

  // ---------- which garden am I in ----------
  // inside a drawn block, else the nearest tree of the gardens close by (their trees are kept on the phone, so this works offline)
  async function find(g) {
    const M = DPTrees.metres, ids = App.mySites(), far = {};
    for (const id of ids) {
      const s = App.sites.find(x => x.id === id) || {}, bl = App.blocksOf(id).filter(b => b.poly && b.poly.length > 2);
      if (bl.some(b => DPLogic.inPoly(g, b.poly))) return {site: id, dist: 0, far: {[id]: 0}};
      const d = bl.flatMap(b => b.poly.map(p => M(g, {lat: p[0], lng: p[1]})));
      if (typeof s.cLat === 'number') d.push(M(g, {lat: s.cLat, lng: s.cLng}));
      if (d.length) far[id] = Math.min(...d);
    }
    const near = ids.filter(id => !(id in far)).concat(Object.keys(far).sort((a, b) => far[a] - far[b])).slice(0, 4);
    await Promise.race([Promise.all(near.map(async id => { const l = (await PC.trees(id)).filter(DPTrees.hasLoc); if (l.length) far[id] = Math.min(...l.map(x => M(g, x))); })), new Promise(r => setTimeout(r, 5000))]).catch(() => {});
    const best = Object.keys(far).sort((a, b) => far[a] - far[b])[0];
    return best && far[best] <= 250 + Math.min(100, g.acc || 0) ? {site: best, dist: far[best], far} : {site: '', far};
  }
  const distText = m => m < 1000 ? t('rn_away', {n: Math.max(10, Math.round(m / 10) * 10)}) : t('rn_awayKm', {n: fmt.n(m / 1000, 1)});

  // ---------- pictures ----------
  function gauge(v) {   // the gauge the person looks at, with the water at the figure typed in
    const top = v > 60 ? Math.ceil(v / 120) * 120 : v > 30 ? 60 : 30, step = top / 6, y0 = 158, y1 = 46, y = n => y0 - n / top * (y0 - y1), w = Math.max(0, Math.min(top, v || 0));
    const ticks = Array.from({length: 7}, (_, i) => `<path class="gk" d="M58 ${y(i * step)}h${i % 2 ? 7 : 11}"/>${i % 2 ? '' : `<text x="73" y="${y(i * step) + 4}">${Math.round(i * step)}</text>`}`).join('');
    return `<svg class="r-g" viewBox="0 0 100 178" aria-hidden="true"><path class="ga" d="M12 14h56l-10 20H22z"/><path class="gb" d="M22 34v122a8 8 0 0 0 8 8h20a8 8 0 0 0 8-8V34z"/>
      ${w > 0 ? `<path class="gw" d="M23.5 ${y(w)}h33V156a6.5 6.5 0 0 1-6.5 6.5H30a6.5 6.5 0 0 1-6.5-6.5z"/><path class="gl" d="M23.5 ${y(w)}h33"/>` : ''}${ticks}${v == null ? '' : `<path class="gm" d="M2 ${y(w)}l12-6v12z"/>`}</svg>`;
  }
  const pour = `<svg class="p" viewBox="0 0 126 126" aria-hidden="true"><rect width="126" height="126" rx="20" fill="#e6efff"/><path d="M0 104h126v2a20 20 0 0 1-20 20H20a20 20 0 0 1-20-20z" fill="#a9cfa0"/><g transform="rotate(118 66 50)"><path d="M46 14h40l-7 13H53z" fill="#dfe8e4" stroke="#53635d" stroke-width="2.6" stroke-linejoin="round"/><path d="M53 27v52a6 6 0 0 0 6 6h14a6 6 0 0 0 6-6V27z" fill="#fff" stroke="#53635d" stroke-width="2.6"/><path d="M54.5 30L60 72h-5.5z" fill="#7db4ff"/></g><path d="M98 77c6 8 7 16 7 28" stroke="#4d94ff" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M92 106q13-6 27 0" stroke="#4d94ff" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M38 24a34 34 0 0 1 34-10" stroke="#e0393e" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M69 6l9 8-10 7z" fill="#e0393e"/></svg>`;
  const put = `<svg class="p" viewBox="0 0 126 126" aria-hidden="true"><rect width="126" height="126" rx="20" fill="#e2f5ea"/><path d="M0 104h126v2a20 20 0 0 1-20 20H20a20 20 0 0 1-20-20z" fill="#a9cfa0"/><rect x="72" y="34" width="11" height="76" rx="3" fill="#8a5a34"/><rect x="50" y="62" width="26" height="6" rx="2" fill="#53635d"/><rect x="50" y="84" width="26" height="6" rx="2" fill="#53635d"/><path d="M34 30h38l-7 12H41z" fill="#dfe8e4" stroke="#53635d" stroke-width="2.6" stroke-linejoin="round"/><path d="M41 42v50a6 6 0 0 0 6 6h12a6 6 0 0 0 6-6V42z" fill="#fff" stroke="#53635d" stroke-width="2.6"/><path d="M53 4v16" stroke="#1f9d63" stroke-width="5" stroke-linecap="round"/><path d="M44 16l9 10 9-10z" fill="#1f9d63"/><circle cx="102" cy="34" r="13" fill="#1f9d63"/><path d="M96 34.5l4.5 4.5 8-9" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  // ---------- photos and one video, picked before the record exists ----------
  function mediaPick(redraw, {col = 'rains', sec = 0} = {}) {
    const MAXS = sec || VD_SEC;   // this picker's longest video (10 s for rain and soil)
    const ph = []; let vd = null;
    const phone = () => matchMedia('(pointer:coarse)').matches;
    const isVd = f => /^video\//.test(f.type) || /\.(mov|mp4|m4v|webm|3gp)$/i.test(f.name || '');
    async function take(list) {
      for (const f of list) {
        if (!isVd(f)) { if (ph.length >= 5) { toast(t('chatMaxPh', {n: 5}), true); continue; } ph.push({file: f, url: URL.createObjectURL(f)}); redraw(); continue; }
        if (f.size > VD_MB * 1048576) { toast(t('chatVideoBig'), true); continue; }
        vd = {file: f, wait: true}; const my = vd; redraw();
        my.ready = PC.vidMeta(f, MAXS).catch(() => null); const m = await my.ready; if (vd !== my) continue;
        if (!m || m.long) { vd = null; toast(t(m ? 'rn_videoLong' : 'chatVideoBad', m ? {n: MAXS} : undefined), true); } else vd = {file: f, m};
        redraw();
      }
    }
    const btn = (k, ic, txt, attr) => `<label class="r-mb">${icon(ic)}<span>${esc(t(txt))}</span><input type="file" ${attr} hidden data-m="${k}"></label>`;
    return {
      get any() { return ph.length > 0 || !!vd; }, get waiting() { return vd && vd.wait ? vd.ready : null; },
      html: () => `<div class="r-med"><div class="h"><span>${esc(t('rn_media'))}</span><small>${esc(t('rn_mediaHint', {n: MAXS}))}</small></div>
        ${ph.length || vd ? `<div class="r-ths">${ph.map((p, i) => `<span class="th"><img src="${p.url}" alt=""><button type="button" data-rmp="${i}" aria-label="${esc(t('delete'))}">${icon('x')}</button></span>`).join('')}${vd ? `<span class="th vd">${vd.m && vd.m.poster ? `<img src="${vd.m.poster}" alt="">` : ''}<i>${vd.wait ? '<span class="spin sm"></span>' : icon('video')}</i><button type="button" data-rmv aria-label="${esc(t('delete'))}">${icon('x')}</button></span>` : ''}</div>` : ''}
        <div class="b">${phone() ? btn('cam', 'camera', 'rn_photo', 'accept="image/*" capture="environment"') + btn('vid', 'video', 'rn_video', 'accept="video/*" capture="environment"') : ''}${btn('lib', 'image', phone() ? 'rn_fromPhone' : 'rn_fromComputer', 'accept="image/*,video/*" multiple')}</div></div>`,
      wire(root) {
        $$('[data-m]', root).forEach(i => i.onchange = () => { const l = [...i.files]; i.value = ''; take(l); });
        $$('[data-rmp]', root).forEach(b => b.onclick = () => { URL.revokeObjectURL(ph[+b.dataset.rmp].url); ph.splice(+b.dataset.rmp, 1); redraw(); });
        const v = $('[data-rmv]', root); if (v) v.onclick = () => { vd = null; redraw(); };
      },
      // write(files) saves the reading itself, with its photos and video in it from the start; the files follow
      async save(id, write) {
        let video = null, file = null;
        if (vd && vd.m) {
          const type = vd.file.type || 'video/mp4', ext = /quicktime/.test(type) ? 'mov' : /webm/.test(type) ? 'webm' : 'mp4', vid = DP.newId(), path = `videos/${new Date().getFullYear()}/${col}/${id}/${vid}.${ext}`, m = vd.m;
          video = {id: vid, url: '', path, mime: type, dur: Math.round(m.dur * 10) / 10, w: m.w || 0, h: m.h || 0, size: vd.file.size, poster: m.poster || ''};
          file = {id: vid, col, docId: id, path, blob: vd.file, type, field: 'video'};
        }
        const photos = await DPPhotos.addWith(col, id, ph.map(p => p.file), photos => write({...(Object.keys(photos).length ? {photos} : {}), ...(video ? {video} : {})}), () => toast(t('photoFail'), true));
        if (file) DPPhotos.queueFile(file).catch(() => toast(t('chatFail'), true));
        ph.forEach(p => URL.revokeObjectURL(p.url));
        return Object.keys(photos).length + (video ? 1 : 0);
      },
    };
  }
  const videoHtml = x => {
    const v = x.video; if (!v) return '';
    const src = v.url || DPPhotos.srcNow(v.id), ar = v.w && v.h ? `aspect-ratio:${v.w}/${v.h}` : 'aspect-ratio:16/9';
    return `<div class="r-vd" style="${ar}">${src ? `<video src="${esc(src)}"${v.poster ? ` poster="${esc(v.poster)}"` : ''} controls playsinline preload="metadata"></video>` : `${v.poster ? `<img src="${esc(v.poster)}" alt="">` : ''}<span>${icon('clock')}${esc(t('chatVideoWait'))}</span>`}</div>`;
  };

  // ---------- the form. box: where it is drawn; o = {site, d (a day before today), rec (change an old reading), form: true = management's (types the figure, may pick day and time), onClose, onHome} ----------
  function mount(box, o = {}) {
    const rec = o.rec || null, sites = App.orderSites(App.mySites());
    const st = {step: 'fill', site: rec ? rec.site : o.site || (sites.length === 1 ? sites[0] : ''), how: rec ? rec.how || 'pick' : 'pick', gps: null, looking: false, far: {}, val: rec ? String(rec.raw ?? rec.mm) : '', d: rec ? rec.d : o.d || DP.today(), tm: o.d && o.d !== DP.today() ? '08:00' : hm(rec ? rec.at : Date.now()), own: !!(rec || o.site), id: rec ? rec.id : '', saved: null, tmTouched: !!o.d};
    let list = [], ready = false, dead = false, saving = false;
    const pick = mediaPick(() => paintMedia());
    const un = DPStore.watch('rains', l => { list = l; ready = true; if (st.step === 'fill') paintInfo(); if (st.step === 'pick') draw(); }, q()); App.keep(() => { dead = true; un(); });
    const val = () => { const v = parseFloat(String(st.val).replace(',', '.')); return isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null; };
    async function locate() {
      if (rec) return;
      st.looking = true; if (st.step === 'fill') paintSite();
      const r = await TaskOps.gpsTry(12000); if (dead) return;
      if (r.g) { st.gps = r.g; const f = await find(r.g); if (dead) return; st.far = f.far || {}; if (f.site && !st.own) { st.site = f.site; st.how = 'gps'; } else if (f.site && f.site === st.site) st.how = 'gps'; }
      st.looking = false;
      if (!st.site && st.step === 'fill') { st.step = 'pick'; st.noGps = true; return draw(); }
      if (st.step === 'fill') { paintSite(); paintInfo(); } else if (st.step === 'pick') draw();
    }
    // --- pieces of the first screen ---
    const siteHtml = () => { const s = st.site;
      return `<div class="r-site ${s ? '' : 'no'}"><span class="ic">${st.looking && !s ? '<span class="spin sm"></span>' : icon('pin')}</span><span><b>${s ? esc(App.siteName(s)) : esc(t(st.looking ? 'rn_looking' : 'rn_pickSite'))}</b><small>${esc(s ? (rec ? whenOf(rec) : st.how === 'gps' ? t('rn_gpsSays') : st.looking ? t('rn_lookingToo') : t('rn_youPicked')) : t('rn_orPick'))}</small></span>${sites.length > 1 && !rec ? `<button type="button" class="btn sm line" data-other>${esc(t(s ? 'rn_otherSite' : 'rn_pick'))}</button>` : ''}</div>`; };
    const infoHtml = () => {
      if (!st.site || rec || !ready) return '';
      const td = todayOf(list, st.site), last = lastOf(list, st.site); let h = '';
      if (td.length) { const x = td[td.length - 1]; h += `<div class="r-warn">${icon('info')}<span>${esc(t('rn_already', {v: mmText(x.mm), who: nameOf(x), t: fmt.time(x.at)}))}<br><small>${esc(t('rn_alreadyMore'))}</small></span>${canEdit(x) ? `<button type="button" class="btn sm line" data-fix="${esc(x.id)}">${esc(t('rn_fixThat'))}</button>` : ''}</div>`; }
      return h + (last ? `<p class="r-last">${esc(t('rn_last', {t: whenOf(last), v: mmText(last.raw ?? last.mm)}))} · ${esc(t(last.emptied ? 'rn_wasEmptied' : 'rn_notEmptied'))}</p>` : '');
    };
    const paintSite = () => { const b = $('[data-siteb]', box); if (b) { b.innerHTML = siteHtml(); const x = $('[data-other]', b); if (x) x.onclick = () => { st.step = 'pick'; draw(); }; } };
    const paintInfo = () => { const b = $('[data-info]', box); if (!b) return; b.innerHTML = infoHtml(); const x = $('[data-fix]', b); if (x) x.onclick = () => { const r = list.find(y => y.id === x.dataset.fix); if (r) edit(r); }; };
    const paintMedia = () => { const b = $('[data-med]', box); if (b) { b.innerHTML = pick.html(); pick.wire(b); } };
    const paintNum = () => { const b = $('[data-num]', box); if (b) b.textContent = st.val; const g = $('[data-gauge]', box); if (g) g.innerHTML = gauge(val()); const s = $('[data-save]', box); if (s) s.classList.toggle('dim', val() == null); };
    function fill() {
      const typed = o.form;
      return `<div data-siteb></div><div data-info></div>
        <div class="r-num"><div class="g" data-gauge></div><div class="v"><span class="lab">${esc(t('rn_howMuch'))}</span>
          ${typed ? `<label class="r-in"><input data-in inputmode="decimal" autocomplete="off" maxlength="6" value="${esc(st.val)}" aria-label="${esc(t('rn_mmLong'))}" placeholder="0"><span>${esc(t('rn_mm'))}</span></label>` : `<div class="r-in"><b data-num></b><i></i><span>${esc(t('rn_mm'))}</span></div>`}
          ${typed ? `<button type="button" class="btn soft sm r-zero2" data-k="zero">${icon('sun')}${esc(t('rn_zero'))}</button>` : ''}</div></div>
        ${typed ? `<div class="grid2 r-when"><label class="field"><span>${esc(t('rn_whichDay'))}</span><input type="date" data-d value="${st.d}" max="${DP.today()}"></label><label class="field"><span>${esc(t('rn_whichTime'))}</span><input type="time" data-t value="${st.tm}"></label></div>`
          : `<div class="r-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '.', 0].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('')}<button type="button" data-k="del" aria-label="${esc(t('delete'))}">${icon('backspace')}</button><button type="button" class="r-zero" data-k="zero">${icon('sun')}${esc(t('rn_zero'))}</button></div>`}
        ${rec ? '' : '<div data-med></div>'}
        <button type="button" class="btn primary block xl" data-save>${icon('check')}${esc(t('save'))}</button>
`;
    }
    const pickHtml = () => `${st.noGps ? `<div class="r-warn">${icon('crosshair')}<span>${esc(t('rn_noGps'))}</span></div>` : ''}<div class="card pad0 list r-list">${sites.slice().sort((a, b) => (st.far[a] ?? 1e9) - (st.far[b] ?? 1e9)).map(id => { const td = todayOf(list, id), mm = td.reduce((a, x) => a + x.mm, 0);
      return `<button type="button" class="li tap" data-pick="${esc(id)}"><span class="l-ic ${td.length ? 'green' : 'blue'}">${icon(td.length ? 'check' : 'raingauge')}</span><span class="l-main"><b>${esc(App.siteName(id))}</b>${st.far[id] != null ? `<small>${esc(distText(st.far[id]))}</small>` : ''}</span>${!ready ? '' : td.length ? `<span class="pill green">${esc(t('rn_todayMm', {v: mmText(mm)}))}</span>` : `<span class="pill amber">${esc(t('rn_notYet'))}</span>`}</button>`; }).join('')}</div>`;
    const remindHtml = () => { const x = st.saved; return `<div class="r-ok"><div class="c">${icon('check')}</div><h1>${esc(t('rn_saved', {v: mmText(x.mm)}))}</h1><p>${esc(App.siteName(x.site))} · ${esc(whenOf(x))}</p>${navigator.onLine ? '' : `<p class="sm">${icon('cloudOff')}${esc(t('rn_offline'))}</p>`}</div>
      <div class="r-do">${esc(t('rn_doNow'))}</div>
      <div class="r-step">${pour}<div><span class="n">1</span><b>${esc(t('rn_pour'))}</b><small>${esc(t('rn_pourWhy'))}</small></div></div>
      <div class="r-step">${put}<div><span class="n">2</span><b>${esc(t('rn_back'))}</b><small>${esc(t('rn_backWhy'))}</small></div></div>
      <button type="button" class="btn primary block xl" data-poured>${icon('check')}${esc(t('rn_poured'))}</button><button type="button" class="btn ghost block" data-later>${esc(t('rn_later'))}</button>`; };
    const doneHtml = () => { const x = st.saved, n = st.nMedia; return `<div class="r-ok big"><div class="c">${icon('check')}</div><h1>${esc(t('rn_thanks'))}</h1></div><div class="card pad0 list r-sum">
      ${[['pin', t('site'), App.siteName(x.site)], ['drop', t('rn_rain'), mmText(x.mm)], ['clock', t('rn_when'), whenOf(x)], ['user', t('rn_who'), nameOf(x)], n ? ['camera', t('rn_media'), String(n)] : null, ['raingauge', t('rn_gauge'), t(x.emptied ? 'rn_wasEmptied' : 'rn_notEmptied')]].filter(Boolean).map(([i, a, b]) => `<div class="li"><span class="l-ic brand">${icon(i)}</span><span class="l-main"><small>${esc(a)}</small><b>${esc(b)}</b></span></div>`).join('')}</div>
      <div data-wrongb>${wrongHtml()}</div>
      ${sites.length > 1 ? `<button type="button" class="btn soft block lg" data-more>${icon('raingauge')}${esc(t('rn_another'))}</button>` : ''}
      <button type="button" class="btn primary block lg" data-close>${icon(o.onHome ? 'home' : 'check')}${esc(t(o.onHome ? 'rn_home' : 'close'))}</button>`; };

    // the person may change it for a few minutes; after that they are told who can
    const wrongHtml = () => { const x = {...st.saved, id: st.id}, l = ownLeft(x); return canEdit(x) ? `<button type="button" class="btn line block lg" data-wrong>${icon('edit')}${esc(t('rn_wrong'))}</button>${hasEdit() ? '' : `<p class="r-left">${icon('clock')}${esc(t('rn_left', {n: Math.ceil(l / 6e4)}))}</p>`}` : `<div class="r-who">${icon('lock')}<span>${esc(t('rn_askWho', {who: askWho()}))}</span></div>`; };
    const paintWrong = () => { const b = $('[data-wrongb]', box); if (!b) return; b.innerHTML = wrongHtml(); const w = $('[data-wrong]', b); if (w) w.onclick = () => edit({...st.saved, id: st.id}, () => DPStore.get('rains', st.id).then(r => { if (r && !dead) { st.saved = r; draw(); } }).catch(() => {})); };
    const tick = setInterval(() => { if (dead || !box.isConnected) return clearInterval(tick); if (st.step === 'done') paintWrong(); }, 15e3); App.keep(() => clearInterval(tick));
    function draw() {
      if (dead) return;
      box.innerHTML = `<div class="r-form s-${st.step}">${{fill, pick: pickHtml, remind: remindHtml, done: doneHtml}[st.step]()}</div>`;
      if (o.onStep) o.onStep(st.step);
      const on1 = (s, f) => { const b = $(s, box); if (b) b.onclick = f; };
      if (st.step === 'fill') {
        paintSite(); paintInfo(); paintMedia(); paintNum();
        const f = $('.r-form', box); f.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) key(b.dataset.k); });
        const inp = $('[data-in]', box); if (inp) inp.oninput = () => { st.val = inp.value.replace(/[^\d.,]/g, ''); if (st.val !== inp.value) inp.value = st.val; paintNum(); };
        const d = $('[data-d]', box), tm = $('[data-t]', box); if (d) d.onchange = () => { st.d = d.value || DP.today(); st.tmTouched = true; }; if (tm) tm.onchange = () => { st.tm = tm.value || st.tm; st.tmTouched = true; };
        on1('[data-save]', save);
      }
      if (st.step === 'pick') $$('[data-pick]', box).forEach(b => b.onclick = () => { st.site = b.dataset.pick; st.how = 'pick'; st.own = true; st.step = 'fill'; draw(); });
      on1('[data-poured]', () => { emptied(st.id); st.saved.emptied = true; st.step = 'done'; draw(); top(); });
      on1('[data-later]', () => { st.step = 'done'; draw(); top(); });
      if (st.step === 'done') paintWrong();
      on1('[data-more]', () => o.onMore ? o.onMore() : 0);
      on1('[data-close]', () => (o.onHome || o.onClose || (() => 0))());
    }
    const top = () => { const b = box.closest('.sh-b'); if (b) b.scrollTop = 0; else scrollTo(0, 0); };
    function key(k) {
      let v = String(st.val);
      if (k === 'zero') v = '0'; else if (k === 'del') v = v.slice(0, -1);
      else if (k === '.') { if (!v.includes('.')) v = (v || '0') + '.'; }
      else { v = v === '0' ? k : v + k; const [a, b = ''] = v.split('.'); if (a.length > 3 || b.length > 1) return; }
      st.val = v; const i = $('[data-in]', box); if (i) i.value = v; paintNum();
    }
    async function save() {
      if (saving) return;
      if (!st.site) { st.step = 'pick'; return draw(); }
      const raw = val(); if (raw == null) return DPUI.miss($('.r-num', box), t('rn_needNumber'));
      if (raw > 500) return DPUI.miss($('.r-num', box), t('rn_tooMuch'));
      if (raw > 150 && !(await ask(t('rn_muchAsk', {v: mmText(raw)}), {ok: t('rn_yesRight')}))) return;
      const now = new Date(), at = o.form && st.tmTouched ? new Date(`${st.d}T${st.tm || '08:00'}:00`).getTime() : rec ? rec.at : Date.now(), d = DP.ymd(new Date(at));
      if (rec && !canEdit(rec)) return toast(t('rn_tooLate', {who: askWho()}), true);   // the 10 minutes ran out while the form was open
      if (at > now.getTime() + 6e4) return DPUI.miss($('.r-when', box) || box, t('rn_notFuture'));
      saving = true; const btn = $('[data-save]', box); btn.disabled = true;
      try {
        if (rec) {
          const mm = rec.carry ? Math.max(0, Math.round((raw - rec.carry) * 10) / 10) : raw;
          if (mm === rec.mm && at === rec.at) { o.onClose && o.onClose(); return; }
          await DPStore.set('rains', rec.id, {mm, ...(rec.carry ? {raw} : {}), at, d, sd: rec.site + '_' + d, edits: DPStore.union({at: Date.now(), by: App.user.uid, byName: App.user.name, mm: rec.mm, was: rec.at})});
          App.audit('rainEdit', App.siteName(rec.site), {from: rec.mm, to: mm, date: d}); toast(t('saved')); o.onClose && o.onClose({...rec, mm, at, d}); return;
        }
        // the gauge was not poured out last time (or nobody said so): is that water still in it?
        const last = live(list).filter(x => x.site === st.site && x.at < at).pop(); let carry = 0;
        if (last && !last.emptied && (last.raw ?? last.mm) > 0) {
          const a = await new Promise(res => { let v = ''; const s = sheet({title: t('rn_askPoured'), body: `<p class="big-text">${esc(t('rn_askPouredText', {t: whenOf(last), v: mmText(last.raw ?? last.mm)}))}</p>`, foot: `<button class="btn line" data-a="no">${esc(t('rn_noStill'))}</button><button class="btn primary" data-a="yes">${esc(t('rn_yesPoured'))}</button>`, onClose: () => res(v)}); $$('[data-a]', s.el).forEach(b => b.onclick = () => { v = b.dataset.a; s.close(); }); });
          if (!a) { saving = false; btn.disabled = false; return; }
          if (a === 'yes') emptied(last.id); else carry = last.raw ?? last.mm;
        }
        const w = pick.waiting; if (w) await w;
        const mm = carry ? Math.max(0, Math.round((raw - carry) * 10) / 10) : raw;
        const x = {site: st.site, d, sd: st.site + '_' + d, at, mm, ...(carry ? {raw, carry} : {}), gps: st.gps, how: st.how, emptied: mm === 0 && raw === 0, by: App.user.uid, byName: App.user.name, createdAt: Date.now(), createdBy: App.user.uid}, id = DP.newId();
        st.nMedia = await pick.save(id, files => DPStore.set('rains', id, {...x, srv: DPStore.serverNow(), ...files}));
        st.id = id; st.saved = x; App.setSite(st.site);
        st.step = raw === 0 ? 'done' : 'remind'; draw(); top();   // an empty gauge needs no pouring
      } finally { saving = false; if (btn) btn.disabled = false; }
    }
    if (o.pour) { st.saved = {...o.pour}; st.id = o.pour.id; st.step = 'remind'; }
    draw(); if (!rec && !o.pour) locate();
    return {st};
  }
  const hm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const emptied = id => DPStore.set('rains', id, {emptied: true, emptiedAt: Date.now(), emptiedBy: App.user.uid}).catch(() => {});

  // ---------- opened as a sheet (management, and changing a reading) ----------
  function open(o = {}) {
    if (o.rec ? !canEdit(o.rec) : !on()) return o.rec ? toast(t('rn_tooLate', {who: askWho()}), true) : undefined;
    const s = sheet({title: t(o.rec ? 'rn_editTitle' : 'nav_rain'), body: '<div data-rf></div>', onClose: () => o.after && o.after()}); s.el.classList.add('r-sheet');
    const go = extra => mount(s.q('[data-rf]'), {form: true, ...o, ...extra, onClose: () => s.close(), onMore: () => go({site: ''})});
    go({}); return s;
  }
  const edit = (rec, after) => open({rec, after});

  // ---------- the page (workers app) ----------
  App.page('rain', {title: 'nav_rain', icon: 'raingauge', nav: 'home', show: () => any(), render(el, p) {
    el.innerHTML = `<div class="mtitle r-t"><button class="btn sm ico line" data-bk aria-label="${esc(t('back'))}">${icon('chevL')}</button><h1>${esc(t(on() ? 'nav_rain' : 'rn_records'))}</h1></div><div class="narrow"><div data-rf></div><div data-rl></div></div>`;
    const home = () => App.go(App.cfg.home(App.user)), box = $('[data-rf]', el);
    const rl = $('[data-rl]', el);   // the newest readings, for the people who may change or delete one
    if (hasEdit() || hasDel()) App.watch('rains', q(), l => paintList(rl, l));
    let m = null; const go = o => { if (!on()) return; m = mount(box, {onHome: home, onClose: home, onMore: () => go({}), onStep: s => { rl.hidden = s !== 'fill'; }, ...o}); };
    $('[data-bk]', el).onclick = () => { if (m && m.st.step === 'pick' && m.st.site) { m.st.step = 'fill'; return go({site: m.st.site}); } home(); };
    if (p.pour) DPStore.get('rains', p.pour).then(x => { if (el.isConnected) go(x && !x.emptied ? {pour: x} : {}); }).catch(() => go({})); else go({site: p.site && App.mySites().includes(p.site) ? p.site : ''});
    const was = [on(), hasEdit(), hasDel()].join(); App.onData(() => { if (!any()) home(); else if ([on(), hasEdit(), hasDel()].join() !== was) App.go('rain', {}, true); });   // switched on or off while it is open
  }});

  function paintList(b, list) {
    const mine = new Set(App.mySites()), l = list.filter(x => mine.has(x.site) && (!x.deleted || hasDel())).sort((a, c) => (c.at || 0) - (a.at || 0)).slice(0, 60);
    b.innerHTML = `<h3 class="sub-h">${esc(t('rn_recent'))}</h3>` + (l.length ? `<div class="card pad0 list r-list">${l.map(x => `<button type="button" class="li tap${x.deleted ? ' r-del' : ''}" data-x="${esc(x.id)}"><span class="l-ic ${x.deleted ? '' : 'brand'}">${icon(x.deleted ? 'trash' : 'raingauge')}</span><span class="l-main"><b>${esc(App.siteName(x.site))}</b><small>${esc(nameOf(x))} · ${esc(whenOf(x))}</small></span><b class="num r-v">${esc(mmText(x.mm))}</b></button>`).join('')}</div>` : `<p class="muted">${esc(t('rn_noRecent'))}</p>`);
    $$('[data-x]', b).forEach(e => e.onclick = () => { const x = l.find(y => y.id === e.dataset.x); const s = sheet({title: App.siteName(x.site), sub: PC.dayLabel(x.d), body: x.deleted ? goneHtml(x) : dayHtml(x)}); if (!x.deleted) wireDay(s.el, [x], () => s.close()); });
  }

  // ---------- the card on the home page ----------
  // nothing at all for someone who is not switched on. cb is called when it has to be drawn again
  function homeCard(cb) {
    let list = null, un = null;
    const start = () => { if (any() && !un) un = App.watch('rains', q(), l => { list = l; cb(); }); };
    App.onData(start);
    return () => {
      if (!any()) return '';
      const ids = App.mySites(), l = list || [], wet = !on() ? null : ids.map(id => lastOf(l, id)).filter(x => x && !x.emptied && x.by === App.user.uid && x.d === DP.today()).pop();
      const got = ids.filter(id => todayOf(l, id).length), one = ids.length === 1;
      const sub = !list ? '' : wet ? t('rn_homePour', {s: App.siteName(wet.site)}) : one ? (got.length ? t('rn_homeOne', {s: App.siteName(ids[0]), v: mmText(todayOf(l, ids[0]).reduce((a, x) => a + x.mm, 0))}) : t('rn_homeOneNot', {s: App.siteName(ids[0])})) : t('rn_homeMany', {a: got.length, b: ids.length});
      return `<button class="r-home ${wet ? 'wet' : ''}" data-rain="${wet ? esc(wet.id) : ''}"><span class="ic">${icon(one && got.length && !wet ? 'check' : 'raingauge')}</span><span><b>${esc(t(on() ? 'nav_rain' : 'rn_records'))}</b><small>${esc(sub)}</small></span>${icon('chevR')}</button>`;
    };
  }
  const wireHome = root => $$('[data-rain]', root).forEach(b => b.onclick = () => App.go('rain', {pour: b.dataset.rain}));

  // ---------- one garden's day: every reading, with who, when, photos, and changing it ----------
  function dayHtml(x) {
    return `<div class="card r-rec" data-rec="${esc(x.id)}"><div class="row"><b class="r-mm num">${esc(mmText(x.mm))}</b><span class="grow"></span>${canEdit(x) || canDel(x) ? `<span class="r-btns">${canEdit(x) ? `<button class="btn sm line" data-re>${icon('edit')}${esc(t('rn_change'))}</button>` : ''}${canDel(x) ? `<button class="btn sm line del" data-rd>${icon('trash')}${esc(t('delete'))}</button>` : ''}</span>` : ''}</div>
      <p>${esc(nameOf(x))} · ${esc(whenOf(x))}</p>
      <p class="muted sm">${esc(t(x.how === 'gps' ? 'rn_byGps' : 'rn_byHand'))} · ${esc(t(x.emptied ? 'rn_wasEmptied' : 'rn_notEmptied'))}${x.carry ? ' · ' + esc(t('rn_carry', {a: mmText(x.raw), b: mmText(x.carry)})) : ''}</p>
      ${PC.photos(x, {add: canEdit(x), del: canEdit(x), col: 'rains', id: x.id})}${videoHtml(x)}
      ${(x.edits || []).length ? `<div class="r-ed">${x.edits.slice().sort((a, b) => b.at - a.at).map(e => `<small>${icon('history')}${esc(t('rn_editLine', {who: DP.uname(e.byName) || App.userName(e.by), t: fmt.dt(e.at), v: mmText(e.mm)}))}</small>`).join('')}</div>` : ''}${canEdit(x) || canDel(x) ? '' : `<div class="r-who">${icon('lock')}<span>${esc(t('rn_askBoth', {who: askWho()}))}</span></div>`}</div>`;
  }
  // a deleted reading: only the people who may delete see that it was there, and who took it away
  const goneHtml = x => `<div class="card r-rec gone"><b class="r-mm num">${esc(mmText(x.mm))}</b><p>${esc(nameOf(x))} · ${esc(whenOf(x))}</p><div class="r-ed"><small>${icon('trash')}${esc(t('rn_gone', {who: App.userName(x.deletedBy), t: fmt.dt(x.deletedAt)}))}</small></div></div>`;
  const wireDay = (root, list, after) => list.forEach(x => { const c = root.querySelector(`[data-rec="${CSS.escape(x.id)}"]`); if (!c) return; PC.wirePhotos(c, x, {col: 'rains', id: x.id}); const b = $('[data-re]', c); if (b) b.onclick = () => edit(x, after); const d = $('[data-rd]', c); if (d) d.onclick = () => remove(x, after); });

  // a notice opened by a manager (this app has no 天气 page): one garden's readings of that day. It stays up to date, so photos
  // that are still on their way show by themselves. sd = garden_day
  function daySheet(sd) {
    const i = String(sd).lastIndexOf('_'), site = sd.slice(0, i), d = sd.slice(i + 1); if (i < 1 || !/^\d{4}-\d\d-\d\d$/.test(d) || !App.mySites().includes(site)) return;
    let l = null, gone = [], was = '', un = null;
    const s = sheet({title: fmt.day(d), sub: App.siteName(site), body: `<div class="w-sub"><h4>${esc(t('rn_gauge'))}</h4></div><div data-rd><div class="loading"><div class="spin"></div></div></div>`, onClose: () => un && un()});
    s.el.classList.add('r-day'); s.el.tabIndex = -1; s.el.focus();   // no ring on the close button when it opens by itself
    const draw = () => { const b = s.q('[data-rd]'); if (!b || !l) return; const h = (l.length ? l.map(dayHtml).join('') : `<p class="sub">${esc(t('rn_dayNone'))}</p>`) + gone.map(goneHtml).join(''); if (h === was) return; was = h; b.innerHTML = h; wireDay(b, l, () => s.close()); };
    un = DPStore.watch('rains', x => { l = live(x); gone = hasDel() ? x.filter(y => y.deleted) : []; draw(); }, {where: [['sd', '==', sd]]}, () => { l = l || []; draw(); });
    return s;
  }

  window.DPRainLog = {mediaPick, videoHtml, on, daySheet, open, edit, homeCard, wireHome, dayHtml, goneHtml, wireDay, mmText, live, canEdit, canDel, hasDel, nameOf, find, _: {gauge}};
})();
