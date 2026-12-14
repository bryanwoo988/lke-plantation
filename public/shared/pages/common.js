// Small building blocks used by many pages: tree lists per garden, photo grids and viewer,
// GPS links, charts, date ranges, tree-number input with confirmation.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast} = DPUI;
  const L = DPLogic;
  const C = window.PC = {};

  // ---------- trees of one garden, loaded once and kept live ----------
  const cache = {};
  C.trees = site => {
    if (!site) return Promise.resolve([]);
    if (cache[site]) return cache[site].ready;
    const c = cache[site] = {list: [], subs: new Set()};
    c.ready = new Promise(res => {
      let first = true;
      DPStore.watch('trees', l => {
        c.list = l.filter(x => !x.deleted).sort((a, b) => (a.n || 0) - (b.n || 0) || a.id.localeCompare(b.id));
        c.map = Object.fromEntries(c.list.map(x => [x.id, x]));
        if (first) { first = false; res(c.list); }
        c.subs.forEach(f => f(c.list));
      }, {where: [['site', '==', site]]});
    });
    return c.ready;
  };
  C.treeNow = (site, id) => cache[site] && cache[site].map ? cache[site].map[id] : null;
  // call cb now and whenever the garden's trees change (stops with the page)
  // returns stop(), so a page that switches garden can drop the old one
  C.liveTrees = (site, cb) => {
    let dead = false;
    const stop = () => { dead = true; if (cache[site]) cache[site].subs.delete(cb); };
    C.trees(site).then(() => { if (dead) return; const c = cache[site]; c.subs.add(cb); cb(c.list); });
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
  C.treeSub = tr => tr ? [App.siteName(tr.site), tr.block ? App.blockName(tr.block) : '', tr.variety || ''].filter(Boolean).join(' · ') : '';
  C.age = planted => { const a = DPTrees.ageYears(planted); return a == null ? '' : a < 1 ? t('ageMonths', {n: Math.max(1, Math.round(a * 12))}) : t('ageYears', {n: Math.floor(a)}); };

  // ---------- seasons per garden (from the days that had tying or harvest) ----------
  C.seasons = async site => {
    const d = await DPStore.get('siteDays', site);
    return L.seasonsFrom(Object.keys((d && d.days) || {}), App.settings.seasonGapDays);
  };
  C.markDays = (site, dates) => { const days = {}; for (const d of dates) days[d] = DPStore.inc(1); if (dates.length) DPStore.set('siteDays', site, {days}); };

  // ---------- photos ----------
  const photoList = obj => Object.entries((obj && obj.photos) || {}).map(([id, p]) => ({id, ...p})).sort((a, b) => (a.at || 0) - (b.at || 0));
  C.photoList = photoList;
  C.photoSrc = p => p.url || DPPhotos.srcNow(p.id);
  C.photos = (obj, {add = false, del = false, col = '', id = ''} = {}) => {
    const ps = photoList(obj);
    return `<div class="photos" data-photos="${esc(col)}|${esc(id)}">${ps.map(p => `<span class="phw"><img loading="lazy" data-ph="${esc(p.id)}" src="${esc(C.photoSrc(p))}" alt="">${!p.url ? `<i class="up" title="${esc(t('notUploaded'))}">${icon('upload')}</i>` : ''}${del ? `<button class="phx" data-phx="${esc(p.id)}" aria-label="${esc(t('delete'))}">${icon('x')}</button>` : ''}</span>`).join('')}
      ${add ? `<label class="add" title="${esc(t('addPhoto'))}">${icon('camera')}<input type="file" accept="image/*" capture="environment" multiple hidden></label>` : ''}</div>`;
  };
  // wire a photos block: viewing, adding, deleting
  C.wirePhotos = (root, obj, {col, id, onChange} = {}) => {
    root.querySelectorAll('img[data-ph]').forEach(im => { if (!im.getAttribute('src')) DPPhotos.srcOf(im.dataset.ph).then(u => { if (u) im.src = u; }); });
    root.querySelectorAll('[data-photos]').forEach(box => {
      box.onclick = async e => {
        const x = e.target.closest('[data-phx]');
        if (x) { e.stopPropagation(); if (await DPUI.ask(t('deletePhotoAsk'), {danger: true, ok: t('delete')})) { await DPPhotos.remove(col, id, x.dataset.phx); onChange && onChange(); } return; }
        const im = e.target.closest('[data-ph]'); if (im) C.viewer(photoList(obj), im.dataset.ph);
      };
      const inp = box.querySelector('input[type=file]');
      if (inp) inp.onchange = async () => {
        const files = [...inp.files]; inp.value = '';
        for (const f of files) { try { await DPPhotos.add(col, id, f); } catch (e) { toast(t('photoFail'), true); } }
        onChange && onChange();
      };
    });
  };
  C.viewer = (list, startId) => {
    let i = Math.max(0, list.findIndex(p => p.id === startId));
    const d = document.createElement('div'); d.className = 'viewer';
    const show = () => { const p = list[i]; d.innerHTML = `<img src="${esc(C.photoSrc(p))}" alt=""><div class="vbar"><span>${i + 1} / ${list.length}${p.at ? ' · ' + esc(fmt.dt(p.at)) : ''}${p.by ? ' · ' + esc(App.userName(p.by)) : ''}</span></div>
      ${list.length > 1 ? `<button class="vnav l" data-p>${icon('chevL')}</button><button class="vnav r" data-n>${icon('chevR')}</button>` : ''}<button class="vx" data-x>${icon('x')}</button>`; };
    show(); document.body.appendChild(d);
    const close = () => { d.remove(); removeEventListener('keydown', key); };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') { i = (i - 1 + list.length) % list.length; show(); } if (e.key === 'ArrowRight') { i = (i + 1) % list.length; show(); } };
    addEventListener('keydown', key);
    d.onclick = e => {
      if (e.target.closest('[data-p]')) { i = (i - 1 + list.length) % list.length; return show(); }
      if (e.target.closest('[data-n]')) { i = (i + 1) % list.length; return show(); }
      if (e.target.closest('[data-x]') || e.target === d) close();
    };
  };
  // photos picked before the record exists (new problem report / post)
  C.photoPicker = () => {
    const files = [];
    const html = () => `<div class="photos" data-pick>${files.map((f, i) => `<span class="phw"><img src="${f.url}" alt=""><button type="button" class="phx" data-rm="${i}">${icon('x')}</button></span>`).join('')}<label class="add">${icon('camera')}<input type="file" accept="image/*" capture="environment" multiple hidden></label></div>`;
    return {files, html, wire(box, redraw) {
      box.onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { e.preventDefault(); URL.revokeObjectURL(files[+b.dataset.rm].url); files.splice(+b.dataset.rm, 1); redraw(); } };
      const inp = box.querySelector('input'); inp.onchange = () => { for (const f of inp.files) files.push({file: f, url: URL.createObjectURL(f)}); inp.value = ''; redraw(); };
    }, async save(col, id) { for (const f of files) { try { await DPPhotos.add(col, id, f.file); } catch (e) {} } }};
  };

  // ---------- GPS ----------
  C.gpsLink = g => g && typeof g.lat === 'number' ? `<a class="gps" href="https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=19/${g.lat}/${g.lng}" target="_blank" rel="noopener">${icon('pin')}${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}${g.acc ? ` <small>±${Math.round(g.acc)}m</small>` : ''}</a>` : `<span class="muted">${esc(t('noGps'))}</span>`;
  C.pointsMap = (title, pts, polys = []) => {
    const s = sheet({title, wide: true, body: '<div class="mapbox" style="height:min(60vh,480px)"></div>'});
    setTimeout(() => {
      const box = s.q('.mapbox');
      const map = window.L.map(box).setView([pts[0] ? pts[0].lat : 3.9, pts[0] ? pts[0].lng : 102.4], 17);
      window.L.tileLayer(DPMap.LAYERS.sat.url, {maxZoom: 21, maxNativeZoom: 19, attribution: DPMap.LAYERS.sat.attr}).addTo(map);
      const g = window.L.featureGroup().addTo(map);
      polys.forEach(p => p.poly && p.poly.length > 2 && window.L.polygon(p.poly, {color: '#fff', weight: 2, dashArray: '6 5', fillOpacity: .08}).bindTooltip(esc(p.name), {permanent: true, direction: 'center', className: 'blocklbl'}).addTo(g));
      pts.forEach(p => window.L.circleMarker([p.lat, p.lng], {radius: 9, color: '#fff', weight: 3, fillColor: p.color || '#2a7cff', fillOpacity: 1}).bindTooltip(esc(p.label || ''), {permanent: !!p.label, direction: 'top', offset: [0, -8]}).addTo(g));
      if (g.getBounds().isValid()) map.fitBounds(g.getBounds().pad(0.3), {maxZoom: 19});
    }, 60);
  };

  // ---------- dates ----------
  C.monthOf = d => (d || DP.today()).slice(0, 7);
  C.monthRange = m => { const [y, mo] = m.split('-').map(Number); const end = new Date(y, mo, 0).getDate(); return [`${m}-01`, `${m}-${String(end).padStart(2, '0')}`]; };
  C.monthName = m => new Intl.DateTimeFormat({'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', ms: 'ms-MY'}[DP.lang] || 'en', {year: 'numeric', month: 'long'}).format(new Date(m + '-15T12:00:00'));
  C.monthSel = (cur, n = 18) => { const out = []; const d = new Date(); d.setDate(15); for (let i = 0; i < n; i++) { const m = DP.ymd(d).slice(0, 7); out.push(`<option value="${m}"${m === cur ? ' selected' : ''}>${esc(C.monthName(m))}</option>`); d.setMonth(d.getMonth() - 1); } return `<select data-month>${out.join('')}</select>`; };
  C.dayLabel = d => d === DP.today() ? t('today') : d === DP.addDays(DP.today(), 1) ? t('tomorrow') : d === DP.addDays(DP.today(), -1) ? t('yesterday') : fmt.day(d);

  // ---------- task bits ----------
  C.typeIcon = id => App.typeOf(id).icon || 'tasks';
  C.statusPill = s => DPUI.pill(t('st_' + s), L.statusPill(s));
  C.taskWhere = tk => [App.siteName(tk.site), tk.block ? App.blockName(tk.block) : '', tk.kind !== 'block' && L.treeCount(tk) ? t('nTrees', {n: L.treeCount(tk)}) : ''].filter(Boolean).join(' · ');
  C.people = uids => `<span class="avs">${(uids || []).slice(0, 4).map(u => DPUI.av(App.userOf(u) || {name: '?', id: u}, 'sm')).join('')}${(uids || []).length > 4 ? `<span class="av sm more">+${uids.length - 4}</span>` : ''}</span>`;
  C.taskRow = tk => {
    const flags = L.taskFlags(tk);
    return `<button class="li tap" data-task="${esc(tk.id)}"><span class="l-ic ${flags.length ? 'red' : 'brand'}">${icon(C.typeIcon(tk.type))}</span>
      <span class="l-main"><b>${esc(App.typeName(tk.type))}${flags.length ? ` <span class="pill red sm">${icon('flag')}${esc(t('flagged'))}</span>` : ''}</b><small>${esc(C.taskWhere(tk))} · ${esc((tk.assignees || []).map(App.userName).join('、') || t('unassigned'))}</small></span>
      <span class="l-end">${C.statusPill(tk.status)}${icon('chevR')}</span></button>`;
  };

  // ---------- tree-number box: type a number, see which tree it is ----------
  // returns {el html, wire(root, onTree)}; site is the default prefix
  C.treeInput = (name = 'tree', site = '', ph = '') => `<div class="treein"><div class="inwrap">${icon('tree')}<input name="${name}" autocomplete="off" autocapitalize="characters" inputmode="text" placeholder="${esc(ph || t('treeNoPh', {s: site || 'LG'}))}"></div><div class="treeok" data-treeok></div></div>`;
  C.wireTreeInput = (root, name, getSite, onTree) => {
    const inp = root.querySelector(`[name="${name}"]`), ok = inp.closest('.treein').querySelector('[data-treeok]');
    let tm = null, cur = null;
    const check = async () => {
      const v = inp.value.trim();
      if (!v) { ok.innerHTML = ''; cur = null; onTree(null); return; }
      const tr = await C.findTree(v, getSite());
      if (inp.value.trim() !== v) return;
      cur = tr;
      ok.innerHTML = tr ? `<span class="good">${icon('check')}<b>${esc(L.treeCode(tr.id))}</b> · ${esc(C.treeSub(tr) || App.siteName(tr.site))}</span>`
        : `<span class="bad">${icon('alert')}${esc(t('treeNotFound', {id: L.treeCode(L.treeKey(v, getSite()))}))}</span>`;
      onTree(tr);
    };
    inp.oninput = () => { clearTimeout(tm); tm = setTimeout(check, 250); };
    return {get: () => cur, check, clear() { inp.value = ''; ok.innerHTML = ''; cur = null; }};
  };

  // ---------- charts (plain SVG) ----------
  const PAL = ['#0a5440', '#e0b400', '#2a7cff', '#e0393e', '#8b5cf6', '#0e9aa7', '#c27c00', '#7a5230'];
  C.PAL = PAL;
  // series: [{name, color, pts: [{x: ms, y}]}], band: {min, max}
  C.lineChart = (series, {band, h = 200, unit = ''} = {}) => {
    const all = series.flatMap(s => s.pts); if (!all.length) return '';
    const W = 640, H = h, P = {l: 40, r: 12, t: 12, b: 26};
    let x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x)); if (x0 === x1) { x0 -= 864e5; x1 += 864e5; }
    let y0 = Math.min(...all.map(p => p.y), band && band.min != null ? band.min : Infinity), y1 = Math.max(...all.map(p => p.y), band && band.max != null ? band.max : -Infinity);
    const pad = (y1 - y0) * 0.15 || 1; y0 -= pad; y1 += pad;
    const X = x => P.l + (x - x0) / (x1 - x0) * (W - P.l - P.r), Y = y => P.t + (1 - (y - y0) / (y1 - y0)) * (H - P.t - P.b);
    const ticks = [0, .5, 1].map(k => y0 + (y1 - y0) * k);
    let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img">`;
    ticks.forEach(v => { svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end" class="ax">${+v.toFixed(2)}</text>`; });
    if (band && (band.min != null || band.max != null)) { const a = Y(band.max != null ? band.max : y1), b = Y(band.min != null ? band.min : y0); svg += `<rect x="${P.l}" y="${a}" width="${W - P.l - P.r}" height="${Math.max(0, b - a)}" class="band"/>`; }
    [x0, (x0 + x1) / 2, x1].forEach((v, i) => { svg += `<text x="${X(v)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][i]}" class="ax">${esc(fmt.date(v))}</text>`; });
    series.forEach((s, i) => {
      const c = s.color || PAL[i % PAL.length], pts = s.pts.slice().sort((a, b) => a.x - b.x);
      svg += `<polyline fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(p => X(p.x) + ',' + Y(p.y)).join(' ')}"/>`;
      pts.forEach(p => { const bad = band && ((band.min != null && p.y < band.min) || (band.max != null && p.y > band.max)); svg += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${bad ? 4.5 : 3.2}" fill="${bad ? '#e0393e' : c}" stroke="var(--surface)" stroke-width="1.5"><title>${esc(s.name)} · ${esc(fmt.date(p.x))} · ${p.y}${esc(unit)}</title></circle>`; });
    });
    return svg + '</svg>' + (series.length > 1 ? `<div class="legend">${series.map((s, i) => `<span><i style="background:${s.color || PAL[i % PAL.length]}"></i>${esc(s.name)}</span>`).join('')}</div>` : '');
  };
  // rows: [{label, a, b}] two bars (e.g. tied / harvested)
  C.bars = (rows, {a = '', b = '', fmtN = n => fmt.n(n), click} = {}) => {
    const max = Math.max(1, ...rows.map(r => Math.max(r.a || 0, r.b || 0)));
    return `${a ? `<div class="legend" style="margin-bottom:8px"><span><i style="background:var(--accent)"></i>${esc(a)}</span>${b ? `<span><i style="background:var(--gold)"></i>${esc(b)}</span>` : ''}</div>` : ''}
      ${rows.map(r => `<div class="hbar2 ${click ? 'tap' : ''}" ${r.key != null ? `data-k="${esc(r.key)}"` : ''}><span title="${esc(r.label)}">${esc(r.label)}</span><div class="t2"><i style="width:${(r.a || 0) / max * 100}%"></i>${b ? `<i class="b2" style="width:${(r.b || 0) / max * 100}%"></i>` : ''}</div><b class="num">${fmtN(r.a || 0)}${b ? `<small> / ${fmtN(r.b || 0)}</small>` : ''}</b></div>`).join('')}`;
  };

  // ---------- misc ----------
  C.searchBox = (ph, v = '') => `<div class="inwrap grow">${icon('search')}<input type="search" data-q placeholder="${esc(ph)}" value="${esc(v)}"></div>`;
  C.kv = rows => `<dl class="kv">${rows.filter(r => r && r[1] !== undefined && r[1] !== null && r[1] !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  C.wireSite = (el, cb) => {
    el.querySelectorAll('[data-sitechips]').forEach(box => box.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; App.setSite(b.dataset.s); cb(b.dataset.s); });
    el.querySelectorAll('select[data-site]').forEach(s => s.onchange = () => { App.setSite(s.value); cb(s.value); });
  };
  C.downloadName = base => `LKE-${base}-${DP.today()}.xlsx`;
})();
