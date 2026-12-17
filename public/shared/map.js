// Tree map (same free layers as Map Notes): little tree icons, green = fine, red = needs a look,
// blocks drawn as outlines, "only red" filter with count, block drawing by tapping points.
(function () {
  const {esc, t, $} = DP;
  const {icon} = DPUI;
  const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  // The map zooms smoothly (in-between zoom levels), so every tile is drawn scaled and its edges are soft.
  // Safari (iPhone) leaves a thin light line where two soft edges meet. Drawing each tile 1px bigger makes
  // neighbours overlap and closes the line; the picture is stretched by 1/256, which can't be seen.
  if (window.L && L.GridLayer && !L.GridLayer.prototype._dpOverlap) {
    const init = L.GridLayer.prototype._initTile;
    L.GridLayer.include({_dpOverlap: true, _initTile(tile) { init.call(this, tile); const s = this.getTileSize(); tile.style.width = s.x + 1 + 'px'; tile.style.height = s.y + 1 + 'px'; }});
  }
  const ESRI = n => `https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}?blankTile=false`;
  const LAYERS = {
    sat: {name: 'layerSat', url: ESRI('World_Imagery'), attr: 'Tiles © Esri — Maxar, Earthstar Geographics', max: 19},
    std: {name: 'layerStd', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attr: OSM_ATTR, max: 19},
    street: {name: 'layerStreet', url: ESRI('World_Street_Map'), attr: 'Tiles © Esri', max: 19},
    topo: {name: 'layerTopo', url: ESRI('World_Topo_Map'), attr: 'Tiles © Esri', max: 19},
  };
  const treeSvg = (fill, ring) => `<svg viewBox="0 0 30 34" width="30" height="34" aria-hidden="true">
    <ellipse cx="15" cy="32.2" rx="6.5" ry="1.7" fill="#000" opacity=".28"/>
    ${ring ? `<circle cx="15" cy="14" r="13.5" fill="none" stroke="${ring}" stroke-width="3"/>` : ''}
    <path d="M13.2 21h3.6l.7 10.2a1 1 0 0 1-1 1.1h-3a1 1 0 0 1-1-1.1z" fill="#7a5230"/>
    <path d="M15 4.2c2.6 0 4.6 1.7 5.2 4 2.4.6 4.1 2.7 4.1 5.3 0 1.6-.6 3-1.7 4 .3.6.4 1.2.4 1.9 0 2.6-2.2 4.6-4.9 4.6-1.2 0-2.3-.4-3.1-1.1-.8.7-1.9 1.1-3.1 1.1-2.7 0-4.9-2-4.9-4.6 0-.7.1-1.3.4-1.9a5.3 5.3 0 0 1-1.7-4c0-2.6 1.7-4.7 4.1-5.3.6-2.3 2.6-4 5.2-4z" fill="${fill}" stroke="#fff" stroke-width="1.6"/>
    <ellipse cx="11.5" cy="10.5" rx="2.6" ry="1.8" fill="#fff" opacity=".35"/></svg>`;
  const mk = (fill, ring) => L.divIcon({className: 'treemk', html: treeSvg(fill, ring), iconSize: [30, 34], iconAnchor: [15, 31], popupAnchor: [0, -26]});
  const ICONS = {green: mk('#2fae6f'), red: mk('#e5484d'), grey: mk('#9aa5a0'), selG: mk('#2fae6f', '#2a7cff'), selR: mk('#e5484d', '#2a7cff')};

  // ---- gestures, same rules on every map ----
  // Mouse wheel / two-finger trackpad scroll moves the PAGE, never the map zoom (laptop scrolling kept zooming by mistake).
  // Zoom = pinch, Ctrl/⌘ + scroll (Mac trackpad pinch arrives as Ctrl + scroll; Safari sends gesture events) or the +/− buttons.
  // Lock (hand only): drag to move, no pinch / scroll / double-tap zoom. The +/− buttons still work, they are never pressed by accident.
  const lockSubs = new Set();
  let lockOn = DP.ls.get('dp.mapLock') === '1', lockLoaded = false;
  const uidNow = () => window.App && App.user && App.user.uid;
  function loadLock() {
    const uid = uidNow(); if (lockLoaded || !uid || !window.DPStore) return; lockLoaded = true;
    DPStore.get('prefs', uid).then(d => { if (d && typeof d.mapLock === 'boolean' && d.mapLock !== lockOn) setLock(d.mapLock, false); }).catch(() => {});
  }
  function setLock(on, save = true) {
    lockOn = !!on; DP.ls.set('dp.mapLock', lockOn ? '1' : '0');
    const uid = uidNow(); if (save && uid && window.DPStore) DPStore.set('prefs', uid, {mapLock: lockOn});
    lockSubs.forEach(f => f());
  }
  function gestures(map, el, o = {}) {
    const box = map.getContainer();
    map.options.zoomSnap = 0; map.options.zoomDelta = 1;
    map.scrollWheelZoom.disable();
    const hint = document.createElement('div'); hint.className = 'maphint'; hint.hidden = true;
    el.appendChild(hint);
    let ht = 0;
    const say = txt => { hint.textContent = txt; hint.hidden = false; requestAnimationFrame(() => hint.classList.add('show')); clearTimeout(ht); ht = setTimeout(() => { hint.classList.remove('show'); setTimeout(() => { hint.hidden = true; }, 250); }, 1600); };
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
    const lockable = o.lock !== false, locked = () => lockable && lockOn;
    // smooth zoom around the pointer, batched per frame
    let want = null, at = null, raf = 0;
    const zoomTo = (z, pt) => { want = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), z)); at = pt; if (!raf) raf = requestAnimationFrame(() => { raf = 0; map.setZoomAround(at, want, {animate: false}); }); };
    const onWheel = e => {
      if (e.target.closest && e.target.closest('.maplayers,.mapstat,.maplay,.drawbar,.leaflet-control,.leaflet-popup')) return;
      if (!(e.ctrlKey || e.metaKey)) { say(t(locked() ? 'mapHintLocked' : (mac ? 'mapHintMac' : 'mapHintPc'))); return; } // page scrolls
      e.preventDefault();
      if (locked()) { say(t('mapHintLocked')); return; }
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const d = e.deltaY * unit, k = Math.abs(d) < 40 ? 0.012 : 0.006; // trackpad pinch gives small steps, a mouse wheel big ones
      zoomTo((want != null && raf ? want : map.getZoom()) - Math.max(-1, Math.min(1, d * k)), map.mouseEventToContainerPoint(e));
    };
    box.addEventListener('wheel', onWheel, {passive: false});
    // Safari on Mac: trackpad pinch = gesture events (not on touch screens, where Leaflet handles fingers itself)
    let touching = 0, gz = null;
    const tOn = e => { touching = e.touches.length; }, tMove = e => { if (locked() && e.touches.length > 1) e.preventDefault(); };
    box.addEventListener('touchstart', tOn, {passive: true}); box.addEventListener('touchend', tOn, {passive: true}); box.addEventListener('touchcancel', tOn, {passive: true});
    box.addEventListener('touchmove', tMove, {passive: false});
    const gs = e => { if (touching) { if (locked()) e.preventDefault(); return; } e.preventDefault(); if (locked()) { say(t('mapHintLocked')); gz = null; return; } gz = {z: map.getZoom(), pt: map.mouseEventToContainerPoint(e)}; };
    const gc = e => { if (touching) { if (locked()) e.preventDefault(); return; } e.preventDefault(); if (gz && e.scale > 0) zoomTo(gz.z + Math.log2(e.scale), gz.pt); };
    const ge = e => { if (!touching) e.preventDefault(); gz = null; };
    box.addEventListener('gesturestart', gs, {passive: false}); box.addEventListener('gesturechange', gc, {passive: false}); box.addEventListener('gestureend', ge, {passive: false});
    const apply = () => {
      const on = locked();
      ['touchZoom', 'doubleClickZoom', 'boxZoom'].forEach(h => map[h] && (on ? map[h].disable() : map[h].enable()));
      box.classList.toggle('maplocked', on); el.classList.toggle('is-locked', on);
      if (o.onLock) o.onLock(on);
    };
    if (lockable) { lockSubs.add(apply); loadLock(); }
    apply();
    return {say, apply, off() { lockSubs.delete(apply); clearTimeout(ht); if (raf) cancelAnimationFrame(raf); }};
  }

  // opts: {onTree(tree), popup(tree) -> html, statExtra, showLocate}
  function treeMap(el, opts = {}) {
    el.innerHTML = '';
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;inset:0'; el.appendChild(box);
    Object.assign(L.Control.Zoom.prototype.options, {zoomInTitle: t('zoomIn'), zoomOutTitle: t('zoomOut')});
    // opts.remember: keep the last place this map was looked at, so it opens there next time
    const saved = opts.remember ? DP.ls.get(opts.remember) : null;
    const start = saved && Array.isArray(saved.c) && typeof saved.z === 'number' ? saved : null;
    let dead = false;
    const map = L.map(box, {zoomControl: true, attributionControl: true, tap: true}).setView(start ? start.c : opts.center || [3.9, 102.4], start ? start.z : opts.zoom || 8);
    if (opts.remember) map.on('moveend', () => { const c = map.getCenter(); DP.ls.set(opts.remember, {c: [+c.lat.toFixed(6), +c.lng.toFixed(6)], z: map.getZoom()}); });
    map.attributionControl.setPrefix(false);
    let key = DP.ls.get('dp.layer') || 'sat'; if (!LAYERS[key]) key = 'sat';
    let tiles = null;

    const layers = document.createElement('div'); layers.className = 'maplayers';
    layers.innerHTML = `<button class="iconbtn" data-lock aria-pressed="false"></button>${opts.showLocate !== false ? `<button class="iconbtn" data-loc title="${esc(t('myLocation'))}">${icon('crosshair')}</button>` : ''}
      <button class="iconbtn" data-fit title="${esc(t('fitAll'))}">${icon('grid')}</button>`;
    // layer switch: one clear button at the top left (satellite by default); tap to pick another background
    const lay = document.createElement('div'); lay.className = 'maplay';
    lay.innerHTML = `<button class="lay-btn" data-laybtn aria-haspopup="true">${icon('layers')}<span data-layname></span>${icon('chevD')}</button>
      <div class="lay" hidden>${Object.keys(LAYERS).map(k => `<button data-l="${k}">${esc(t(LAYERS[k].name))}</button>`).join('')}</div>`;
    // shown when the background pictures can't load (no signal): trees and GPS still work
    const note = document.createElement('div'); note.className = 'mapnote'; note.hidden = true; note.textContent = t('mapTilesFail');
    const stat = document.createElement('div'); stat.className = 'mapstat';
    el.append(layers, stat, lay, note);
    [layers, stat, lay, note].forEach(x => { L.DomEvent.disableClickPropagation(x); L.DomEvent.disableScrollPropagation(x); });
    const setLayer = k => {
      key = k; DP.ls.set('dp.layer', k);
      if (tiles) tiles.remove();
      const L0 = LAYERS[k];
      tiles = L.tileLayer(L0.url, {maxZoom: 21, maxNativeZoom: L0.max, attribution: L0.attr}).addTo(map);
      let ok = 0, bad = 0, rt = 0;
      const tl = tiles;
      tiles.on('tileload', () => { ok++; note.hidden = true; });
      tiles.on('tileerror', e => {
        // no closer photo for this spot (Esri answers 404): use one level less, shown bigger (like Map Notes)
        const z = e.coords && e.coords.z;
        if (navigator.onLine && z > 15 && tl.options.maxNativeZoom >= z) { tl.options.maxNativeZoom = z - 1; bad = 0; clearTimeout(rt); rt = setTimeout(() => !dead && tl === tiles && tl.redraw(), 150); return; }
        bad++; if (!ok && bad >= 2) note.hidden = false;
      });
      if (!navigator.onLine) note.hidden = false;
      lay.querySelectorAll('[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === k));
      lay.querySelector('[data-layname]').textContent = t(L0.name);
    };
    // back out far: allow the closest photos again (another place may have them)
    map.on('zoomend', () => { if (tiles && map.getZoom() < 15 && tiles.options.maxNativeZoom !== LAYERS[key].max) tiles.options.maxNativeZoom = LAYERS[key].max; });
    const onNet = () => { if (navigator.onLine && tiles) { note.hidden = true; tiles.redraw(); } else if (!navigator.onLine) note.hidden = false; };
    addEventListener('online', onNet); addEventListener('offline', onNet);
    const list = lay.querySelector('.lay');
    // while the list is open, the garden chips over the map step aside (they sit in the page above the map and would cover it)
    const layOpen = on => { list.hidden = !on; el.classList.toggle('layopen', on); const w = el.closest('.mapwrap'); if (w) w.classList.toggle('layopen', on); };
    lay.onclick = e => {
      if (e.target.closest('[data-laybtn]')) { layOpen(list.hidden); return; }
      const b = e.target.closest('[data-l]'); if (b) { setLayer(b.dataset.l); layOpen(false); }
    };
    map.on('click movestart', () => layOpen(false));
    const outside = e => { if (!el.isConnected) return document.removeEventListener('pointerdown', outside, true); if (!list.hidden && !lay.contains(e.target)) layOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    const lockBtn = layers.querySelector('[data-lock]');
    const gx = gestures(map, el, {onLock: on => {
      lockBtn.innerHTML = icon(on ? 'lock' : 'hand'); lockBtn.classList.toggle('on', on); lockBtn.setAttribute('aria-pressed', on);
      lockBtn.title = t(on ? 'mapUnlock' : 'mapLock');
    }});
    layers.onclick = e => {
      if (e.target.closest('[data-lock]')) { setLock(!lockOn); gx.say(t(lockOn ? 'mapLockedNow' : 'mapUnlockedNow')); }
      if (e.target.closest('[data-fit]')) api.fit();
      if (e.target.closest('[data-loc]')) locate();
    };
    let me = null;
    async function locate() {
      try {
        const g = await DP.readGps(8000);
        if (me) me.remove();
        me = L.layerGroup([L.circle([g.lat, g.lng], {radius: g.acc, color: '#2a7cff', weight: 1, fillOpacity: .12}),
          L.circleMarker([g.lat, g.lng], {radius: 8, color: '#fff', weight: 3, fillColor: '#2a7cff', fillOpacity: 1})]).addTo(map);
        map.setView([g.lat, g.lng], Math.max(map.getZoom(), 18));
      } catch (e) { DPUI.toast(t('gpsFail'), true); }
    }

    const blockLayer = L.featureGroup().addTo(map);
    window.DPMap && (DPMap.last = map);
    const siteLayer = L.layerGroup().addTo(map), dotLayer = L.layerGroup().addTo(map), iconLayer = L.layerGroup().addTo(map);
    const canvas = L.canvas({padding: 0.2, tolerance: 6}); // a smaller drawing area: on a Retina screen 0.4 made a 13-million-pixel canvas to repaint
    let data = {trees: [], blocks: [], ctx: {}}, onlyRed = false, sel = new Set(), reds = new Set(), items = [];
    // red (problem) trees: a tick inside a garden; remembered on this phone
    let showRed = DP.ls.get('dp.mapRed') !== '0';
    const Z_SITES = 14, Z_ICONS = 18.6;
    const mode = () => { const z = map.getZoom(); return opts.sites && z < Z_SITES ? 'sites' : z < Z_ICONS ? 'dots' : 'icons'; };
    const isRed = it => showRed && it.red;
    const visible = () => items.filter(it => !(onlyRed && showRed) || it.red);

    function drawBlocks() {
      blockLayer.clearLayers();
      for (const b of data.blocks) {
        if (!b.poly || b.poly.length < 3) continue;
        const bad = data.ctx.badBlocks && data.ctx.badBlocks[b.id];
        addBlock(blockLayer, b, {bad, interactive: !!opts.onBlock}).on('click', () => !drawing && opts.onBlock && opts.onBlock(b));
      }
    }
    const pop = (tr, ll) => {
      if (drawing) return; // while drawing a block, a tree under the finger is just a place for a corner
      if (opts.onTree) opts.onTree(tr);
      if (opts.popup) L.popup({maxWidth: 280, minWidth: 220, offset: mode() === 'icons' ? [0, -26] : [0, -4]}).setLatLng(ll).setContent(opts.popup(tr)).openOn(map);
    };
    const dotR = () => { const z = map.getZoom(); return z < 15.5 ? 2.5 : z < 16.5 ? 3.5 : z < 17.5 ? 4.5 : 6; };
    let dotsBuilt = false;
    function buildDots() {
      dotLayer.clearLayers(); const r = dotR();
      for (const it of visible()) {
        const s = sel.has(it.tr.id), red = isRed(it);
        L.circleMarker([it.tr.lat, it.tr.lng], {renderer: canvas, radius: r, weight: s ? 3 : 1.2, color: s ? '#2a7cff' : '#ffffff', fillColor: red ? '#e5484d' : '#2fae6f', fillOpacity: 1})
          .on('click', e => pop(it.tr, e.latlng)).addTo(dotLayer);
      }
      dotsBuilt = true;
    }
    // close up: tree icons only for the trees near the screen. After a drag only the trees that came into or left view
    // are added or removed (rebuilding every icon on each stop made dragging stutter), and the icons carry no CSS filter.
    const shown = new Map();
    const clearIcons = () => { iconLayer.clearLayers(); shown.clear(); };
    function buildIcons(full) {
      if (full) clearIcons();
      const b = map.getBounds().pad(0.3), keep = new Set();
      for (const it of visible()) {
        if (!b.contains([it.tr.lat, it.tr.lng])) continue;
        const s = sel.has(it.tr.id), red = isRed(it), kind = s ? (red ? 'selR' : 'selG') : red ? 'red' : 'green';
        keep.add(it.tr.id);
        const had = shown.get(it.tr.id);
        if (had && had.kind === kind && had.tr === it.tr) continue;
        if (had) iconLayer.removeLayer(had.m);
        const ll = L.latLng(it.tr.lat, it.tr.lng);
        const m = L.marker(ll, {icon: ICONS[kind], title: DPLogic.treeCode(it.tr.id), keyboard: false}).on('click', () => pop(it.tr, ll)).addTo(iconLayer);
        shown.set(it.tr.id, {m, kind, tr: it.tr});
      }
      for (const [id, x] of shown) if (!keep.has(id)) { iconLayer.removeLayer(x.m); shown.delete(id); }
    }
    function buildSites() {
      siteLayer.clearLayers(); if (!opts.sites) return;
      const m = mode(), cur = opts.curSite ? opts.curSite() : null;
      for (const s of opts.sites()) {
        if (typeof s.lat !== 'number' || typeof s.lng !== 'number') continue;
        if (m !== 'sites' && (s.id === cur || map.getZoom() >= 16)) continue;
        L.marker([s.lat, s.lng], {icon: L.divIcon({className: 'sitebub-w', html: `<div class="sitebub"><b>${DPUI.fmt.n(s.n || 0)}</b><small>${esc(t('trees'))}</small></div><span class="sitebub-n">${esc(s.name)}</span>`, iconSize: [110, 96], iconAnchor: [55, 34]})})
          .on('click', () => !drawing && opts.onSite && opts.onSite(s.id)).addTo(siteLayer);
      }
    }
    let lastMode = null;
    function render(rebuild) {
      const m = mode();
      el.classList.toggle('map-far', map.getZoom() < 16.5);
      buildSites();
      if (m === 'sites') { dotLayer.clearLayers(); clearIcons(); dotsBuilt = false; }
      else if (m === 'dots') { clearIcons(); if (rebuild || !dotsBuilt) buildDots(); else { const r = dotR(); dotLayer.eachLayer(x => x.setRadius(r)); } }
      else { dotLayer.clearLayers(); dotsBuilt = false; buildIcons(rebuild); }
      if (m !== lastMode || rebuild) { lastMode = m; drawStat(); }
    }
    if (opts.noStat) stat.hidden = true;
    function drawStat() {
      const located = items.length, inSite = mode() !== 'sites';
      stat.innerHTML = `<span class="chip">${icon('tree')}<b class="num">${DPUI.fmt.n(located)}</b><small>${esc(t('trees'))}</small></span>
        ${inSite ? `<button class="chip redtick ${showRed ? 'on' : ''}" data-showred aria-pressed="${showRed}"><i class="cbox">${showRed ? icon('check') : ''}</i><span>${esc(t('showRedTrees'))}</span><small class="num">${reds.size}</small></button>
        ${showRed && reds.size ? `<button class="chip ${onlyRed ? 'redon' : ''}" data-red>${icon(onlyRed ? 'eye' : 'filter')}<span>${esc(onlyRed ? t('showAll') : t('onlyRed'))}</span></button>` : ''}` : ''}
        ${opts.statExtra ? opts.statExtra() : ''}`;
      const sr = stat.querySelector('[data-showred]'); if (sr) sr.onclick = () => { showRed = !showRed; DP.ls.set('dp.mapRed', showRed ? '1' : '0'); if (!showRed) onlyRed = false; render(true); };
      const or = stat.querySelector('[data-red]'); if (or) or.onclick = () => { onlyRed = !onlyRed; render(true); };
      if (opts.onStat) opts.onStat({located, red: reds.size, shown: visible().length});
    }
    function drawTrees() {
      reds = new Set();
      const far = DPTrees.farOff(data.trees);
      items = data.trees.filter(tr => typeof tr.lat === 'number' && typeof tr.lng === 'number' && !far.has(tr.id)).map(tr => {
        const red = DPLogic.redReasons(tr, data.ctx).length > 0; if (red) reds.add(tr.id); return {tr, red};
      });
      render(true);
    }
    map.on('zoomend', () => render(false));
    map.on('moveend', () => { if (mode() === 'icons') buildIcons(false); });

    // ---- block drawing: tap corners one by one; the outline stays open until the first corner is tapped again or Done ----
    // corners can be dragged, a + on an edge adds a corner, undo steps back; a crossed outline is not saved
    let drawing = null;
    if (!map.getPane('dpDraw')) { map.createPane('dpDraw').style.zIndex = 640; map.createPane('dpPts').style.zIndex = 645; }
    const crosses = pts => {
      const n = pts.length; if (n < 4) return false;
      const o = (a, b, c) => Math.sign((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]));
      const hit = (p1, p2, p3, p4) => o(p1, p2, p3) * o(p1, p2, p4) < 0 && o(p3, p4, p1) * o(p3, p4, p2) < 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        if (j === i + 1 || (i === 0 && j === n - 1)) continue;
        if (hit(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
      }
      return false;
    };
    function startDraw(start = [], onDone) {
      stopDraw();
      let pts = start.map(p => [...p]), closed = pts.length >= 3;
      const hist = [];
      const snap = () => { hist.push({pts: pts.map(p => [...p]), closed}); if (hist.length > 60) hist.shift(); };
      const r7 = ll => [+ll.lat.toFixed(7), +ll.lng.toFixed(7)];
      const bar = document.createElement('div'); bar.className = 'drawbar';
      el.appendChild(bar); L.DomEvent.disableClickPropagation(bar);
      const lineOpts = {pane: 'dpDraw', interactive: false};
      const open = L.polyline([], {...lineOpts, color: '#ffd34d', weight: 3}).addTo(map);
      const hint = L.polyline([], {...lineOpts, color: '#ffd34d', weight: 2, opacity: .7, dashArray: '6 8'}).addTo(map);
      const shape = L.polygon([], {...lineOpts, color: '#ffd34d', weight: 3, fillOpacity: .18}).addTo(map);
      const handles = L.layerGroup().addTo(map);
      const ico = (cls, html = '') => L.divIcon({className: cls, html, iconSize: [26, 26], iconAnchor: [13, 13]});
      const lines = () => {
        const bad = closed && crosses(pts);
        shape.setStyle({color: bad ? '#ff5a4f' : '#ffd34d'}); open.setStyle({color: bad ? '#ff5a4f' : '#ffd34d'});
        if (closed) { shape.setLatLngs(pts); open.setLatLngs([]); hint.setLatLngs([]); }
        else { shape.setLatLngs([]); open.setLatLngs(pts); hint.setLatLngs(pts.length >= 2 ? [pts[pts.length - 1], pts[0]] : []); }
        return bad;
      };
      const redraw = () => {
        handles.clearLayers();
        const bad = lines();
        pts.forEach((p, i) => {
          const first = i === 0 && !closed && pts.length >= 3;
          const m = L.marker(p, {pane: 'dpPts', draggable: true, autoPan: true, icon: ico('dpt' + (i === 0 ? ' first' : '') + (first ? ' ready' : '')), zIndexOffset: 1000, bubblingMouseEvents: false});
          m.on('dragstart', snap);
          m.on('drag', e => { pts[i] = r7(e.target.getLatLng()); lines(); });
          m.on('dragend', () => redraw());
          m.on('click', () => { if (i === 0 && !closed && pts.length >= 3) { snap(); closed = true; redraw(); } });
          m.addTo(handles);
        });
        // a + in the middle of each edge adds a corner there (tap, or drag it straight to the right place)
        const n = pts.length, edges = closed ? n : n - 1;
        for (let i = 0; i < edges && n >= 2; i++) {
          const a = pts[i], b = pts[(i + 1) % n], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          const m = L.marker(mid, {pane: 'dpPts', draggable: true, icon: ico('dmid', '+'), bubblingMouseEvents: false});
          let added = false;
          const add = ll => { if (added) return; added = true; snap(); pts.splice(i + 1, 0, ll ? r7(ll) : mid.map(v => +v.toFixed(7))); };
          m.on('click', () => { add(); redraw(); });
          m.on('dragstart', () => add(m.getLatLng()));
          m.on('drag', e => { pts[i + 1] = r7(e.target.getLatLng()); lines(); });
          m.on('dragend', () => redraw());
          m.addTo(handles);
        }
        const msg = bad ? t('drawCrosses') : closed ? t('drawClosed', {n}) : n >= 3 ? t('drawHintClose', {n}) : t('drawHint', {n});
        bar.innerHTML = `${icon('polygon')}<span class="${bad ? 'bad' : ''}">${esc(msg)}</span>
          <button class="btn sm ghost ico" data-u title="${esc(t('undo'))}" ${hist.length ? '' : 'disabled'}>${icon('undo')}</button>
          <button class="btn sm ghost" data-c>${esc(t('cancel'))}</button>
          <button class="btn sm primary" data-d ${n < 3 ? 'disabled' : ''}>${esc(t('done'))}</button>`;
      };
      const onClick = e => { if (closed) return; snap(); pts.push(r7(e.latlng)); redraw(); };
      map.on('click', onClick);
      bar.onclick = e => {
        if (e.target.closest('[data-u]') && hist.length) { const h = hist.pop(); pts = h.pts; closed = h.closed; redraw(); }
        if (e.target.closest('[data-c]')) stopDraw();
        if (e.target.closest('[data-d]') && pts.length >= 3) {
          if (crosses(pts)) { if (!closed) { snap(); closed = true; redraw(); } return DPUI.toast(t('drawCrosses'), true); }
          const p = pts.slice(); stopDraw(); onDone(p);
        }
      };
      drawing = () => { map.off('click', onClick); open.remove(); hint.remove(); shape.remove(); handles.remove(); bar.remove(); el.classList.remove('drawing'); };
      map.closePopup(); el.classList.add('drawing'); redraw();
    }
    function stopDraw() { if (drawing) { drawing(); drawing = null; } }

    setLayer(key);
    const api = {
      map,
      setData(d) {
        const nd = {trees: d.trees || [], blocks: d.blocks || [], ctx: d.ctx || {}};
        // the same trees, blocks and records again (a page redrawn for some other reason): the thousands of dots and the
        // block outlines stay as they are; only what changed is drawn again
        const bad = c => JSON.stringify(c.badBlocks || {});
        const sameB = nd.blocks.length === data.blocks.length && nd.blocks.every((b, i) => b === data.blocks[i]) && bad(nd.ctx) === bad(data.ctx);
        const sameT = nd.trees === data.trees && nd.ctx === data.ctx;
        data = nd; if (!dead) { if (!sameB) drawBlocks(); if (!sameT) drawTrees(); }
      },
      setSelected(ids) { sel = new Set(ids); drawTrees(); },
      redraw() { if (!dead) { drawBlocks(); drawTrees(); } },
      fit() {
        if (dead) return false;
        const b = items.length ? L.latLngBounds(items.map(it => [it.tr.lat, it.tr.lng])) : L.latLngBounds([]); const bb = blockLayer.getBounds();
        const all = b.isValid() ? (bb.isValid() ? b.extend(bb) : b) : bb;
        if (!all.isValid()) return false;
        // keep the trees clear of the buttons and chips that sit on the map
        const r = el.getBoundingClientRect(), vis = n => n && !n.hidden && n.offsetHeight ? n.getBoundingClientRect() : null;
        const ly = vis(lay), st = vis(stat), bt = vis(layers), cap = (v, m) => Math.round(Math.max(10, Math.min(v + 10, m)));
        const top = cap(ly ? ly.bottom - r.top : 0, r.height * .3), bottom = cap(st ? r.bottom - st.top : 0, r.height * .45), right = cap(bt ? r.right - bt.left : 0, r.width * .25);
        if (r.width && r.height) map.fitBounds(all, {paddingTopLeft: [10, top], paddingBottomRight: [right, bottom], maxZoom: 19});
        else map.fitBounds(all.pad(0.08), {maxZoom: 19});
        return true;
        return false;
      },
      hadView: !!start,
      show(id) {
        if (dead) return false;
        const it = items.find(x => x.tr.id === id); if (!it) return false;
        const ll = L.latLng(it.tr.lat, it.tr.lng); map.setView(ll, Math.max(map.getZoom(), 19));
        setTimeout(() => { if (!dead) pop(it.tr, ll); }, 350); return true;
      },
      sitesChanged() { buildSites(); },
      showBlock(b) { if (b.poly && b.poly.length > 2) map.fitBounds(L.polygon(b.poly).getBounds().pad(0.1)); },
      startDraw, stopDraw,
      get redIds() { return reds; },
      invalidate() { setTimeout(() => { if (!dead) map.invalidateSize(); }, 50); },
      destroy() { dead = true; removeEventListener('online', onNet); removeEventListener('offline', onNet); document.removeEventListener('pointerdown', outside, true); gx.off(); try { map.stop(); } catch (e) {} try { map.off(); map.remove(); } catch (e) {} },
    };
    return api;
  }


  // block outline style: 8 preset colours, solid or dashed, always with a thin dark casing underneath so it shows on any ground
  const BLOCK_COLORS = ['#ffffff', '#ffd400', '#ff8a00', '#ff5fd2', '#b388ff', '#38bdf8', '#4ade80', '#111111'];
  const blockColor = b => BLOCK_COLORS.includes(b && b.color) ? b.color : '#ffffff';
  function addBlock(layer, b, o = {}) {
    const bad = !!o.bad, col = bad ? '#ff4d52' : blockColor(b), w = bad ? 3.5 : 2.4;
    const dash = bad || (b && b.dash === 'solid') ? null : '6 5';
    window.L.polygon(b.poly, {color: col === '#111111' ? '#ffffff' : '#08140f', opacity: .6, weight: w + 2.4, fill: false, interactive: false}).addTo(layer);
    return window.L.polygon(b.poly, {color: col, weight: w, dashArray: dash, fillColor: bad ? '#ff4d52' : col === '#ffffff' || col === '#111111' ? '#2fae6f' : col, fillOpacity: .08, interactive: !!o.interactive})
      .bindTooltip(esc(b.name || '') + (bad ? ' ⚠' : ''), {permanent: true, direction: 'center', className: 'blocklbl'}).addTo(layer);
  }
  // a small map (task sheet, tree point): satellite photos that stay when zoomed in. Where Esri has no closer
  // photo for a spot it answers 404 (a grey square); then the level below is shown bigger, like the main map does
  function satTiles(map) {
    const L0 = LAYERS.sat, tl = window.L.tileLayer(L0.url, {maxZoom: 21, maxNativeZoom: L0.max, attribution: L0.attr}).addTo(map);
    let rt = 0;
    tl.on('tileerror', e => {
      const z = e.coords && e.coords.z;
      if (navigator.onLine && z > 15 && tl.options.maxNativeZoom >= z) { tl.options.maxNativeZoom = z - 1; clearTimeout(rt); rt = setTimeout(() => map._loaded && tl.redraw(), 150); }
    });
    map.on('zoomend', () => { if (map.getZoom() < 15) tl.options.maxNativeZoom = L0.max; });
    return tl;
  }
  window.DPMap = {treeMap, LAYERS, addBlock, satTiles, BLOCK_COLORS, blockColor, gestures, setLock, last: null, get locked() { return lockOn; }};
})();
