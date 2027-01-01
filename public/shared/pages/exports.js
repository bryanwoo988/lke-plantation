// Export to Excel / CSV (management and Super Admin only), the export page, and the store import.
// Every export opens one sheet: pick sites, dates and the rest, pick Excel or CSV, then download.
// CSV is UTF-8 with a BOM so Excel shows Chinese correctly.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, empty, ask} = DPUI;
  const L = DPLogic;
  const X = window.PX = {};

  // ---------- writing files ----------
  const safe = s => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').slice(0, 60);
  X.name = (base, ext) => `LKE-${safe(base)}-${DP.today()}.${ext}`;
  const csvCell = v => {
    if (v == null) return '';
    if (typeof v === 'number') return isFinite(v) ? String(v) : '';
    let s = String(v);
    if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-\d+(\.\d+)?$/.test(s))) s = "'" + s;   // keep Excel from reading text as a formula
    return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  X.csvText = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  function saveBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 300000);   // kept a while: the iPhone asks first, and the file is only read after the answer
  }
  X.csv = (name, rows) => saveBlob(name, new Blob([X.csvText(rows)], {type: 'text/csv;charset=utf-8'}));
  // sheets: [{name, rows, widths, red: [[row, col]], headRow}]; csvRows: the flat table for CSV
  X.save = async (format, base, sheets, csvRows) => {
    if (format === 'csv') X.csv(X.name(base, 'csv'), csvRows || sheets[0].rows);
    else await DPExcel.download(X.name(base, 'xlsx'), sheets);
  };
  const ymdOf = ms => ms ? DP.ymd(new Date(DP.toMs(ms))) : '';
  const hm = ms => { if (!ms) return ''; const d = new Date(DP.toMs(ms)); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const dtOf = ms => ms ? ymdOf(ms) + ' ' + hm(ms) : '';
  const numOr = v => v == null || v === '' || isNaN(+v) ? '' : +v;

  // ---------- pickers used inside the export sheets ----------
  // many-of: nothing picked means "all"
  function multi(box, items, init, onChange) {
    let sel = new Set((init || []).filter(v => items.some(i => i.v === v)));
    const draw = () => {
      box.innerHTML = `<button type="button" class="chip sm ${sel.size ? '' : 'on'}" data-all>${esc(t('tc_all'))}</button>` +
        items.map(i => `<button type="button" class="chip sm ${sel.has(i.v) ? 'on' : ''}" data-v="${esc(i.v)}">${esc(i.label)}</button>`).join('');
    };
    box.classList.add('msel');
    box.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-all')) sel.clear();
      else { const v = b.dataset.v; sel.has(v) ? sel.delete(v) : sel.add(v); if (sel.size === items.length) sel.clear(); }
      draw(); onChange && onChange();
    };
    draw();
    return {get: () => sel.size ? items.filter(i => sel.has(i.v)).map(i => i.v) : items.map(i => i.v), all: () => !sel.size, picked: () => [...sel]};
  }
  // date range with quick picks
  function range(box, preset = '30', val = null) {
    const quick = [['30', 'tc_r30'], ['year', 'x_thisYear'], ['last', 'x_lastYear'], ['all', 'tc_all']];
    box.innerHTML = `<div class="chips wrap" data-q>${quick.map(([k, l]) => `<button type="button" class="chip sm" data-k="${k}">${esc(t(l))}</button>`).join('')}</div>
      <div class="drange"><label class="field"><span>${esc(t('x_from'))}</span><input type="date" data-f max="${DP.today()}"></label><label class="field"><span>${esc(t('x_to'))}</span><input type="date" data-t max="${DP.today()}"></label></div>`;
    const f = $('[data-f]', box), to = $('[data-t]', box);
    const set = k => {
      const y = new Date().getFullYear(), d = new Date(); d.setDate(d.getDate() - 29);
      if (k === '30') { f.value = DP.ymd(d); to.value = DP.today(); }
      if (k === 'year') { f.value = `${y}-01-01`; to.value = DP.today(); }
      if (k === 'last') { f.value = `${y - 1}-01-01`; to.value = `${y - 1}-12-31`; }
      if (k === 'all') { f.value = ''; to.value = ''; }
      $$('[data-k]', box).forEach(b => b.classList.toggle('on', b.dataset.k === k));
    };
    $('[data-q]', box).onclick = e => { const b = e.target.closest('[data-k]'); if (b) set(b.dataset.k); };
    [f, to].forEach(i => i.onchange = () => $$('[data-k]', box).forEach(b => b.classList.remove('on')));
    set(preset);
    if (val && (val.from || val.to)) { f.value = val.from || ''; to.value = val.to || ''; $$('[data-k]', box).forEach(b => b.classList.remove('on')); }
    return {get: () => { let a = f.value || '', b = to.value || ''; if (a && b && a > b) [a, b] = [b, a]; return {from: a, to: b}; }};
  }
  X.ui = {multi, range, field: (...a) => field(...a), siteItems: () => siteItems()};   // for an export written elsewhere (pages/weather.js)
  const siteItems = () => App.mySitesInOrder().map(s => ({v: s, label: App.siteName(s)}));
  const field = (label, inner, hint = '') => `<div class="fieldcol"><b>${esc(label)}</b>${inner}${hint ? `<small class="muted">${esc(hint)}</small>` : ''}</div>`;
  const dateWhere = (from, to) => [...(from ? [['date', '>=', from]] : []), ...(to ? [['date', '<=', to]] : [])];
  // the tasks of one garden, also the tasks that cover several gardens with this one among them
  async function tasksOf(site, from, to) {
    const [a, b] = await Promise.all([DPStore.list('tasks', {where: [['site', '==', site], ...dateWhere(from, to)]}),
      DPStore.list('tasks', {where: [['sites', 'array-contains', site], ...dateWhere(from, to)]}).catch(() => [])]);
    const m = new Map(); [...a, ...b].forEach(x => m.set(x.id, x)); return [...m.values()];
  }
  // in a task over several gardens, each tree row belongs to the garden of its tree
  const rowHere = (tk, e, site) => L.taskSites(tk).length < 2 || L.siteOfTree(e.tree) === site;

  // the export sheet: fields + Excel/CSV + Export button. run(sheet, format) returns the number of rows written.
  const FMT = {xlsx: 'Excel (.xlsx)', csv: 'CSV', kml: 'KML'};
  // the same export without the sheet, for 「问我」 (pages/ask.js): ctx = what the sheet's choices would be. Returns the number of rows.
  let taken = null;
  X.direct = async (kind, ctx, format = 'xlsx') => {
    const o = taken = {}; try { X[kind]({}); } finally { taken = null; }
    const n = await o.run(ctx, format); if (n) App.audit('export', o.title, {n, format, ask: true});
    return n;
  };
  X.open = ({title, sub = '', body, init, run, lead = '', formats = ['xlsx', 'csv']}) => {
    if (taken) { Object.assign(taken, {title, run}); return null; }
    let format = DP.ls.get('dp.xfmt') || 'xlsx'; if (!formats.includes(format)) format = formats[0];
    const s = sheet({title, sub, wide: true, body: `${lead ? `<p class="muted">${esc(lead)}</p>` : ''}${body}
      ${field(t('x_format'), `<div class="seg" data-fmt>${formats.map((f, i) => `<button type="button" data-f="${f}">${i ? '' : icon('download')}${FMT[f]}</button>`).join('')}</div><small class="muted" data-fhint></small>`)}`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go>${icon('download')}${esc(t('x_export'))}</button>`});
    const fb = () => { $$('[data-fmt] [data-f]', s.el).forEach(b => b.classList.toggle('on', b.dataset.f === format)); s.q('[data-fhint]').textContent = t(format === 'kml' ? 'x_kmlHint' : 'x_csvHint'); };
    s.q('[data-fmt]').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { format = b.dataset.f; DP.ls.set('dp.xfmt', format); fb(); } };
    fb();
    const ctx = init ? init(s) : {};
    const go = s.q('[data-go]');
    go.onclick = async () => {
      const keep = go.innerHTML; go.disabled = true; go.innerHTML = `<span class="spin sm"></span>${esc(t('x_working'))}`;
      try {
        const n = await run(ctx, format);
        if (!n) { toast(t('x_none'), true); return; }
        App.audit('export', title, {n, format});
        toast(t('x_done', {n: fmt.n(n)})); s.close();
      } catch (e) { console.warn(e); toast(t('netErr'), true); }
      finally { go.disabled = false; go.innerHTML = keep; }
    };
    return s;
  };
  // export of a list already on screen (people): just Excel or CSV
  X.quick = ({title, sub, run, formats}) => X.open({title, sub, body: '', run, formats});

  // ---------- KML (Google Earth, Google My Maps, most GPS apps) ----------
  const TREE_STYLE = {t_normal: '#2fae6f', t_replant: '#f5a524', t_dead: '#8a8f98'};
  // groups: [{site, trees}]; blockIds: only these blocks (null = all of the garden's). Returns the number of places written.
  X.treesKml = (base, groups, blockIds = null) => {
    let n = 0;
    const folders = groups.map(({site, trees}) => {
      const blocks = App.blocksOf(site).filter(b => b.poly && b.poly.length > 2 && (!blockIds || blockIds.includes(b.id)));
      const pts = trees.filter(x => !x.deleted && DPTrees.hasLoc(x)).sort((a, b) => (a.n || 0) - (b.n || 0) || a.id.localeCompare(b.id)).map(x => ({
        name: L.treeCode(x.id), lat: x.lat, lng: x.lng, alt: x.alt, style: 't_' + (TREE_STYLE['t_' + x.status] ? x.status : 'normal'),
        desc: [x.variety ? `${t('variety')}: ${L.varName(x.variety)}` : '', x.planted ? `${t('planted')}: ${x.planted}` : '', x.block ? `${t('block')}: ${App.blockName(x.block)}` : '', `${t('status')}: ${t('ts_' + (x.status || 'normal'))}`].filter(Boolean).join('\n'),
        data: {variety: x.variety || '', planted: x.planted || '', block: App.blockName(x.block) || '', status: x.status || 'normal'}}));
      n += pts.length + blocks.length;
      return {name: `${App.siteName(site)} (${site})`, folders: [
        ...(blocks.length ? [{name: t('blocks'), polys: blocks.map(b => ({name: b.name, poly: b.poly, color: DPMap.blockColor(b), desc: `${(L.polyArea(b.poly) / 4046.86).toFixed(2)} ${t('acre')}`}))}] : []),
        ...(pts.length ? [{name: t('trees'), points: pts}] : [])]};
    }).filter(f => f.folders.length);
    if (!n) return 0;
    DPGeo.download(X.name(base, 'kml'), DPGeo.kml(`LKE · ${base}`, folders, TREE_STYLE));
    return n;
  };

  // ---------- measurements ----------
  X.measure = (pre = {}) => X.open({title: t('x_measure'), lead: t('x_measureD'),
    body: field(t('sites'), '<div data-sites></div>') + field(t('x_soilItems'), '<div data-items></div>') + field(t('x_dates'), '<div data-range></div>'),
    init: s => ({sites: multi(s.q('[data-sites]'), siteItems(), pre.sites || (pre.site ? [pre.site] : [])),
      items: multi(s.q('[data-items]'), (App.settings.measureItems || []).map(i => ({v: i.id, label: i.name + (i.unit ? ` (${i.unit})` : '')}))),
      range: pre.fixed ? range(s.q('[data-range]'), 'all', {from: pre.from, to: pre.to}) : range(s.q('[data-range]'), 'year')}),
    async run(c, format) {
      const items = (App.settings.measureItems || []).filter(i => c.items.get().includes(i.id)), {from, to} = c.range.get();
      let list = [];
      for (const site of c.sites.get()) list = list.concat((await DPStore.list('measurements', {where: [['site', '==', site], ...dateWhere(from, to)], order: ['date', 'desc']})).filter(r => !r.deleted));
      list.sort((a, b) => (a.date || '').localeCompare(b.date || '') || App.siteName(a.site).localeCompare(App.siteName(b.site)) || App.blockName(a.block).localeCompare(App.blockName(b.block), undefined, {numeric: true}));
      const out = (it, v) => (it.min != null && it.min !== '' && +v < +it.min) || (it.max != null && it.max !== '' && +v > +it.max);
      const rng = it => it.min != null || it.max != null ? `${it.min ?? ''}–${it.max ?? ''}` : '';
      const wide = [[t('date'), t('site'), t('block'), ...items.map(i => i.name + (i.unit ? ` (${i.unit})` : '')), t('by'), t('note'), t('x_time')]], wred = [];
      const long = [[t('date'), t('x_time'), t('site'), t('block'), t('x_param'), t('x_value'), t('unit'), t('normalRange'), t('status'), t('by'), t('note')]], lred = [];
      for (const r of list) {
        const vals = items.map(i => (r.values || {})[i.id]);
        if (!vals.some(v => v != null && v !== '')) continue;
        vals.forEach((v, k) => { if (v != null && v !== '' && out(items[k], v)) wred.push([wide.length, 3 + k]); });
        wide.push([r.date || '', App.siteName(r.site), App.blockName(r.block), ...vals.map(numOr), App.userName(r.by), r.note || '', dtOf(r.at)]);
        items.forEach((it, k) => {
          const v = vals[k]; if (v == null || v === '') return;
          const bad = out(it, v); if (bad) lred.push([long.length, 5], [long.length, 8]);
          long.push([r.date || '', dtOf(r.at), App.siteName(r.site), App.blockName(r.block), it.name, numOr(v), it.unit || '', rng(it), rng(it) ? t(bad ? 'tc_out' : 'tc_ok') : '', App.userName(r.by), r.note || '']);
        });
      }
      if (long.length < 2) return 0;
      await X.save(format, t('x_measure'), [{name: t('readings'), rows: wide, red: wred, widths: [12, 14, 12, ...items.map(() => 11), 14, 24, 17]}, {name: t('x_long'), rows: long, red: lred, widths: [12, 17, 14, 12, 14, 10, 8, 12, 12, 14, 24]}], long);
      return long.length - 1;
    }});

  // ---------- trees (same layout as the tree import, so it can go back in) ----------
  const IMPORT_HEAD = () => DP.lang === 'zh-Hans' ? ['编号', '纬度', '经度', '海拔', '品种', '种植日期'] : DP.lang === 'zh-Hant' ? ['編號', '緯度', '經度', '海拔', '品種', '種植日期'] : ['Tree', 'Lat', 'Lng', 'Alt', 'Variety', 'Planted'];
  const seasonName = (key, ss) => { const s = ss.find(x => x.key === key); if (s) return L.seasonLabel(s); if (/-x$/.test(key)) return key.slice(0, 4); return L.seasonLabel(L.manualSeason(key)); };
  const seasonSort = (key, ss) => { const s = ss.find(x => x.key === key); return s ? s.start : /-x$/.test(key) ? key.slice(0, 4) + '-12-31' : L.manualSeason(key).start + '-' + key; };
  async function harvestBySeason(site) {
    const [tasks, ss, manual] = await Promise.all([tasksOf(site), PC.seasons(site), DPStore.list('manualSeasons', {where: [['site', '==', site]]})]);
    const y = L.yieldByTree(tasks.filter(x => x.type === 'tie' || x.type === 'harvest').map(x => L.taskSites(x).length < 2 ? x : {...x, entries: Object.fromEntries(Object.entries(x.entries || {}).filter(([, e]) => rowHere(x, e, site)))}), {[site]: ss}, manual);
    const cols = new Map();   // label -> sort key
    const per = {};
    for (const [tree, by] of Object.entries(y)) for (const [k, v] of Object.entries(by)) {
      const lab = seasonName(k, ss); if (!cols.has(lab)) cols.set(lab, seasonSort(k, ss));
      const p = per[tree] || (per[tree] = {}); p[lab] = (p[lab] || 0) + (v.harvested || 0);
    }
    return {labels: [...cols.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))).map(x => x[0]), per};
  }
  X.trees = (pre = {}) => X.open({title: t('x_trees'), lead: t('x_treesD'),
    body: field(t('sites'), '<div data-sites></div>') + field(t('blocks'), '<div data-blocks></div>', t('x_blocksHint')) +
      `<label class="switch"><input type="checkbox" data-seasons checked><span></span>${esc(t('x_seasons'))}</label><div class="note">${icon('info')}<span>${esc(t('x_roundtrip'))}</span></div>`,
    init: s => {
      const c = {};
      const blocks = () => { const ss = c.sites.picked(); const box = s.q('[data-blocks]'); if (ss.length === 1 && App.blocksOf(ss[0]).length) { c.blocks = multi(box, App.blocksOf(ss[0]).map(b => ({v: b.id, label: b.name})), pre.blocks || []); } else { c.blocks = null; box.innerHTML = `<span class="muted sm">${esc(t('allBlocks'))}</span>`; } };
      c.sites = multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : [], blocks); blocks();
      c.seasons = s.q('[data-seasons]');
      return c;
    },
    formats: ['xlsx', 'csv', 'kml'],
    async run(c, format) {
      const sites = c.sites.get(), withS = c.seasons.checked, onlyBlocks = c.blocks && !c.blocks.all() ? c.blocks.get() : null;
      if (format === 'kml') {
        const groups = []; for (const site of sites) groups.push({site, trees: (await PC.trees(site)).filter(x => !x.deleted && (!onlyBlocks || onlyBlocks.includes(x.block)))});
        return X.treesKml(t('x_trees'), groups, onlyBlocks);
      }
      const H = IMPORT_HEAD(), extra = [t('block'), t('status'), t('x_missingLoc'), t('girthCm')];
      const sheets = [], flatHead = [H[0], t('site'), t('block'), H[1], H[2], H[3], H[4], H[5], t('status'), t('x_missingLoc'), t('girthCm')], flat = [];
      const flatSeason = new Map(); let n = 0;
      for (const site of sites) {
        let trees = (await PC.trees(site)).filter(x => !x.deleted);
        if (onlyBlocks) trees = trees.filter(x => onlyBlocks.includes(x.block));
        if (!trees.length) continue;
        const hs = withS ? await harvestBySeason(site) : {labels: [], per: {}};
        hs.labels.forEach(l => { if (!flatSeason.has(l)) flatSeason.set(l, flatSeason.size); });
        const sh = `${t('harvested')}`;
        const rows = [[`${App.siteName(site)} (代号: ${site})`], [...H, ...extra, ...hs.labels.map(l => `${l} ${sh}`)]];
        for (const x of trees) {
          const miss = !DPTrees.hasLoc(x);
          const base = [L.treeCode(x.id), miss ? '' : numOr(x.lat), miss ? '' : numOr(x.lng), numOr(x.alt), x.variety || '', x.planted || ''];
          rows.push([...base, App.blockName(x.block), t('ts_' + (x.status || 'normal')), miss ? t('noLocation') : '', numOr(x.girth), ...hs.labels.map(l => (hs.per[x.id] || {})[l] || '')]);
          flat.push({row: [base[0], App.siteName(site), App.blockName(x.block), base[1], base[2], base[3], base[4], base[5], t('ts_' + (x.status || 'normal')), miss ? t('noLocation') : '', numOr(x.girth)], s: hs.per[x.id] || {}});
          n++;
        }
        sheets.push({name: (App.siteName(site) || site).slice(0, 28), rows, headRow: 1, widths: [10, 12, 12, 8, 16, 12, 12, 10, 12, 10, ...hs.labels.map(() => 14)]});
      }
      if (!n) return 0;
      const labs = [...flatSeason.keys()];
      const csv = [[...flatHead, ...labs.map(l => `${l} ${t('harvested')}`)], ...flat.map(f => [...f.row, ...labs.map(l => f.s[l] || '')])];
      await X.save(format, t('x_trees'), sheets, csv);
      return n;
    }});

  // ---------- harvest and fruit tying records ----------
  X.harvest = (pre = {}) => X.open({title: t('x_harvest'), lead: t('x_harvestD'),
    body: field(t('sites'), '<div data-sites></div>') + field(t('x_dates'), '<div data-range></div>') +
      field(t('kind'), `<div class="seg" data-ty><button type="button" data-v="harvest" class="on">${esc(App.typeName('harvest'))}</button><button type="button" data-v="tie">${esc(App.typeName('tie'))}</button><button type="button" data-v="both">${esc(t('x_kindBoth'))}</button></div>`) +
      `<label class="field"><span>${esc(t('x_treeFilter'))}</span><input data-tree placeholder="AX 12"></label>`,
    init: s => {
      const c = {sites: multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : []), range: range(s.q('[data-range]'), 'year'), ty: 'harvest', tree: s.q('[data-tree]')};
      s.q('[data-ty]').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; c.ty = b.dataset.v; $$('[data-ty] button', s.el).forEach(x => x.classList.toggle('on', x === b)); };
      return c;
    },
    async run(c, format) {
      const {from, to} = c.range.get(), types = c.ty === 'both' ? ['tie', 'harvest'] : [c.ty];
      const q = c.tree.value.trim().toUpperCase().replace(/\s+/g, '');
      const head = [t('date'), t('x_season'), t('site'), t('block'), t('treeNo'), t('variety'), t('kind'), t('x_count'), t('by'), t('status'), t('note'), t('x_flags')];
      const rows = [head], per = {};
      for (const site of c.sites.get()) {
        // rows go by the day they were recorded, and a task may have started up to MAX_DAYS before that
        const [tasks, ss] = await Promise.all([tasksOf(site, from && DP.addDays(from, -L.MAX_DAYS), to), PC.seasons(site)]);
        await PC.trees(site);
        for (const tk of tasks) {
          if (tk.status === 'cancelled' || !types.includes(tk.type)) continue;
          for (const e of L.entryList(tk)) {
            if (!e.tree || !(e.count > 0) || !rowHere(tk, e, site)) continue;
            const ed = e.date || tk.date; if ((from && ed < from) || (to && ed > to)) continue;
            const code = L.treeCode(e.tree); if (c.only ? !c.only.has(e.tree) : q && !code.replace(/\s+/g, '').includes(q)) continue;
            const d = e.date || tk.date, s = L.seasonOf(ss, d), tr = PC.treeNow(site, e.tree) || {};
            const flags = (e.checks || []).map(k => t('chk_' + k.kind)).join('、');
            rows.push([d, s ? L.seasonLabel(s) : '', App.siteName(site), App.blockName(tr.block || tk.block), code, e.variety || tr.variety || '', App.typeName(tk.type), +e.count, App.userName(e.by), t('st_' + L.stShow(tk.status)), e.eremark || '', flags]);
            const p = per[e.tree] || (per[e.tree] = {code, site: App.siteName(site), block: App.blockName(tr.block), variety: tr.variety || '', tie: 0, harvest: 0});
            p[tk.type] += +e.count;
          }
        }
      }
      if (rows.length < 2) return 0;
      const body = rows.slice(1).sort((a, b) => a[0].localeCompare(b[0]) || a[2].localeCompare(b[2]) || a[4].localeCompare(b[4], undefined, {numeric: true}));
      const red2 = []; body.forEach((r, i) => { if (r[11]) red2.push([i + 1, 11]); });
      const sum = [[t('treeNo'), t('site'), t('block'), t('variety'), App.typeName('tie'), App.typeName('harvest')], ...Object.values(per).sort((a, b) => a.code.localeCompare(b.code, undefined, {numeric: true})).map(p => [p.code, p.site, p.block, p.variety, p.tie, p.harvest])];
      await X.save(format, t('x_harvest'), [{name: t('x_harvest'), rows: [head, ...body], red: red2, widths: [12, 14, 14, 12, 10, 16, 10, 8, 14, 10, 20, 16]}, {name: t('x_perTree'), rows: sum, widths: [10, 14, 12, 16, 10, 10]}], [head, ...body]);
      return body.length;
    }});

  // what was filled in when the task was sent (built-in fields and the template's own fields), as one cell
  const filled = tk => { const ty = App.typeOf(tk.type), v = tk.values || {}; if (!ty) return '';
    const own = L.customOf(ty).filter(c => v[L.cfKey(c)] != null && v[L.cfKey(c)] !== '').map(c => L.cfName(ty, c) + ': ' + v[L.cfKey(c)]);
    const std = (L.TASK_FIELDS[ty.kind] || []).filter(f => !['photo', 'percent'].includes(f) && v[f] != null && v[f] !== '').map(f => t('f_' + f) + ': ' + (f === 'weather' ? t('w_' + v[f]) : f === 'product' ? ((App.stockItems || []).find(i => i.id === v[f]) || {name: v[f]}).name : v[f]));
    return [...std.filter(x => !x.startsWith(t('f_remark'))), ...own, ...std.filter(x => x.startsWith(t('f_remark')))].join('；'); };
  // ---------- work records (who did what, where, when) ----------
  X.work = (pre = {}) => X.open({title: t('x_work'), lead: t('x_workD'),
    body: field(t('sites'), '<div data-sites></div>') + field(t('x_dates'), '<div data-range></div>') +
      `<label class="field"><span>${esc(t('person'))}</span><select data-who><option value="">${esc(t('x_allPeople'))}</option>${App.users.filter(u => !u.deleted).sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(u => `<option value="${esc(u.id)}">${esc(u.name)} · ${esc(L.roleLabel(u, App.settings))}</option>`).join('')}</select></label>` +
      field(t('x_types'), '<div data-types></div>'),
    init: s => ({sites: multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : []), range: range(s.q('[data-range]'), '30'), who: s.q('[data-who]'),
      types: multi(s.q('[data-types]'), App.types.map(ty => ({v: ty.id, label: L.typeName(ty)})))}),
    async run(c, format) {
      const {from, to} = c.range.get(), who = c.who.value, types = c.types.get();
      const head = [t('date'), t('dueDate'), t('x_onTime'), t('kind'), t('site'), t('block'), t('x_people'), t('status'), t('start'), t('finish'), t('x_minutes'), t('trees'), t('x_count'), t('x_flags'), t('note'), t('x_filled')];
      const shead = [t('date'), t('kind'), t('site'), t('block'), t('person'), t('start'), t('finish'), t('x_minutes'), t('x_inBlock'), t('x_flags')];
      const rows = [head], srows = [shead], red = [], sred = [];
      const flagName = f => f === 'outside' ? t('notInBlock') : t('chk_' + f), seenTk = new Set();
      for (const site of c.sites.get()) {
        const tasks = (await tasksOf(site, from, to)).filter(x => !seenTk.has(x.id) && (!c.only || c.only.has(x.id)));   // a task over several gardens is listed once
        tasks.forEach(x => seenTk.add(x.id));
        for (const tk of tasks.sort((a, b) => (a.date || '').localeCompare(b.date || ''))) {
          if (!types.includes(tk.type) || tk.imported) continue;   // imported past yield is not work done
          const ss = L.sessionList(tk), es = L.entryList(tk);
          const people = [...new Set([...(tk.assignees || []), ...ss.map(s => s.by), ...es.map(e => e.by)].filter(Boolean))];
          if (who && !people.includes(who)) continue;
          const mine = s => !who || s.by === who;
          const st0 = ss.filter(mine).map(s => s.startAt).filter(Boolean), en0 = ss.filter(mine).map(s => s.endAt).filter(Boolean);
          const mins = ss.filter(mine).reduce((a, s) => a + (s.startAt && s.endAt ? (s.endAt - s.startAt) / 6e4 : 0), 0);
          const ent = es.filter(e => !who || e.by === who);
          const flags = L.taskFlags(tk).map(flagName).join('、');
          const ts = L.timeState(tk); if (flags) red.push([rows.length, 13]); if (ts === 'overdue' || ts === 'late') red.push([rows.length, 2]);
          rows.push([tk.date || '', L.dueOf(tk), ts === 'overdue' || ts === 'late' || ts === 'ontime' ? t('ts_' + ts) : '', App.typeName(tk.type), App.taskSiteNames(tk), App.blockName(tk.block), people.map(App.userName).join('、'), t('st_' + L.stShow(tk.status)),
            st0.length ? hm(Math.min(...st0)) : '', en0.length ? hm(Math.max(...en0)) : '', mins ? Math.round(mins) : '', new Set(ent.map(e => e.tree)).size || '', ent.reduce((a, e) => a + (+e.count || 0), 0) || '', flags, tk.remark || tk.note || '', filled(tk)]);
          for (const s of ss.filter(mine)) {
            const sf = L.sessionFlags(tk, s).map(f => f === 'startNear' ? t('x_nearBlock') : t('notInBlock')).join('、');
            if (sf) sred.push([srows.length, 9]);
            srows.push([ymdOf(s.startAt) || tk.date || '', App.typeName(tk.type), App.taskSiteNames(tk), App.blockName(tk.block), App.userName(s.by), hm(s.startAt), hm(s.endAt), s.startAt && s.endAt ? Math.round((s.endAt - s.startAt) / 6e4) : '', s.startBlock ? App.blockName(s.startBlock.block) : (s.startGps ? '' : t('noGps')), sf]);
          }
        }
      }
      if (rows.length < 2) return 0;
      const sheets = [{name: t('x_tasksSheet'), rows, red, widths: [12, 12, 12, 12, 14, 12, 24, 10, 8, 8, 8, 8, 8, 18, 24, 36]}];
      if (srows.length > 1) sheets.push({name: t('x_sessionsSheet'), rows: srows, red: sred, widths: [12, 12, 14, 12, 16, 8, 8, 8, 14, 18]});
      await X.save(format, t('x_work'), sheets, rows);
      return rows.length - 1;
    }});

  // ---------- problem trees ----------
  X.problems = (pre = {}) => X.open({title: t('x_problems'), lead: t('x_problemsD'), formats: ['xlsx', 'csv', 'kml'],
    body: field(t('sites'), '<div data-sites></div>') + field(t('status'), `<div class="seg" data-ps><button type="button" data-v="open" class="on">${esc(t('x_openOnly'))}</button><button type="button" data-v="all">${esc(t('tc_all'))}</button></div>`),
    init: s => { const c = {sites: multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : []), ps: 'open'}; s.q('[data-ps]').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; c.ps = b.dataset.v; $$('[data-ps] button', s.el).forEach(x => x.classList.toggle('on', x === b)); }; return c; },
    async run(c, format) {
      const head = [t('x_reported'), t('site'), t('block'), t('treeNo'), t('x_kind'), t('note'), t('status'), t('by'), t('x_daysOpen'), t('x_resolvedAt'), t('ps_resolved')], rows = [head];
      let all = [];
      for (const site of c.sites.get()) { await PC.trees(site); all = all.concat((await DPStore.list('problems', {where: [['site', '==', site]]})).filter(x => !x.deleted && (!c.only || c.only.has(x.id)) && (c.ps === 'all' || x.status !== 'resolved'))); }
      all.sort((a, b) => (DP.toMs(a.at) || 0) - (DP.toMs(b.at) || 0));
      if (format === 'kml') {
        const folders = c.sites.get().map(site => ({name: `${App.siteName(site)} (${site})`, points: all.filter(x => x.site === site).map(x => {
          const tr = x.tree ? PC.treeNow(x.site, x.tree) || {} : {}, at = DPTrees.hasLoc(tr) ? tr : DPTrees.hasLoc(x) ? x : null; if (!at) return null;
          return {name: [x.tree ? L.treeCode(x.tree) : '', problemKindName(x.kind)].filter(Boolean).join(' · '), lat: at.lat, lng: at.lng, style: x.status === 'resolved' ? 'p_done' : 'p_open',
            desc: [x.note || '', `${t('status')}: ${t('ps_' + x.status)}`, `${t('x_reported')}: ${dtOf(x.at)} · ${App.userName(x.by)}`, x.resolvedAt ? `${t('x_resolvedAt')}: ${dtOf(x.resolvedAt)}` : ''].filter(Boolean).join('\n')};
        }).filter(Boolean)})).filter(f => f.points.length);
        const n = folders.reduce((a, f) => a + f.points.length, 0); if (!n) return 0;
        DPGeo.download(X.name(t('x_problems'), 'kml'), DPGeo.kml(`LKE · ${t('x_problems')}`, folders, {p_open: '#e5484d', p_done: '#2fae6f'}));
        return n;
      }
      for (const x of all) {
        const tr = x.tree ? PC.treeNow(x.site, x.tree) || {} : {}, end = x.status === 'resolved' ? DP.toMs(x.resolvedAt) : Date.now();
        rows.push([dtOf(x.at), App.siteName(x.site), App.blockName(x.block || tr.block), x.tree ? L.treeCode(x.tree) : '', problemKindName(x.kind), x.note || '', t('ps_' + x.status), App.userName(x.by), x.at ? Math.max(0, Math.floor((end - DP.toMs(x.at)) / 864e5)) : '', dtOf(x.resolvedAt), x.resolvedBy ? App.userName(x.resolvedBy) : '']);
      }
      if (rows.length < 2) return 0;
      await X.save(format, t('x_problems'), [{name: t('x_problems'), rows, widths: [17, 14, 12, 10, 16, 30, 10, 14, 10, 17, 14]}], rows);
      return rows.length - 1;
    }});

  // ---------- trees without a location ----------
  X.noLoc = (pre = {}) => X.open({title: t('x_noLoc'), lead: t('x_noLocD'),
    body: field(t('sites'), '<div data-sites></div>'),
    init: s => ({sites: multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : [])}),
    async run(c, format) {
      const rows = [[t('treeNo'), t('site'), t('block'), t('variety'), t('planted'), t('x_issue')]];
      for (const site of c.sites.get()) {
        const trees = (await PC.trees(site)).filter(x => !x.deleted), iss = DPTrees.locationIssues(trees);
        for (const x of trees) { const i = iss.get(x.id); if (!i) continue; rows.push([L.treeCode(x.id), App.siteName(site), App.blockName(x.block), x.variety || '', x.planted || '', i.kind === 'missing' ? t('locMissing') : i.kind === 'far' ? t('locFar', {km: i.km}) : t('locShared', {w: i.with.join('、')})]); }
      }
      if (rows.length < 2) return 0;
      await X.save(format, t('x_noLoc'), [{name: t('x_noLoc'), rows, widths: [10, 14, 12, 16, 12, 30]}], rows);
      return rows.length - 1;
    }});

  // ---------- store: template, export, import ----------
  const STOCK_COLS = () => [t('itemName'), t('kind'), t('unit'), t('lowAlert'), t('recipe'), t('x_qtyIn'), t('x_siteCode'), t('date'), t('note'), t('supplier')];
  const kindText = k => window.stockKindName ? stockKindName(k) : t('k_' + (k || 'other'));
  const kindList = () => App.settings.stockKinds || ['fertilizer', 'pesticide', 'other'];
  X.stock = () => X.open({title: t('x_stock'), lead: t('x_stockD'), body: '',
    async run(c, format) {
      const moves = (await DPStore.list('stockMoves', {})).filter(m => !m.deleted), sites = App.mySites();
      const tot = L.stockBalance(moves, App.stockItems), bal = Object.fromEntries(sites.map(s => [s, L.stockBalance(moves, App.stockItems, s)]));
      const rows = [[...STOCK_COLS(), t('x_current'), ...sites.map(s => `${t('x_current')} · ${App.siteName(s)} (${s})`)]], red = [];
      for (const i of App.stockItems) {
        const low = i.low != null && i.low !== '' && (tot[i.id] || 0) <= +i.low; if (low) red.push([rows.length, 10]);
        rows.push([i.name, kindText(i.kind), unitName(i.unit || ''), numOr(i.low), i.recipe || '', '', '', '', '', '', tot[i.id] || 0, ...sites.map(s => bal[s][i.id] || 0)]);
      }
      if (rows.length < 2) return 0;
      const cus = App.settings.stockCustom || [];
      const hist = [[t('date'), t('x_inOut'), t('itemName'), t('quantity'), t('unit'), t('site'), t('block'), t('sf_supplier'), t('sf_person'), ...cus.map(c => c.name), t('note'), t('by'), t('x_time'), t('x_edited')]];
      for (const m of moves.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0))) {
        const i = App.stockItems.find(x => x.id === m.item) || {name: '?'};
        hist.push([m.date || '', t(m.dir === 'in' ? 'stockIn' : 'stockOut'), i.name, m.dir === 'in' ? +m.qty || 0 : -(+m.qty || 0), unitName(i.unit || ''), m.site ? App.siteName(m.site) : '', m.block ? App.blockName(m.block) : '', m.supplier || '', m.person ? App.userName(m.person) : '', ...cus.map(c => (m.extra || {})[c.id] || ''), m.note || (m.task ? t('fromTask') : ''), App.userName(m.by), dtOf(m.at), m.edits && m.edits.length ? dtOf(m.edits[m.edits.length - 1].at) : '']);
      }
      await X.save(format, t('x_stock'), [{name: t('x_stock'), rows, red, widths: [20, 10, 8, 12, 26, 12, 12, 12, 20, 16, 12, ...sites.map(() => 14)]}, {name: t('x_history'), rows: hist, widths: [12, 8, 20, 10, 8, 16, 14, 18, 14, ...cus.map(() => 14), 24, 14, 17, 17]}, guideSheet()], rows);
      return rows.length - 1;
    }});
  const guideSheet = () => ({name: t('x_guide'), rows: [[t('x_guide')], [t('x_guide1')], [t('x_guide2')], [t('x_guide3', {k: kindList().map(kindText).join(' / ')})], [t('x_guide4', {s: App.sites.map(s => `${s.id} = ${s.name}`).join(', ')})], [t('x_guide5')]], widths: [110]});
  X.stockTemplate = format => {
    const rows = [STOCK_COLS()];
    if (format === 'csv') X.csv(X.name(t('x_template'), 'csv'), rows);
    else DPExcel.download(X.name(t('x_template'), 'xlsx'), [{name: t('x_stock'), rows, widths: [20, 10, 8, 12, 26, 12, 12, 12, 20, 16]}, guideSheet()]);
  };
  // simple CSV reader (quotes, commas, new lines inside quotes)
  X.parseCsv = text => {
    text = String(text).replace(/^﻿/, '');
    const sep = (text.split(/\r?\n/)[0].match(/;/g) || []).length > (text.split(/\r?\n/)[0].match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
      if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim() !== ''));
  };
  const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const KIND_WORDS = {fertilizer: ['fertilizer', '肥料', 'baja'], pesticide: ['pesticide', '农药', '農藥', 'racun'], other: ['other', '其他', 'lain-lain', 'lain']};
  const kindOf = v => { const s = norm(v); if (!s) return null; for (const [k, ws] of Object.entries(KIND_WORDS)) if (ws.includes(s) || s === norm(kindText(k))) return k; const c = kindList().find(k => norm(k) === s || norm(kindText(k)) === s); return c || String(v).trim(); };
  const UNITS = ['bag', 'kg', 'L', 'bottle', 'pack', 'g', 'ml'];
  const unitOf = v => { const s = String(v ?? '').trim(); if (!s) return null; const k = UNITS.find(u => norm(u) === norm(s) || norm(t('u_' + u)) === norm(s)); return k || s; };
  const ymdUtc = d => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;   // Excel dates are read as UTC midnight
  // a date that does not exist (month 25, 31 April) is an error, not a day
  const realDay = (y, mo, d) => { const r = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const t0 = new Date(r + 'T00:00:00Z'); return !isNaN(t0) && t0.toISOString().slice(0, 10) === r ? r : null; };
  // 1,250 is a thousand separator; 2,5 (one or two digits after the comma) is a decimal comma
  const numCell = v => { if (typeof v === 'number') return v; let x = String(v ?? '').trim(); x = /^-?\d+,\d{1,2}$/.test(x) ? x.replace(',', '.') : x.replace(/,/g, ''); return Number(x); };
  const dateOfCell = v => {
    if (v instanceof Date && !isNaN(v)) return ymdUtc(v);
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return DP.ymd(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
    const s = String(v ?? '').trim(); if (!s) return '';
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/); if (m) return realDay(m[1], m[2], m[3]);
    // day/month/year as in Malaysia; when the middle number can't be a month (3/25/2024) it was written month/day/year
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if (m) return +m[2] > 12 && +m[1] <= 12 ? realDay(m[3], m[1], m[2]) : realDay(m[3], m[2], m[1]);
    return null;
  };
  const siteOf = v => { const s = norm(v); if (!s) return ''; const f = App.sites.find(x => norm(x.id) === s || norm(x.name) === s || norm(`${x.name} (${x.id})`) === s); return f ? f.id : null; };
  // rows: array of arrays, first non-empty row = headers. Returns checked rows for the preview.
  X.checkStockRows = rows => {
    const want = STOCK_COLS().map(norm), head = (rows[0] || []).map(norm);
    const byHead = want.map(w => head.indexOf(w)), useHead = byHead.filter(i => i >= 0).length >= 2 && byHead[0] >= 0;
    const col = k => useHead ? byHead[k] : k;
    const get = (r, k) => { const i = col(k); return i < 0 ? '' : r[i]; };
    const byName = new Map(App.stockItems.map(i => [norm(i.name), i])), seen = new Map();
    const out = [];
    rows.slice(1).forEach((r, idx) => {
      const name = String(get(r, 0) ?? '').trim(), x = {row: idx + 2, name, errs: []};
      if (!name) { if (r.some(c => String(c ?? '').trim())) { x.errs.push(t('x_errName')); out.push(x); } return; }
      const kind = kindOf(get(r, 1)), unit = unitOf(get(r, 2)), lowRaw = get(r, 3), qtyRaw = get(r, 5), siteRaw = get(r, 6), dateRaw = get(r, 7);
      if (kind === undefined) x.errs.push(t('x_errKind', {v: String(get(r, 1))}));
      const low = String(lowRaw ?? '').trim() === '' ? null : numCell(lowRaw);
      if (low != null && !(low >= 0)) x.errs.push(t('x_errLow'));
      const qty = String(qtyRaw ?? '').trim() === '' ? 0 : numCell(qtyRaw);
      if (!(qty >= 0)) x.errs.push(t('x_errQty'));
      let site = siteOf(siteRaw);
      if (site === null) x.errs.push(t('x_errSite', {s: String(siteRaw)}));
      if (qty > 0 && !site) { if (App.sites.length === 1) site = App.sites[0].id; else if (site !== null) x.errs.push(t('x_errSiteNeed')); }
      const date = dateOfCell(dateRaw); if (date === null) x.errs.push(t('x_errDate'));
      if (date && date > DP.today()) x.errs.push(t('x_errDate'));
      const old = seen.get(norm(name)) || byName.get(norm(name));
      Object.assign(x, {kind: kind || null, unit, low, recipe: String(get(r, 4) ?? '').trim(), qty: qty > 0 ? qty : 0, site, date: date || DP.today(), note: String(get(r, 8) ?? '').trim(), supplier: String(get(r, 9) ?? '').trim(), old: old && old.id ? old : null, dupOf: seen.has(norm(name))});
      if (!x.errs.length) seen.set(norm(name), x.old || {name});
      x.change = !x.old ? 'new' : (['kind', 'unit', 'recipe'].some(k => x[k] && x[k] !== (x.old[k] || '')) || (x.low != null && x.low !== x.old.low)) ? 'upd' : 'same';
      out.push(x);
    });
    return out;
  };
  X.stockImport = () => {
    let checked = null;
    const s = sheet({title: t('x_stockImport'), wide: true, body: `<p class="muted">${esc(t('x_stockImportLead'))}</p>
      <div class="row wrap"><button type="button" class="btn line" data-tpl="xlsx">${icon('download')}${esc(t('x_template'))} (Excel)</button><button type="button" class="btn ghost" data-tpl="csv">${icon('download')}${esc(t('x_template'))} (CSV)</button></div>
      <label class="drop" data-drop>${icon('upload')}<b>${esc(t('x_pickFile'))}</b><small>.xlsx / .csv</small><input type="file" accept=".xlsx,.csv,text/csv" hidden></label><div data-res></div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go disabled>${icon('check')}${esc(t('import'))}</button>`});
    $$('[data-tpl]', s.el).forEach(b => b.onclick = () => X.stockTemplate(b.dataset.tpl));
    const drop = s.q('[data-drop]'), inp = $('input', drop), res = s.q('[data-res]'), go = s.q('[data-go]');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); };
    inp.onchange = () => { if (inp.files[0]) read(inp.files[0]); inp.value = ''; };
    async function read(file) {
      res.innerHTML = `<div class="loading"><div class="spin"></div><span>${esc(t('reading'))}</span></div>`; go.disabled = true;
      let rows;
      try { rows = /\.csv$/i.test(file.name) || /csv/.test(file.type) ? X.parseCsv(await file.text()) : await DPExcel.readRows(await file.arrayBuffer()); }
      catch (e) { res.innerHTML = empty('alert', t('excelFail'), String(e.message || e)); return; }
      checked = X.checkStockRows(rows || []);
      draw();
    }
    function draw() {
      const ok = checked.filter(x => !x.errs.length), bad = checked.filter(x => x.errs.length);
      const nNew = ok.filter(x => x.change === 'new' && !x.dupOf).length, nUpd = ok.filter(x => x.change === 'upd').length, nIn = ok.filter(x => x.qty > 0).length;
      res.innerHTML = !checked.length ? empty('box', t('x_none')) : `<div class="kpis"><div class="kpi"><small>${esc(t('x_rowNew'))}</small><b class="num">${nNew}</b></div><div class="kpi"><small>${esc(t('x_rowUpd'))}</small><b class="num">${nUpd}</b></div><div class="kpi"><small>${esc(t('stockIn'))}</small><b class="num">${nIn}</b></div><div class="kpi ${bad.length ? 'bad' : ''}"><small>${esc(t('issues'))}</small><b class="num">${bad.length}</b></div></div>
        ${bad.length ? `<div class="warnrow">${icon('alert')}<span>${esc(t('x_badRows', {n: bad.length}))}</span></div>` : ''}
        <div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('x_row'))}</th><th>${esc(t('itemName'))}</th><th>${esc(t('kind'))}</th><th>${esc(t('unit'))}</th><th class="r">${esc(t('x_qtyIn'))}</th><th>${esc(t('site'))}</th><th>${esc(t('x_result'))}</th></tr></thead><tbody>
        ${checked.map(x => `<tr class="${x.errs.length ? 'warnrow' : ''}"><td class="num">${x.row}</td><td><b>${esc(x.name || '—')}</b></td><td>${x.kind ? esc(kindText(x.kind)) : '<span class="muted">—</span>'}</td><td>${esc(x.unit ? unitName(x.unit) : '—')}</td><td class="r num">${x.qty ? fmt.n(x.qty, 3) : '—'}</td><td>${esc(x.site ? App.siteName(x.site) : '—')}</td>
          <td>${x.errs.length ? `<span class="bad">${icon('alert')}${esc(x.errs.join('；'))}</span>` : [x.change === 'new' && !x.dupOf ? DPUI.pill(t('x_rowNew'), 'green') : x.change === 'upd' ? DPUI.pill(t('x_rowUpd'), 'blue') : '', x.qty ? DPUI.pill(t('x_rowIn', {n: fmt.n(x.qty, 3)}), 'amber') : '', x.change === 'same' && !x.qty ? `<span class="muted">${esc(t('x_rowSame'))}</span>` : ''].join(' ')}</td></tr>`).join('')}</tbody></table></div>`;
      const n = ok.filter(x => x.change !== 'same' || x.qty > 0).length;
      go.disabled = !n; go.innerHTML = `${icon('check')}${esc(t('x_importN', {n}))}`;
    }
    go.onclick = async () => {
      const ok = checked.filter(x => !x.errs.length && (x.change !== 'same' || x.qty > 0));
      if (!ok.length || !await ask(t('x_importAsk', {n: ok.length}), {ok: t('import')})) return;
      go.disabled = true;
      const ids = new Map(); let a = 0, b = 0, c = 0;
      for (const x of ok) {
        const key = norm(x.name); let id = ids.get(key) || (x.old && x.old.id);
        const d = {name: x.name}; if (x.kind) d.kind = x.kind; if (x.unit) d.unit = x.unit; if (x.low != null) d.low = x.low; if (x.recipe) d.recipe = x.recipe;
        if (!id) { id = await DPStore.add('stockItems', {kind: 'other', unit: '', low: null, recipe: '', ...d}); a++; }
        else if (x.change === 'upd') { await DPStore.set('stockItems', id, d); b++; }
        ids.set(key, id);
        if (x.qty > 0) { await DPStore.add('stockMoves', {item: id, dir: 'in', qty: x.qty, site: x.site, date: x.date, note: x.note, ...(x.supplier ? {supplier: x.supplier} : {}), by: App.user.uid, at: Date.now(), src: 'import'}); c++; }
      }
      const newKinds = [...new Set(ok.map(x => x.kind).filter(k => k && !kindList().includes(k)))];
      if (newKinds.length) await DPStore.set('settings', 'app', {stockKinds: [...kindList(), ...newKinds]});
      App.audit('stockImport', '', {a, b, c});
      toast(t('x_imported', {a, b, c})); s.close();
    };
  };


  // ---------- usage records (用量记录): every entry, monthly totals by item and site, totals by block ----------
  X.usage = (pre = {}) => X.open({title: t('x_usage'), lead: t('x_usageD'),
    body: field(t('sites'), '<div data-sites></div>') + field(t('x_dates'), '<div data-range></div>'),
    init: s => ({sites: multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : []), range: range(s.q('[data-range]'), 'year')}),
    async run(c, format) {
      const {from, to} = c.range.get(), sites = c.sites.get(), noSite = sites.length === App.mySites().length;
      const list = (await DPStore.list('stockMoves', {})).filter(m => !m.deleted && m.dir === 'out' && (!from || (m.date || '') >= from) && (!to || (m.date || '') <= to) && (m.site ? sites.includes(m.site) : noSite))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.at || 0) - (b.at || 0));
      if (!list.length) return 0;
      const item = id => App.stockItems.find(x => x.id === id) || {name: '?', unit: ''};
      const iname = id => L.itemName(item(id)), unitOfI = id => unitName(item(id).unit || '');
      const cus = App.settings.stockCustom || [];
      const recs = [[t('date'), t('itemName'), t('kind'), t('quantity'), t('unit'), t('site'), t('block'), t('sf_person'), ...cus.map(c => c.name), t('note'), t('by'), t('x_time')]];
      for (const m of list) recs.push([m.date || '', iname(m.item), kindText(item(m.item).kind), +m.qty || 0, unitOfI(m.item), m.site ? App.siteName(m.site) : '', m.block ? App.blockName(m.block) : '', m.person ? App.userName(m.person) : '', ...cus.map(c => (m.extra || {})[c.id] ?? ''), m.note || (m.task ? t('fromTask') : ''), App.userName(m.by), dtOf(m.at)]);
      // month x item x site
      const usedSites = [...new Set(list.map(m => m.site || ''))].sort((a, b) => App.mySites().indexOf(a) - App.mySites().indexOf(b));
      const sName = s => s ? App.siteName(s) : t('noSite');
      const months = {}; for (const m of list) { const k = (m.date || '').slice(0, 7) + '|' + m.item; const r = months[k] || (months[k] = {}); r[m.site || ''] = (r[m.site || ''] || 0) + (+m.qty || 0); }
      const mon = [[t('x_month'), t('itemName'), t('kind'), t('unit'), ...usedSites.map(sName), t('total')]];
      Object.keys(months).sort((a, b) => a.split('|')[0].localeCompare(b.split('|')[0]) || iname(a.split('|')[1]).localeCompare(iname(b.split('|')[1]))).forEach(k => {
        const [mo, id] = k.split('|'), r = months[k]; mon.push([mo, iname(id), kindText(item(id).kind), unitOfI(id), ...usedSites.map(s => r[s] || 0), usedSites.reduce((a, s) => a + (r[s] || 0), 0)]);
      });
      // item x site / block
      const bl = {}; for (const m of list) { const k = (m.site || '') + '|' + (m.block || '') + '|' + m.item; bl[k] = (bl[k] || 0) + (+m.qty || 0); }
      const blk = [[t('site'), t('block'), t('itemName'), t('quantity'), t('unit')]];
      Object.keys(bl).sort().forEach(k => { const [st, b, id] = k.split('|'); blk.push([sName(st), b ? App.blockName(b) : t('noBlock'), iname(id), bl[k], unitOfI(id)]); });
      await X.save(format, t('x_usage'), [{name: t('usageList'), rows: recs, widths: [12, 20, 10, 10, 8, 16, 14, 14, ...cus.map(() => 14), 24, 14, 17]}, {name: t('x_byMonth'), rows: mon, widths: [10, 20, 10, 8, ...usedSites.map(() => 14), 12]}, {name: t('usageSumBlocks'), rows: blk, widths: [16, 14, 20, 10, 8]}], recs);
      return recs.length - 1;
    }});

  // ---------- historical yield import (导入历史产量): tying / harvest counts per tree per day ----------
  // Each row becomes one tree row of an "imported" tie or harvest record for that garden and day, so the tree profile,
  // the seasons and the yield reports count it like work done in the app. The same tree on the same day and kind is
  // kept once: importing the file again replaces the number, it never adds it twice.
  const YCOLS = () => [t('date'), t('site'), t('treeNo'), t('kind'), t('x_count'), t('variety'), t('note'), t('x_example')];
  // a kind of fruit's own key in the row's record name, so two kinds from one tree on one day are two rows
  const varKey = v => String(v || '').trim().toLowerCase().replace(/[^0-9a-z\u3400-\u9fff]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  const kindOfYield = v => { const s = norm(v); if (!s) return 'harvest'; for (const k of ['harvest', 'tie']) if ([k, norm(App.typeName(k)), norm(t('tt_' + k))].includes(s) || (k === 'harvest' ? ['收果', '采收', '收成', 'panen', 'tuai', 'harvest', 'post-harvest', 'post harvest', 'postharvest'] : ['绑果', '綁果', 'tie', 'ikat', 'tying', 'pre-harvest', 'pre harvest', 'preharvest']).includes(s)) return k; return null; };
  X.yieldTemplate = async format => {
    const head = YCOLS(), ex = [], sites = App.mySites().slice(0, 2), y = new Date().getFullYear() - 1;
    for (const [i, s] of sites.entries()) {
      const trees = (await PC.trees(s)).filter(x => !x.deleted).slice(0, 2);
      trees.forEach((tr, j) => {
        ex.push([`${y}-0${5 + i}-1${j}`, s, L.treeCode(tr.id), App.typeName('tie'), 12 + j * 3, '', '', t('x_exampleMark')]);
        ex.push([`${y}-0${7 + i}-2${j}`, s, L.treeCode(tr.id), App.typeName('harvest'), 10 + j * 3, L.varName(tr.variety || varList()[j] || ''), '', t('x_exampleMark')]);
      });
    }
    const rows = [head, ...ex], red = ex.map((_, i) => [i + 1, 7]);
    if (format === 'csv') return X.csv(X.name(t('x_yieldTpl'), 'csv'), rows);
    const list = [[t('site'), t('siteName'), t('treeNo'), t('block'), t('variety')]];
    for (const s of App.mySites()) for (const tr of (await PC.trees(s)).filter(x => !x.deleted)) list.push([s, App.siteName(s), L.treeCode(tr.id), App.blockName(tr.block), L.varName(tr.variety) || '']);
    const guide = [[t('x_howTo')], [t('x_yGuide1')], [t('x_yGuide2')], [t('x_yGuide3', {a: App.typeName('harvest'), b: App.typeName('tie')})], [t('x_yGuide6')], [t('x_yGuide4')], [t('x_yGuide5')]];
    await DPExcel.download(X.name(t('x_yieldTpl'), 'xlsx'), [{name: t('x_yieldSheet'), rows, red, widths: [12, 10, 12, 10, 10, 18, 24, 10]}, {name: t('x_treeList'), rows: list, widths: [8, 18, 12, 12, 16]}, {name: t('x_howTo'), rows: guide, widths: [110]}]);
  };
  X.checkYieldRows = async rows => {
    const want = YCOLS().map(norm), head = (rows[0] || []).map(norm);
    const byHead = want.map(w => head.indexOf(w)), useHead = byHead.filter(i => i >= 0).length >= 2;
    const get = (r, k) => { const i = useHead ? byHead[k] : k; return i < 0 ? '' : r[i]; };
    const out = [], seen = new Map();
    for (const [idx, r] of rows.slice(useHead || !head.length ? 1 : 0).entries()) {
      const x = {row: idx + (useHead ? 2 : 1), errs: []};
      if (String(get(r, 7) ?? '').trim()) { x.example = true; out.push(x); continue; }
      const date = dateOfCell(get(r, 0)), siteRaw = get(r, 1), treeRaw = String(get(r, 2) ?? '').trim(), countRaw = String(get(r, 4) ?? '').replace(/,/g, '').trim();
      let site = siteOf(siteRaw);
      const kind = kindOfYield(get(r, 3));
      if (!date) x.errs.push(t('x_errDate')); else if (date > DP.today()) x.errs.push(t('x_errFuture'));
      if (site === null) x.errs.push(t('x_errSite', {s: String(siteRaw)}));
      let id = treeRaw ? L.treeKey(treeRaw, site || '') : '';
      if (!site && id) { const p = id.split('-')[0]; if (App.sites.some(s => s.id === p)) site = p; }
      if (!treeRaw) x.errs.push(t('x_errTree'));
      else if (site) { await PC.trees(site); if (!PC.treeNow(site, id) || id.split('-')[0] !== site) x.errs.push(t('x_errTreeNF', {id: treeRaw, s: App.siteName(site)})); }
      else if (site !== null) x.errs.push(t('x_errSiteNeed'));
      if (!kind) x.errs.push(t('x_errKindY', {v: String(get(r, 3))}));
      const count = Number(countRaw);
      if (countRaw === '' || !(count >= 0) || Math.round(count) !== count) x.errs.push(t('x_errQty'));
      const varRaw = String(get(r, 5) ?? '').trim().replace(/\s+/g, ' '), variety = varRaw ? varietyOf(varRaw) : '';
      if (variety === null) x.vNew = varRaw;
      const vk = varKey(variety || varRaw);
      Object.assign(x, {date, site, tree: id, kind: kind || 'harvest', count, variety: variety || '', eid: vk ? `${id}~${vk}` : id, note: String(get(r, 6) ?? '').trim()});
      if (!x.errs.length) { const k = `${site}|${date}|${x.kind}|${x.eid}`; if (seen.has(k)) { seen.get(k).replaced = true; } seen.set(k, x); }
      out.push(x);
    }
    // the same tree, day and kind twice in the file: the lower row wins
    for (const x of out) if (x.replaced) x.dup = true;
    // already in the app (an earlier import of this file): show that the number will be replaced, not added
    const ok = out.filter(x => !x.errs.length && !x.example && !x.dup), keys = [...new Set(ok.map(x => `imp-${x.site}-${x.date}-${x.kind}`))];
    const old = {};
    if (ok.length) {
      const ds = ok.map(x => x.date).sort(), sites = new Set(ok.map(x => x.site)), inApp = new Set(), want = new Set(keys);
      // one read for the whole period: earlier imports and the team's own work (each record on its own took minutes for a big file)
      const q = App.isMgmt() ? {where: [['type', 'in', ['tie', 'harvest']], ['date', '>=', DP.addDays(ds[0], -62)], ['date', '<=', ds[ds.length - 1]]]} : TaskOps.query(DP.addDays(ds[0], -62), ds[ds.length - 1]);
      for (const tk of await DPStore.list('tasks', q)) {
        if (want.has(tk.id)) old[tk.id] = tk;
        if (tk.imported || tk.status === 'cancelled' || !L.taskSites(tk).some(s => sites.has(s)) || !['tie', 'harvest'].includes(tk.type)) continue;
        for (const e of Object.values(tk.entries || {})) if (e.tree && e.count > 0) inApp.add(`${L.siteOfTree(e.tree) || tk.site}|${e.date || tk.date}|${tk.type}|${e.tree}`);
      }
      for (const x of ok) {
        const o = old[`imp-${x.site}-${x.date}-${x.kind}`], e = o && o.entries && o.entries[x.eid]; if (e) x.was = +e.count || 0;
        // the same tree, day and kind already recorded by the team in the app: skipped, so it isn't counted twice
        if (inApp.has(`${x.site}|${x.date}|${x.kind}|${x.tree}`)) x.inApp = true;
      }
    }
    out.oldTasks = old;   // earlier imports, so a number imported again replaces the older copy
    return out;
  };
  // ---------- undo a past yield import (撤销导入): every row it saved comes off; records left empty go, and so do season days nothing else is on ----------
  // A number this import put in place of an earlier one goes too (the earlier number is not brought back).
  X.undoYield = async (run, onStep = () => {}) => {
    const r = await DPStore.get('imports', run); if (!r || r.undoneAt) return 0;
    // an import made before import records existed (r.legacy): its rows all carry the import's time
    const rows = await DPStore.list('taskEntries', {where: r.legacy ? [['imp', '==', true], ['at', '==', r.at]] : [['impRun', '==', run]]});
    onStep(1);
    await DPStore.removeMany('taskEntries', rows.map(x => x.id));
    onStep(2);
    const ids = [...new Set([...(r.tasks || []), ...rows.map(x => x.task)])], left = {};
    for (let i = 0; i < ids.length; i += 30) for (const e of await DPStore.list('taskEntries', {where: [['task', 'in', ids.slice(i, i + 30)]]})) left[e.task] = (left[e.task] || 0) + 1;
    const empty = ids.filter(id => !left[id] && id.startsWith('imp-'));
    await DPStore.removeMany('tasks', empty);
    const keep = ids.filter(id => left[id]); if (keep.length) await DPStore.setMany('tasks', keep.map(id => ({id, data: {agg: DPStore.del()}})));   // its summary is worked out again from the rows left
    onStep(3);
    // a garden's tying / harvest day stays only while some record is still on it
    for (const [site, ds] of Object.entries(r.siteDates || {})) {
      const gone = {};
      for (let i = 0; i < ds.length; i += 30) {
        const part = ds.slice(i, i + 30), l = await DPStore.list('taskEntries', {where: [['site', '==', site], ['date', 'in', part]]});
        const on = new Set(l.filter(e => ['tie', 'harvest'].includes(e.type) && +e.count > 0).map(e => e.date));
        for (const d of part) if (!on.has(d)) gone[d] = DPStore.del();
      }
      if (Object.keys(gone).length) await DPStore.set('siteDays', site, {days: gone});
    }
    await DPStore.set('imports', run, {undoneAt: Date.now(), undoneBy: App.user.uid, undoneByName: App.user.name, undone: rows.length});
    App.audit('yieldUndo', run, {n: rows.length, tasks: empty.length});
    return rows.length;
  };
  // the list of past imports under the import screen, each with its own undo button
  async function pastImports(box, o) {
    if (!box) return;
    let list;
    try {
      const recs = await DPStore.list('imports', {});
      list = recs.filter(x => x.kind === 'yield');
      // imports made before import records existed: found once from the records they saved, told apart by the time stamped
      // on them, and given their own import record ('scan' says it is done), so later only the import records are read
      if (!recs.some(x => x.kind === 'scan')) {
        const imp = await DPStore.list('tasks', {where: [['imported', '==', true]], noRows: true});
        const known = new Set(list.map(x => x.at)), old = {}, add = [];
        for (const tk of imp) if (tk.impAt && !known.has(tk.impAt) && tk.status !== 'cancelled') (old[tk.impAt] = old[tk.impAt] || []).push(tk);
        for (const [at, tks] of Object.entries(old)) {
          const siteDates = {}; for (const tk of tks) (siteDates[tk.site] = siteDates[tk.site] || new Set()).add(tk.date);
          add.push({id: 'old-' + at, kind: 'yield', legacy: true, at: +at, by: App.user.uid, byName: tks[0].byName || App.userName(tks[0].by), rows: 0, nTasks: tks.length, tasks: tks.map(x => x.id),
            siteDates: Object.fromEntries(Object.entries(siteDates).map(([k, v]) => [k, [...v].sort()])), done: true});
        }
        list.push(...add);
        if (navigator.onLine) await DPStore.setMany('imports', [...add, {id: 'scan', kind: 'scan', at: Date.now(), by: App.user.uid}].map(({id, ...data}) => ({id, data, merge: false}))).catch(e => console.warn('import records', e));
      }
      list = list.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 20);
    } catch (e) { console.warn('imports', e); return; }
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="card" style="margin-top:14px"><div class="card-h"><h3>${esc(t('x_pastImports'))}</h3></div><div class="list">${list.map(x => `<div class="li"><span class="l-main"><b>${esc(fmt.dt(x.at))} · ${esc(x.byName || App.userName(x.by))}</b><small>${esc([x.file, x.legacy && !x.rows && x.nTasks ? t('x_impRecs', {n: fmt.n(x.nTasks)}) : t('x_impRows', {n: fmt.n(x.rows || 0)}), x.harvest ? `${App.typeName('harvest')} ${fmt.n(x.harvest)}` : '', x.tie ? `${App.typeName('tie')} ${fmt.n(x.tie)}` : '', Object.keys(x.siteDates || {}).map(App.siteName).join('、')].filter(Boolean).join(' · '))}</small>${x.undoneAt ? `<small class="muted">${esc(t('x_undoneBy', {who: x.undoneByName || App.userName(x.undoneBy), d: fmt.dt(x.undoneAt)}))}</small>` : x.done === false ? `<small class="txt-bad">${esc(t('x_impPart'))}</small>` : ''}</span>
      ${x.undoneAt ? DPUI.pill(t('x_undone'), 'grey') : `<button type="button" class="btn line sm" data-undo="${esc(x.id)}">${icon('undo')}${esc(t('x_undoImport'))}</button>`}</div>`).join('')}</div></div>`;
    $$('[data-undo]', box).forEach(b => b.onclick = async () => {
      const x = list.find(y => y.id === b.dataset.undo); if (!x) return;
      if (!navigator.onLine) return toast(t('impNeedNet'), true);
      let n0 = x.rows || 0;
      if (x.legacy) { try { n0 = (await DPStore.list('taskEntries', {where: [['imp', '==', true], ['at', '==', x.at]]})).length; } catch (e) { return toast(t('netErr'), true); } }
      if (!await ask(t('x_undoAsk', {n: fmt.n(n0), d: fmt.dt(x.at)}), {danger: true, ok: t('x_undoImport')})) return;
      b.disabled = true; window.DP_BUSY = true;
      try {
        const n = await X.undoYield(x.id, k => { b.innerHTML = `<span class="spin sm"></span>${esc(t('x_working'))} ${k}/3`; }); toast(t('x_undoDone', {n: fmt.n(n)})); }
      catch (e) { console.error('undo import', e); toast(t('x_undoFail'), true); }
      window.DP_BUSY = false; pastImports(box, o); if (o.onDone) o.onDone();
    });
  }
  X.yieldImport = (o = {}) => {
    let checked = null;
    const step = (n, title, inner) => `<div class="ystep"><span class="ystep-n">${n}</span><div class="grow"><b>${esc(title)}</b>${inner}</div></div>`;
    const s = sheet({title: t('x_yieldImport'), wide: true, body: `<p class="muted">${esc(t('x_yieldImportLead'))}</p>
      ${step(1, t('x_yStep1'), `<small class="muted">${esc(t('x_yStep1H'))}</small><div class="row wrap" style="margin-top:8px"><button type="button" class="btn primary" data-tpl="xlsx">${icon('download')}${esc(t('x_yieldTpl'))} (Excel)</button><button type="button" class="btn ghost" data-tpl="csv">${icon('download')}CSV</button></div>`)}
      ${step(2, t('x_yStep2'), `<small class="muted">${esc(t('x_yStep2H'))}</small>`)}
      ${step(3, t('x_yStep3'), `<small class="muted">${esc(t('x_yStep3H'))}</small><label class="drop" data-drop style="margin-top:8px">${icon('upload')}<b>${esc(t('x_pickFile'))}</b><small>.xlsx / .csv</small><input type="file" accept=".xlsx,.csv,text/csv" hidden></label>`)}
      <div data-res></div><div data-past></div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go disabled>${icon('check')}${esc(t('x_confirmImport'))}</button>`});
    pastImports(s.q('[data-past]'), o);
    let fileName = '';
    $$('[data-tpl]', s.el).forEach(b => b.onclick = async () => { b.disabled = true; try { await X.yieldTemplate(b.dataset.tpl); } catch (e) { console.warn(e); toast(t('netErr'), true); } b.disabled = false; });
    const drop = s.q('[data-drop]'), inp = $('input', drop), res = s.q('[data-res]'), go = s.q('[data-go]');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); };
    inp.onchange = () => { if (inp.files[0]) read(inp.files[0]); inp.value = ''; };
    async function read(file) {
      res.innerHTML = `<div class="loading"><div class="spin"></div><span>${esc(t('reading'))}</span></div>`; go.disabled = true;
      let rows; fileName = String(file.name || '').slice(0, 120);
      try { rows = /\.csv$/i.test(file.name) || /csv/.test(file.type) ? X.parseCsv(await file.text()) : await DPExcel.readRows(await file.arrayBuffer()); checked = await X.checkYieldRows(rows || []); }
      catch (e) { res.innerHTML = e && e.code ? empty('alert', t('netErr')) : empty('alert', t('excelFail'), String(e.message || e)); return; }
      draw();
      if (res.scrollIntoView) res.scrollIntoView({block: 'start', behavior: 'smooth'});
    }
    // a kind of fruit the app doesn't list yet: added to 设定 > 品种, or the rows go in without it
    let addNew = true, nnFor = null, nnMap = null;
    const newNames = () => { if (nnFor === checked) return nnMap; const m = new Map(); for (const x of checked) if (x.vNew && !x.errs.length && !x.example) { const k = norm(x.vNew); if (!m.has(k)) m.set(k, x.vNew); } nnFor = checked; return (nnMap = m); };
    const varOfRow = x => x.variety || (x.vNew && addNew ? newNames().get(norm(x.vNew)) : '');
    function draw() {
      const ok = checked.filter(x => !x.errs.length && !x.example && !x.dup && !x.inApp), bad = checked.filter(x => x.errs.length), exN = checked.filter(x => x.example).length;
      const sum = k => ok.filter(x => x.kind === k).reduce((a, x) => a + x.count, 0), nRep = ok.filter(x => x.was != null).length;
      const st = x => x.example ? DPUI.pill(t('x_exampleSkip'), 'grey') : x.errs.length ? `<span class="bad">${icon('alert')}${esc(x.errs.join('；'))}</span>` : x.dup ? DPUI.pill(t('x_dupRow'), 'grey') : x.inApp ? DPUI.pill(t('x_inApp'), 'amber') : x.was != null ? DPUI.pill(t('x_replaceN', {n: x.was}), 'blue') : DPUI.pill(t('x_newRec'), 'green');
      res.innerHTML = !checked.length ? empty('fruit', t('x_noRows')) : `<div class="kpis"><div class="kpi"><small>${esc(t('x_rowsOk'))}</small><b class="num">${fmt.n(ok.length)}</b></div><div class="kpi"><small>${esc(App.typeName('harvest'))}</small><b class="num">${fmt.n(sum('harvest'))}</b></div><div class="kpi"><small>${esc(App.typeName('tie'))}</small><b class="num">${fmt.n(sum('tie'))}</b></div><div class="kpi ${bad.length ? 'bad' : ''}"><small>${esc(t('issues'))}</small><b class="num">${bad.length}</b></div></div>
        ${bad.length ? `<div class="warnrow">${icon('alert')}<span>${esc(t('x_badRowsY', {n: bad.length}))}</span></div>` : ''}
        ${exN ? `<div class="warnrow">${icon('info')}<span>${esc(t('x_exampleRows', {n: exN}))}</span></div>` : ''}
        ${nRep ? `<p class="muted sm">${esc(t('x_replaceHint', {n: nRep}))}</p>` : ''}
        ${newNames().size ? `<div class="card" style="background:var(--surface-2);box-shadow:none"><b>${esc(t('x_newVarieties', {n: newNames().size}))}</b><div class="chips wrap" style="margin:8px 0">${[...newNames().values()].map(v => `<span class="chip">${esc(v)}</span>`).join('')}</div>
          <div class="seg" data-addnew><button type="button" data-v="1" class="${addNew ? 'on' : ''}">${esc(t('x_addAsNew'))}</button><button type="button" data-v="0" class="${addNew ? '' : 'on'}">${esc(t('x_skipVariety'))}</button></div><small class="muted block" style="margin-top:6px">${esc(t(addNew ? 'x_addAsNewY' : 'x_skipVarietyY'))}</small></div>` : ''}
        <div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('x_row'))}</th><th>${esc(t('date'))}</th><th>${esc(t('site'))}</th><th>${esc(t('treeNo'))}</th><th>${esc(t('kind'))}</th><th class="r">${esc(t('x_count'))}</th><th>${esc(t('variety'))}</th><th>${esc(t('x_result'))}</th></tr></thead><tbody>
        ${checked.slice(0, 500).map(x => `<tr class="${x.errs.length ? 'warnrow' : ''}"><td class="num">${x.row}</td><td>${esc(x.date || '—')}</td><td>${esc(x.site ? App.siteName(x.site) : '—')}</td><td><b>${esc(x.tree ? L.treeCode(x.tree) : '—')}</b></td><td>${x.example ? '' : esc(App.typeName(x.kind))}</td><td class="r num">${x.example || x.count == null || isNaN(x.count) ? '' : fmt.n(x.count)}</td><td>${x.example ? '' : x.vNew ? `${esc(x.vNew)} ${DPUI.pill(t(addNew ? 'x_newVar' : 'x_varSkipped'), addNew ? 'gold' : 'grey')}` : esc(L.varName(x.variety) || '—')}</td><td>${st(x)}</td></tr>`).join('')}
        </tbody></table></div>${checked.length > 500 ? `<p class="muted sm">${esc(t('x_moreRows', {n: checked.length - 500}))}</p>` : ''}`;
      go.disabled = !ok.length; go.innerHTML = `${icon('check')}${esc(t('x_confirmImportN', {n: fmt.n(ok.length)}))}`;
      const an = $('[data-addnew]', res); if (an) an.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; addNew = b.dataset.v === '1'; draw(); };
    }
    go.onclick = async () => {
      const ok = checked.filter(x => !x.errs.length && !x.example && !x.dup && !x.inApp);
      if (!ok.length) return;
      if (!navigator.onLine) return toast(t('impNeedNet'), true);
      if (!await ask(t('x_yieldAsk', {n: fmt.n(ok.length)}), {ok: t('import')})) return;
      go.disabled = true; window.DP_BUSY = true;
      const docs = {}, now = Date.now(), old = checked.oldTasks || {}, run = 'y' + now.toString(36) + DP.newId().slice(0, 6);
      const nv = addNew ? [...newNames().values()].filter(v => ok.some(x => x.vNew && norm(x.vNew) === norm(v))) : [];
      if (nv.length) { try { await DPStore.set('settings', 'app', {varieties: [...varList(), ...nv]}); } catch (e) { console.error('yield import varieties', e); window.DP_BUSY = false; go.disabled = false; return toast(t('netErr'), true); } }
      for (const x of ok) {
        const id = `imp-${x.site}-${x.date}-${x.kind}`;
        const d = docs[id] || (docs[id] = {type: x.kind, kind: 'tree', site: x.site, block: null, date: x.date, assignees: [], planTrees: [], note: '', status: 'approved', imported: true,
          by: App.user.uid, byName: App.user.name, approvedBy: App.user.uid, approvedAt: now, impAt: now, entSub: true, trees: [], rows: []});
        // each tree's number (per kind of fruit) is its own record; the same tree, day and kind of fruit imported again replaces it
        const v = varOfRow(x);
        d.rows.push({id: DPStore.rowKey(id, x.eid), data: {tree: x.tree, count: x.count, date: x.date, by: App.user.uid, at: now, imp: true, impRun: run, ...(v ? {variety: v} : {}), ...(x.note ? {eremark: x.note} : {}),
          task: id, eid: x.eid, site: x.site, type: x.kind}, merge: false});
        d.trees.push(x.tree);
      }
      // the import's own record goes first, so even an import stopped part way can be undone
      const siteDates = {}; for (const x of ok) (siteDates[x.site] = siteDates[x.site] || new Set()).add(x.date);
      const sumOf = k => ok.filter(x => x.kind === k).reduce((a, x) => a + x.count, 0);
      try {
        await DPStore.set('imports', run, {kind: 'yield', at: now, by: App.user.uid, byName: App.user.name, file: fileName, rows: ok.length, harvest: sumOf('harvest'), tie: sumOf('tie'),
          tasks: Object.keys(docs), siteDates: Object.fromEntries(Object.entries(siteDates).map(([k, v]) => [k, [...v].sort()])), done: false}, false);
        const rows = [];
        const items = Object.entries(docs).map(([id, d]) => {
          const {trees, rows: r, ...rest} = d, o = old[id], emb = (o && o._emb) || [], moved = {};
          rows.push(...r);
          for (const x of r) if (emb.includes(x.data.eid)) moved[x.data.eid] = {moved: true};
          // the task's summary of its rows is worked out again from all of them on the next read (store.js), as rows can be replaced here
          return {id, data: {...rest, ...(Object.keys(moved).length ? {entries: moved} : {}), treeIds: DPStore.unionOf([...new Set(trees)]), agg: DPStore.del()}};
        });
        // rows first: a task whose summary is redone then finds all of its rows
        for (let i = 0; i < rows.length; i += 400) await DPStore.setMany('taskEntries', rows.slice(i, i + 400));
        for (let i = 0; i < items.length; i += 200) await DPStore.setMany('tasks', items.slice(i, i + 200));
        // the days with tying or harvest make the seasons, like work done in the app
        const bySite = {}; for (const x of ok.filter(x => x.count > 0)) (bySite[x.site] = bySite[x.site] || new Set()).add(x.date);
        for (const [site, ds] of Object.entries(bySite)) { const days = {}; for (const d of ds) days[d] = DPStore.inc(0); await DPStore.set('siteDays', site, {days}); }
        await DPStore.set('imports', run, {done: true});
      } catch (e) {
        console.error('yield import', e); window.DP_BUSY = false; go.disabled = false;
        res.insertAdjacentHTML('afterbegin', `<div class="notice bad">${icon('alert')}<div><b>${esc(t('x_yieldFail'))}</b><small>${esc(String(e.code || e.message || e).slice(0, 80))}</small></div></div>`);
        return;
      }
      window.DP_BUSY = false;
      App.audit('yieldImport', Object.keys(docs).length + '', {n: ok.length, run});
      toast(t('x_yieldDone', {n: fmt.n(ok.length)})); s.close(); if (o.onDone) o.onDone();
    };
  };


  // ---------- tree details update (更新树资料): variety and planting date for many trees at once ----------
  // The template already lists every tree of the picked gardens with what the app has now; fill only what you know.
  // A blank cell leaves that detail as it is. Every column is plain text, so many rows can be pasted at once.
  // Variety: a name from Settings in any language (case and spaces don't matter); a name the app doesn't know yet
  // can be added as a new variety, or left out. Planting date: 2018-03-15, or 2018-03 / 2018 when the day isn't known.
  const TCOLS = () => [t('site'), t('treeNo'), t('block'), t('variety'), t('x_plantedCol'), t('x_example')];
  const plantedText = tr => !tr.planted ? '' : tr.plantedPrec === 'y' ? tr.planted.slice(0, 4) : tr.plantedPrec === 'm' ? tr.planted.slice(0, 7) : tr.planted;
  const plantedOf = v => {
    if (v instanceof Date && !isNaN(v)) return {d: ymdUtc(v), p: ''};
    if (typeof v === 'number' && v >= 1900 && v <= 2200) return {d: v + '-01-01', p: 'y'};
    if (typeof v === 'number' && v > 20000 && v < 80000) return {d: dateOfCell(v), p: ''};
    const x = String(v ?? '').trim(); if (!x) return null;
    let m = x.match(/^(\d{4})$/); if (m) return {d: m[1] + '-01-01', p: 'y'};
    m = x.match(/^(\d{4})[-/.](\d{1,2})$/); if (m && +m[2] >= 1 && +m[2] <= 12) return {d: `${m[1]}-${m[2].padStart(2, '0')}-01`, p: 'm'};
    const d = dateOfCell(x); return d ? {d, p: ''} : {bad: true};
  };
  const varList = () => App.settings.varieties || L.DEFAULT_SETTINGS.varieties || [];
  const varietyOf = v => {
    const x = norm(v); if (!x) return '';
    const names = App.settings.names && App.settings.names.var || {};
    for (const b of varList()) {
      const all = [b, ...Object.values(names[b] || {})].filter(Boolean).map(norm);
      const parts = all.flatMap(n => { const m = n.match(/^(.*?)\s*[(（]\s*(.+?)\s*[)）]$/); return m ? [m[1], m[2]] : []; });
      const sq = n => n.replace(/[\s\-_.]+/g, ''), xs = sq(x);
      if (all.includes(x) || parts.includes(x) || (xs && [...all, ...parts].some(n => sq(n) === xs))) return b;
    }
    return null;
  };
  X.treeTemplate = async (sites, format = 'xlsx') => {
    const head = TCOLS(), vl = varList(), body = [], ex = [];
    for (const s of sites) for (const tr of (await PC.trees(s)).filter(x => !x.deleted).sort((a, b) => (a.n || 0) - (b.n || 0) || a.id.localeCompare(b.id)))
      body.push([s, L.treeCode(tr.id), App.blockName(tr.block), tr.variety ? L.varName(tr.variety) : '', plantedText(tr), '']);
    const first = body.slice(0, 3);
    first.forEach((r, i) => ex.push([r[0], r[1], r[2], L.varName(vl[i % Math.max(1, vl.length)] || ''), ['2018-03-15', '2019-06', '2020'][i], t('x_exampleMark')]));
    const rows = [head, ...ex, ...body], red = ex.map((_, i) => [i + 1, 5]);
    if (format === 'csv') { X.csv(X.name(t('x_treeTpl'), 'csv'), rows); return body.length; }
    const vrows = [[t('variety')], ...vl.map(v => [L.varName(v)])];
    const guide = [[t('x_howTo')], [t('x_tGuide1')], [t('x_tGuide2')], [t('x_tGuide3')], [t('x_tGuide4')], [t('x_tGuide5')]];
    await DPExcel.download(X.name(t('x_treeTpl'), 'xlsx'), [
      {name: t('x_treeSheet'), rows, red, widths: [8, 12, 12, 24, 16, 10], textCols: [4]},
      {name: t('set_varieties'), rows: vrows, widths: [30]}, {name: t('x_howTo'), rows: guide, widths: [110]}]);
    return body.length;
  };
  X.checkTreeRows = async rows => {
    const want = TCOLS().map(norm), head = (rows[0] || []).map(norm);
    const byHead = want.map(w => head.indexOf(w)), useHead = byHead.filter(i => i >= 0).length >= 2;
    const get = (r, k) => { const i = useHead ? byHead[k] : k; return i < 0 ? '' : r[i]; };
    const out = [], seen = new Map();
    for (const [idx, r] of rows.slice(useHead ? 1 : 0).entries()) {
      const x = {row: idx + (useHead ? 2 : 1), errs: []};
      if (String(get(r, 5) ?? '').trim()) { x.example = true; out.push(x); continue; }
      const siteRaw = get(r, 0), treeRaw = String(get(r, 1) ?? '').trim(), varRaw = String(get(r, 3) ?? '').trim(), plRaw = get(r, 4);
      let site = siteOf(siteRaw); const id = treeRaw ? L.treeKey(treeRaw, site || '') : '';
      if (!site && id) { const p0 = id.split('-')[0]; if (App.sites.some(s => s.id === p0)) site = p0; }
      if (site === null) x.errs.push(t('x_errSite', {s: String(siteRaw)}));
      let tree = null;
      if (!treeRaw) x.errs.push(t('x_errTree'));
      else if (site) { await PC.trees(site); tree = PC.treeNow(site, id); if (!tree || id.split('-')[0] !== site) { tree = null; x.errs.push(t('x_errTreeNF', {id: treeRaw, s: App.siteName(site)})); } }
      else if (site !== null) x.errs.push(t('x_errSiteNeed'));
      const variety = varRaw ? varietyOf(varRaw) : '';
      if (variety === null) x.vNew = varRaw.replace(/\s+/g, ' ');
      const pl = plantedOf(plRaw);
      if (pl && pl.bad) x.errs.push(t('x_errPlanted'));
      else if (pl && pl.d > DP.today()) x.errs.push(t('x_errFuture'));
      Object.assign(x, {site, tree: id, old: tree, variety: variety || '', planted: pl && !pl.bad ? pl : null});
      if (!x.errs.length && tree) {
        x.patch = {};
        if (x.planted && (x.planted.d !== tree.planted || (x.planted.p || '') !== (tree.plantedPrec || ''))) { x.patch.planted = x.planted.d; x.patch.plantedPrec = x.planted.p || ''; }
        if (seen.has(id)) seen.get(id).dup = true;
        seen.set(id, x);
      }
      out.push(x);
    }
    return out;
  };
  X.treeUpdate = (pre = {}) => {
    let checked = null;
    const step = (n, title, inner) => `<div class="ystep"><span class="ystep-n">${n}</span><div class="grow"><b>${esc(title)}</b>${inner}</div></div>`;
    const s = sheet({title: t('x_treeUpdate'), wide: true, body: `<p class="muted">${esc(t('x_treeUpdateLead'))}</p>
      ${step(1, t('x_tStep1'), `<small class="muted">${esc(t('x_tStep1H'))}</small><div data-sites style="margin-top:8px"></div><div class="row wrap" style="margin-top:8px"><button type="button" class="btn primary" data-tpl="xlsx">${icon('download')}${esc(t('x_treeTpl'))} (Excel)</button><button type="button" class="btn ghost" data-tpl="csv">${icon('download')}CSV</button></div>`)}
      ${step(2, t('x_tStep2'), `<small class="muted">${esc(t('x_tStep2H'))}</small>`)}
      ${step(3, t('x_yStep3'), `<small class="muted">${esc(t('x_tStep3H'))}</small><label class="drop" data-drop style="margin-top:8px">${icon('upload')}<b>${esc(t('x_pickFile'))}</b><small>.xlsx / .csv</small><input type="file" accept=".xlsx,.csv,text/csv" hidden></label>`)}
      <div data-res></div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go disabled>${icon('check')}${esc(t('x_confirmImport'))}</button>`});
    const pick = multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : []);
    $$('[data-tpl]', s.el).forEach(tb => tb.onclick = async () => { const keep = tb.innerHTML; tb.disabled = true; tb.innerHTML = `<span class="spin sm"></span>${esc(t('x_working'))}`; try { const n = await X.treeTemplate(pick.get(), tb.dataset.tpl); toast(t('x_done', {n: fmt.n(n)})); } catch (e) { console.warn(e); toast(t('netErr'), true); } tb.disabled = false; tb.innerHTML = keep; });
    const drop = s.q('[data-drop]'), inp = $('input', drop), res = s.q('[data-res]'), go = s.q('[data-go]');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); };
    inp.onchange = () => { if (inp.files[0]) read(inp.files[0]); inp.value = ''; };
    async function read(file) {
      res.innerHTML = `<div class="loading"><div class="spin"></div><span>${esc(t('reading'))}</span></div>`; go.disabled = true;
      try { const rows = /\.csv$/i.test(file.name) || /csv/.test(file.type) ? X.parseCsv(await file.text()) : await DPExcel.readRows(await file.arrayBuffer()); checked = await X.checkTreeRows(rows || []); }
      catch (e) { res.innerHTML = empty('alert', t('excelFail'), String(e.message || e)); return; }
      draw();
      if (res.scrollIntoView) res.scrollIntoView({block: 'start', behavior: 'smooth'});
    }
    let addNew = true;
    // a new name counts once, written the way it first appears
    let nnFor = null, nnMap = null;   // worked out once per file (4,100 rows would otherwise freeze the preview)
    const newNames = () => { if (nnFor === checked) return nnMap; const m = new Map(); for (const x of checked) if (x.vNew && !x.errs.length && !x.example) { const k = norm(x.vNew); if (!m.has(k)) m.set(k, x.vNew); } nnFor = checked; return (nnMap = m); };
    const patchOf = x => { if (!x.patch) return null; const p = {...x.patch}; const o = x.old || {};
      const v = x.variety || (x.vNew && addNew ? newNames().get(norm(x.vNew)) : ''); if (v && v !== o.variety) p.variety = v; return p; };
    const ch = x => { const p = patchOf(x); return p && Object.keys(p).length && !x.dup; };
    function draw() {
      const upd = checked.filter(ch), bad = checked.filter(x => x.errs.length), exN = checked.filter(x => x.example).length, same = checked.filter(x => !x.errs.length && !x.example && !ch(x)).length;
      const show = [...bad, ...upd, ...checked.filter(x => x.example)];
      const cell = (now, old) => now && now !== old ? `<b>${esc(now)}</b>${old ? `<small class="muted block"><s>${esc(old)}</s></small>` : ''}` : `<span class="muted">${esc(old || '—')}</span>`;
      res.innerHTML = !checked.length ? empty('tree', t('x_noRows')) : `<div class="kpis"><div class="kpi"><small>${esc(t('x_toUpdate'))}</small><b class="num">${fmt.n(upd.length)}</b></div><div class="kpi"><small>${esc(t('x_unchanged'))}</small><b class="num">${fmt.n(same)}</b></div><div class="kpi ${bad.length ? 'bad' : ''}"><small>${esc(t('issues'))}</small><b class="num">${bad.length}</b></div></div>
        ${bad.length ? `<div class="warnrow">${icon('alert')}<span>${esc(t('x_badRowsY', {n: bad.length}))}</span></div>` : ''}
        ${exN ? `<div class="warnrow">${icon('info')}<span>${esc(t('x_exampleRows', {n: exN}))}</span></div>` : ''}
        ${newNames().size ? `<div class="card" style="background:var(--surface-2);box-shadow:none"><b>${esc(t('x_newVarieties', {n: newNames().size}))}</b><div class="chips wrap" style="margin:8px 0">${[...newNames().values()].map(v => `<span class="chip">${esc(v)}</span>`).join('')}</div>
          <div class="seg" data-addnew><button type="button" data-v="1" class="${addNew ? 'on' : ''}">${esc(t('x_addAsNew'))}</button><button type="button" data-v="0" class="${addNew ? '' : 'on'}">${esc(t('x_skipVariety'))}</button></div><small class="muted block" style="margin-top:6px">${esc(t(addNew ? 'x_addAsNewH' : 'x_skipVarietyH'))}</small></div>` : ''}
        <p class="muted sm">${esc(t('x_blankKeeps'))}</p>
        ${show.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('x_row'))}</th><th>${esc(t('treeNo'))}</th><th>${esc(t('variety'))}</th><th>${esc(t('planted'))}</th><th>${esc(t('x_result'))}</th></tr></thead><tbody>
        ${show.slice(0, 500).map(x => { const o = x.old || {}; const pp = patchOf(x) || {}, pn = pp.planted ? plantedText({planted: pp.planted, plantedPrec: pp.plantedPrec}) : '';
          return `<tr class="${x.errs.length ? 'warnrow' : ''}"><td class="num">${x.row}</td><td><b>${esc(x.tree ? L.treeCode(x.tree) : '—')}</b></td><td>${x.example ? '' : cell(pp.variety ? L.varName(pp.variety) : '', o.variety ? L.varName(o.variety) : '') + (x.vNew ? ` ${DPUI.pill(t(addNew ? 'x_newVar' : 'x_varSkipped'), addNew ? 'gold' : 'grey')}` : '')}</td><td>${x.example ? '' : cell(pn, plantedText(o))}</td>
          <td>${x.example ? DPUI.pill(t('x_exampleSkip'), 'grey') : x.errs.length ? `<span class="bad">${icon('alert')}${esc(x.errs.join('；'))}</span>` : DPUI.pill(t('x_rowUpd'), 'blue')}</td></tr>`; }).join('')}
        </tbody></table></div>${show.length > 500 ? `<p class="muted sm">${esc(t('x_moreRows', {n: show.length - 500}))}</p>` : ''}` : ''}`;
      go.disabled = !upd.length; go.innerHTML = `${icon('check')}${esc(t('x_confirmUpdN', {n: fmt.n(upd.length)}))}`;
      const an = $('[data-addnew]', res); if (an) an.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; addNew = b.dataset.v === '1'; draw(); };
    }
    go.onclick = async () => {
      const upd = checked.filter(ch); if (!upd.length) return;
      if (!navigator.onLine) return toast(t('impNeedNet'), true);
      if (!await ask(t('x_treeUpdAsk', {n: fmt.n(upd.length)}), {ok: t('x_confirmImport')})) return;
      go.disabled = true; window.DP_BUSY = true;
      try {
        const nv = addNew ? [...newNames().values()].filter(v => upd.some(x => x.vNew && norm(x.vNew) === norm(v))) : [];
        if (nv.length) await DPStore.set('settings', 'app', {varieties: [...varList(), ...nv]});
        const items = upd.map(x => ({id: x.tree, data: {...patchOf(x), updBy: 'import'}})); for (let i = 0; i < items.length; i += 400) await DPStore.setMany('trees', items.slice(i, i + 400)); }
      catch (e) { console.error('tree update', e); window.DP_BUSY = false; go.disabled = false; res.insertAdjacentHTML('afterbegin', `<div class="notice bad">${icon('alert')}<div><b>${esc(t('x_yieldFail'))}</b><small>${esc(String(e.code || e.message || e).slice(0, 80))}</small></div></div>`); return; }
      window.DP_BUSY = false;
      // the open tree lists follow the changes by themselves (no need to start them again)
      App.audit('treeUpdate', '', {n: upd.length});
      toast(t('x_treeUpdDone', {n: fmt.n(upd.length)})); s.close();
    };
  };
  X.plantedText = plantedText;

  // ---------- people (the list as filtered on screen) ----------
  X.people = (list, last = {}) => X.quick({title: t('x_people2'), sub: t('x_nPeople', {n: list.length}), async run(c, format) {
    const rows = [[t('name'), t('phone'), t('role'), t('sites'), t('blocks'), t('language'), t('status'), t('x_added'), t('lastLogin')]];
    for (const u of list) rows.push([u.name || '', DP.showPhone(u.phone || ''), L.roleLabel(u, App.settings), (u.sites || []).length ? u.sites.map(App.siteName).join('、') : t('allSites'), (u.blocks || []).map(App.blockName).filter(Boolean).join('、'), u.lang ? DP.langLabel(u.lang) : '', u.active === false ? t('inactive') : t('x_active'), ymdOf(u.createdAt), dtOf(last[u.id])]);
    if (rows.length < 2) return 0;
    await X.save(format, t('nav_people'), [{name: t('nav_people'), rows, widths: [18, 16, 14, 26, 18, 14, 10, 12, 17]}], rows);
    return rows.length - 1;
  }});

  // ---------- measurements import (lab results, readings written on paper) ----------
  // One row per block and day: date, site, block, one column per measurement item, note.
  // Rows without any number are skipped. A block that already has a reading that day gets the new numbers added to it.
  const mItems = () => App.settings.measureItems || [];
  const mHead = i => L.measName(i) + (i.unit ? ` (${i.unit})` : '');
  const MCOLS = () => [t('date'), t('site'), t('block'), ...mItems().map(mHead), t('note')];
  X.measureTemplate = async (sites, format) => {
    const rows = [MCOLS()], items = mItems();
    for (const s of sites) for (const b of App.blocksOf(s)) rows.push(['', s, b.name, ...items.map(() => ''), '']);
    if (format === 'csv') { X.csv(X.name(t('x_mTpl'), 'csv'), rows); return rows.length - 1; }
    const guide = [[t('x_howTo')], [t('x_mGuide1')], [t('x_mGuide2')], [t('x_mGuide3')], ...items.map(i => [`${mHead(i)}: ${i.min != null && i.min !== '' || i.max != null && i.max !== '' ? `${t('normalRange')} ${i.min ?? '…'}–${i.max ?? '…'}` : ''}`])];
    await DPExcel.download(X.name(t('x_mTpl'), 'xlsx'), [{name: t('readings'), rows, widths: [12, 8, 14, ...items.map(() => 14), 24], textCols: [0]}, {name: t('x_howTo'), rows: guide, widths: [110]}]);
    return rows.length - 1;
  };
  X.checkMeasureRows = async rows => {
    const items = mItems(), head = (rows[0] || []).map(norm);
    const find = (...names) => { for (const n of names.map(norm)) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
    const col = {date: find(t('date'), 'date', '日期', 'tarikh'), site: find(t('site'), 'site', '园地', '園地', 'tapak'), block: find(t('block'), 'block', '区块', '區塊', 'blok'), note: find(t('note'), 'note', '备注', '備註', 'nota')};
    const names = (App.settings.names && App.settings.names.meas) || {};
    const icol = items.map(i => find(mHead(i), L.measName(i), i.name, i.name + (i.unit ? ` (${i.unit})` : ''), ...Object.values(names[i.id] || {}).flatMap(n => [n, n + (i.unit ? ` (${i.unit})` : '')])));
    const out = [];
    if (col.block < 0 || !icol.some(c => c >= 0)) { out.noHead = true; return out; }
    const get = (r, i) => i < 0 ? '' : r[i];
    const seen = new Map(), old = {};
    for (const [idx, r] of rows.slice(1).entries()) {
      const x = {row: idx + 2, errs: [], values: {}};
      for (const [k, it] of items.entries()) {
        const raw = get(r, icol[k]); if (raw == null || String(raw).trim() === '') continue;
        const v = numCell(raw); if (!isFinite(v)) x.errs.push(t('x_errNum', {v: String(raw), c: mHead(it)})); else x.values[it.id] = v;
      }
      if (!Object.keys(x.values).length && !x.errs.length) continue;   // a template row nobody filled in
      let site = siteOf(get(r, col.site));
      if (site === null) x.errs.push(t('x_errSite', {s: String(get(r, col.site))}));
      else if (!site) { if (App.mySites().length === 1) site = App.mySites()[0]; else x.errs.push(t('x_errSiteNeed')); }
      const bRaw = String(get(r, col.block) ?? '').trim(), b = site ? App.blocksOf(site).find(z => norm(z.name) === norm(bRaw) || z.id === bRaw) : null;
      if (site && !b) x.errs.push(t('x_errBlock', {b: bRaw || '—', s: App.siteName(site)}));
      const date = dateOfCell(get(r, col.date));
      if (!date || date > DP.today()) x.errs.push(t('x_errDate'));
      Object.assign(x, {site, block: b ? b.id : '', date, note: String(get(r, col.note) ?? '').trim()});
      x.out = items.filter(i => x.values[i.id] != null && ((i.min != null && i.min !== '' && x.values[i.id] < +i.min) || (i.max != null && i.max !== '' && x.values[i.id] > +i.max))).map(i => i.id);
      if (!x.errs.length) {
        const k = `${site}|${x.block}|${date}`;
        if (seen.has(k)) { const a = seen.get(k); Object.assign(a.values, x.values); if (x.note) a.note = x.note; x.merged = a.row; }   // the same block and day twice: one reading
        else {
          seen.set(k, x);
          if (!old[site]) old[site] = (await DPStore.list('measurements', {where: [['site', '==', site]]})).filter(m => !m.deleted);
          const o = old[site].find(m => m.block === x.block && m.date === date); if (o) x.old = o;
        }
      }
      out.push(x);
    }
    return out;
  };
  X.measureImport = (pre = {}) => {
    let checked = null;
    const step = (n, title, inner) => `<div class="ystep"><span class="ystep-n">${n}</span><div class="grow"><b>${esc(title)}</b>${inner}</div></div>`;
    if (!mItems().length) return toast(t('noMeasureItems'), true);
    const s = sheet({title: t('x_measureImport'), wide: true, body: `<p class="muted">${esc(t('x_measureImportD'))}</p>
      ${step(1, t('x_yStep1'), `<small class="muted">${esc(t('x_mStep1H'))}</small><div data-sites style="margin-top:8px"></div><div class="row wrap" style="margin-top:8px"><button type="button" class="btn primary" data-tpl="xlsx">${icon('download')}${esc(t('x_mTpl'))} (Excel)</button><button type="button" class="btn ghost" data-tpl="csv">${icon('download')}CSV</button></div>`)}
      ${step(2, t('x_yStep2'), `<small class="muted">${esc(t('x_mStep2H'))}</small>`)}
      ${step(3, t('x_yStep3'), `<small class="muted">${esc(t('x_yStep3H'))}</small><label class="drop" data-drop style="margin-top:8px">${icon('upload')}<b>${esc(t('x_pickFile'))}</b><small>.xlsx / .csv</small><input type="file" accept=".xlsx,.csv,text/csv" hidden></label>`)}
      <div data-res></div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go disabled>${icon('check')}${esc(t('x_confirmImport'))}</button>`});
    const pick = multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : []);
    $$('[data-tpl]', s.el).forEach(b => b.onclick = async () => { const keep = b.innerHTML; b.disabled = true; b.innerHTML = `<span class="spin sm"></span>${esc(t('x_working'))}`; try { await X.measureTemplate(pick.get(), b.dataset.tpl); } catch (e) { console.warn(e); toast(t('netErr'), true); } b.disabled = false; b.innerHTML = keep; });
    const drop = s.q('[data-drop]'), inp = $('input', drop), res = s.q('[data-res]'), go = s.q('[data-go]');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); };
    inp.onchange = () => { if (inp.files[0]) read(inp.files[0]); inp.value = ''; };
    async function read(file) {
      res.innerHTML = `<div class="loading"><div class="spin"></div><span>${esc(t('reading'))}</span></div>`; go.disabled = true;
      try { const rows = /\.csv$/i.test(file.name) || /csv/.test(file.type) ? X.parseCsv(await file.text()) : await DPExcel.readRows(await file.arrayBuffer()); checked = await X.checkMeasureRows(rows || []); }
      catch (e) { res.innerHTML = empty('alert', t('excelFail'), String(e.message || e)); return; }
      draw();
      if (res.scrollIntoView) res.scrollIntoView({block: 'start', behavior: 'smooth'});
    }
    const okRows = () => checked.filter(x => !x.errs.length && !x.merged);
    function draw() {
      if (checked.noHead) { res.innerHTML = empty('alert', t('x_mNoHead'), MCOLS().join(' · ')); go.disabled = true; return; }
      const ok = okRows(), bad = checked.filter(x => x.errs.length), items = mItems();
      const vals = x => items.filter(i => x.values[i.id] != null).map(i => `<span class="${x.out.includes(i.id) ? 'bad' : ''}">${esc(L.measName(i))} <b class="num">${esc(String(x.values[i.id]))}</b>${x.old && x.old.values && x.old.values[i.id] != null && x.old.values[i.id] !== x.values[i.id] ? ` <s class="muted">${esc(String(x.old.values[i.id]))}</s>` : ''}</span>`).join(' · ');
      res.innerHTML = !checked.length ? empty('gauge', t('x_noRows')) : `<div class="kpis"><div class="kpi"><small>${esc(t('newOnes'))}</small><b class="num">${fmt.n(ok.filter(x => !x.old).length)}</b></div><div class="kpi"><small>${esc(t('x_rowUpd'))}</small><b class="num">${fmt.n(ok.filter(x => x.old).length)}</b></div><div class="kpi ${bad.length ? 'warn' : ''}"><small>${esc(t('issues'))}</small><b class="num">${fmt.n(bad.length)}</b></div></div>
        ${bad.length ? `<div class="warnrow">${icon('alert')}<span>${esc(t('x_badRowsY', {n: bad.length}))}</span></div>` : ''}
        <div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('x_row'))}</th><th>${esc(t('date'))}</th><th>${esc(t('block'))}</th><th>${esc(t('readings'))}</th><th>${esc(t('x_result'))}</th></tr></thead><tbody>
        ${checked.slice(0, 500).map(x => `<tr class="${x.errs.length ? 'warnrow' : ''}"><td class="num">${x.row}</td><td>${esc(x.date || '—')}</td><td>${esc(x.site ? `${App.siteName(x.site)} · ${x.block ? App.blockName(x.block) : '—'}` : '—')}</td><td>${vals(x)}</td>
          <td>${x.errs.length ? `<span class="bad">${icon('alert')}${esc(x.errs.join('；'))}</span>` : x.merged ? DPUI.pill(t('x_mMerged', {r: x.merged}), 'grey') : x.old ? DPUI.pill(t('x_rowUpd'), 'blue') : DPUI.pill(t('newOnes'), 'green')}</td></tr>`).join('')}
        </tbody></table></div>${checked.length > 500 ? `<p class="muted sm">${esc(t('x_moreRows', {n: checked.length - 500}))}</p>` : ''}`;
      go.disabled = !ok.length; go.innerHTML = `${icon('check')}${esc(t('x_confirmImportN', {n: fmt.n(ok.length)}))}`;
    }
    go.onclick = async () => {
      const ok = okRows(); if (!ok.length) return;
      if (!navigator.onLine) return toast(t('impNeedNet'), true);
      if (!await ask(t('x_mAsk', {n: fmt.n(ok.length)}), {ok: t('import')})) return;
      go.disabled = true; window.DP_BUSY = true;
      let n = 0;
      try {
        for (const x of ok) {
          if (x.old) await DPStore.set('measurements', x.old.id, {values: {...(x.old.values || {}), ...x.values}, ...(x.note ? {note: x.note} : {})});
          else await DPStore.add('measurements', {site: x.site, block: x.block, date: x.date, values: x.values, note: x.note, by: App.user.uid, at: Date.now(), src: 'import'});
          n++;
        }
      } catch (e) {
        console.error('measure import', e); window.DP_BUSY = false; go.disabled = false;
        res.insertAdjacentHTML('afterbegin', `<div class="notice bad">${icon('alert')}<div><b>${esc(t('impFailed', {n: fmt.n(n), m: fmt.n(ok.length)}))}</b><small>${esc(String(e.code || e.message || e).slice(0, 80))}</small></div></div>`);
        return;
      }
      window.DP_BUSY = false;
      App.audit('measureImport', '', {n});
      toast(t('x_mDone', {n: fmt.n(n)})); s.close();
    };
  };

  // ---------- work timeline: the 时间线 view as a coloured Excel (timeline, list, heat map); CSV = the list ----------
  // pre: what the tasks page shows now {site, type, who, hide: [keys of colBy], colBy, rows, span, at}
  const argb = h => 'FF' + h.replace('#', '').toUpperCase();
  const mix = (h, f) => { const v = parseInt(h.slice(1), 16), c = [v >> 16, (v >> 8) & 255, v & 255].map(x => Math.round(255 - (255 - x) * f)); return '#' + c.map(x => x.toString(16).padStart(2, '0')).join(''); };
  const deep = (h, f) => { const v = parseInt(h.slice(1), 16); return '#' + [v >> 16, (v >> 8) & 255, v & 255].map(x => Math.round(x * f).toString(16).padStart(2, '0')).join(''); };
  const darkOn = h => { const v = parseInt(h.slice(1), 16); return ((v >> 16) * 299 + ((v >> 8) & 255) * 587 + (v & 255) * 114) / 1000 < 150; };
  const fill = h => ({type: 'pattern', pattern: 'solid', fgColor: {argb: argb(h)}});
  const LINE = {style: 'thin', color: {argb: 'FFE3DED3'}}, GRID = {top: LINE, left: LINE, bottom: LINE, right: LINE};
  const RED = {style: 'medium', color: {argb: 'FFE0393E'}}, REDBOX = {top: RED, left: RED, bottom: RED, right: RED};
  const GREEN = '#1f5b3f';
  // one or two letters per work type for the cells: 施肥 → 肥, Spraying → Spr; never two types the same
  function typeShorts() {
    const m = new Map(), used = new Set();
    for (const ty of App.types) {
      const n = String(App.typeName(ty.id) || ty.id).trim(), cjk = /[\u3400-\u9fff]/.test(n);
      const tries = cjk ? [n.slice(-1), n.slice(0, 1), n.slice(0, 2), n] : [n.slice(0, 3), n.slice(0, 4), n];
      const s = tries.find(x => x && !used.has(x)) || n; used.add(s); m.set(ty.id, s);
    }
    return m;
  }
  X.plan = (pre = {}) => {
    const WC = window.WorkColors, TL = window.WorkTimeline;
    const hidden = pre.hide || [], filtered = !!(pre.site || pre.type || pre.who || hidden.length);
    const c = {scope: filtered ? 'view' : 'all', span: pre.span || 'month', at: pre.at || DP.today(), rows: pre.rows || 'block', by: WC.BY.includes(pre.colBy) ? pre.colBy : 'type'};
    const seg = (key, items) => `<div class="seg wrap" data-seg="${key}">${items.map(([v, l]) => `<button type="button" data-v="${v}" class="${c[key] === v ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
    const pLabel = () => { const [a] = TL.range(c.at, c.span), y = a.slice(0, 4); return c.span === 'year' ? y : c.span === 'quarter' ? `${y} Q${Math.floor((+a.slice(5, 7) - 1) / 3) + 1}` : fmt.month(a.slice(0, 7)); };
    const fText = [pre.site && App.siteName(pre.site), pre.type && App.typeName(pre.type), pre.who && App.userName(pre.who), hidden.length && t('x_hiddenN', {n: hidden.length})].filter(Boolean).join(' · ');
    const body = (filtered ? field(t('x_scope'), seg('scope', [['view', t('x_scopeView')], ['all', t('x_scopeAll')]]), fText) : '') +
      field(t('x_period'), `<div class="xper"><button type="button" class="iconbtn sm" data-pm="-1" aria-label="${esc(t('prevMonth'))}">${icon('chevL')}</button><b data-pl></b><button type="button" class="iconbtn sm" data-pm="1" aria-label="${esc(t('nextMonth'))}">${icon('chevR')}</button></div>` + seg('span', ['month', 'quarter', 'year'].map(k => [k, t('tlSpan_' + k)]))) +
      field(t('tlRows'), seg('rows', ['block', 'site', 'type', 'who'].map(k => [k, t(k === 'block' ? 'tlRow_block' : 'colBy_' + k)]))) +
      field(t('colBy'), seg('by', WC.BY.map(k => [k, t('colBy_' + k)])), t('x_planHint'));
    return X.open({title: t('x_plan'), lead: t('x_planD'), body,
      init: s => {
        const pl = () => { s.q('[data-pl]').textContent = pLabel(); };
        s.el.addEventListener('click', e => {
          const b = e.target.closest('[data-seg] [data-v]');
          if (b) { const k = b.closest('[data-seg]').dataset.seg; c[k] = b.dataset.v; $$(`[data-seg="${k}"] [data-v]`, s.el).forEach(x => x.classList.toggle('on', x === b)); pl(); return; }
          const m = e.target.closest('[data-pm]'); if (!m) return;
          const [a] = TL.range(c.at, c.span), step = c.span === 'year' ? 12 : c.span === 'quarter' ? 3 : 1, d = new Date(+a.slice(0, 4), +a.slice(5, 7) - 1 + (+m.dataset.pm) * step, 1);
          c.at = DP.ymd(d); pl();
        });
        pl(); return c;
      },
      async run(c, format) {
        const [a, b] = TL.range(c.at, c.span), view = c.scope === 'view';
        const site = view ? pre.site || '' : '', type = view ? pre.type || '' : '', who = view ? pre.who || '' : '', hide = new Set(view ? hidden : []);
        const list = (await DPStore.list('tasks', {...TaskOps.query(DP.addDays(a, -L.MAX_DAYS), b), noRows: true})).filter(x => x.status !== 'cancelled' && !x.deleted && x.date <= b && L.dueOf(x) >= a &&
          (!site || L.onSite(x, site)) && (!type || x.type === type) && (!who || (x.assignees || []).includes(who)) && !hide.has(WC.key(x, pre.colBy, pre.who)))
          .sort((m, n) => m.date.localeCompare(n.date) || App.typeName(m.type).localeCompare(App.typeName(n.type)));
        if (!list.length) return 0;
        const PN = t('x_plan').replace(/\s*[（(].*?[)）]\s*/g, '').trim();
        const by = c.by, kOf = x => WC.key(x, by, who), keys = WC.order(by, [...new Set(list.map(kOf))]), cmap = WC.colors(by, keys);
        const od = x => !WC.isDone(x) && L.timeState(x) === 'overdue', stName = x => WC.label('status', WC.key(x, 'status'));
        const where = x => x.block ? App.blockName(x.block) : t('wholeSite');
        const ppl = x => (x.assignees || []).map(App.userName).join('、');
        const lhead = [t('date'), t('dueDate'), t('kind'), t('site'), t('block'), t('x_people'), t('status'), t('x_doneOn'), t('note')];
        const lrow = x => [x.date, L.dueOf(x), App.typeName(x.type), App.taskSiteNames(x), where(x), ppl(x), stName(x), x.doneDate || '', x.note || ''];
        if (format === 'csv') { X.csv(X.name(t('x_plan').replace(/\s*[（(].*?[)）]\s*/g, '').trim() + '-' + pLabel(), 'csv'), [lhead, ...list.map(lrow)]); return list.length; }
        const sites = site ? [site] : App.mySites(), model = TL.model(list, {rows: c.rows, a, b, sites, who});
        const n = Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5) + 1, days = [...Array(n)].map((_, i) => DP.addDays(a, i));
        const td = DP.today(), wd = d => new Date(d + 'T12:00:00').getDay(), SH = typeShorts();
        // the columns: one per day (a month, a quarter) or one per week from Monday (a year)
        const cols = [];
        if (c.span !== 'year') days.forEach(d => cols.push({from: d, to: d, mid: d, num: +d.slice(8), we: wd(d) % 6 === 0, today: d === td}));
        else { let i = 0; while (i < n) { let j = i; while (j + 1 < n && wd(days[j + 1]) !== 1) j++; const f = days[i], e = days[j]; cols.push({from: f, to: e, mid: days[Math.min(j, i + 3)], num: +f.slice(8), we: false, today: f <= td && td <= e}); i = j + 1; } }
        const NC = cols.length;
        const short = x => c.rows === 'type' ? (x.block ? App.blockName(x.block) : '•') : SH.get(x.type) || '•';
        const tip = x => [App.typeName(x.type) + (WC.isDone(x) ? ' ✓' : ''), App.taskSiteNames(x) + ' · ' + where(x), x.date + (L.dueOf(x) !== x.date ? ' → ' + L.dueOf(x) : ''), ppl(x), stName(x), x.note || ''].filter(Boolean).join('\n');
        const scopeText = [`${t('site')}: ${site ? App.siteName(site) : t('tc_all')}`, `${t('kind')}: ${type ? App.typeName(type) : t('tc_all')}`, `${t('x_people')}: ${who ? App.userName(who) : t('x_allPeople')}`, hide.size ? t('x_hiddenN', {n: hide.size}) : '', `${t('colBy')}: ${t('colBy_' + by)}`].filter(Boolean).join('   ·   ');
        const stamp = t('x_exportedBy', {d: DP.today(), n: App.user.name || ''});
        const monthsOf = (L2 = days) => { const ms = []; L2.forEach((d, i) => { const m = d.slice(0, 7); if (!ms.length || ms[ms.length - 1].m !== m) ms.push({m, i, n: 0}); ms[ms.length - 1].n++; }); return ms; };
        const monName = m => DP.intl('DateTimeFormat', {month: 'short'}).format(new Date(m + '-15T12:00:00'));
        await DPExcel.build(X.name(PN + '-' + pLabel(), 'xlsx'), wb => {
          // ---- 1. timeline: one row per block / garden / type / person, one column per day ----
          const ws = wb.addWorksheet(t('viewTl').slice(0, 31), {properties: {defaultRowHeight: 20}, views: [{state: 'frozen', xSplit: 3, ySplit: 5, showGridLines: false}]});
          const D0 = 4, last = D0 + NC - 1;
          ws.getColumn(1).width = 16; ws.getColumn(2).width = 14; ws.getColumn(3).width = 6;
          for (let i = 0; i < NC; i++) ws.getColumn(D0 + i).width = c.span === 'month' ? 5.2 : c.span === 'quarter' ? 3.4 : 4.2;
          const title = ws.getCell(1, 1); title.value = `LKE · ${PN} · ${pLabel()}`; title.font = {bold: true, size: 15, color: {argb: argb(GREEN)}};
          ws.getCell(2, 1).value = scopeText + '   ·   ' + stamp; ws.getCell(2, 1).font = {size: 10, color: {argb: 'FF6B665C'}};
          ws.getRow(1).height = 24;
          const hcell = (r, col, v) => { const x = ws.getCell(r, col); x.value = v; x.fill = fill(GREEN); x.font = {bold: true, color: {argb: 'FFFFFFFF'}, size: 10}; x.alignment = {vertical: 'middle', horizontal: 'center'}; x.border = {left: {style: 'thin', color: {argb: 'FF2F7556'}}, right: {style: 'thin', color: {argb: 'FF2F7556'}}}; return x; };
          const heads = c.rows === 'block' ? [t('site'), t('block')] : [t(c.rows === 'site' ? 'site' : c.rows === 'type' ? 'kind' : 'x_people'), ''];
          hcell(4, 1, heads[0]); hcell(4, 2, heads[1]); hcell(4, 3, t('x_count')); [1, 2, 3].forEach(k => hcell(5, k, null));
          if (c.rows === 'block') { ws.mergeCells(4, 1, 5, 1); ws.mergeCells(4, 2, 5, 2); } else ws.mergeCells(4, 1, 5, 2);
          ws.mergeCells(4, 3, 5, 3);
          for (const o of monthsOf(cols.map(k => k.mid))) { hcell(4, D0 + o.i, c.span === 'month' ? fmt.month(o.m) : monName(o.m)); for (let k = 1; k < o.n; k++) hcell(4, D0 + o.i + k, null); if (o.n > 1) ws.mergeCells(4, D0 + o.i, 4, D0 + o.i + o.n - 1); }
          cols.forEach((k, i) => {
            const x = ws.getCell(5, D0 + i), we = k.we;
            x.value = c.span === 'quarter' && wd(k.from) !== 1 && k.num !== 1 && !k.today ? null : k.num;
            x.fill = fill(k.today ? '#f2c200' : we ? '#e6efe9' : '#f4f8f5'); x.font = {size: c.span === 'quarter' ? 7 : 9, bold: k.today, color: {argb: k.today ? 'FF1F1A0F' : we ? 'FF7A8B80' : 'FF3D5A49'}};
            x.alignment = {horizontal: 'center', vertical: 'middle'}; x.border = {bottom: {style: 'thin', color: {argb: 'FFC9D9CF'}}};
          });
          ws.getRow(4).height = 20; ws.getRow(5).height = 18;
          let r = 6, prevTop = null, gStart = 6;
          const closeGroup = () => { if (c.rows === 'block' && r - 1 > gStart) ws.mergeCells(gStart, 1, r - 1, 1); };
          for (const row of model) {
            const top = row.top || null;
            if (c.rows === 'block' && top !== prevTop) { if (prevTop !== null) closeGroup(); gStart = r; prevTop = top; }
            const A = ws.getCell(r, 1), B = ws.getCell(r, 2), C = ws.getCell(r, 3);
            if (row.top) { A.value = row.top; B.value = row.name; } else { A.value = row.label; }
            C.value = row.bars.length || null;
            [A, B, C].forEach(x => { x.border = GRID; x.alignment = {vertical: 'middle', wrapText: x === A}; x.font = {size: 10, bold: x !== C, color: {argb: x === C ? 'FF8A8478' : 'FF2B2B2B'}}; });
            A.font = {size: 10, bold: true, color: {argb: row.top ? 'FF3D5A49' : 'FF2B2B2B'}}; C.alignment = {horizontal: 'center', vertical: 'middle'};
            if (!row.top) ws.mergeCells(r, 1, r, 2);
            const notes = new Map();
            cols.forEach((k, i) => {
              const x = ws.getCell(r, D0 + i), on = row.bars.filter(g => g.s <= k.to && k.from <= g.e).map(g => g.x);
              x.border = GRID; x.alignment = {horizontal: 'center', vertical: 'middle'};
              if (!on.length) { if (k.today) x.fill = fill('#fff6cc'); else if (k.we) x.fill = fill('#f3f1ec'); return; }
              const f = on[0], col = cmap.get(kOf(f)) || '#8d877b', done = on.every(WC.isDone), bg = done ? col : mix(col, .32);
              x.fill = fill(bg);
              { x.value = [...new Set(on.map(short))].join('+'); x.font = {size: c.span === 'month' ? 9 : 7, bold: true, color: {argb: done ? (darkOn(bg) ? 'FFFFFFFF' : 'FF1F1A0F') : argb(deep(col, .6))}}; }
              if (on.some(od)) x.border = REDBOX;
              const starts = on.filter(z => (k.from <= z.date && z.date <= k.to) || (i === 0 && z.date < a));
              if (starts.length) notes.set(i, starts.map(tip).join('\n\n'));
            });
            for (const [i, txt] of notes) ws.getCell(r, D0 + i).note = {texts: [{text: txt, font: {size: 9}}], margins: {insetmode: 'auto'}};
            ws.getRow(r).height = row.top ? 20 : 22; r++;
          }
          closeGroup();
          // site groups: a darker line between gardens
          if (c.rows === 'block') { let p = null; for (let k = 6; k < r; k++) { const v = ws.getCell(k, 1).master.value; if (p !== null && v !== p) for (let col = 1; col <= last; col++) { const x = ws.getCell(k, col); x.border = {...x.border, top: {style: 'medium', color: {argb: 'FF8FA89A'}}}; } p = v; } }
          // legend
          r += 1; ws.getCell(r, 1).value = t('x_legend'); ws.getCell(r, 1).font = {bold: true, size: 12, color: {argb: argb(GREEN)}}; r++;
          const sw = (rr, bg, txt, label, box) => { const s = ws.getCell(rr, 1); s.fill = fill(bg); s.value = txt || null; s.font = {bold: true, size: 9, color: {argb: darkOn(bg) ? 'FFFFFFFF' : 'FF1F1A0F'}}; s.alignment = {horizontal: 'center', vertical: 'middle'}; s.border = box || GRID; const l = ws.getCell(rr, 2); l.value = label; l.font = {size: 10}; l.alignment = {vertical: 'middle'}; };
          for (const k of keys) sw(r++, cmap.get(k) || '#8d877b', by === 'type' ? SH.get(k) : '', WC.label(by, k));
          r++;
          const demo = '#4f7a63';
          sw(r++, demo, '', t('x_lgDone')); sw(r++, mix(demo, .32), '', t('x_lgPlanned')); sw(r++, mix(demo, .32), '', t('x_lgOver'), REDBOX);
          if (c.span !== 'year') sw(r++, '#f3f1ec', '', t('x_lgWeekend'));
          sw(r++, '#fff6cc', '', t('today'));
          if (by !== 'type' && c.rows !== 'type') { r++; ws.getCell(r, 1).value = t('x_shorts') + '  ' + App.types.filter(ty => list.some(x => x.type === ty.id)).map(ty => `${SH.get(ty.id)} = ${App.typeName(ty.id)}`).join('   '); ws.getCell(r, 1).font = {size: 10, color: {argb: 'FF6B665C'}}; r++; }
          ws.getCell(r + 1, 1).value = t('x_noteHint'); ws.getCell(r + 1, 1).font = {size: 9, italic: true, color: {argb: 'FF8A8478'}};
          ws.pageSetup = {orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: {left: .3, right: .3, top: .4, bottom: .4, header: .2, footer: .2}, printTitlesRow: '4:5'};

          // ---- 2. the list, with filters on every column ----
          const wl = wb.addWorksheet(t('x_listSheet').slice(0, 31), {views: [{state: 'frozen', ySplit: 1}]});
          const wid = [13, 13, 14, 18, 12, 22, 13, 13, 36];
          wl.columns = lhead.map((h, i) => ({header: h, width: wid[i]}));
          wl.getRow(1).eachCell(x => { x.fill = fill(GREEN); x.font = {bold: true, color: {argb: 'FFFFFFFF'}}; x.alignment = {vertical: 'middle'}; }); wl.getRow(1).height = 22;
          const dcol = {type: 3, site: 4, who: 6, status: 7}[by];
          const asDate = s => s ? new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))) : null;
          list.forEach((x, i) => {
            const v = lrow(x); v[0] = asDate(v[0]); v[1] = asDate(v[1]); v[7] = asDate(v[7]);
            const row = wl.addRow(v); row.height = 18;
            [1, 2, 8].forEach(k => { row.getCell(k).numFmt = 'yyyy-mm-dd'; });
            row.eachCell({includeEmpty: true}, (cl, k) => { if (k > 9) return; cl.border = {bottom: LINE}; cl.alignment = {vertical: 'middle', wrapText: k === 9, horizontal: [1, 2, 8].includes(k) ? 'center' : 'left', indent: [1, 2, 8].includes(k) ? 0 : 1}; if (i % 2) cl.fill = fill('#f8f7f3'); });
            const col = cmap.get(kOf(x)) || '#8d877b', kc = row.getCell(dcol);
            kc.fill = fill(mix(col, .3)); kc.border = {left: {style: 'thick', color: {argb: argb(col)}}, bottom: LINE}; kc.font = {bold: true};
            if (od(x)) { const s = row.getCell(7); s.font = {bold: true, color: {argb: 'FFD92D33'}}; }
            else if (WC.isDone(x)) row.getCell(7).font = {color: {argb: 'FF2E9E5B'}, bold: true};
          });
          wl.autoFilter = {from: {row: 1, column: 1}, to: {row: list.length + 1, column: 9}};
          wl.pageSetup = {orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0};

          // ---- 3. heat map: work-days per row per month (a year) or per week (a month or a quarter) ----
          const wh = wb.addWorksheet(t('x_heatSheet').slice(0, 31), {views: [{state: 'frozen', xSplit: 2, ySplit: 4, showGridLines: false}]});
          const buckets = [];
          if (c.span === 'year') for (const o of monthsOf()) buckets.push({label: monName(o.m), from: days[o.i], to: days[o.i + o.n - 1]});
          else { let i = 0; while (i < n) { let j = i; while (j + 1 < n && wd(days[j + 1]) !== 1) j++; buckets.push({label: `${+days[i].slice(5, 7)}/${+days[i].slice(8)}–${+days[j].slice(8)}`, from: days[i], to: days[j]}); i = j + 1; } }
          const span = (g, f, t2) => { const s = g.s > f ? g.s : f, e = g.e < t2 ? g.e : t2; return s > e ? 0 : Math.round((Date.parse(e + 'T12:00:00') - Date.parse(s + 'T12:00:00')) / 864e5) + 1; };
          const grid = model.map(row => buckets.map(k => row.bars.reduce((sum, g) => sum + span(g, k.from, k.to), 0)));
          const max = Math.max(1, ...grid.flat());
          wh.getColumn(1).width = 16; wh.getColumn(2).width = 14; buckets.forEach((_, i) => { wh.getColumn(3 + i).width = c.span === 'year' ? 8 : 10; }); wh.getColumn(3 + buckets.length).width = 9;
          wh.getCell(1, 1).value = `LKE · ${t('x_heatSheet')} · ${pLabel()}`; wh.getCell(1, 1).font = {bold: true, size: 15, color: {argb: argb(GREEN)}};
          wh.getCell(2, 1).value = t(c.span === 'year' ? 'x_heatMonth' : 'x_heatWeek') + '   ·   ' + scopeText; wh.getCell(2, 1).font = {size: 10, color: {argb: 'FF6B665C'}};
          const hh = (col, v) => { const x = wh.getCell(4, col); x.value = v; x.fill = fill(GREEN); x.font = {bold: true, color: {argb: 'FFFFFFFF'}, size: 10}; x.alignment = {horizontal: 'center', vertical: 'middle', wrapText: true}; };
          hh(1, heads[0]); hh(2, heads[1]); buckets.forEach((k, i) => hh(3 + i, k.label)); hh(3 + buckets.length, t('x_total')); wh.getRow(4).height = 22;
          if (c.rows !== 'block') wh.mergeCells(4, 1, 4, 2);
          const heat = v => v ? mix('#1f7a4d', .12 + .88 * v / max) : '#ffffff';
          model.forEach((row, ri) => {
            const rr = 5 + ri, A = wh.getCell(rr, 1), B = wh.getCell(rr, 2);
            if (row.top) { A.value = row.top; B.value = row.name; } else { A.value = row.label; wh.mergeCells(rr, 1, rr, 2); }
            [A, B].forEach(x => { x.font = {bold: true, size: 10, color: {argb: x === A && row.top ? 'FF3D5A49' : 'FF2B2B2B'}}; x.border = GRID; x.alignment = {vertical: 'middle'}; });
            grid[ri].forEach((v, i) => { const x = wh.getCell(rr, 3 + i), bg = heat(v); x.value = v || null; x.fill = fill(bg); x.font = {bold: v > 0, size: 10, color: {argb: darkOn(bg) ? 'FFFFFFFF' : 'FF2B2B2B'}}; x.alignment = {horizontal: 'center', vertical: 'middle'}; x.border = {top: {style: 'thin', color: {argb: 'FFFFFFFF'}}, left: {style: 'thin', color: {argb: 'FFFFFFFF'}}, bottom: {style: 'thin', color: {argb: 'FFFFFFFF'}}, right: {style: 'thin', color: {argb: 'FFFFFFFF'}}}; });
            const tot = wh.getCell(rr, 3 + buckets.length); tot.value = grid[ri].reduce((p, q) => p + q, 0) || null; tot.font = {bold: true}; tot.alignment = {horizontal: 'center', vertical: 'middle'}; tot.fill = fill('#f4f8f5'); tot.border = GRID;
            wh.getRow(rr).height = 20;
          });
          const tr = 5 + model.length, T = wh.getCell(tr, 1); T.value = t('x_total'); wh.mergeCells(tr, 1, tr, 2); T.font = {bold: true};
          buckets.forEach((_, i) => { const x = wh.getCell(tr, 3 + i); x.value = grid.reduce((p, g) => p + g[i], 0) || null; x.font = {bold: true}; x.alignment = {horizontal: 'center'}; x.fill = fill('#f4f8f5'); x.border = {top: {style: 'medium', color: {argb: argb(GREEN)}}}; });
          const all = wh.getCell(tr, 3 + buckets.length); all.value = grid.flat().reduce((p, q) => p + q, 0); all.font = {bold: true}; all.alignment = {horizontal: 'center'}; all.fill = fill('#e1f1ea'); all.border = {top: {style: 'medium', color: {argb: argb(GREEN)}}};
          T.fill = fill('#f4f8f5'); T.border = {top: {style: 'medium', color: {argb: argb(GREEN)}}};
          // the scale
          const sr = tr + 2; wh.getCell(sr, 1).value = t('x_scale'); wh.getCell(sr, 1).font = {bold: true, size: 10, color: {argb: argb(GREEN)}};
          [0, .25, .5, .75, 1].forEach((f, i) => { const v = Math.round(max * f), x = wh.getCell(sr, 3 + i), bg = heat(v); x.value = v; x.fill = fill(bg); x.font = {bold: true, size: 9, color: {argb: darkOn(bg) ? 'FFFFFFFF' : 'FF2B2B2B'}}; x.alignment = {horizontal: 'center'}; x.border = GRID; });
          wh.pageSetup = {orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0};
        });
        return list.length;
      }});
  };

  // ---------- the export page ----------
  const KINDS = [['measure', 'soil', 'x_measure', 'x_measureD'], ['trees', 'tree', 'x_trees', 'x_treesD'], ['harvest', 'fruit', 'x_harvest', 'x_harvestD'], ['work', 'tasks', 'x_work', 'x_workD'], ['plan', 'gantt', 'x_plan', 'x_planD'],
    ['problems', 'bug', 'x_problems', 'x_problemsD'], ['noLoc', 'pin', 'x_noLoc', 'x_noLocD'], ['stock', 'box', 'x_stock', 'x_stockD'], ['usage', 'box', 'x_usage', 'x_usageD'], ['weather', 'rain', 'x_weather', 'x_weatherD']];
  App.page('exports', {title: 'nav_exports', icon: 'download', show: u => DP.isMgmt(u), render(el) {
    if (!App.isMgmt()) { el.innerHTML = `<div class="card">${empty('lock', t('noAccess'))}</div>`; return; }
    el.innerHTML = DPUI.mtitle(t('nav_exports')) + `<div class="pagehead"><p>${esc(t('exportsLead'))}</p></div>
      <div class="xgrid">${KINDS.filter(([k]) => k !== (App.usageMode() ? 'stock' : 'usage')).map(([k, ic, ti, d]) => `<button class="card xcard tap" data-x="${k}"><span class="l-ic brand">${icon(ic)}</span><span class="grow"><b>${esc(t(ti))}</b><small>${esc(t(d))}</small></span>${icon('download')}</button>`).join('')}
        <button class="card xcard tap" data-x="people"><span class="l-ic brand">${icon('users')}</span><span class="grow"><b>${esc(t('x_people2'))}</b><small>${esc(t('x_peopleD'))}</small></span>${icon('chevR')}</button>
        ${App.can('importTrees') ? `<button class="card xcard tap" data-x="yieldImport"><span class="l-ic gold">${icon('upload')}</span><span class="grow"><b>${esc(t('x_yieldImport'))}</b><small>${esc(t('x_yieldImportD'))}</small></span>${icon('chevR')}</button>` : ''}
        ${App.can('importTrees') ? `<button class="card xcard tap" data-x="treeImport"><span class="l-ic gold">${icon('upload')}</span><span class="grow"><b>${esc(t('nav_import'))}</b><small>${esc(t('x_treeImportD'))}</small></span>${icon('chevR')}</button>` : ''}
        ${App.can('measure') && App.feat('soilEdit') ? `<button class="card xcard tap" data-x="measureImport"><span class="l-ic gold">${icon('upload')}</span><span class="grow"><b>${esc(t('x_measureImport'))}</b><small>${esc(t('x_measureImportD'))}</small></span>${icon('chevR')}</button>` : ''}
        ${App.usageMode() ? '' : `<button class="card xcard tap" data-x="stockImport"><span class="l-ic gold">${icon('upload')}</span><span class="grow"><b>${esc(t('x_stockImport'))}</b><small>${esc(t('x_stockImportD'))}</small></span>${icon('chevR')}</button>`}</div>`;
    el.onclick = e => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      const k = b.dataset.x;
      if (k === 'people') return App.go('people');
      if (k === 'treeImport') return App.go('import');
      X[k]({site: ''});
    };
  }});
})();
