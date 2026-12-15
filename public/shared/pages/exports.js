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
    if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-\d/.test(s))) s = "'" + s;   // keep Excel from reading text as a formula
    return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  X.csvText = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  function saveBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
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
  function range(box, preset = '30') {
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
    return {get: () => { let a = f.value || '', b = to.value || ''; if (a && b && a > b) [a, b] = [b, a]; return {from: a, to: b}; }};
  }
  const siteItems = () => App.mySites().map(s => ({v: s, label: App.siteName(s)}));
  const field = (label, inner, hint = '') => `<div class="fieldcol"><b>${esc(label)}</b>${inner}${hint ? `<small class="muted">${esc(hint)}</small>` : ''}</div>`;
  const dateWhere = (from, to) => [...(from ? [['date', '>=', from]] : []), ...(to ? [['date', '<=', to]] : [])];

  // the export sheet: fields + Excel/CSV + Export button. run(sheet, format) returns the number of rows written.
  X.open = ({title, sub = '', body, init, run, lead = ''}) => {
    let format = DP.ls.get('dp.xfmt') || 'xlsx';
    const s = sheet({title, sub, wide: true, body: `${lead ? `<p class="muted">${esc(lead)}</p>` : ''}${body}
      ${field(t('x_format'), `<div class="seg" data-fmt><button type="button" data-f="xlsx">${icon('download')}Excel (.xlsx)</button><button type="button" data-f="csv">CSV</button></div>`, t('x_csvHint'))}`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go>${icon('download')}${esc(t('x_export'))}</button>`});
    const fb = () => $$('[data-f]', s.el).forEach(b => b.classList.toggle('on', b.dataset.f === format));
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
  X.quick = ({title, sub, run}) => X.open({title, sub, body: '', run});

  // ---------- measurements ----------
  X.measure = (pre = {}) => X.open({title: t('x_measure'), lead: t('x_measureD'),
    body: field(t('sites'), '<div data-sites></div>') + field(t('x_params'), '<div data-items></div>') + field(t('x_dates'), '<div data-range></div>'),
    init: s => ({sites: multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : []),
      items: multi(s.q('[data-items]'), (App.settings.measureItems || []).map(i => ({v: i.id, label: i.name + (i.unit ? ` (${i.unit})` : '')}))),
      range: range(s.q('[data-range]'), 'year')}),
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
    const [tasks, ss, manual] = await Promise.all([DPStore.list('tasks', {where: [['site', '==', site]]}), PC.seasons(site), DPStore.list('manualSeasons', {where: [['site', '==', site]]})]);
    const y = L.yieldByTree(tasks.filter(x => x.type === 'tie' || x.type === 'harvest'), {[site]: ss}, manual);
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
    async run(c, format) {
      const sites = c.sites.get(), withS = c.seasons.checked, onlyBlocks = c.blocks && !c.blocks.all() ? c.blocks.get() : null;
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
        const [tasks, ss] = await Promise.all([DPStore.list('tasks', {where: [['site', '==', site], ...dateWhere(from, to)]}), PC.seasons(site)]);
        await PC.trees(site);
        for (const tk of tasks) {
          if (tk.status === 'cancelled' || !types.includes(tk.type)) continue;
          for (const e of L.entryList(tk)) {
            if (!e.tree || !(e.count > 0)) continue;
            const code = L.treeCode(e.tree); if (q && !code.replace(/\s+/g, '').includes(q)) continue;
            const d = e.date || tk.date, s = L.seasonOf(ss, d), tr = PC.treeNow(site, e.tree) || {};
            const flags = (e.checks || []).map(k => t('chk_' + k.kind)).join('、');
            rows.push([d, s ? L.seasonLabel(s) : '', App.siteName(site), App.blockName(tr.block || tk.block), code, e.variety || tr.variety || '', App.typeName(tk.type), +e.count, App.userName(e.by), t('st_' + tk.status), e.eremark || '', flags]);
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
      const flagName = f => f === 'outside' ? t('notInBlock') : t('chk_' + f);
      for (const site of c.sites.get()) {
        const tasks = await DPStore.list('tasks', {where: [['site', '==', site], ...dateWhere(from, to)]});
        for (const tk of tasks.sort((a, b) => (a.date || '').localeCompare(b.date || ''))) {
          if (!types.includes(tk.type)) continue;
          const ss = L.sessionList(tk), es = L.entryList(tk);
          const people = [...new Set([...(tk.assignees || []), ...ss.map(s => s.by), ...es.map(e => e.by)].filter(Boolean))];
          if (who && !people.includes(who)) continue;
          const mine = s => !who || s.by === who;
          const st0 = ss.filter(mine).map(s => s.startAt).filter(Boolean), en0 = ss.filter(mine).map(s => s.endAt).filter(Boolean);
          const mins = ss.filter(mine).reduce((a, s) => a + (s.startAt && s.endAt ? (s.endAt - s.startAt) / 6e4 : 0), 0);
          const ent = es.filter(e => !who || e.by === who);
          const flags = L.taskFlags(tk).map(flagName).join('、');
          const ts = L.timeState(tk); if (flags) red.push([rows.length, 13]); if (ts === 'overdue' || ts === 'late') red.push([rows.length, 2]);
          rows.push([tk.date || '', L.dueOf(tk), ts === 'overdue' || ts === 'late' || ts === 'ontime' ? t('ts_' + ts) : '', App.typeName(tk.type), App.siteName(site), App.blockName(tk.block), people.map(App.userName).join('、'), t('st_' + tk.status),
            st0.length ? hm(Math.min(...st0)) : '', en0.length ? hm(Math.max(...en0)) : '', mins ? Math.round(mins) : '', new Set(ent.map(e => e.tree)).size || '', ent.reduce((a, e) => a + (+e.count || 0), 0) || '', flags, tk.remark || tk.note || '', filled(tk)]);
          for (const s of ss.filter(mine)) {
            const sf = L.sessionFlags(tk, s).map(f => f === 'startNear' ? t('x_nearBlock') : t('notInBlock')).join('、');
            if (sf) sred.push([srows.length, 9]);
            srows.push([ymdOf(s.startAt) || tk.date || '', App.typeName(tk.type), App.siteName(site), App.blockName(tk.block), App.userName(s.by), hm(s.startAt), hm(s.endAt), s.startAt && s.endAt ? Math.round((s.endAt - s.startAt) / 6e4) : '', s.startBlock ? App.blockName(s.startBlock.block) : (s.startGps ? '' : t('noGps')), sf]);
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
  X.problems = (pre = {}) => X.open({title: t('x_problems'), lead: t('x_problemsD'),
    body: field(t('sites'), '<div data-sites></div>') + field(t('status'), `<div class="seg" data-ps><button type="button" data-v="open" class="on">${esc(t('x_openOnly'))}</button><button type="button" data-v="all">${esc(t('tc_all'))}</button></div>`),
    init: s => { const c = {sites: multi(s.q('[data-sites]'), siteItems(), pre.site ? [pre.site] : []), ps: 'open'}; s.q('[data-ps]').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; c.ps = b.dataset.v; $$('[data-ps] button', s.el).forEach(x => x.classList.toggle('on', x === b)); }; return c; },
    async run(c, format) {
      const head = [t('x_reported'), t('site'), t('block'), t('treeNo'), t('x_kind'), t('note'), t('status'), t('by'), t('x_daysOpen'), t('x_resolvedAt'), t('ps_resolved')], rows = [head];
      let all = [];
      for (const site of c.sites.get()) { await PC.trees(site); all = all.concat((await DPStore.list('problems', {where: [['site', '==', site]]})).filter(x => !x.deleted && (c.ps === 'all' || x.status !== 'resolved'))); }
      all.sort((a, b) => (DP.toMs(a.at) || 0) - (DP.toMs(b.at) || 0));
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
  const dateOfCell = v => {
    if (v instanceof Date && !isNaN(v)) return DP.ymd(v);
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return DP.ymd(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
    const s = String(v ?? '').trim(); if (!s) return '';
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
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
      const low = String(lowRaw ?? '').trim() === '' ? null : Number(String(lowRaw).replace(/,/g, ''));
      if (low != null && !(low >= 0)) x.errs.push(t('x_errLow'));
      const qty = String(qtyRaw ?? '').trim() === '' ? 0 : Number(String(qtyRaw).replace(/,/g, ''));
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

  // ---------- people (the list as filtered on screen) ----------
  X.people = (list, last = {}) => X.quick({title: t('x_people2'), sub: t('x_nPeople', {n: list.length}), async run(c, format) {
    const rows = [[t('name'), t('phone'), t('role'), t('sites'), t('blocks'), t('language'), t('status'), t('x_added'), t('lastLogin')]];
    for (const u of list) rows.push([u.name || '', DP.showPhone(u.phone || ''), L.roleLabel(u, App.settings), (u.sites || []).length ? u.sites.map(App.siteName).join('、') : t('allSites'), (u.blocks || []).map(App.blockName).filter(Boolean).join('、'), u.lang ? DP.langLabel(u.lang) : '', u.active === false ? t('inactive') : t('x_active'), ymdOf(u.createdAt), dtOf(last[u.id])]);
    if (rows.length < 2) return 0;
    await X.save(format, t('nav_people'), [{name: t('nav_people'), rows, widths: [18, 16, 14, 26, 18, 14, 10, 12, 17]}], rows);
    return rows.length - 1;
  }});

  // ---------- the export page ----------
  const KINDS = [['measure', 'gauge', 'x_measure', 'x_measureD'], ['trees', 'tree', 'x_trees', 'x_treesD'], ['harvest', 'fruit', 'x_harvest', 'x_harvestD'], ['work', 'tasks', 'x_work', 'x_workD'],
    ['problems', 'bug', 'x_problems', 'x_problemsD'], ['noLoc', 'pin', 'x_noLoc', 'x_noLocD'], ['stock', 'box', 'x_stock', 'x_stockD']];
  App.page('exports', {title: 'nav_exports', icon: 'download', show: u => DP.isMgmt(u), render(el) {
    if (!App.isMgmt()) { el.innerHTML = `<div class="card">${empty('lock', t('noAccess'))}</div>`; return; }
    el.innerHTML = DPUI.mtitle(t('nav_exports')) + `<div class="pagehead"><p>${esc(t('exportsLead'))}</p></div>
      <div class="xgrid">${KINDS.map(([k, ic, ti, d]) => `<button class="card xcard tap" data-x="${k}"><span class="l-ic brand">${icon(ic)}</span><span class="grow"><b>${esc(t(ti))}</b><small>${esc(t(d))}</small></span>${icon('download')}</button>`).join('')}
        <button class="card xcard tap" data-x="people"><span class="l-ic brand">${icon('users')}</span><span class="grow"><b>${esc(t('x_people2'))}</b><small>${esc(t('x_peopleD'))}</small></span>${icon('chevR')}</button>
        <button class="card xcard tap" data-x="stockImport"><span class="l-ic gold">${icon('upload')}</span><span class="grow"><b>${esc(t('x_stockImport'))}</b><small>${esc(t('x_stockImportD'))}</small></span>${icon('chevR')}</button></div>`;
    el.onclick = e => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      const k = b.dataset.x;
      if (k === 'people') return App.go('people');
      X[k]({site: ''});
    };
  }});
})();
