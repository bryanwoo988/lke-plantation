// Tree map: free map layers (same as Map Notes), one little tree icon per tree, green = fine, red = needs a look.
(function () {
  const {esc, t} = DP;
  const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const ESRI = n => `https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}?blankTile=false`;
  const SAT_ATTR = 'Tiles © Esri — Maxar, Earthstar Geographics';
  const LAYERS = {
    sat:    {name: 'layerSat', url: ESRI('World_Imagery'), attr: SAT_ATTR, max: 19},
    std:    {name: 'layerStd', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attr: OSM_ATTR, max: 19},
    street: {name: 'layerStreet', url: ESRI('World_Street_Map'), attr: 'Tiles © Esri', max: 19},
    topo:   {name: 'layerTopo', url: ESRI('World_Topo_Map'), attr: 'Tiles © Esri', max: 19},
  };

  // Why a tree is red. Each check returns a reason key or null.
  function redReasons(tree) {
    const r = [];
    if (tree.openProblems > 0) r.push('reasonProblem');
    const s = tree.season || {};
    if (s.harvested != null && s.tied != null && s.harvested > s.tied) r.push('reasonHarvest');
    if (tree.status === 'dead' || tree.status === 'replant') r.push('reasonDead');
    return r;
  }

  const treeSvg = red => `<svg viewBox="0 0 28 32" width="28" height="32" aria-hidden="true">
    <rect x="12" y="20" width="4" height="9" rx="1.5" fill="#7a5230"/>
    <circle cx="14" cy="13" r="10" fill="${red ? '#e5484d' : '#30a46c'}" stroke="#fff" stroke-width="2"/>
    <circle cx="10" cy="10" r="3" fill="#fff" opacity=".35"/></svg>`;
  const icons = {green: L.divIcon({className: 'treemk', html: treeSvg(false), iconSize: [28, 32], iconAnchor: [14, 30], popupAnchor: [0, -26]}),
                 red: L.divIcon({className: 'treemk red', html: treeSvg(true), iconSize: [28, 32], iconAnchor: [14, 30], popupAnchor: [0, -26]})};

  function ageYears(planted) {
    if (!planted) return null;
    const d = new Date(planted); if (isNaN(d)) return null;
    return Math.max(0, Math.floor((Date.now() - d) / (365.25 * 864e5)));
  }

  function treePopup(tree) {
    const rs = redReasons(tree), age = ageYears(tree.plantedDate);
    return `<div class="tpop"><b>${esc(tree.code)}</b>${tree.blockName ? ' · ' + esc(tree.blockName) : ''}
      ${tree.variety ? `<div>${esc(t('variety'))}: ${esc(tree.variety)}</div>` : ''}
      ${age != null ? `<div>${esc(t('age'))}: ${age} ${esc(t('years'))}</div>` : ''}
      ${rs.length ? `<div class="why">${esc(t('why'))}:<ul>${rs.map(k => `<li>${esc(t(k))}</li>`).join('')}</ul></div>`
                  : `<div class="okline">${esc(t('ok'))}</div>`}</div>`;
  }

  // Creates the map in `el`. Returns {setTrees(list), fit()}.
  function treeMap(el, opts = {}) {
    const map = L.map(el, {zoomControl: true, attributionControl: true}).setView(opts.center || [3.5, 102.5], opts.zoom || 7);
    map.attributionControl.setPrefix(false);
    let key = (() => { try { return localStorage.getItem('dp.layer') || 'sat'; } catch (e) { return 'sat'; } })();
    if (!LAYERS[key]) key = 'sat';
    let tiles = null;
    const setLayer = k => {
      key = k; try { localStorage.setItem('dp.layer', k); } catch (e) {}
      if (tiles) tiles.remove();
      const L0 = LAYERS[k];
      tiles = L.tileLayer(L0.url, {maxZoom: 21, maxNativeZoom: L0.max, attribution: L0.attr}).addTo(map);
      bar.querySelectorAll('[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === k));
    };

    // small bar: layers + "only red" filter with count
    const bar = L.DomUtil.create('div', 'mapbar');
    bar.innerHTML = Object.keys(LAYERS).map(k => `<button data-l="${k}">${esc(t(LAYERS[k].name))}</button>`).join('') +
      `<button class="redf"></button>`;
    L.DomEvent.disableClickPropagation(bar);
    const ctl = L.control({position: 'topright'}); ctl.onAdd = () => bar; ctl.addTo(map);
    bar.querySelectorAll('[data-l]').forEach(b => b.onclick = () => setLayer(b.dataset.l));

    const group = L.featureGroup().addTo(map);
    let trees = [], onlyRed = false;
    const redBtn = bar.querySelector('.redf');
    const draw = () => {
      group.clearLayers();
      let reds = 0;
      for (const tr of trees) {
        if (tr.lat == null || tr.lng == null) continue;
        const red = redReasons(tr).length > 0; if (red) reds++;
        if (onlyRed && !red) continue;
        L.marker([tr.lat, tr.lng], {icon: red ? icons.red : icons.green, title: tr.code}).bindPopup(() => treePopup(tr)).addTo(group);
      }
      redBtn.textContent = onlyRed ? t('allTrees') : `${t('onlyRed')} (${t('redCount', {n: reds})})`;
      redBtn.classList.toggle('on', onlyRed);
    };
    redBtn.onclick = () => { onlyRed = !onlyRed; draw(); };
    setLayer(key);
    return {
      map,
      setTrees(list) { trees = list || []; draw(); },
      fit() { const b = group.getBounds(); if (b.isValid()) map.fitBounds(b.pad(0.15), {maxZoom: 19}); },
    };
  }

  // Sample trees for demo mode (made-up positions; not a real site).
  function demoTrees() {
    const out = [], c = [3.2, 101.9];
    for (let i = 1; i <= 120; i++) {
      const row = Math.floor((i - 1) / 12), col = (i - 1) % 12;
      out.push({code: 'LG' + String(i).padStart(3, '0'), blockName: row < 5 ? 'Block A' : 'Block B',
        lat: c[0] + row * 0.00008, lng: c[1] + col * 0.00009, variety: i % 3 ? 'Musang King' : 'Black Thorn',
        plantedDate: `${2010 + (i % 9)}-06-01`, status: i === 17 ? 'dead' : 'ok', openProblems: i % 29 === 0 ? 1 : 0,
        season: {tied: 40, harvested: i % 41 === 0 ? 46 : 38}});
    }
    return out;
  }

  window.DPMap = {treeMap, redReasons, demoTrees, LAYERS};
})();
