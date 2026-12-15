// Tree map (same free layers as Map Notes): little tree icons, green = fine, red = needs a look,
// blocks drawn as outlines, "only red" filter with count, block drawing by tapping points.
(function () {
  const {esc, t, $} = DP;
  const {icon} = DPUI;
  const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const ESRI = n => `https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}?blankTile=false`;
  const LAYERS = {
    sat: {name: 'layerSat', url: ESRI('World_Imagery'), attr: 'Tiles © Esri — Maxar, Earthstar Geographics', max: 19},
    std: {name: 'layerStd', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attr: OSM_ATTR, max: 19},
    street: {name: 'layerStreet', url: ESRI('World_Street_Map'), attr: 'Tiles © Esri', max: 19},
    topo: {name: 'layerTopo', url: ESRI('World_Topo_Map'), attr: 'Tiles © Esri', max: 19},
  };
  const treeSvg = (fill, ring) => `<svg viewBox="0 0 30 34" width="30" height="34" aria-hidden="true">
    ${ring ? `<circle cx="15" cy="14" r="13.5" fill="none" stroke="${ring}" stroke-width="3"/>` : ''}
    <path d="M13.2 21h3.6l.7 10.2a1 1 0 0 1-1 1.1h-3a1 1 0 0 1-1-1.1z" fill="#7a5230"/>
    <path d="M15 4.2c2.6 0 4.6 1.7 5.2 4 2.4.6 4.1 2.7 4.1 5.3 0 1.6-.6 3-1.7 4 .3.6.4 1.2.4 1.9 0 2.6-2.2 4.6-4.9 4.6-1.2 0-2.3-.4-3.1-1.1-.8.7-1.9 1.1-3.1 1.1-2.7 0-4.9-2-4.9-4.6 0-.7.1-1.3.4-1.9a5.3 5.3 0 0 1-1.7-4c0-2.6 1.7-4.7 4.1-5.3.6-2.3 2.6-4 5.2-4z" fill="${fill}" stroke="#fff" stroke-width="1.6"/>
    <ellipse cx="11.5" cy="10.5" rx="2.6" ry="1.8" fill="#fff" opacity=".35"/></svg>`;
  const mk = (fill, ring) => L.divIcon({className: 'treemk', html: treeSvg(fill, ring), iconSize: [30, 34], iconAnchor: [15, 31], popupAnchor: [0, -26]});
  const ICONS = {green: mk('#2fae6f'), red: mk('#e5484d'), grey: mk('#9aa5a0'), selG: mk('#2fae6f', '#2a7cff'), selR: mk('#e5484d', '#2a7cff')};

  // opts: {onTree(tree), popup(tree) -> html, statExtra, showLocate}
  function treeMap(el, opts = {}) {
    el.innerHTML = '';
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;inset:0'; el.appendChild(box);
    Object.assign(L.Control.Zoom.prototype.options, {zoomInTitle: t('zoomIn'), zoomOutTitle: t('zoomOut')});
    const map = L.map(box, {zoomControl: true, attributionControl: true, tap: true}).setView(opts.center || [3.9, 102.4], opts.zoom || 8);
    map.attributionControl.setPrefix(false);
    let key = DP.ls.get('dp.layer') || 'sat'; if (!LAYERS[key]) key = 'sat';
    let tiles = null;

    const layers = document.createElement('div'); layers.className = 'maplayers';
    layers.innerHTML = `${opts.showLocate !== false ? `<button class="iconbtn" data-loc title="${esc(t('myLocation'))}">${icon('crosshair')}</button>` : ''}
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
      let ok = 0, bad = 0;
      tiles.on('tileload', () => { ok++; note.hidden = true; });
      tiles.on('tileerror', () => { bad++; if (!ok && bad >= 2) note.hidden = false; });
      if (!navigator.onLine) note.hidden = false;
      lay.querySelectorAll('[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === k));
      lay.querySelector('[data-layname]').textContent = t(L0.name);
    };
    const onNet = () => { if (navigator.onLine && tiles) { note.hidden = true; tiles.redraw(); } else if (!navigator.onLine) note.hidden = false; };
    addEventListener('online', onNet); addEventListener('offline', onNet);
    const list = lay.querySelector('.lay');
    lay.onclick = e => {
      if (e.target.closest('[data-laybtn]')) { list.hidden = !list.hidden; return; }
      const b = e.target.closest('[data-l]'); if (b) { setLayer(b.dataset.l); list.hidden = true; }
    };
    map.on('click movestart', () => { list.hidden = true; });
    layers.onclick = e => {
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
    const treeLayer = L.featureGroup().addTo(map);
    let data = {trees: [], blocks: [], ctx: {}}, onlyRed = false, markers = {}, sel = new Set(), reds = new Set();

    function drawBlocks() {
      blockLayer.clearLayers();
      for (const b of data.blocks) {
        if (!b.poly || b.poly.length < 3) continue;
        const bad = data.ctx.badBlocks && data.ctx.badBlocks[b.id];
        L.polygon(b.poly, {color: bad ? '#ff4d52' : '#ffffff', weight: bad ? 3.5 : 2.2, dashArray: bad ? null : '6 5', fillColor: bad ? '#ff4d52' : '#2fae6f', fillOpacity: .08, interactive: !!opts.onBlock})
          .bindTooltip(esc(b.name) + (bad ? ' ⚠' : ''), {permanent: true, direction: 'center', className: 'blocklbl'})
          .on('click', () => opts.onBlock && opts.onBlock(b)).addTo(blockLayer);
      }
    }
    function drawTrees() {
      treeLayer.clearLayers(); markers = {}; reds = new Set();
      let shown = 0;
      for (const tr of data.trees) {
        if (typeof tr.lat !== 'number' || typeof tr.lng !== 'number') continue;
        const red = DPLogic.redReasons(tr, data.ctx).length > 0; if (red) reds.add(tr.id);
        if (onlyRed && !red) continue;
        const s = sel.has(tr.id);
        const ic = s ? (red ? ICONS.selR : ICONS.selG) : red ? ICONS.red : ICONS.green;
        const m = L.marker([tr.lat, tr.lng], {icon: ic, title: DPLogic.treeCode(tr.id), riseOnHover: true});
        if (opts.popup) m.bindPopup(() => opts.popup(tr), {maxWidth: 280, minWidth: 220});
        m.on('click', () => opts.onTree && opts.onTree(tr));
        m.addTo(treeLayer); markers[tr.id] = m; shown++;
      }
      const located = data.trees.filter(x => typeof x.lat === 'number').length;
      stat.innerHTML = `<span class="chip">${icon('tree')}<b class="num">${DPUI.fmt.n(located)}</b><small>${esc(t('trees'))}</small></span>
        <button class="chip ${onlyRed ? 'redon' : ''}" data-red>${icon(onlyRed ? 'eye' : 'filter')}<span>${esc(onlyRed ? t('showAll') : t('onlyRed'))}</span><small class="num">${reds.size}</small></button>
        ${opts.statExtra ? opts.statExtra() : ''}`;
      stat.querySelector('[data-red]').onclick = () => { onlyRed = !onlyRed; drawTrees(); };
      if (opts.onStat) opts.onStat({located, red: reds.size, shown});
    }

    // ---- block drawing: tap points, then Done ----
    let drawing = null;
    function startDraw(start = [], onDone) {
      stopDraw();
      const pts = start.map(p => [...p]);
      const bar = document.createElement('div'); bar.className = 'drawbar';
      el.appendChild(bar); L.DomEvent.disableClickPropagation(bar);
      const line = L.polygon(pts, {color: '#ffd34d', weight: 3, fillOpacity: .15}).addTo(map);
      const dots = L.layerGroup().addTo(map);
      const redraw = () => {
        line.setLatLngs(pts); dots.clearLayers();
        pts.forEach((p, i) => L.circleMarker(p, {radius: 6, color: '#fff', weight: 2, fillColor: i === 0 ? '#2a7cff' : '#ffd34d', fillOpacity: 1}).addTo(dots));
        bar.innerHTML = `${icon('polygon')}<span>${esc(t('drawHint', {n: pts.length}))}</span>
          <button class="btn sm ghost ico" data-u title="${esc(t('undo'))}">${icon('undo')}</button>
          <button class="btn sm ghost" data-c>${esc(t('cancel'))}</button>
          <button class="btn sm primary" data-d ${pts.length < 3 ? 'disabled' : ''}>${esc(t('done'))}</button>`;
      };
      const onClick = e => { pts.push([+e.latlng.lat.toFixed(7), +e.latlng.lng.toFixed(7)]); redraw(); };
      map.on('click', onClick);
      bar.onclick = e => {
        if (e.target.closest('[data-u]')) { pts.pop(); redraw(); }
        if (e.target.closest('[data-c]')) stopDraw();
        if (e.target.closest('[data-d]') && pts.length >= 3) { const p = pts.slice(); stopDraw(); onDone(p); }
      };
      drawing = () => { map.off('click', onClick); line.remove(); dots.remove(); bar.remove(); el.classList.remove('drawing'); };
      el.classList.add('drawing'); redraw();
    }
    function stopDraw() { if (drawing) { drawing(); drawing = null; } }

    setLayer(key);
    const api = {
      map,
      setData(d) { data = {trees: d.trees || [], blocks: d.blocks || [], ctx: d.ctx || {}}; drawBlocks(); drawTrees(); },
      setSelected(ids) { sel = new Set(ids); drawTrees(); },
      redraw() { drawBlocks(); drawTrees(); },
      fit() {
        const b = treeLayer.getBounds(); const bb = blockLayer.getBounds();
        const all = b.isValid() ? (bb.isValid() ? b.extend(bb) : b) : bb;
        if (all.isValid()) map.fitBounds(all.pad(0.08), {maxZoom: 19});
      },
      show(id) { const m = markers[id]; if (!m) return false; map.setView(m.getLatLng(), Math.max(map.getZoom(), 19)); if (m.getPopup()) m.openPopup(); return true; },
      showBlock(b) { if (b.poly && b.poly.length > 2) map.fitBounds(L.polygon(b.poly).getBounds().pad(0.1)); },
      startDraw, stopDraw,
      get redIds() { return reds; },
      invalidate() { setTimeout(() => map.invalidateSize(), 50); },
      destroy() { removeEventListener('online', onNet); removeEventListener('offline', onNet); map.remove(); },
    };
    return api;
  }

  window.DPMap = {treeMap, LAYERS};
})();
