// Management app (Super Admin and management team): map, tree profiles, batch edit, missing locations, Excel import, settings.
(function () {
  const {$, esc, t, demo} = DP;
  const {treeId, hasLoc, ageYears, locationIssues, readGps} = DPTrees;
  const store = DPStore;
  const ls = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }};

  DP.addWords('zh-Hans', {
    tabMap: '地图', tabTrees: '树', tabLoc: '缺位置', tabImport: '导入 Excel', tabSettings: '设定',
    allSites: '全部的园', trees: '棵', search: '找树号', filterAll: '全部', filterNoVar: '没有品种', filterNoDate: '没有种植日期', filterNoLoc: '位置要补',
    selectAll: '全选这里的 {n} 棵', selected: '选了 {n} 棵', clearSel: '取消选择', apply: '改这 {n} 棵', noChange: '不改',
    stNormal: '正常', stDead: '死树', stReplant: '补种', saved: '存好了', savedN: '改好了 {n} 棵',
    code: '树号', site: '园', alt: '海拔', lat: '纬度', lng: '经度', useGps: '用我现在的位置', gpsReading: '读取 GPS 中…',
    gpsGot: '读到了，误差约 {m} 米', gpsFail: '读不到 GPS，请开定位再试', showOnMap: '在地图上看', save: '存', cancel: '取消',
    locNone: '没有位置', locShared: '跟 {c} 在同一个点', fixLoc: '补位置', locIntro: '这些树的位置要补：没有经纬度的，或者好几棵在同一个点的。站在树旁边按「用我现在的位置」，或手打经纬度。',
    locAllGood: '全部的树都有位置了。', importIntro: '选你的树 GPS Excel。格式照现在的：园名那行写「(代号: XX)」，下面一行是 编号、纬度、经度、海拔。同一页可以有几个园并排。',
    chooseFile: '选 Excel 档案', reading: '读取中…', inFile: '档案里', newTrees: '新的', existing: '已经有', noLocN: '没有位置',
    doImport: '导入', importing: '导入中…', imported: '导入好了：{a} 棵新的，{b} 棵更新位置。', problems: '要看一下的地方',
    importNote: '已经有的树只会更新经纬度和海拔，品种、种植日期、情况不会被改。Excel 里空着的位置不会把原本的位置删掉。',
    varieties: '品种名单', addVariety: '加品种', add: '加', language: '语言', clearDemo: '清空示范资料',
    clearDemoAsk: '清空这个浏览器里的示范资料？', demoImportHint: '示范模式：资料只存在这个浏览器。先到「导入 Excel」导入你的树。',
    years: '岁', noTrees: '还没有树。先到「导入 Excel」导入。', perSite: '每个园', total: '共', mapEmpty: '这个园的树都还没有位置。',
    pickSite: '先选一个园', mustPickSite: '树太多了，请先选一个园再全选。',
  });
  DP.addWords('en', {
    tabMap: 'Map', tabTrees: 'Trees', tabLoc: 'Missing location', tabImport: 'Import Excel', tabSettings: 'Settings',
    allSites: 'All gardens', trees: 'trees', search: 'Find tree no.', filterAll: 'All', filterNoVar: 'No variety', filterNoDate: 'No planted date', filterNoLoc: 'Location to fix',
    selectAll: 'Select all {n} here', selected: '{n} selected', clearSel: 'Clear', apply: 'Change these {n}', noChange: 'No change',
    stNormal: 'Normal', stDead: 'Dead', stReplant: 'Replant', saved: 'Saved', savedN: 'Changed {n} trees',
    code: 'Tree no.', site: 'Garden', alt: 'Altitude', lat: 'Latitude', lng: 'Longitude', useGps: 'Use my location', gpsReading: 'Reading GPS…',
    gpsGot: 'Got it, about {m} m accuracy', gpsFail: 'No GPS. Turn on location and try again.', showOnMap: 'Show on map', save: 'Save', cancel: 'Cancel',
    locNone: 'No location', locShared: 'Same point as {c}', fixLoc: 'Fix location', locIntro: 'These trees need a location: none at all, or several trees on one point. Stand at the tree and press "Use my location", or type it in.',
    locAllGood: 'All trees have a location.', importIntro: 'Choose your tree GPS Excel, in its current layout.',
    chooseFile: 'Choose Excel file', reading: 'Reading…', inFile: 'In file', newTrees: 'New', existing: 'Existing', noLocN: 'No location',
    doImport: 'Import', importing: 'Importing…', imported: 'Imported: {a} new trees, {b} locations updated.', problems: 'Please check',
    importNote: 'Existing trees only get latitude, longitude and altitude updated. Empty cells never delete a saved location.',
    varieties: 'Varieties', addVariety: 'Add variety', add: 'Add', language: 'Language', clearDemo: 'Clear demo data',
    clearDemoAsk: 'Clear the demo data in this browser?', demoImportHint: 'Demo mode: data stays in this browser. Import your trees first.',
    years: 'yrs', noTrees: 'No trees yet. Import them first.', perSite: 'Per garden', total: 'Total', mapEmpty: 'No tree in this garden has a location yet.',
    pickSite: 'Pick a garden first', mustPickSite: 'Too many trees. Pick a garden first.',
  });

  const S = {sites: [], trees: [], settings: {varieties: []}, site: ls.get('dp.site') || '', tab: ls.get('dp.tab') || 'map'};
  let page = null, unsubs = [];
  const siteName = p => (S.sites.find(s => s.id === p) || {}).name || p;
  const sortCode = (a, b) => a.site === b.site ? (a.num || 0) - (b.num || 0) : String(a.site).localeCompare(String(b.site));
  const stLabel = s => t({dead: 'stDead', replant: 'stReplant'}[s] || 'stNormal');
  const toast = msg => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); };
  const siteSelect = (withAll = true) => `<select class="sitesel">${withAll ? `<option value="">${esc(t('allSites'))}</option>` : ''}${
    S.sites.slice().sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.id.localeCompare(b.id)).map(s =>
      `<option value="${esc(s.id)}"${s.id === S.site ? ' selected' : ''}>${esc(s.name)} (${esc(s.id)})</option>`).join('')}</select>`;
  const bindSite = (el, after) => { const s = $('.sitesel', el); if (s) s.onchange = () => { S.site = s.value; ls.set('dp.site', S.site); after(); }; };
  const treesHere = () => S.trees.filter(x => !S.site || x.site === S.site).sort(sortCode);
  const varietyList = () => `<datalist id="varlist">${(S.settings.varieties || []).map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
  async function rememberVariety(v) {
    v = (v || '').trim(); if (!v || (S.settings.varieties || []).includes(v)) return;
    await store.set('settings', 'app', {varieties: [...(S.settings.varieties || []), v]});
  }

  // ---------------- one tree: edit dialog ----------------
  function editTree(tr) {
    const dlg = document.createElement('dialog'); dlg.className = 'sheet';
    dlg.innerHTML = `<form method="dialog" class="form">
      <h2>${esc(tr.code)} <small>${esc(siteName(tr.site))}</small></h2>
      <label>${esc(t('variety'))}<input name="variety" list="varlist" value="${esc(tr.variety || '')}">${varietyList()}</label>
      <label>${esc(t('planted'))}<input name="planted" type="date" value="${esc(tr.planted || '')}"></label>
      <label>${esc(t('status'))}<select name="status">${['normal', 'dead', 'replant'].map(s => `<option value="${s}"${(tr.status || 'normal') === s ? ' selected' : ''}>${esc(stLabel(s))}</option>`).join('')}</select></label>
      <div class="row2"><label>${esc(t('lat'))}<input name="lat" inputmode="decimal" value="${tr.lat ?? ''}"></label>
      <label>${esc(t('lng'))}<input name="lng" inputmode="decimal" value="${tr.lng ?? ''}"></label></div>
      <label>${esc(t('alt'))}<input name="alt" inputmode="decimal" value="${tr.alt ?? ''}"></label>
      <button type="button" class="gps">📍 ${esc(t('useGps'))}</button><p class="hint gpsmsg"></p>
      <div class="btns"><button value="cancel" formnovalidate class="ghost">${esc(t('cancel'))}</button><button value="ok" class="primary">${esc(t('save'))}</button></div></form>`;
    document.body.appendChild(dlg);
    const f = $('form', dlg);
    $('.gps', dlg).onclick = async () => {
      const m = $('.gpsmsg', dlg); m.textContent = t('gpsReading');
      try { const g = await readGps(); f.elements.lat.value = g.lat.toFixed(8); f.elements.lng.value = g.lng.toFixed(8); if (g.alt != null) f.elements.alt.value = g.alt.toFixed(1); m.textContent = t('gpsGot', {m: Math.round(g.acc)}); }
      catch (e) { m.textContent = t('gpsFail'); }
    };
    dlg.addEventListener('close', async () => {
      if (dlg.returnValue === 'ok') {
        const n = v => { const x = parseFloat(String(v).trim()); return isFinite(x) ? x : null; };
        let lat = n(f.elements.lat.value), lng = n(f.elements.lng.value);
        if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) lat = lng = null;
        const data = {variety: f.elements.variety.value.trim() || null, planted: f.elements.planted.value || null, status: f.elements.status.value, lat, lng, alt: n(f.elements.alt.value)};
        await store.set('trees', tr.id, data);
        await rememberVariety(data.variety);
        toast(t('saved'));
      }
      dlg.remove();
    });
    dlg.showModal();
  }

  // ---------------- pages ----------------
  const pages = {};

  pages.map = {
    mount(el) {
      // one garden at a time (a few hundred trees), like Map Notes: thousands of icons at once are slow on phones
      if (!S.sites.some(x => x.id === S.site) && S.sites.length) { S.site = S.sites.slice().sort((a, b) => (a.order ?? 99) - (b.order ?? 99))[0].id; ls.set('dp.site', S.site); }
      el.innerHTML = `<div class="tool">${siteSelect(false)}<span class="cnt"></span></div><div id="map"></div>`;
      this.tm = DPMap.treeMap($('#map', el), {popupExtra: tr => `<div class="pbtn"><button data-edit="${esc(tr.id)}">${esc(t('fixLoc'))} / ✏️</button></div>`});
      $('#map', el).addEventListener('click', e => { const b = e.target.closest('[data-edit]'); if (b) editTree(S.trees.find(x => x.id === b.dataset.edit)); });
      bindSite(el, () => { this.update(); this.tm.fit(); });
      this.update(); this.tm.fit();
    },
    update() {
      const list = treesHere().map(x => ({...x, siteName: siteName(x.site)}));
      this.tm.setTrees(list);
      const on = list.filter(hasLoc).length;
      $('.cnt').textContent = `${on} ${t('trees')}` + (on < list.length ? ` · ${t('locNone')} ${list.length - on}` : '');
    },
  };

  pages.trees = {
    sel: new Set(), q: '', f: '',
    mount(el) {
      el.innerHTML = `<div class="tool">${siteSelect()}<input class="q" type="search" placeholder="${esc(t('search'))}" value="${esc(this.q)}">
        <select class="flt">${[['', 'filterAll'], ['novar', 'filterNoVar'], ['nodate', 'filterNoDate'], ['noloc', 'filterNoLoc']].map(([v, k]) => `<option value="${v}"${this.f === v ? ' selected' : ''}>${esc(t(k))}</option>`).join('')}</select></div>
        <div class="selbar"></div><div class="list"></div><div class="batch" hidden></div>`;
      bindSite(el, () => { this.sel.clear(); this.update(); });
      $('.q', el).oninput = e => { this.q = e.target.value.trim().toUpperCase(); this.update(); };
      $('.flt', el).onchange = e => { this.f = e.target.value; this.update(); };
      $('.list', el).addEventListener('click', e => {
        const cb = e.target.closest('input[type=checkbox]');
        if (cb) { cb.checked ? this.sel.add(cb.value) : this.sel.delete(cb.value); this.bar(); return; }
        const row = e.target.closest('[data-id]'); if (row) editTree(S.trees.find(x => x.id === row.dataset.id));
      });
      this.update();
    },
    shown() {
      const iss = locationIssues(S.trees);
      return treesHere().filter(x => (!this.q || x.code.replace(/\s/g, '').includes(this.q.replace(/\s/g, ''))) &&
        (this.f !== 'novar' || !x.variety) && (this.f !== 'nodate' || !x.planted) && (this.f !== 'noloc' || iss.has(x.id)));
    },
    update() {
      const list = this.shown();
      if (!S.trees.length) { $('.list').innerHTML = `<p class="empty">${esc(t('noTrees'))}</p>`; $('.selbar').innerHTML = ''; return; }
      $('.list').innerHTML = `<table class="tt"><thead><tr><th></th><th>${esc(t('code'))}</th><th>${esc(t('variety'))}</th><th>${esc(t('planted'))}</th><th>${esc(t('age'))}</th><th>${esc(t('status'))}</th><th>GPS</th></tr></thead><tbody>${
        list.map(x => { const a = ageYears(x.planted); return `<tr data-id="${esc(x.id)}"><td><input type="checkbox" value="${esc(x.id)}"${this.sel.has(x.id) ? ' checked' : ''}></td>
          <td><b>${esc(x.code)}</b></td><td>${esc(x.variety || '—')}</td><td>${esc(x.planted || '—')}</td><td>${a == null ? '—' : Math.floor(a) + ' ' + esc(t('years'))}</td>
          <td class="st-${esc(x.status || 'normal')}">${esc(stLabel(x.status))}</td><td>${hasLoc(x) ? '✓' : '<span class="bad">✗</span>'}</td></tr>`; }).join('')}</tbody></table>`;
      this.list = list; this.bar();
    },
    bar() {
      const n = this.sel.size, sb = $('.selbar'), b = $('.batch');
      sb.innerHTML = `<button class="selall">${esc(t('selectAll', {n: this.list.length}))}</button>` + (n ? ` <span>${esc(t('selected', {n}))}</span> <button class="ghost clr">${esc(t('clearSel'))}</button>` : '');
      $('.selall', sb).onclick = () => { this.list.forEach(x => this.sel.add(x.id)); this.update(); };
      if (n) $('.clr', sb).onclick = () => { this.sel.clear(); this.update(); };
      b.hidden = !n; if (!n) { b.innerHTML = ''; return; }
      if ($('form', b)) { $('.primary', b).textContent = t('apply', {n}); return; }
      b.innerHTML = `<form class="bform"><label>${esc(t('variety'))}<input name="variety" list="varlist" placeholder="${esc(t('noChange'))}">${varietyList()}</label>
        <label>${esc(t('planted'))}<input name="planted" type="date"></label>
        <label>${esc(t('status'))}<select name="status"><option value="">${esc(t('noChange'))}</option>${['normal', 'dead', 'replant'].map(s => `<option value="${s}">${esc(stLabel(s))}</option>`).join('')}</select></label>
        <button class="primary">${esc(t('apply', {n}))}</button></form>`;
      $('form', b).onsubmit = async e => {
        e.preventDefault(); const f = e.target, patch = {};
        if (f.elements.variety.value.trim()) patch.variety = f.elements.variety.value.trim();
        if (f.elements.planted.value) patch.planted = f.elements.planted.value;
        if (f.elements.status.value) patch.status = f.elements.status.value;
        if (!Object.keys(patch).length) return;
        await store.updateMany('trees', [...this.sel], patch);
        await rememberVariety(patch.variety);
        toast(t('savedN', {n: this.sel.size})); this.sel.clear(); $('.batch').innerHTML = ''; this.update();
      };
    },
  };

  pages.loc = {
    mount(el) {
      el.innerHTML = `<p class="intro">${esc(t('locIntro'))}</p><div class="tool">${siteSelect()}</div><div class="list"></div>`;
      bindSite(el, () => this.update());
      $('.list', el).addEventListener('click', e => { const r = e.target.closest('[data-id]'); if (r) editTree(S.trees.find(x => x.id === r.dataset.id)); });
      this.update();
    },
    update() {
      const iss = locationIssues(S.trees), list = treesHere().filter(x => iss.has(x.id));
      $('.list').innerHTML = !list.length ? `<p class="empty">${esc(t('locAllGood'))}</p>` :
        `<p>${esc(t('total'))} ${list.length} ${esc(t('trees'))}</p><ul class="cards">${list.map(x => { const i = iss.get(x.id);
          return `<li data-id="${esc(x.id)}"><b>${esc(x.code)}</b> <span class="muted">${esc(siteName(x.site))}</span><br>
            <span class="bad">${esc(i.kind === 'missing' ? t('locNone') : t('locShared', {c: i.with.slice(0, 3).join('、') + (i.with.length > 3 ? '…' : '')}))}</span>
            <button>${esc(t('fixLoc'))}</button></li>`; }).join('')}</ul>`;
      const tab = $(`[data-tab=loc] .badge`); if (tab) tab.textContent = iss.size || '';
    },
  };

  pages.import = {
    mount(el) {
      el.innerHTML = `<p class="intro">${esc(t('importIntro'))}</p><label class="filebtn">${esc(t('chooseFile'))}<input type="file" accept=".xlsx" hidden></label>
        <div class="out"></div>`;
      $('input', el).onchange = e => this.read(e.target.files[0], el);
    },
    update() {},
    async read(file, el) {
      if (!file) return;
      const out = $('.out', el); out.textContent = t('reading');
      let res;
      try { res = await DPExcel.readTreeWorkbook(await file.arrayBuffer()); }
      catch (e) { out.innerHTML = `<p class="bad">${esc(e.message || e)}</p>`; return; }
      const have = new Map(S.trees.map(x => [x.id, x]));
      const rows = res.sites.map(s => ({...s, nNew: s.trees.filter(x => !have.has(treeId(x.code))).length, nNoLoc: s.trees.filter(x => x.lat == null).length}));
      const total = rows.reduce((a, s) => a + s.trees.length, 0);
      out.innerHTML = `<table class="tt"><thead><tr><th>${esc(t('site'))}</th><th>${esc(t('inFile'))}</th><th>${esc(t('newTrees'))}</th><th>${esc(t('existing'))}</th><th>${esc(t('noLocN'))}</th></tr></thead><tbody>${
        rows.map(s => `<tr><td>${esc(s.name)} (${esc(s.prefix)})</td><td>${s.trees.length}</td><td>${s.nNew}</td><td>${s.trees.length - s.nNew}</td><td>${s.nNoLoc || ''}</td></tr>`).join('')}
        <tr class="sum"><td>${esc(t('total'))} ${rows.length}</td><td>${total}</td><td></td><td></td><td></td></tr></tbody></table>
        ${res.problems.length ? `<h3>${esc(t('problems'))}</h3><ul>${res.problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        <p class="hint">${esc(t('importNote'))}</p><button class="primary go">${esc(t('doImport'))}</button>`;
      $('.go', out).onclick = async ev => {
        ev.target.disabled = true; ev.target.textContent = t('importing');
        const siteItems = rows.map((s, i) => ({id: s.prefix, data: {name: s.name, prefix: s.prefix, order: i}}));
        const treeItems = []; let a = 0, b = 0;
        for (const s of rows) for (const x of s.trees) {
          const id = treeId(x.code), old = have.get(id);
          if (!old) { a++; treeItems.push({id, data: {code: x.code, site: s.prefix, num: x.num, lat: x.lat, lng: x.lng, alt: x.alt, status: 'normal'}}); }
          else if (x.lat != null && (old.lat !== x.lat || old.lng !== x.lng || old.alt !== x.alt)) { b++; treeItems.push({id, data: {lat: x.lat, lng: x.lng, alt: x.alt}}); }
        }
        await store.setMany('sites', siteItems);
        await store.setMany('trees', treeItems);
        out.innerHTML = `<p class="good">${esc(t('imported', {a, b}))}</p>`;
      };
    },
  };

  pages.settings = {
    mount(el) {
      const langs = [['zh-Hans', '简体中文'], ['en', 'English'], ['ms', 'Bahasa Melayu']];
      el.innerHTML = `<section class="card"><h3>${esc(t('varieties'))}</h3><div class="chips"></div>
        <form class="addv"><input name="v" placeholder="${esc(t('addVariety'))}"><button>${esc(t('add'))}</button></form></section>
        <section class="card"><h3>${esc(t('language'))}</h3><select class="lang">${langs.map(([v, n]) => `<option value="${v}"${DP.lang === v ? ' selected' : ''}>${n}</option>`).join('')}</select></section>
        ${demo ? `<section class="card"><button class="danger cd">${esc(t('clearDemo'))}</button></section>` : ''}
        <p class="muted">${esc(t('version'))} ${esc(window.APP_VERSION)}</p>`;
      $('.addv', el).onsubmit = async e => { e.preventDefault(); await rememberVariety(e.target.elements.v.value); e.target.reset(); };
      $('.lang', el).onchange = e => { DP.setLang(e.target.value); start(); };
      if (demo) $('.cd', el).onclick = async () => { let ok = true; try { ok = confirm(t('clearDemoAsk')); } catch (e) {} if (ok) await store.clearDemo(); };
      this.update();
    },
    update() {
      const c = $('.chips'); if (!c) return;
      c.innerHTML = (S.settings.varieties || []).map(v => `<span class="chip">${esc(v)} <button data-v="${esc(v)}" aria-label="x">×</button></span>`).join('') || '<span class="muted">—</span>';
      c.onclick = async e => { const b = e.target.closest('[data-v]'); if (b) await store.set('settings', 'app', {varieties: S.settings.varieties.filter(x => x !== b.dataset.v)}); };
    },
  };

  // ---------------- shell ----------------
  const TABS = ['map', 'trees', 'loc', 'import', 'settings'];
  const KEYS = {map: 'tabMap', trees: 'tabTrees', loc: 'tabLoc', import: 'tabImport', settings: 'tabSettings'};
  function go(tab) {
    S.tab = tab; ls.set('dp.tab', tab);
    document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    const el = $('#page'); el.innerHTML = ''; el.className = 'page p-' + tab;
    page = pages[tab]; page.mount(el);
  }
  function start(main) {
    main = main || $('#main');
    main.innerHTML = (demo ? `<div class="demo">${esc(t('demoImportHint'))}</div>` : '') +
      `<nav class="tabs">${TABS.map(k => `<button data-tab="${k}">${esc(t(KEYS[k]))}${k === 'loc' ? ' <span class="badge"></span>' : ''}</button>`).join('')}</nav><div id="page"></div>`;
    $('nav.tabs', main).onclick = e => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); };
    go(TABS.includes(S.tab) ? S.tab : 'map');
    refreshBadge();
  }
  function refreshBadge() { const b = $('[data-tab=loc] .badge'); if (b) { const n = locationIssues(S.trees).size; b.textContent = n || ''; } }

  window.MgmtApp = {
    open(main) {
      unsubs.forEach(u => u()); unsubs = [];
      let ready = false;
      const changed = () => { if (!ready) return; refreshBadge(); page && page.update(); };
      unsubs.push(store.watch('sites', l => { S.sites = l; changed(); }));
      unsubs.push(store.watch('settings', l => { S.settings = l.find(x => x.id === 'app') || {varieties: []}; changed(); }));
      unsubs.push(store.watch('trees', l => {
        S.trees = l.map(x => ({...x, site: x.site || DPTrees.siteOf(x.code)}));
        if (!ready) { ready = true; start(main); } else changed();
      }));
    },
    close() { unsubs.forEach(u => u()); unsubs = []; },
  };
})();
