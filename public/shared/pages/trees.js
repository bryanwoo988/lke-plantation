// Trees: map with blocks, tree list with batch edit, tree profile (seasons, history, photos),
// trees that still need a location, and the Excel import.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, pill, empty, ask} = DPUI;
  const L = DPLogic;
  const hasLoc = DPTrees.hasLoc;
  const locWhy = i => i.kind === 'missing' ? t('locMissing') : i.kind === 'far' ? t('locFar', {km: i.km}) : t('locShared', {w: i.with.join('、')});
  const STATUS_C = {normal: 'green', dead: 'grey', replant: 'amber'};

  // ---------- live "why red" context for one garden ----------
  // problems still open, reviews still open, this season's tied/harvested, blocks with a reading out of range
  PC.siteCtx = (site, cb) => {
    const ctx = {problems: {}, reviews: {}, season: {}, badBlocks: {}, seasonInfo: null, probList: [], revList: []};
    let dead = false; const subs = [];
    ctx.stop = () => { dead = true; subs.forEach(f => f()); };
    // a new object each time: the map sees that something changed and draws red trees and blocks again (it compares objects)
    const emit = () => { if (!dead) cb(Object.assign({}, ctx)); };
    const W = (c, q, f) => subs.push(App.watch(c, q, f));
    W('problems', {where: [['status', 'in', ['open', 'seen']]]}, l => {   // open ones only (resolved ones pile up over the years)
      ctx.probList = l.filter(x => x.site === site);
      ctx.problems = {}; ctx.probList.forEach(x => { if (x.tree) (ctx.problems[x.tree] = ctx.problems[x.tree] || []).push(x); }); emit();
    });
    W('reviews', {where: [['site', '==', site], ['status', '==', 'open']]}, l => {
      ctx.revList = l; ctx.reviews = {}; l.forEach(x => { (ctx.reviews[x.tree] = ctx.reviews[x.tree] || []).push(x); }); emit();
    });
    if (App.feat('soil')) W('measurements', {where: [['site', '==', site]], order: ['date', 'desc'], limit: 300}, l => { ctx.badBlocks = PC.badBlocks(l.filter(x => !x.deleted)); emit(); }); else ctx.badBlocks = {};   // 土壤 is switched on person by person
    PC.seasons(site).then(ss => {
      const s = PC.currentSeason(ss);
      ctx.seasonInfo = s;
      if (dead) return; if (!s) return emit();
      // tying and harvest per tree, one record per month of this season (kept by the server, functions/yield.js).
      // Not when the season before ended in the month this one started (a 季节间隔 under a month): a month record
      // would count those days here too, so then the rows are read as before.
      const prev = ss[ss.indexOf(s) - 1], split = prev && prev.end.slice(0, 7) === s.start.slice(0, 7);
      if (App.yieldReady && !split) {
        const months = [], end = DP.today().slice(0, 7);
        for (let m = s.start.slice(0, 7); m <= end && months.length < 24; ) { months.push(m); const [y, n] = m.split('-').map(Number); m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`; }
        const got = {};
        const sumM = () => {
          if (months.some(m => !(m in got))) return;
          const out = {};
          for (const m of months) PC.addMonth(out, got[m]);
          ctx.season = out; emit();
        };
        months.forEach(m => subs.push(DPStore.watchDoc('yieldMonths', `${site}_${m}`, d => { got[m] = d; sumM(); }, () => { got[m] = null; sumM(); })));
        return;
      }
      PC.askYield();
      // until then: this garden's tasks, and the tasks over several gardens with this one among them (only this garden's trees count)
      let one = [], many = [];
      const sum = () => {
        const m = new Map(); [...one, ...many].forEach(x => m.set(x.id, x));
        const l = [...m.values()].filter(x => x.type === 'tie' || x.type === 'harvest').map(x => L.taskSites(x).length < 2 ? x : {...x, entries: Object.fromEntries(Object.entries(x.entries || {}).filter(([, e]) => L.siteOfTree(e.tree) === site))});
        const y = L.yieldByTree(l, {[site]: [{...s, end: '9999-12-31'}]});
        ctx.season = Object.fromEntries(Object.entries(y).map(([k, v]) => [k, v[s.key] || {tied: 0, harvested: 0}])); emit();
      };
      W('tasks', {where: [['site', '==', site], ['date', '>=', DP.addDays(s.start, -L.MAX_DAYS)]]}, l => { one = l; sum(); });
      subs.push(App.watch('tasks', {where: [['sites', 'array-contains', site], ['date', '>=', DP.addDays(s.start, -L.MAX_DAYS)]]}, l => { many = l; sum(); }, () => { many = []; }));
    });
    return ctx;
  };
  // the season going on now, or the last one if it ended less than a gap ago
  PC.currentSeason = ss => { const s = ss[ss.length - 1]; if (!s) return null; const gap = s.kinds && !s.pick1 ? 180 : App.settings.seasonGapDays || 60; return (Date.parse(DP.today()) - Date.parse(s.end)) / 864e5 <= gap ? s : null; };   // tied, not picked yet: still this season while the fruit ripens
  // newest reading per block and item; out of range → block shows red
  PC.badBlocks = readings => {
    const items = Object.fromEntries((App.settings.measureItems || []).map(i => [i.id, i])), seen = {}, bad = {};
    for (const r of readings.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0))) {
      for (const [k, v] of Object.entries(r.values || {})) {
        const key = r.block + '|' + k; if (seen[key] || v === null || v === '' || v === undefined) continue; seen[key] = 1;
        const it = items[k]; if (!it) continue;
        if ((it.min != null && it.min !== '' && +v < +it.min) || (it.max != null && it.max !== '' && +v > +it.max)) (bad[r.block] = bad[r.block] || []).push({item: it, v: +v, date: r.date});
      }
    }
    return bad;
  };
  PC.reasonText = (tr, ctx) => L.redReasons(tr, ctx).map(k => k === 'reasonProblem' ? t(k) + ': ' + ctx.problems[tr.id].map(p => problemKindName(p.kind)).join('、') : k === 'reasonHarvest' ? t(k, {h: ctx.season[tr.id].harvested, t: ctx.season[tr.id].tied}) : k === 'reasonDead' ? t('ts_' + tr.status) : t(k));
  PC.treePopup = (tr, ctx) => {
    const rs = PC.reasonText(tr, ctx || {}), y = ctx && ctx.season && ctx.season[tr.id];
    return `<div class="tpop"><div class="row"><b class="grow">${esc(L.treeCode(tr.id))}</b>${rs.length ? pill(t('needsLook'), 'red') : pill(t('ts_normal'), 'green')}</div>
      <small>${esc(PC.treeSub(tr) || App.siteName(tr.site))}${tr.planted ? ' · ' + esc(PC.age(tr.planted)) : ''}</small>
      ${y ? `<div class="tp-y"><span>${icon('tie')}${fmt.n(y.tied)}</span><span>${icon('fruit')}${fmt.n(y.harvested)}</span></div>` : ''}
      ${rs.length ? `<ul class="tp-r">${rs.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      <div class="row"><a class="btn sm primary" href="#/tree?id=${esc(tr.id)}">${icon('file')}${esc(t('treeProfile'))}</a><a class="btn sm line" href="#/report?site=${esc(tr.site)}&tree=${esc(tr.id)}">${icon('bug')}${esc(t('report'))}</a></div>
      ${PC.dirUrl(tr) ? `<a class="btn sm line block tp-go" href="${PC.dirUrl(tr)}" target="_blank" rel="noopener">${icon('nav')}${esc(t('goHere'))}</a>` : ''}</div>`;
  };

  // ---------- map ----------
  // whole-block / whole-garden work for the tree history: one read per block or garden, kept 5 minutes
  const AREA = new Map();
  const areaTasks = (key, q) => {
    const c = AREA.get(key);
    if (c && Date.now() - c.at < 3e5) return c.p;
    const p = DPStore.list('tasks', {...q, noRows: true}).catch(e => { console.warn('area tasks', e); AREA.delete(key); return []; });
    AREA.set(key, {at: Date.now(), p}); return p;
  };
  App.page('map', {title: 'nav_map', icon: 'map', full: true, perm: 'map', render(el, p) {
    let site = p.site || App.site(); let ctx = {}, trees = [], m = null, loaded = false, panelOpen = innerWidth >= 1100;
    const canEdit = App.can('trees');
    el.innerHTML = `<div class="mapwrap"><div class="mapbox" data-map></div>
      <div class="mapfloat">${App.siteChips(site, {mine: true})}</div>
      <aside class="mapside ${panelOpen ? 'open' : ''}" data-side></aside>
      <button class="mapsidebtn iconbtn" data-toggle title="${esc(t('blocks'))}">${icon('layers')}</button>
      ${App.isManager() ? `<button class="mapsidebtn iconbtn mapwkbtn" data-wk title="${esc(t('mapWk'))}" aria-label="${esc(t('mapWk'))}">${icon('users')}</button><div class="mapwk" data-wkbox hidden></div>` : ''}</div>`;
    // far out: one circle per garden with its tree count (centre + count are kept on the garden itself)
    const centre = l => { const far = DPTrees.farOff(l), p = l.filter(x => hasLoc(x) && !far.has(x.id)); return p.length ? {lat: p.reduce((a, x) => a + x.lat, 0) / p.length, lng: p.reduce((a, x) => a + x.lng, 0) / p.length, n: l.length} : null; };
    const bubbles = () => App.mySites().map(id => {
      const s = App.sites.find(x => x.id === id) || {}, c = id === site && loaded ? centre(trees) : null;
      return c ? {id, name: App.siteName(id), ...c} : {id, name: App.siteName(id), lat: s.cLat, lng: s.cLng, n: s.nTrees};
    });
    const goSite = id => {
      App.setSite(id); site = id; wkFitted = false;
      $$('[data-s]', el).forEach(b => { b.classList.toggle('on', b.dataset.s === id); if (b.dataset.s === id && b.scrollIntoView) b.scrollIntoView({inline: 'center', block: 'nearest', behavior: 'smooth'}); });
      load(true);
    };
    m = DPMap.treeMap($('[data-map]', el), {popup: tr => PC.treePopup(tr, ctx), onBlock: b => blockSheet(b), remember: 'dp.mapView', sites: bubbles, curSite: () => site, onSite: goSite});
    // management keeps each garden's centre and count up to date (quietly, once per page)
    const canSum = App.isMgmt() && !DP.demo, summed = new Set();
    const same = (s, c) => s && c && s.nTrees === c.n && Math.abs((s.cLat || 0) - c.lat) < 1e-4 && Math.abs((s.cLng || 0) - c.lng) < 1e-4;
    const saveSum = (id, c) => { const s = App.sites.find(x => x.id === id); if (c && !same(s, c)) DPStore.set('sites', id, {cLat: +c.lat.toFixed(6), cLng: +c.lng.toFixed(6), nTrees: c.n}).catch(() => {}); };
    async function fillSums() {
      for (const s of App.sites.slice()) {
        if (summed.has(s.id) || typeof s.cLat === 'number' || s.id === site) continue;
        summed.add(s.id);
        const l = await PC.trees(s.id); saveSum(s.id, centre(l));
        if (s.id !== site) PC.dropTrees(s.id);
      }
    }
    if (canSum) setTimeout(() => fillSums().catch(() => {}), 2500);
    // no tree has a location yet (e.g. before the Excel import): say so in the middle of the map
    const emptyBox = document.createElement('div'); emptyBox.className = 'mapempty'; emptyBox.hidden = true;
    emptyBox.innerHTML = `<span class="me-ic">${icon('tree')}</span><p>${esc(t('mapEmpty'))}</p>${App.isMgmt() && App.can('importTrees') && App.pages.import ? `<button class="btn primary" data-imp>${icon('upload')}${esc(t('nav_import'))}</button>` : ''}`;
    $("[data-map]", el).appendChild(emptyBox);
    emptyBox.onclick = e => { if (e.target.closest('[data-imp]')) App.go('import'); };
    App.keep(() => m.destroy());
    const side = $('[data-side]', el);
    const tog = $('[data-toggle]', el);
    const setPanel = on => { panelOpen = on; side.classList.toggle('open', on); el.querySelector('.mapwrap').classList.toggle('sideopen', on); tog.classList.toggle('on', on); tog.setAttribute('aria-pressed', on); };
    setPanel(panelOpen);
    tog.onclick = e => { e.stopPropagation(); setPanel(!panelOpen); m.invalidate(); };
    // on phones the panel covers the map, so a tap on the map closes it
    m.map.on('click', () => { if (panelOpen && innerWidth < 1100) setPanel(false); });
    PC.wireSite(el, s => goSite(s));
    // the garden row: hold a garden and drag it; the order is this person's own, on all their devices
    const row = $('[data-sitechips]', el);
    const rowDrag = row && DPUI.dragRow(row, {done: l => { App.saveSiteOrder(l); toast(t('siteOrderSaved')); }});
    const putOrder = () => {
      if (!row || (rowDrag && rowDrag.busy())) return;
      App.orderSites(App.mySites()).forEach(id => { const b = [...row.children].find(c => c.dataset.s === id); if (b) row.appendChild(b); });
    };
    if (row) App.keep(DPStore.watchDoc('prefs', App.user.uid, d => { if (d && App.keepSiteOrder(d.siteOrder)) putOrder(); }, () => {}));
    let first = true, stopT = null;
    function load(fit) {
      first = fit; const known = PC.treesNow(site); trees = known || [];
      if (stopT) stopT(); if (ctx.stop) ctx.stop();
      loaded = !!known;
      stopT = PC.liveTrees(site, l => { trees = l; loaded = true; draw(); });
      ctx = PC.siteCtx(site, c => { ctx = c; draw(); });
    }
    let dtm; function draw() { clearTimeout(dtm); dtm = setTimeout(draw0, 40); }
    function draw0() {
      m.setData({trees, blocks: App.blocksOf(site), ctx});
      const located = trees.some(hasLoc);
      if (first && located) { first = false; m.fit(); if (p.tree) m.show(p.tree); }
      else if (first && loaded && !m.hadView && App.blocksOf(site).some(b => b.poly && b.poly.length > 2)) { first = false; m.fit(); }
      emptyBox.hidden = !loaded || located;
      if (canSum && loaded && located && !summed.has(site)) { summed.add(site); saveSum(site, centre(trees)); }
      drawSide();
      if (wkOn) wkDraw();   // the trees came: tree work can now be placed
    }
    App.onData(draw);
    // ---- today's work (staff only): where each person worked today in this garden ----
    // block work: the start / stop places of each session; tree work: the trees recorded today (their GPS, else the tree's place)
    const WKC = ['#2a7cff', '#e8590c', '#8b5cf6', '#0ea5a4', '#ec4899', '#65a30d', '#c2410c', '#4f46e5', '#0891b2', '#a16207'];
    let wkOn = false, wkUn = null, wkTasks = [], wkG = null, wkOpen = true, wkPeople = [], wkFitted = false, wkDay = '';
    const wkBtn = $('[data-wk]', el), wkBox = $('[data-wkbox]', el);
    function wkData() {
      const today = DP.today(), dayOf = ms => ms ? DP.ymd(new Date(ms)) : '', byId = new Map(trees.map(x => [x.id, x])), P = {};
      const add = (uid, tk, pt, at) => {
        const r = P[uid] = P[uid] || {uid, pts: [], types: new Set(), first: Infinity, last: 0, open: false, nTrees: 0, noGps: 0};
        r.types.add(App.typeName(tk.type)); if (at) { r.first = Math.min(r.first, at); r.last = Math.max(r.last, at); }
        if (pt) r.pts.push({...pt, at, ty: App.typeName(tk.type)}); else r.noGps++;
        return r;
      };
      for (const tk of wkTasks) {
        if (tk.status === 'cancelled' || !L.onSite(tk, site)) continue;
        for (const ss of L.sessionList(tk)) {
          const open = !ss.endAt;
          if (dayOf(ss.startAt) !== today && !(ss.endAt && dayOf(ss.endAt) === today)) continue;
          const r = add(ss.by, tk, ss.startGps ? {lat: ss.startGps.lat, lng: ss.startGps.lng, k: 'start'} : null, ss.startAt);
          if (ss.endAt) add(ss.by, tk, ss.endGps ? {lat: ss.endGps.lat, lng: ss.endGps.lng, k: 'end'} : null, ss.endAt);
          if (open) r.open = true;
        }
        for (const e of Object.values(tk.entries || {})) {
          if (!e || e.moved || !e.by || (e.date !== today && dayOf(e.at) !== today)) continue;
          const tr = byId.get(e.tree), g = e.gps && typeof e.gps.lat === 'number' ? e.gps : tr && hasLoc(tr) ? tr : null;
          const r = add(e.by, tk, g ? {lat: g.lat, lng: g.lng, k: 'tree', tree: e.tree} : null, e.at || 0); r.nTrees++;
        }
      }
      const now = Date.now();
      return Object.values(P).map(r => ({...r, pts: r.pts.sort((a, b) => a.at - b.at), active: r.open || now - r.last < 30 * 60000}))
        .sort((a, b) => (b.active - a.active) || b.last - a.last).map((r, i) => ({...r, col: WKC[i % WKC.length]}));
    }
    const ini = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    function wkDraw() {
      if (!wkOn) return;
      if (wkG) wkG.remove(); wkG = window.L.featureGroup().addTo(m.map);
      wkPeople = wkData();
      const many = wkPeople.length > 12;
      for (const r of wkPeople) {
        if (!r.pts.length) continue;
        const name = App.userName(r.uid), ll = r.pts.map(x => [x.lat, x.lng]);
        if (ll.length > 1) window.L.polyline(ll, {color: r.col, weight: 3, opacity: .85, dashArray: '6 6', interactive: false}).addTo(wkG);
        r.pts.slice(0, -1).forEach(x => window.L.circleMarker([x.lat, x.lng], {radius: 5, color: '#fff', weight: 2, fillColor: r.col, fillOpacity: 1})
          .bindTooltip(`<b>${esc(name)}</b> ${esc(fmt.time(x.at))} · ${esc(x.ty)}${x.tree ? ' · ' + esc(L.treeCode(x.tree)) : ''}`, {direction: 'top', className: 'smtip'}).addTo(wkG));
        const z = r.pts[r.pts.length - 1];
        const ic = window.L.divIcon({className: 'wkpin' + (r.active ? ' live' : ''), html: `<span style="--c:${r.col}">${esc(ini(name))}</span>`, iconSize: [34, 34], iconAnchor: [17, 17]});
        window.L.marker([z.lat, z.lng], {icon: ic, zIndexOffset: 1000}).bindTooltip(many ? `<b>${esc(name)}</b> ${esc(fmt.time(z.at))}` : esc(name), {permanent: !many, direction: 'right', offset: [16, 0], className: 'smtip wktip'})
          .on('click', () => wkFocus(r.uid)).addTo(wkG);
      }
      wkList();
      if (!wkFitted && wkG.getBounds().isValid()) { wkFitted = true; m.map.fitBounds(wkG.getBounds().pad(0.25), {maxZoom: 19}); }
    }
    function wkFocus(uid) {
      const r = wkPeople.find(x => x.uid === uid); if (!r || !r.pts.length) return;
      m.map.fitBounds(window.L.latLngBounds(r.pts.map(x => [x.lat, x.lng])).pad(0.5), {maxZoom: 19});
    }
    function wkList() {
      const n = wkPeople.length, act = wkPeople.filter(r => r.active).length;
      wkBox.hidden = false; wkBox.classList.toggle('shut', !wkOpen);
      const line = r => {
        const tm = r.first === Infinity ? '' : r.active && r.open ? t('mapWkSince', {t: fmt.time(r.first)}) : fmt.time(r.first) + (r.last > r.first ? ' – ' + fmt.time(r.last) : '');
        return [[...r.types].join('、'), tm, r.nTrees ? t('nTrees', {n: r.nTrees}) : '', !r.pts.length ? t('mapWkNoGps') : ''].filter(Boolean).join(' · ');
      };
      wkBox.innerHTML = `<button type="button" class="mw-h" data-wkh><b>${esc(t('mapWk'))}</b><span class="muted">${esc(n ? t('mapWkN', {n, a: act}) : '')}</span>${icon(wkOpen ? 'chevD' : 'chevU')}</button>
        ${wkOpen ? `<div class="mw-l">${n ? wkPeople.map(r => `<button type="button" class="mw-r" data-wku="${esc(r.uid)}" ${r.pts.length ? '' : 'disabled'}><i style="background:${r.col}">${esc(ini(App.userName(r.uid)))}</i><span><b>${esc(App.userName(r.uid))}${r.active ? ` <em class="mw-now">${esc(t('mapWkNow'))}</em>` : ''}</b><small>${esc(line(r))}</small></span></button>`).join('')
          : `<p class="muted sm mw-none">${esc(t('mapWkNone'))}</p>`}</div>` : ''}`;
      wkBox.querySelector('[data-wkh]').onclick = () => { wkOpen = !wkOpen; wkList(); };
      wkBox.querySelectorAll('[data-wku]').forEach(b => b.onclick = () => { wkFocus(b.dataset.wku); if (innerWidth < 700) { wkOpen = false; wkList(); } });
    }
    function wkSet(on) {
      wkOn = on; if (wkBtn) { wkBtn.classList.toggle('on', on); wkBtn.setAttribute('aria-pressed', on); }
      DP.ls.set('dp.mapwk', on ? '1' : '');
      if (wkUn) { wkUn(); wkUn = null; }
      if (!on) { if (wkG) { wkG.remove(); wkG = null; } wkBox.hidden = true; return; }
      if (panelOpen && innerWidth < 1100) setPanel(false);
      wkFitted = false; wkDay = DP.today(); wkTasks = [];
      // the tasks without their tree rows, and only today's tree rows in this garden (a long harvest task can hold thousands)
      let tl = [], rows = [];
      const mergeToday = () => { const m = {}; for (const r of rows) (m[r.task] = m[r.task] || []).push(r); wkTasks = tl.map(tk => m[tk.id] ? {...tk, entries: {...(tk.entries || {}), ...Object.fromEntries(m[tk.id].map(r => [r.eid, r]))}} : tk); wkDraw(); };
      const u1 = TaskOps.watch(DP.addDays(wkDay, -L.MAX_DAYS), wkDay, l => { tl = l; mergeToday(); }, {noRows: true});
      const u2 = DPStore.watch('taskEntries', l => { rows = l; mergeToday(); }, {where: [['site', '==', site], ['date', '==', wkDay]]}, () => {});
      wkUn = () => { u1(); u2(); };
      wkDraw();
    }
    if (wkBtn) {
      wkBtn.onclick = e => { e.stopPropagation(); wkSet(!wkOn); };
      App.keep(() => { if (wkUn) wkUn(); });
      // a new day, or a new minute for "working now": redraw now and then while it is on
      const tick = setInterval(() => { if (!wkOn) return; if (DP.today() !== wkDay) wkSet(true); else wkDraw(); }, 60000);
      App.keep(() => clearInterval(tick));
      if (DP.ls.get('dp.mapwk') === '1' || p.work) setTimeout(() => wkSet(true), 0);
    }
    function drawSide() {
      const blocks = App.blocksOf(site), count = {};
      trees.forEach(tr => { count[tr.block || ''] = (count[tr.block || ''] || 0) + 1; });
      const red = m.redIds.size, noLoc = trees.filter(x => !hasLoc(x)).length;
      side.innerHTML = `<div class="ms-h"><b>${esc(App.siteName(site))}</b><button class="iconbtn sm" data-close>${icon('x')}</button></div>
        <div class="ms-k"><div><b class="num">${fmt.n(trees.length)}</b><small>${esc(t('trees'))}</small></div><div class="${red ? 'bad' : ''}"><b class="num">${fmt.n(red)}</b><small>${esc(t('needsLook'))}</small></div><button data-noloc class="${noLoc ? 'warn' : ''}"><b class="num">${fmt.n(noLoc)}</b><small>${esc(t('noLocation'))}</small></button></div>
        ${window.DPWeather && App.pages.weather ? '<div data-wxbox></div>' : ''}
        <div class="ms-s"><span>${esc(t('blocks'))}</span>${canEdit ? `<button class="btn sm soft" data-draw>${icon('polygon')}${esc(t('newBlock'))}</button>` : ''}</div>
        <div class="list">${blocks.map(b => `<button class="li tap" data-b="${esc(b.id)}"><span class="l-ic ${ctx.badBlocks && ctx.badBlocks[b.id] ? 'red' : 'brand'}">${icon('layers')}</span><span class="l-main"><b>${esc(b.name)}</b><small>${esc(t('nTrees', {n: count[b.id] || 0}))}${b.poly && b.poly.length > 2 ? ' · ' + (L.polyArea(b.poly) / 4046.86).toFixed(1) + ' ' + esc(t('acre')) : ' · ' + esc(t('notDrawn'))}</small></span>${icon('chevR')}</button>`).join('') || `<div class="empty sm"><p>${esc(t('noBlocks'))}</p></div>`}
        ${count[''] && blocks.length ? `<div class="li"><span class="l-ic grey">${icon('tree')}</span><span class="l-main"><b>${esc(t('noBlock'))}</b><small>${esc(t('nTrees', {n: count['']}))}</small></span></div>` : ''}</div>
        ${canEdit && blocks.some(b => b.poly && b.poly.length > 2) ? `<button class="btn line block" data-auto>${icon('refresh')}${esc(t('autoAssign'))}</button>` : ''}`;
      if (window.DPWeather && App.pages.weather) DPWeather.mapBox($('[data-wxbox]', side), site);
      side.onclick = e => {
        if (e.target.closest('[data-close]')) return setPanel(false);
        if (e.target.closest('[data-noloc]')) return App.go('locations', {site});
        if (e.target.closest('[data-draw]')) return drawBlock();
        if (e.target.closest('[data-auto]')) return autoAssign();
        const b = e.target.closest('[data-b]'); if (b) { const bl = App.blocks.find(x => x.id === b.dataset.b); m.showBlock(bl); if (innerWidth < 1100) setPanel(false); blockSheet(bl); }
      };
    }
    function drawBlock(bl) {
      if (innerWidth < 1100) setPanel(false);
      m.startDraw(bl ? bl.poly || [] : [], async poly => {
        if (bl) { try { await DPStore.set('blocks', bl.id, {poly}); } catch (e) { return; } App.audit('blockEdit', bl.id); toast(t('saved')); return askAssign(); }
        const s = sheet({title: t('newBlock'), body: `<label class="field"><span>${esc(t('blockName'))}</span><input name="n" value="${esc(t('blockN', {n: App.blocksOf(site).length + 1}))}"></label>${styleField(null)}`, foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
        const sty = styleWire(s); s.q('[data-ok]').onclick = async () => { const n = s.q('[name=n]').value.trim(); if (!n) return; let id; try { id = await DPStore.add('blocks', {site, name: n, poly, ...sty()}); } catch (e) { return; } App.audit('blockAdd', id, {name: n}); s.close(); toast(t('saved')); askAssign(); };
      });
    }
    // line colour + solid/dashed for a block (8 presets; white dashed is the default)
    const styleField = b => { const col = DPMap.blockColor(b), dash = !(b && b.dash === 'solid');
      return `<div class="field"><span>${esc(t('blockLine'))}</span><div class="bsw" data-bsw>${DPMap.BLOCK_COLORS.map(c => `<button type="button" class="${c === col ? 'on' : ''}" data-c="${c}" style="--c:${c}" aria-label="${c}" aria-pressed="${c === col}"></button>`).join('')}</div>
        <div class="seg full sm" data-bdash style="margin-top:8px"><button type="button" data-d="dashed" class="${dash ? 'on' : ''}"><i class="bln dash"></i>${esc(t('lineDashed'))}</button><button type="button" data-d="solid" class="${dash ? '' : 'on'}"><i class="bln"></i>${esc(t('lineSolid'))}</button></div></div>`; };
    const styleWire = s => { const box = s.q('[data-bsw]'), seg = s.q('[data-bdash]'); if (!box) return () => ({});
      box.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; box.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); };
      seg.onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
      return () => ({color: (box.querySelector('.on') || {dataset: {c: '#ffffff'}}).dataset.c, dash: (seg.querySelector('.on') || {dataset: {d: 'dashed'}}).dataset.d}); };
    async function askAssign() { if (await ask(t('autoAssignAsk'), {ok: t('autoAssign')})) autoAssign(); }
    async function autoAssign() {
      const blocks = App.blocksOf(site).filter(b => b.poly && b.poly.length > 2), changes = {};
      for (const tr of trees) {
        if (!hasLoc(tr)) continue;
        const b = blocks.find(x => L.inPoly(tr, x.poly)); const id = b ? b.id : null;
        if ((tr.block || null) !== id) (changes[id || ''] = changes[id || ''] || []).push(tr.id);
      }
      let n = 0; for (const [b, ids] of Object.entries(changes)) { await DPStore.updateMany('trees', ids, {block: b || null}); n += ids.length; }
      App.audit('autoAssign', site, {n}); toast(t('assignedN', {n}));
    }
    function blockSheet(b) {
      const n = trees.filter(x => x.block === b.id).length, bad = ctx.badBlocks && ctx.badBlocks[b.id];
      const s = sheet({title: b.name, sub: `${App.siteName(site)} · ${t('nTrees', {n})}`, body: `
        ${bad ? `<div class="warnrow">${icon('alert')}<span>${bad.map(x => esc(`${L.measName(x.item)} ${x.v}${x.item.unit || ''} (${fmt.date(x.date)})`)).join('、')}</span></div>` : ''}
        ${PC.kv([[t('area'), b.poly && b.poly.length > 2 ? `${(L.polyArea(b.poly) / 4046.86).toFixed(2)} ${esc(t('acre'))} · ${fmt.n(Math.round(L.polyArea(b.poly)))} m²` : esc(t('notDrawn'))]])}
        ${canEdit ? `<label class="field"><span>${esc(t('blockName'))}</span><input name="n" value="${esc(b.name)}"></label>${styleField(b)}` : ''}`,
        foot: canEdit ? `<button class="btn ghost danger" data-del>${icon('trash')}</button><button class="btn line" data-redraw>${icon('polygon')}${esc(t('redraw'))}</button><button class="btn line" data-list>${icon('list')}${esc(t('trees'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`
          : `<button class="btn line" data-list>${icon('list')}${esc(t('trees'))}</button><button class="btn primary" data-x>${esc(t('ok'))}</button>`});
      const on = (q, f) => { const x = s.q(q); if (x) x.onclick = f; };
      on('[data-list]', () => { s.close(); App.go('trees', {site, block: b.id}); });
      on('[data-redraw]', () => { s.close(); drawBlock(b); });
      const sty = styleWire(s);
      on('[data-ok]', async () => { const nm = s.q('[name=n]').value.trim(), d = {}, st = sty();
        if (nm && nm !== b.name) d.name = nm;
        if (st.color && st.color !== DPMap.blockColor(b)) d.color = st.color;
        if (st.dash && st.dash !== (b.dash === 'solid' ? 'solid' : 'dashed')) d.dash = st.dash;
        if (Object.keys(d).length) { try { await DPStore.set('blocks', b.id, d); } catch (e) { return; } App.audit('blockEdit', b.id, d); toast(t('saved')); } s.close(); });
      on('[data-del]', async () => {
        if (!await ask(t('deleteBlockAsk', {b: b.name}), {danger: true, ok: t('delete')})) return;
        await DPStore.set('blocks', b.id, {deleted: true}); const ids = trees.filter(x => x.block === b.id).map(x => x.id);
        if (ids.length) await DPStore.updateMany('trees', ids, {block: null});
        App.audit('blockDelete', b.id, {name: b.name}); s.close();
      });
    }
    load(true);
  }});

  // ---------- tree list ----------
  App.page('trees', {title: 'nav_trees', icon: 'tree', perm: 'trees', render(el, p) {
    const st = {site: p.site || App.site(), q: '', f: p.f || 'all', block: p.block || '', shown: 150, sel: new Set()};
    let trees = [], ctx = {};
    el.innerHTML = DPUI.mtitle(t('nav_trees')) + `<div class="pagehead"><p>${esc(t('treesLead'))}</p><div class="row">
        ${App.isMgmt() ? PC.xbtn() : `<button class="btn line" data-export>${icon('download')}${esc(t('x_export'))}</button>`}
        ${App.isMgmt() && App.can('importTrees') ? `<button class="btn line" data-tupd>${icon('upload')}${esc(t('x_treeUpdate'))}</button><button class="btn line" data-import>${icon('upload')}${esc(t('importExcel'))}</button>` : ''}
        <button class="btn primary" data-add>${icon('plus')}${esc(t('addTree'))}</button></div></div>
      <div class="toolbar">${App.siteSel(st.site)}<select data-block></select>${PC.searchBox(t('searchTree'))}</div>
      <div class="chips" data-f>${['all', 'red', 'noloc', 'novar', 'noplant', 'dead'].map(k => `<button class="chip" data-k="${k}">${esc(t('tf_' + k))}<small data-c="${k}"></small></button>`).join('')}</div>
      <div class="card pad0" data-tbl></div>`;
    PC.wireSite(el, s => { st.site = s; st.block = ''; st.sel.clear(); load(); });
    $('[data-block]', el).onchange = e => { st.block = e.target.value; draw(); };
    $('[data-q]', el).oninput = e => { st.q = e.target.value.trim().toUpperCase(); st.shown = 150; draw(); };
    $('[data-f]', el).onclick = e => { const b = e.target.closest('[data-k]'); if (b) { st.f = b.dataset.k; st.shown = 150; draw(); } };
    $('[data-add]', el).onclick = () => addTree(st.site);
    const imp = $('[data-import]', el); if (imp) imp.onclick = () => App.go('import');
    const tupd = $('[data-tupd]', el); if (tupd) tupd.onclick = () => PX.treeUpdate({site: st.site});
    const oe = $('[data-export]', el); if (oe) oe.onclick = () => exportTrees(rows(), st.site, ctx);
    PC.wireX(el, () => PX.trees({site: st.site, blocks: st.block ? [st.block] : []}));
    let stopT = null;
    function load() { if (stopT) stopT(); if (ctx.stop) ctx.stop(); trees = []; stopT = PC.liveTrees(st.site, l => { trees = l; draw(); }); ctx = PC.siteCtx(st.site, c => { ctx = c; draw(); }); }
    const test = {all: () => true, red: x => L.redReasons(x, ctx).length > 0, noloc: x => !hasLoc(x), novar: x => !x.variety, noplant: x => !x.planted, dead: x => x.status === 'dead' || x.status === 'replant'};
    const rows = () => trees.filter(x => (!st.block || (st.block === '-' ? !x.block : x.block === st.block)) && (!st.q || L.treeCode(x.id).replace(' ', '').includes(st.q.replace(/\s/g, '')) || String(x.n) === st.q || (x.variety || '').toUpperCase().includes(st.q)) && test[st.f](x));
    let dtm; function draw() { clearTimeout(dtm); dtm = setTimeout(draw0, 40); }
    function draw0() {
      const bs = App.blocksOf(st.site);
      $('[data-block]', el).innerHTML = `<option value="">${esc(t('allBlocks'))}</option>${bs.map(b => `<option value="${esc(b.id)}"${b.id === st.block ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}<option value="-"${st.block === '-' ? ' selected' : ''}>${esc(t('noBlock'))}</option>`;
      $$('[data-k]', el).forEach(b => { b.classList.toggle('on', b.dataset.k === st.f); const n = trees.filter(test[b.dataset.k]).length; b.querySelector('small').textContent = n ? fmt.n(n) : ''; });
      const list = rows(), part = list.slice(0, st.shown);
      $('[data-tbl]', el).innerHTML = !trees.length ? empty('tree', t('noTreesYet'), t('noTreesHint'), App.isMgmt() ? `<button class="btn primary" onclick="location.hash='#/import'">${icon('upload')}${esc(t('importExcel'))}</button>` : '')
        : !list.length ? empty('search', t('nothingFound')) : `<div class="tblwrap"><table class="tbl sel"><thead><tr><th class="ck"><input type="checkbox" data-all ${list.length && list.every(x => st.sel.has(x.id)) ? 'checked' : ''}></th><th>${esc(t('treeNo'))}</th><th>${esc(t('block'))}</th><th>${esc(t('variety'))}</th><th>${esc(t('planted'))}</th><th class="r">${esc(t('girthCm'))}</th><th>${esc(t('thisSeason'))}</th><th>${esc(t('status'))}</th></tr></thead>
          <tbody>${part.map(x => { const rs = L.redReasons(x, ctx), y = ctx.season[x.id]; return `<tr data-id="${esc(x.id)}" class="${st.sel.has(x.id) ? 'on' : ''}"><td class="ck"><input type="checkbox" data-ck ${st.sel.has(x.id) ? 'checked' : ''}></td>
            <td><b>${esc(L.treeCode(x.id))}</b>${!hasLoc(x) ? ` <span class="pill amber sm" title="${esc(t('noLocation'))}">${icon('pin')}</span>` : ''}</td><td>${esc(App.blockName(x.block) || '—')}</td><td>${esc(L.varName(x.variety) || '—')}</td>
            <td>${x.planted ? esc(fmt.date(x.planted)) + `<small class="muted"> · ${esc(PC.age(x.planted))}</small>` : '—'}</td><td class="r num">${x.girth ? esc(x.girth) : '—'}</td>
            <td class="num">${y ? `${icon('tie')}${y.tied} · ${icon('fruit')}${y.harvested}` : '—'}</td>
            <td>${rs.length ? `<span class="pill red" title="${esc(PC.reasonText(x, ctx).join('\n'))}"><i class="dot"></i>${esc(t('needsLook'))}</span>` : pill(t('ts_' + (x.status || 'normal')), STATUS_C[x.status || 'normal'])}</td></tr>`; }).join('')}</tbody></table></div>
          <div class="tblfoot"><span class="muted">${esc(t('showingNofM', {n: fmt.n(part.length), m: fmt.n(list.length)}))}</span>${list.length > st.shown ? `<button class="btn sm line" data-more>${esc(t('showMore'))}</button>` : ''}</div>`;
      batchbar();
    }
    $('[data-tbl]', el).onclick = e => {
      if (e.target.closest('[data-more]')) { st.shown += 300; return draw(); }
      if (e.target.closest('[data-all]')) { const l = rows(); const all = l.every(x => st.sel.has(x.id)); l.forEach(x => all ? st.sel.delete(x.id) : st.sel.add(x.id)); return draw(); }
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      if (e.target.closest('[data-ck]') || e.target.closest('td.ck')) { st.sel.has(tr.dataset.id) ? st.sel.delete(tr.dataset.id) : st.sel.add(tr.dataset.id); return draw(); }
      App.go('tree', {id: tr.dataset.id});
    };
    function batchbar() {
      let bar = $('.batchbar');
      if (!st.sel.size) { if (bar) bar.remove(); return; }
      if (!bar) { bar = document.createElement('div'); bar.className = 'batchbar'; document.body.appendChild(bar); }
      bar.innerHTML = `<b>${esc(t('nSelected', {n: st.sel.size}))}</b><button class="btn sm ghost" data-clr>${esc(t('clear'))}</button><span class="grow"></span>
        <button class="btn sm soft" data-bk="variety">${icon('leaf')}${esc(t('variety'))}</button><button class="btn sm soft" data-bk="planted">${icon('cal')}${esc(t('planted'))}</button>
        <button class="btn sm soft" data-bk="block">${icon('layers')}${esc(t('block'))}</button><button class="btn sm soft" data-bk="status">${icon('flag')}${esc(t('status'))}</button>`;
      bar.onclick = e => { if (e.target.closest('[data-clr]')) { st.sel.clear(); return draw(); } const b = e.target.closest('[data-bk]'); if (b) batchEdit(b.dataset.bk, [...st.sel], () => { st.sel.clear(); draw(); }); };
    }
    load();
  }});
  const varietyOpts = (cur, blank = true) => `${blank ? `<option value="">—</option>` : ''}${[...new Set([...(App.settings.varieties || []), ...(cur ? [cur] : [])])].map(v => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(L.varName(v))}</option>`).join('')}`;
  const blockOpts = (site, cur) => `<option value="">${esc(t('noBlock'))}</option>${App.blocksOf(site).map(b => `<option value="${esc(b.id)}"${b.id === cur ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}`;
  const statusOpts = cur => ['normal', 'replant', 'dead'].map(k => `<option value="${k}"${k === (cur || 'normal') ? ' selected' : ''}>${esc(t('ts_' + k))}</option>`).join('');
  function batchEdit(what, ids, done) {
    const site = ids[0].split('-')[0];
    const input = {variety: `<select name="v">${varietyOpts('', false)}</select>`, planted: `<input type="date" name="v" max="${DP.today()}">`, block: `<select name="v">${blockOpts(site, '')}</select>`, status: `<select name="v">${statusOpts()}</select>`}[what];
    // the chosen trees by number, with what they have now, so the person sees these are the right ones
    const now = id => { const tr = PC.treeNow(site, id) || {}; return what === 'variety' ? L.varName(tr.variety) : what === 'block' ? App.blockName(tr.block) : what === 'status' ? t('ts_' + (tr.status || 'normal')) : (tr.planted || ''); };
    const sorted = ids.slice().sort((a, b) => a.localeCompare(b, undefined, {numeric: true})), MAXC = 60;
    const picked = `<div class="field"><span>${esc(t('trees'))}</span><div class="chips wrap" style="max-height:180px;overflow-y:auto">${sorted.slice(0, MAXC).map(id => { const v = now(id); return `<span class="chip"><b>${esc(L.treeCode(id))}</b>${v ? `<small class="muted">&nbsp;${esc(v)}</small>` : ''}</span>`; }).join('')}${sorted.length > MAXC ? `<span class="chip muted">+${fmt.n(sorted.length - MAXC)}</span>` : ''}</div></div>`;
    const s = sheet({title: t('batchSet', {f: t(what === 'status' ? 'status' : what)}), sub: t('nSelected', {n: ids.length}), body: picked + `<label class="field"><span>${esc(t(what))}</span>${input}</label>`, foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('applyN', {n: ids.length}))}</button>`});
    s.q('[data-ok]').onclick = async () => {
      const v = s.q('[name=v]').value; if (what === 'planted' && !v) return DPUI.miss(s.q('[name=v]'), t('pickDate'));
      await DPStore.updateMany('trees', ids, {[what]: v || null, ...(what === 'planted' ? {plantedPrec: null} : {})});
      App.audit('treeBatch', site, {field: what, value: v, n: ids.length}); s.close(); toast(t('updatedN', {n: ids.length})); done();
    };
  }
  function addTree(site) {
    const s = sheet({title: t('addTree'), sub: App.siteLabel(site), body: `<div class="grid2">
      <label class="field"><span>${esc(t('treeNumber'))}<em>*</em></span><div class="inwrap"><b class="pre">${esc(site)}</b><input name="n" inputmode="numeric" placeholder="123"></div></label>
      <label class="field"><span>${esc(t('variety'))}</span><select name="v">${varietyOpts('')}</select></label>
      <label class="field"><span>${esc(t('planted'))}</span><input type="date" name="p" max="${DP.today()}"></label>
      <label class="field"><span>${esc(t('block'))}</span><select name="b">${blockOpts(site, '')}</select></label></div>
      <p class="muted sm">${esc(t('addTreeLocHint'))}</p>`, foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
    s.q('[data-ok]').onclick = async () => {
      const n = s.q('[name=n]').value.trim(); const id = L.treeKey(n, site);
      if (!/^\d+[A-Z]?$/i.test(n)) return toast(t('treeNumberBad'), true);
      if (await DPStore.get('trees', id)) return toast(t('treeExists', {id: L.treeCode(id)}), true);
      await DPStore.set('trees', id, {site, n: parseInt(n, 10), variety: s.q('[name=v]').value || null, planted: s.q('[name=p]').value || null, block: s.q('[name=b]').value || null, status: 'normal', lat: null, lng: null}, false);
      App.audit('treeAdd', id); s.close(); toast(t('saved')); App.go('tree', {id});
    };
  }
  // the list on screen (managers in the workers app): Excel, CSV or KML for Google Earth / Maps
  function exportTrees(list, site, ctx) {
    PX.quick({title: t('trees'), sub: App.siteName(site), formats: ['xlsx', 'csv', 'kml'], async run(c, format) {
      if (format === 'kml') return PX.treesKml(t('trees') + '-' + site, [{site, trees: list}]);
      const rows = [[t('treeNo'), t('site'), t('block'), t('variety'), t('planted'), t('girthCm'), t('lat'), t('lng'), t('alt'), t('status'), t('tied'), t('harvested'), t('needsLook')]];
      for (const x of list) { const y = ctx.season[x.id] || {}; rows.push([L.treeCode(x.id), App.siteName(x.site), App.blockName(x.block), x.variety || '', x.planted || '', x.girth || '', x.lat ?? '', x.lng ?? '', x.alt ?? '', t('ts_' + (x.status || 'normal')), y.tied || '', y.harvested || '', PC.reasonText(x, ctx).join('; ')]); }
      if (rows.length < 2) return 0;
      await PX.save(format, t('trees') + '-' + site, [{name: App.siteName(site).slice(0, 30) || site, rows, widths: [10, 16, 12, 18, 12, 10, 12, 12, 8, 10, 8, 8, 30]}], rows);
      return rows.length - 1;
    }});
  }

  // ---------- tree profile ----------
  App.page('tree', {title: 'treeProfile', icon: 'tree', nav: 'trees', render(el, p) {
    const id = p.id, site = (id || '').split('-')[0];
    let tree, tasks = [], probs = [], manual = [], seasons = [], ctx = {};
    const canEdit = App.can('trees');
    el.innerHTML = `<div class="loading"><div class="spin"></div></div>`;
    // work on the whole block or the whole garden (fertilizing, spraying, weeding…) also belongs in this tree's history
    // read once and kept a few minutes, so going from tree to tree in the same block reads them only once
    let bTasks = [], sTasks = [], curB;
    const watchBlock = b => { if (b === curB) return; curB = b; bTasks = [];
      if (b) areaTasks('b:' + b, {where: [['block', '==', b], ['kind', '==', 'block']]}).then(l => { if (curB === b) { bTasks = l; draw(); } }); };
    areaTasks('s:' + site, {where: [['sites', 'array-contains', site], ['block', '==', null], ['kind', '==', 'block']]}).then(l => { sTasks = l; draw(); });
    App.keep(DPStore.watchDoc('trees', id, x => { tree = x; if (x) watchBlock(x.block || null); draw(); }));
    // the tasks this tree is in, without their rows, and only this tree's own rows (a harvest task can hold thousands)
    let tl = null, trows = null;
    const mergeT = () => { if (!tl || !trows) return; const m = {}; for (const r of trows) (m[r.task] = m[r.task] || []).push(r);
      tasks = tl.filter(x => x.status !== 'cancelled').map(tk => { const es = {}; for (const [k, e] of Object.entries(tk.entries || {})) if (e && !e.moved && e.tree === id) es[k] = e;
        for (const r of m[tk.id] || []) { const {id: _i, task, eid, site: _s, type, ...e} = r; es[eid] = e; } return {...tk, entries: es}; });
      draw(); };
    App.watch('tasks', {noRows: true, where: [['treeIds', 'array-contains', id]]}, l => { tl = l; mergeT(); });
    App.watch('taskEntries', {where: [['tree', '==', id]]}, l => { trows = l; mergeT(); }, () => { trows = []; mergeT(); });
    App.watch('problems', {where: [['tree', '==', id]]}, l => { probs = l; draw(); });
    App.watch('manualSeasons', {where: [['tree', '==', id]]}, l => { manual = l; draw(); });
    PC.seasons(site).then(s => { seasons = s; draw(); });
    // only this tree's open reviews (the garden-wide context would read every problem and task of the garden)
    let revs = [];
    App.watch('reviews', {where: [['tree', '==', id], ['status', '==', 'open']]}, l => { revs = l; draw(); });
    let mini = null, miniEl = null, miniLoc = '', miniKept = false;
    const openS = new Set();   // seasons opened to show their days (kept while the page redraws)
    const H = {year: '', ty: '', asc: false, n: 60};   // history filters (kept while the page redraws)
    let events = [];
    // history card: every record of this tree, filter by year and type, newest/oldest first, shown in pages
    function drawHist() {
      const box = $('[data-hist]', el); if (!box) return;
      const years = [...new Set(events.map(e => (e.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
      const tys = [...new Set(events.map(e => e.ty))];
      const tyName = k => k === '_prob' ? t('problem') : k === '_photo' ? t('photos') : App.typeName(k);
      if (H.year && !years.includes(H.year)) H.year = '';
      if (H.ty && !tys.includes(H.ty)) H.ty = '';
      let list = events.filter(e => (!H.year || (e.date || '').startsWith(H.year)) && (!H.ty || e.ty === H.ty));
      if (H.asc) list = list.slice().reverse();
      const shown = list.slice(0, H.n), yNow = DP.today().slice(0, 4);
      const dl = dd => dd && dd.slice(0, 4) !== yNow ? fmt.date(dd) : PC.dayLabel(dd);   // older years show the year
      const whoOf = ev => (ev.byAll && ev.byAll.length ? ev.byAll : [ev.by]).filter(Boolean).map(u => App.userName(u)).join('、');
      const thumb = ev => { if (!ev.photo) return ''; const ph = (tree.photos || {})[ev.photo] || {}, src = PC.photoSrc({id: ev.photo, ...ph}); return src ? `<button type="button" class="tl-ph" data-hph="${esc(ev.photo)}"><img src="${esc(src)}" alt="" loading="lazy"></button>` : ''; };
      const row = ev => `<div class="tl ${ev.red ? 'red' : ev.ok ? 'ok' : ''}${ev.area ? ' area' : ''}" ${ev.task ? `data-task="${esc(ev.task)}"` : ev.prob ? `data-prob="${esc(ev.prob)}"` : ''}><span class="tl-ic">${icon(ev.ic)}</span><div class="tl-b"><b>${esc(ev.title)}</b>${ev.text ? `<p>${esc(ev.text)}</p>` : ''}${thumb(ev)}<small>${esc(dl(ev.date))}${whoOf(ev) ? ' · ' + esc(whoOf(ev)) : ''}</small></div></div>`;
      // month headings, so a long history reads like a diary
      const monName = ym => DP.intl('DateTimeFormat', {year: 'numeric', month: 'long'}).format(new Date(ym + '-15T12:00:00'));
      const rows = list2 => { let lastM = '', out = ''; for (const ev of list2) { const ym = (ev.date || '').slice(0, 7); if (ym && ym !== lastM) { lastM = ym; out += `<div class="tl-mon">${esc(monName(ym))}</div>`; } out += row(ev); } return out; };
      box.innerHTML = `<div class="card-h"><h3>${icon('history')}${esc(t('history'))}</h3><span class="muted">${fmt.n(list.length)}</span></div>
        ${events.length ? `<div class="toolbar hist-tb">
          ${years.length > 1 ? `<select data-hy aria-label="${esc(t('year'))}"><option value="">${esc(t('allYears'))}</option>${years.map(y => `<option${y === H.year ? ' selected' : ''}>${esc(y)}</option>`).join('')}</select>` : ''}
          ${tys.length > 1 ? `<select data-ht aria-label="${esc(t('allTypes'))}"><option value="">${esc(t('allTypes'))}</option>${tys.map(k => [k, tyName(k)]).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => `<option value="${esc(k)}"${k === H.ty ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
          ${events.length > 1 ? `<div class="seg" data-hs><button data-a="0" class="${H.asc ? '' : 'on'}">${esc(t('newestFirst'))}</button><button data-a="1" class="${H.asc ? 'on' : ''}">${esc(t('oldestFirst'))}</button></div>` : ''}</div>` : ''}
        ${shown.length ? `<div class="timeline tree-tl">${rows(shown)}</div>
          ${list.length > shown.length ? `<div class="row hist-more"><span class="muted sm">${esc(t('histShown', {n: fmt.n(shown.length), m: fmt.n(list.length)}))}</span><button class="btn sm line" data-hmore>${esc(t('showMoreN', {n: fmt.n(Math.min(100, list.length - shown.length))}))}</button></div>` : ''}`
          : empty('history', t('noHistory'))}`;
      const hy = $('[data-hy]', box); if (hy) hy.onchange = () => { H.year = hy.value; H.n = 60; drawHist(); };
      const ht = $('[data-ht]', box); if (ht) ht.onchange = () => { H.ty = ht.value; H.n = 60; drawHist(); };
      $$('[data-hs] button', box).forEach(b => b.onclick = () => { H.asc = b.dataset.a === '1'; H.n = 60; drawHist(); });
      const hm = $('[data-hmore]', box); if (hm) hm.onclick = () => { H.n += 100; drawHist(); };
      $$('[data-task]', box).forEach(x => x.onclick = () => App.go(App.pages.task ? 'task' : 'work', {id: x.dataset.task}));
      $$('[data-hph]', box).forEach(x => x.onclick = e => { e.stopPropagation(); const ps = PC.photoList(tree); if (ps.length) PC.viewer(ps, x.dataset.hph, {title: L.treeCode(id)}); });
      $$('[data-prob]', box).forEach(x => x.onclick = () => window.problemDetail && problemDetail(probs.find(p => p.id === x.dataset.prob)));
    }
    let dtm; function draw() { clearTimeout(dtm); dtm = setTimeout(draw0, 40); }
    function draw0() {
      if (tree === undefined) return;
      if (!tree) { el.innerHTML = empty('tree', t('treeNotFound', {id: L.treeCode(id)}), '', `<button class="btn line" onclick="history.back()">${esc(t('back'))}</button>`); return; }
      const y = L.yieldByTree(tasks, {[site]: seasons}, manual)[id] || {}, cs = PC.currentSeason(seasons), openP = probs.filter(x => x.status !== 'resolved');
      ctx = {problems: openP.length ? {[id]: openP} : {}, reviews: revs.length ? {[id]: revs} : {}, season: cs && y[cs.key] ? {[id]: y[cs.key]} : {}, badBlocks: {}};
      const rs = PC.reasonText(tree, ctx);
      const keys = Object.keys(y).sort().reverse();
      // tying and harvest of this tree per day, per season (records from the app and imported ones)
      const daysBy = {};
      for (const tk of tasks) {
        if (!['tie', 'harvest'].includes(tk.type)) continue;
        for (const e of Object.values(tk.entries || {})) {
          if (e.tree !== id || !(e.count > 0)) continue;
          const d = e.date || tk.date, ss = L.seasonOf(seasons, d), k = ss ? ss.key : d.slice(0, 4) + '-x';
          const r = ((daysBy[k] = daysBy[k] || {})[d] = daysBy[k][d] || {tied: 0, harvested: 0, by: new Set()});
          r[tk.type === 'tie' ? 'tied' : 'harvested'] += +e.count;
          r.by.add(tk.imported || e.imp ? t('importedTag') : App.userName(e.by));
        }
      }
      const manualOf = k => manual.find(m => m.season === k);
      const dayList = k => {
        const ds = Object.entries(daysBy[k] || {}).sort((a, b) => a[0].localeCompare(b[0])), mx = Math.max(1, ...ds.map(([, r]) => Math.max(r.tied, r.harvested)));
        const m = manualOf(k);
        return `<div class="sdays">${ds.length ? `<div class="sday sday-h"><span>${esc(t('date'))}</span><span><i class="dot tie"></i>${esc(t('tied'))}</span><span><i class="dot harv"></i>${esc(t('harvested'))}</span></div>` : ''}
          ${ds.map(([d, r]) => `<div class="sday"><span class="num">${esc(fmt.date(d))}<small>${esc([...r.by].join('、'))}</small></span>
            <span class="sbar tie">${r.tied ? `<i style="width:${r.tied / mx * 100}%"></i><b class="num">${fmt.n(r.tied)}</b>` : '<em>—</em>'}</span>
            <span class="sbar harv">${r.harvested ? `<i style="width:${r.harvested / mx * 100}%"></i><b class="num">${fmt.n(r.harvested)}</b>` : '<em>—</em>'}</span></div>`).join('')}
          ${m ? `<p class="muted sm">${esc(t('manualPart', {a: fmt.n(+m.tied || 0), b: fmt.n(+m.harvested || 0)}))}</p>` : ''}
          ${!ds.length && !m ? `<p class="muted sm">${esc(t('noDaily'))}</p>` : ''}</div>`;
      };
      const sLabel = k => { const s = seasons.find(x => x.key === k); if (s) return L.seasonLabel(s) + ` <small class="muted">${esc(fmt.date(s.start))} – ${esc(fmt.date(s.end))}</small>`; if (/-x$/.test(k)) return esc(k.slice(0, 4)); const m = L.manualSeason(k); return esc(L.seasonLabel(m)) + ` <span class="pill sm">${esc(t('handFilled'))}</span>`; };
      events = [
        ...tasks.flatMap(tk => Object.values(tk.entries || {}).filter(e => e.tree === id).map(e => ({at: e.at || 0, date: e.date || tk.date, ic: PC.typeIcon(tk.type), title: App.typeName(tk.type) + (tk.imported ? ' · ' + t('importedTag') : ''), text: [e.count ? t('countN', {n: e.count}) : '', e.girth ? t('girthN', {n: e.girth}) : '', e.variety || '', e.eremark || ''].filter(Boolean).join(' · '), by: e.by, task: tk.id, st: tk.status, ty: tk.type}))),
        ...probs.map(x => ({at: x.at, date: DP.ymd(new Date(x.at)), ic: 'bug', title: t('problem') + ': ' + problemKindName(x.kind), text: x.note || '', by: x.by, prob: x.id, st: 'p_' + x.status, red: x.status !== 'resolved', ty: '_prob'})),
        ...probs.filter(x => x.status === 'resolved' && x.resolvedAt).map(x => ({at: DP.toMs(x.resolvedAt), date: DP.ymd(new Date(DP.toMs(x.resolvedAt))), ic: 'check', title: t('histSolved', {k: problemKindName(x.kind)}), text: x.resolveNote || '', by: x.resolvedBy, prob: x.id, ok: true, ty: '_prob'})),
        // whole-block / whole-garden work: when it was done, by whom, with what
        ...[...new Map([...bTasks, ...sTasks].map(x => [x.id, x])).values()].filter(tk => tk.status !== 'cancelled' && L.onSite(tk, site)).map(tk => {
          const done = tk.status === 'approved' || tk.status === 'submitted', d = tk.doneDate || (done && tk.submittedAt ? DP.ymd(new Date(DP.toMs(tk.submittedAt))) : tk.date);
          const who = [...new Set([...(tk.doneBy || []), ...L.sessionList(tk).map(x => x.by)])].filter(Boolean);
          return {at: DP.toMs(tk.submittedAt) || tk.createdAt || 0, date: d, ic: PC.typeIcon(tk.type), title: App.typeName(tk.type) + ' · ' + (tk.block ? t('histWholeBlock', {b: App.blockName(tk.block)}) : t('wholeSite')),
            text: [TaskMats.text(tk.mats || [], tk.matsEach, TaskMats.roundsOf(tk), tk), done ? '' : t('st_' + L.stShow(tk.status))].filter(Boolean).join(' · '), by: who[0] || tk.by, byAll: who, task: tk.id, st: tk.status, ty: tk.type, area: true};
        }),
        ...Object.entries(tree.photos || {}).filter(([, ph]) => ph && ph.at).map(([pid, ph]) => ({at: ph.at, date: DP.ymd(new Date(ph.at)), ic: 'image', title: t('histPhoto'), by: ph.by, photo: pid, ty: '_photo'})),
      ].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.at - a.at);
      const girths = tasks.flatMap(tk => Object.values(tk.entries || {}).filter(e => e.tree === id && e.girth).map(e => ({x: Date.parse(e.date || tk.date), y: +e.girth})));
      el.innerHTML = `<div class="hero-card ${rs.length ? 'bad' : ''}">
        <div class="h-ic">${icon('tree')}</div><div class="grow"><h1>${esc(L.treeCode(id))}</h1><p>${esc(App.siteLabel(site))}${tree.block ? ' · ' + esc(App.blockName(tree.block)) : ''}</p>
          <div class="chips">${rs.length ? rs.map(r => `<span class="pill red">${icon('alert')}${esc(r)}</span>`).join('') : pill(t('ts_' + (tree.status || 'normal')), STATUS_C[tree.status || 'normal'])}</div></div>
        <div class="row">${canEdit ? `<button class="btn line" data-edit>${icon('edit')}${esc(t('edit'))}</button>` : ''}<button class="btn soft" data-rep>${icon('bug')}${esc(t('report'))}</button></div></div>
      <div class="cols2">
        <div class="stack">
          <div class="card">${PC.kv([[t('variety'), esc(L.varName(tree.variety) || '—')], [t('planted'), tree.planted ? esc(tree.plantedPrec ? PX.plantedText(tree) : fmt.date(tree.planted)) + ' · ' + esc(PC.age(tree.planted)) : '—'], [t('girthCm'), tree.girth ? esc(tree.girth) + (tree.girthAt ? ` <small class="muted">${esc(fmt.date(tree.girthAt))}</small>` : '') : '—'],
            [t('location'), hasLoc(tree) ? PC.gpsLink(tree) + (tree.alt != null ? `<small class="muted kv-sub">${esc(t('altM', {n: Math.round(tree.alt)}))}</small>` : '') : `<span class="pill amber">${icon('pin')}${esc(t('noLocation'))}</span>`], tree.note ? [t('note'), esc(tree.note)] : null])}
            ${!hasLoc(tree) || canEdit ? `<div class="row" style="margin-top:10px"><button class="btn sm line wrap" data-gps>${icon('crosshair')}${esc(hasLoc(tree) ? t('updateLocGps') : t('fillLocGps'))}</button></div>` : ''}</div>
          ${hasLoc(tree) ? `<div class="card pad0"><div class="mapbox mini" data-mini></div></div>` : ''}
          <div class="card"><div class="card-h"><h3>${icon('image')}${esc(t('photos'))}</h3></div>${PC.photos(tree, {add: true, del: canEdit, col: 'trees', id})}</div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-h"><h3>${icon('fruit')}${esc(t('seasonRecord'))}</h3>${canEdit ? `<button class="btn sm soft" data-man>${icon('plus')}${esc(t('addPastSeason'))}</button>` : ''}</div>
            ${keys.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('season'))}</th><th class="r">${esc(t('tied'))}</th><th class="r">${esc(t('harvested'))}</th><th class="r">${esc(t('diff'))}</th></tr></thead><tbody>${keys.map(k => { const v = y[k]; const d = v.harvested - v.tied, op = openS.has(k); return `<tr class="tap srow ${op ? 'on' : ''}" data-sk="${esc(k)}" aria-expanded="${op}"><td><span class="row nowrap" style="gap:6px">${icon(op ? 'chevD' : 'chevR')}<span>${sLabel(k)}</span></span></td><td class="r num">${fmt.n(v.tied)}</td><td class="r num">${fmt.n(v.harvested)}</td><td class="r num ${d > 0 ? 'bad' : ''}">${d > 0 ? '+' : ''}${fmt.n(d)}</td></tr>${op ? `<tr class="sdrow"><td colspan="4">${dayList(k)}</td></tr>` : ''}`; }).join('')}</tbody></table></div><p class="muted sm" style="margin-top:6px">${esc(t('tapSeasonDays'))}</p>` : empty('fruit', t('noSeasonYet'), t('noSeasonHint'))}</div>
          ${girths.length > 1 ? `<div class="card"><div class="card-h"><h3>${icon('trend')}${esc(t('girthTrend'))}</h3></div>${PC.lineChart([{name: t('girthCm'), pts: girths}], {unit: 'cm', key: 'girth'})}</div>` : ''}
          <div class="card" data-hist></div>
        </div></div>`;
      PC.wirePhotos(el, tree, {col: 'trees', id});
      const on = (q, f) => { const b = $(q, el); if (b) b.onclick = f; };
      on('[data-edit]', () => editTree(tree));
      on('[data-rep]', () => App.go('report', {site, tree: id}));
      on('[data-gps]', () => fillGps(tree));
      on('[data-man]', () => manualSheet(tree, seasons));
      $$('[data-sk]', el).forEach(x => x.onclick = () => { const k = x.dataset.sk; if (openS.has(k)) openS.delete(k); else openS.add(k); draw0(); });
      drawHist();
      // keep the small map between redraws (opening a season or a new record must not rebuild it)
      const mb = App.can('map') ? $('[data-mini]', el) : null, locKey = hasLoc(tree) ? tree.lat + ',' + tree.lng : '';
      if (mb && mini && miniEl && miniLoc === locKey) { mb.replaceWith(miniEl); mini.setData({trees: [tree], blocks: App.blocksOf(site), ctx}); mini.invalidate(); }
      else if (mb) { if (mini) mini.destroy(); mini = DPMap.treeMap(mb, {showLocate: true, center: [tree.lat, tree.lng], zoom: 19, noStat: true}); miniEl = mb; miniLoc = locKey; mini.setData({trees: [tree], blocks: App.blocksOf(site), ctx}); if (!miniKept) { miniKept = true; App.keep(() => mini && mini.destroy()); } }
      else if (mini) { mini.destroy(); mini = null; miniEl = null; }
    }
  }});
  function editTree(tr) {
    const s = sheet({title: t('editTree', {id: L.treeCode(tr.id)}), body: `<div class="grid2">
      <label class="field"><span>${esc(t('variety'))}</span><select name="variety">${varietyOpts(tr.variety)}</select></label>
      <label class="field"><span>${esc(t('planted'))}</span><input type="date" name="planted" value="${esc(tr.planted || '')}" max="${DP.today()}"></label>
      <label class="field"><span>${esc(t('block'))}</span><select name="block">${blockOpts(tr.site, tr.block)}</select></label>
      <label class="field"><span>${esc(t('status'))}</span><select name="status">${statusOpts(tr.status)}</select></label>
      <label class="field"><span>${esc(t('girthCm'))}</span><input name="girth" type="number" inputmode="decimal" step="0.1" value="${esc(tr.girth || '')}"></label>
      <label class="field"><span>${esc(t('lat'))} / ${esc(t('lng'))}</span><input name="ll" placeholder="3.123456, 102.123456" value="${hasLoc(tr) ? tr.lat + ', ' + tr.lng : ''}"></label></div>
      <label class="field"><span>${esc(t('note'))}</span><textarea name="note">${esc(tr.note || '')}</textarea></label>`, foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
    s.q('[data-ok]').onclick = async () => {
      const f = n => s.q(`[name=${n}]`).value.trim();
      const patch = {variety: f('variety') || null, planted: f('planted') || null, block: f('block') || null, status: f('status'), note: f('note') || null};
      const g = f('girth'); patch.girth = g ? +g : null; if (patch.girth !== (tr.girth || null)) patch.girthAt = DP.today();
      if (patch.planted !== (tr.planted || null) && tr.plantedPrec) patch.plantedPrec = null;   // a new full date replaces a year- or month-only one
      const ll = f('ll');
      if (ll) { const m = ll.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/); if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) return toast(t('badLatLng'), true); if (+m[1] !== tr.lat || +m[2] !== tr.lng) Object.assign(patch, {lat: +m[1], lng: +m[2], locBy: App.user.uid, locAt: Date.now()}); }
      else if (hasLoc(tr)) Object.assign(patch, {lat: null, lng: null});
      const before = Object.fromEntries(Object.keys(patch).map(k => [k, tr[k] ?? null]));
      await DPStore.set('trees', tr.id, patch); App.audit('treeEdit', tr.id, {from: before, to: patch}); s.close(); toast(t('saved'));
    };
  }
  // read the phone's GPS standing at the tree and save it (asks first if it moves an existing point far)
  async function fillGps(tr, after) {
    toast(t('readingGps'));
    let g; try { g = await DP.readGps(12000); } catch (e) { return toast(t('gpsFail'), true); }
    const acc = Math.round(g.acc || 0);
    if (hasLoc(tr)) { const d = Math.round(L.metres(tr, g)); if (!await ask(t('moveTreeAsk', {d, a: acc}), {ok: t('save')})) return; }
    else if (acc > 20 && !await ask(t('lowAccAsk', {a: acc}), {ok: t('save')})) return;
    const patch = {lat: +g.lat.toFixed(7), lng: +g.lng.toFixed(7), alt: g.alt != null ? Math.round(g.alt * 10) / 10 : null, locAcc: acc, locBy: App.user.uid, locAt: Date.now()};
    const b = L.blockAt(g, App.blocksOf(tr.site)); if (b && b.inside && !tr.block) patch.block = b.block;
    await DPStore.set('trees', tr.id, patch); App.audit('treeLocation', tr.id, {acc}); toast(t('locSaved', {a: acc})); after && after();
  }
  PC.fillGps = fillGps;
  function manualSheet(tr, seasons) {
    const y = new Date().getFullYear();
    const s = sheet({title: t('addPastSeason'), sub: L.treeCode(tr.id), body: `<p class="muted">${esc(t('pastSeasonHint'))}</p><div class="grid2">
      <label class="field"><span>${esc(t('year'))}</span><select name="y">${Array.from({length: 15}, (_, i) => y - i).map(v => `<option>${v}</option>`).join('')}</select></label>
      <label class="field"><span>${esc(t('season'))}</span><select name="n"><option value="1">${esc(t('seasonN', {n: 1}))}</option><option value="2">${esc(t('seasonN', {n: 2}))}</option><option value="3">${esc(t('seasonN', {n: 3}))}</option></select></label>
      <label class="field"><span>${esc(t('tied'))}</span><input name="t" type="number" min="0" inputmode="numeric"></label>
      <label class="field"><span>${esc(t('harvested'))}</span><input name="h" type="number" min="0" inputmode="numeric"></label></div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
    s.q('[data-ok]').onclick = async () => {
      const season = s.q('[name=y]').value + '-' + s.q('[name=n]').value, tied = +s.q('[name=t]').value || 0, harvested = +s.q('[name=h]').value || 0;
      if (!tied && !harvested) return toast(t('enterAField'), true);
      await DPStore.set('manualSeasons', tr.id + '_' + season, {tree: tr.id, site: tr.site, season, tied, harvested, by: App.user.uid, at: Date.now()}, false);
      App.audit('pastSeason', tr.id, {season, tied, harvested}); s.close(); toast(t('saved'));
    };
  }

  // ---------- trees without a good location ----------
  App.page('locations', {title: 'nav_locations', icon: 'pin', perm: 'trees', render(el, p) {
    let site = p.site || App.site(), trees = [], q = '';
    el.innerHTML = DPUI.mtitle(t('nav_locations')) + `<div class="pagehead"><p>${esc(t('locationsLead'))}</p>${PC.xbtn()}</div>
      <div class="toolbar">${App.siteSel(site)}${PC.searchBox(t('searchTree'))}</div><div data-list></div>`;
    PC.wireSite(el, s => { site = s; load(); });
    PC.wireX(el, () => PX.noLoc({site}));
    $('[data-q]', el).oninput = e => { q = e.target.value.trim().toUpperCase().replace(/\s/g, ''); draw(); };
    let stopT = null;
    function load() { if (stopT) stopT(); trees = []; stopT = PC.liveTrees(site, l => { trees = l; draw(); }); }
    function draw() {
      const iss = DPTrees.locationIssues(trees);
      const list = trees.filter(x => iss.has(x.id) && (!q || L.treeCode(x.id).replace(' ', '').includes(q)));
      $('[data-list]', el).innerHTML = !iss.size ? `<div class="card">${empty('check', t('allLocated'), t('allLocatedHint', {n: fmt.n(trees.length)}))}</div>`
        : `<div class="card pad0"><div class="card-h pad"><h3>${esc(t('nNeedLoc', {n: iss.size}))}</h3></div><div class="list">${list.slice(0, 300).map(x => { const i = iss.get(x.id); return `<div class="li"><span class="l-ic ${i.kind === 'missing' ? 'amber' : i.kind === 'far' ? 'red' : 'blue'}">${icon('pin')}</span>
          <span class="l-main"><b>${esc(L.treeCode(x.id))}</b><small>${esc(locWhy(i))}${x.block ? ' · ' + esc(App.blockName(x.block)) : ''}</small></span>
          <span class="l-end"><button class="btn sm line ico" data-type="${esc(x.id)}" title="${esc(t('typeLatLng'))}">${icon('edit')}</button><button class="btn sm primary" data-gps="${esc(x.id)}">${icon('crosshair')}${esc(t('hereGps'))}</button></span></div>`; }).join('')}</div></div>`;
    }
    $('[data-list]', el).onclick = e => {
      const g = e.target.closest('[data-gps]'); if (g) return fillGps(trees.find(x => x.id === g.dataset.gps));
      const ty = e.target.closest('[data-type]'); if (ty) return editTree(trees.find(x => x.id === ty.dataset.type));
    };
    load();
  }});

  // ---------- import trees (and block outlines) from Excel, CSV or a map file ----------
  // Excel / CSV: the company layout or a plain table (the app's own export reads back in).
  // KML / KMZ / GPX / GeoJSON: points named like "AB 12" are trees; points named only "12" and drawn outlines go into
  // the garden picked on screen (outlines become blocks: same name = new outline for that block).
  App.page('import', {title: 'nav_import', icon: 'upload', perm: 'importTrees', show: u => DP.isMgmt(u), nav: 'trees', render(el) {
    let res = null, m = null, geo = null, gsite = App.site() || (App.sites[0] || {}).id || '';
    el.innerHTML = DPUI.mtitle(t('nav_import')) + `<div class="pagehead"><p>${esc(t('importLead'))}</p>${PC.xbtn(t('x_trees'))}</div>
      <label class="drop" data-drop>${icon('upload')}<b>${esc(t('dropTreeFile'))}</b><small>${esc(t('dropTreeHint'))}</small><input type="file" accept=".xlsx,.csv,text/csv,${DPGeo.ACCEPT}" hidden></label><div data-res class="impwrap"></div>`;
    PC.wireX(el, () => PX.trees({}));
    const drop = $('[data-drop]', el), inp = $('input', drop);
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); };
    inp.onchange = () => { if (inp.files[0]) read(inp.files[0]); inp.value = ''; };
    const norm = v => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    // a map file -> the same shape as the Excel reader gives, plus the outlines
    function fromGeo() {
      const bySite = new Map(), problems = []; let bare = 0;
      geo.points.forEach((p, i) => {
        const nm = String(p.name || '').trim().toUpperCase().replace(/\s+/g, ' ');
        const mm = nm.match(/^([A-Z]+)\s*-?\s*(\d+)$/); let prefix = mm && mm[1], n = mm && mm[2];
        if (!mm && /^\d+$/.test(nm)) { prefix = gsite; n = nm; bare++; }
        if (!prefix) { problems.push({k: 'xNotTree', v: {sheet: 'KML', row: i + 1, code: String(p.name || '').trim() || '—'}}); return; }
        const known = App.sites.find(x => x.id === prefix);
        let st = bySite.get(prefix); if (!st) bySite.set(prefix, st = {prefix, name: known ? known.name : prefix, trees: []});
        const d = p.data || {}, pick = re => { const k = Object.keys(d).find(k => re.test(k)); return k ? String(d[k]).trim() : ''; };
        const planted = pick(/^(planted|种植日期|種植日期|种植|種植)$/i);
        st.trees.push({code: `${prefix} ${+n}`, id: L.treeKey(`${prefix} ${n}`), num: +n, lat: p.lat, lng: p.lng, alt: p.alt, variety: pick(/^(variety|品种|品種)$/i) || null, planted: /^\d{4}-\d{2}-\d{2}$/.test(planted) ? planted : null});
      });
      for (const st of bySite.values()) { const seen = new Set(); for (const x of st.trees) { if (seen.has(x.id)) problems.push({k: 'xDup', v: {code: x.code}}); seen.add(x.id); } }
      const old = res && res.blocks || [];
      const blocks = geo.polys.map((b, i) => ({name: (old[i] && old[i].name) || b.name || t('blockN', {n: App.blocksOf(gsite).length + i + 1}), poly: b.poly, on: old[i] ? old[i].on : true}));
      return {sites: [...bySite.values()], problems, blocks, bare, geo: true};
    }
    async function read(file) {
      $('[data-res]', el).innerHTML = `<div class="card"><div class="loading"><div class="spin"></div><span>${esc(t('reading'))}</span></div></div>`;
      res = null; geo = null;
      try {
        if (DPGeo.isMapFile(file)) { geo = await DPGeo.read(file); res = fromGeo(); }
        else if (/\.csv$/i.test(file.name) || /csv/.test(file.type)) res = DPExcel.readTreeRows(await PX.parseCsv(await file.text()));
        else res = await DPExcel.readTreeWorkbook(await file.arrayBuffer());
      } catch (e) { $('[data-res]', el).innerHTML = `<div class="card">${empty('alert', t('excelFail'), /KMZ/.test(e.message) ? t('kmzOld') : String(e.message || e))}</div>`; return; }
      if (!res.sites.length && !(res.blocks || []).length) {
        $('[data-res]', el).innerHTML = `<div class="card">${empty('alert', t('impNothing'), t('dropTreeHint'))}${res.problems.length ? `<ul class="issues">${res.problems.slice(0, 20).map(x => `<li>${esc(t(x.k, x.v))}</li>`).join('')}</ul>` : ''}</div>`; return;
      }
      await prep(); draw();
      const n = $('.impnote', el); if (n && n.scrollIntoView) n.scrollIntoView({block: 'start', behavior: 'smooth'});
    }
    async function prep() {
      const existing = {}; for (const st of res.sites) { const l = await PC.trees(st.prefix); existing[st.prefix] = Object.fromEntries(l.map(x => [x.id, x])); }
      res.sites.forEach(st => { if (st.on == null) st.on = true; st.newN = st.trees.filter(x => !existing[st.prefix][x.id]).length; st.ex = existing[st.prefix]; st.siteNow = App.sites.find(x => x.id === st.prefix); });
    }
    const oldBlock = b => App.blocksOf(gsite).find(x => norm(x.name) === norm(b.name));
    function draw() {
      const all = res.sites.flatMap(st => st.on ? st.trees : []), located = all.filter(x => x.lat != null), blocks = (res.blocks || []), bOn = gsite ? blocks.filter(b => b.on) : [];
      const label = all.length ? t('importN', {n: fmt.n(all.length)}) : t('impBlocksN', {n: bOn.length});
      const pickSite = res.geo && (res.bare || blocks.length);
      $('[data-res]', el).innerHTML = `<div class="notice warn impnote">${icon('alert')}<div><b>${esc(t('impNotYet'))}</b><small>${esc(t('impNotYetHint'))}</small></div><button class="btn primary" data-go>${icon('check')}${esc(label)}</button></div>
        ${pickSite ? `<div class="card"><label class="field"><span>${esc(t('impGeoSite'))}</span><select data-gsite>${App.sites.length ? App.orderSites(App.sites.map(s => s.id)).map(id => App.sites.find(s => s.id === id)).map(x => `<option value="${esc(x.id)}"${x.id === gsite ? ' selected' : ''}>${esc(x.name)} (${esc(x.id)})</option>`).join('') : `<option value="">—</option>`}</select></label><small class="muted">${esc(App.sites.length ? t('impGeoSiteHint') : t('impNeedSite'))}</small></div>` : ''}
        <div class="kpis"><div class="kpi"><small>${esc(t('sites'))}</small><b class="num">${res.sites.length}</b></div><div class="kpi"><small>${esc(t('trees'))}</small><b class="num">${fmt.n(all.length)}</b></div><div class="kpi"><small>${esc(t('withLocation'))}</small><b class="num">${fmt.n(located.length)}</b></div>${blocks.length ? `<div class="kpi"><small>${esc(t('blocks'))}</small><b class="num">${bOn.length}</b></div>` : ''}<div class="kpi ${res.problems.length ? 'warn' : ''}"><small>${esc(t('issues'))}</small><b class="num">${res.problems.length}</b></div></div>
        <div class="cols2"><div class="stack">${res.sites.length ? `<div class="card pad0"><div class="tblwrap"><table class="tbl"><thead><tr><th class="ck"></th><th>${esc(t('siteName'))}</th><th class="r">${esc(t('trees'))}</th><th class="r">${esc(t('newOnes'))}</th><th class="r">${esc(t('noLocation'))}</th></tr></thead><tbody>
          ${res.sites.map((st, i) => `<tr><td class="ck"><input type="checkbox" data-on="${i}" ${st.on ? 'checked' : ''}></td><td class="sitecell"><div><b>${esc(st.prefix)}</b><input class="cellin" data-name="${i}" value="${esc(st.siteNow ? st.siteNow.name : st.name)}"></div></td><td class="r num">${fmt.n(st.trees.length)}</td><td class="r num">${fmt.n(st.newN)}</td><td class="r num ${st.trees.some(x => x.lat == null) ? 'warn' : ''}">${fmt.n(st.trees.filter(x => x.lat == null).length)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
          ${blocks.length ? `<div class="card pad0"><div class="card-h pad"><h3>${icon('polygon')}${esc(t('impBlocks'))}</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th class="ck"></th><th>${esc(t('blockName'))}</th><th class="r">${esc(t('area'))}</th><th>${esc(t('x_result'))}</th></tr></thead><tbody>
          ${blocks.map((b, i) => `<tr><td class="ck"><input type="checkbox" data-bon="${i}" ${b.on && gsite ? 'checked' : ''} ${gsite ? '' : 'disabled'}></td><td><input class="cellin" data-bname="${i}" value="${esc(b.name)}"></td><td class="r num">${(L.polyArea(b.poly) / 4046.86).toFixed(2)} ${esc(t('acre'))}</td><td>${oldBlock(b) ? DPUI.pill(t('impBlockUpd'), 'blue') : DPUI.pill(t('newOnes'), 'green')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}</div>
          <div class="card pad0"><div class="mapbox" style="height:360px" data-pm></div></div></div>
        ${res.problems.length ? `<div class="card"><div class="card-h"><h3>${icon('alert')}${esc(t('issues'))}</h3></div><ul class="issues">${res.problems.slice(0, 60).map(x => `<li>${esc(t(x.k, x.v))}</li>`).join('')}</ul></div>` : ''}
        <div class="card">${all.length ? `<label class="switch"><input type="checkbox" data-keep checked><span></span>${esc(t('keepFilledFields'))}</label><p class="muted sm">${esc(t('keepFilledHint'))}</p>` : ''}
          <div class="row end"><button class="btn primary lg" data-go>${icon('check')}${esc(label)}</button></div><div data-prog></div></div>`;
      $$('[data-on]', el).forEach(c => c.onchange = () => { res.sites[+c.dataset.on].on = c.checked; draw(); });
      $$('[data-bon]', el).forEach(c => c.onchange = () => { blocks[+c.dataset.bon].on = c.checked; draw(); });
      $$('[data-bname]', el).forEach(c => c.onchange = () => { blocks[+c.dataset.bname].name = c.value.trim() || blocks[+c.dataset.bname].name; draw(); });
      const gs = $('[data-gsite]', el); if (gs) gs.onchange = async () => { gsite = gs.value; res = fromGeo(); await prep(); draw(); };
      if (m) m.destroy(); m = DPMap.treeMap($('[data-pm]', el), {showLocate: false}); App.keep(() => m && m.destroy());
      m.setData({trees: located.map(x => ({...x, site: x.id.split('-')[0]})), blocks: bOn.map((b, i) => ({id: 'imp' + i, name: b.name, poly: b.poly}))}); m.fit();
      $$('[data-go]', el).forEach(b => { b.onclick = go; b.disabled = !all.length && !bOn.length; });
    }
    async function go() {
      const kp = $('[data-keep]', el), keep = kp ? kp.checked : true, sites = res.sites.filter(st => st.on), blocks = gsite ? (res.blocks || []).filter(b => b.on) : [];
      if (!sites.length && !blocks.length) return;
      // a big import must reach the server now, so it needs internet; never say "done" before the server has it
      if (!navigator.onLine) return DPUI.toast(t('impNeedNet'), true);
      const total = sites.reduce((a, st) => a + st.trees.length, 0);
      const q = [total ? t('importAsk', {n: fmt.n(total), s: sites.length}) : '', blocks.length ? t('impBlocksAsk', {n: blocks.length, s: App.siteName(gsite)}) : ''].filter(Boolean).join('\n');
      if (!await ask(q, {ok: t('import')})) return;
      const btns = $$('[data-go]', el); btns.forEach(b => b.disabled = true);
      window.DP_BUSY = true;   // no app update / reload in the middle of saving
      const prog = $('[data-prog]', el); let done = 0; const all = total + blocks.length;
      const show = () => { prog.innerHTML = `<div class="progress"><i style="width:${done / all * 100}%"></i></div><small class="muted">${esc(t('impSaving'))} ${fmt.n(done)} / ${fmt.n(all)}</small>`; };
      const note = $('.impnote', el); if (note) note.hidden = true;
      if (prog.scrollIntoView) prog.scrollIntoView({block: 'center', behavior: 'smooth'});
      show();
      const nb = [];
      try {
        if (sites.length) await DPStore.setMany('sites', sites.map(st => ({id: st.prefix, data: {name: $(`[data-name="${res.sites.indexOf(st)}"]`, el).value.trim() || st.name, order: st.siteNow ? st.siteNow.order : App.sites.length + res.sites.indexOf(st)}})));
        for (const st of sites) {
          const items = st.trees.map(x => {
            const old = st.ex[x.id], d = {site: st.prefix, n: x.num, impAt: Date.now()};
            const put = (k, v) => { if (v == null || v === '') return; if (keep && old && old[k] != null && old[k] !== '') return; d[k] = v; };
            if (x.lat != null && !(keep && old && hasLoc(old))) { d.lat = x.lat; d.lng = x.lng; d.alt = x.alt; d.locBy = 'import'; }
            put('variety', x.variety); put('planted', x.planted); if (d.planted) d.plantedPrec = null;
            if (!old) { d.status = 'normal'; if (x.lat == null) { d.lat = null; d.lng = null; } }
            return {id: x.id, data: d};
          });
          for (let i = 0; i < items.length; i += 400) { await DPStore.setMany('trees', items.slice(i, i + 400)); done += Math.min(400, items.length - i); show(); }
        }
        for (const b of blocks) {
          const old = oldBlock(b);
          if (old) { await DPStore.set('blocks', old.id, {poly: b.poly}); nb.push({id: old.id, poly: b.poly}); }
          else { const id = await DPStore.add('blocks', {site: gsite, name: b.name, poly: b.poly, color: '#ffffff', dash: 'dashed'}); nb.push({id, poly: b.poly}); }
          done++; show();
        }
      } catch (e) {
        console.error('import', e);
        prog.innerHTML = `<div class="notice bad">${icon('alert')}<div><b>${esc(t('impFailed', {n: fmt.n(done), m: fmt.n(all)}))}</b><small>${esc(String(e.code || e.message || e).slice(0, 80))}</small></div></div>`;
        btns.forEach(b => { b.disabled = false; });
        window.DP_BUSY = false;
        return;
      }
      window.DP_BUSY = false;
      sites.forEach(st => PC.dropTrees(st.prefix));
      App.audit('import', [...sites.map(st => st.prefix), ...(blocks.length ? [gsite] : [])].join(','), {n: total, blocks: blocks.length});
      toast(total ? t('importDone', {n: fmt.n(total)}) : t('impBlocksDone', {n: blocks.length}));
      // new outlines: offer to put the garden's trees into the block they stand in
      if (nb.length && await ask(t('autoAssignAsk'), {ok: t('autoAssign')})) {
        try {
          const outl = [...App.blocksOf(gsite).filter(b => b.poly && b.poly.length > 2 && !nb.some(x => x.id === b.id)), ...nb], changes = {};
          for (const tr of await PC.trees(gsite)) {
            if (tr.deleted || !hasLoc(tr)) continue;
            const b = outl.find(x => L.inPoly(tr, x.poly)); const id = b ? b.id : null;
            if ((tr.block || null) !== id) (changes[id || ''] = changes[id || ''] || []).push(tr.id);
          }
          let n = 0; for (const [b, ids] of Object.entries(changes)) { await DPStore.updateMany('trees', ids, {block: b || null}); n += ids.length; }
          App.audit('autoAssign', gsite, {n}); toast(t('assignedN', {n}));
        } catch (e) { console.warn(e); toast(t('netErr'), true); }
      }
      const to = sites[0] ? sites[0].prefix : gsite;
      App.setSite(to); App.go('map', {site: to});
    }
  }});
})();
