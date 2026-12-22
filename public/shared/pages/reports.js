// Reports: yield drill-down (year > season > garden > block > tree, with average per tree) and the work ranking.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, empty, pill} = DPUI;
  const L = DPLogic;

  // ---------- yield ----------
  App.page('yield', {title: 'nav_yield', icon: 'fruit', perm: 'reports', render(el, p) {
    const thisYear = new Date().getFullYear();
    const st = {year: +p.year || thisYear, n: p.n ? +p.n : null, site: p.site || '', block: p.block || '', metric: 'harvested'};
    let data = null;
    el.innerHTML = DPUI.mtitle(t('nav_yield')) + `<div class="pagehead"><p>${esc(t('yieldLead'))}</p><div class="row">${App.can('importTrees') ? `<button class="btn line" data-yimp>${icon('upload')}${esc(t('x_yieldImport'))}</button>` : ''}${PC.xbtn(t('x_harvest'))}<button class="btn line" data-export>${icon('download')}${esc(t('x_export'))}</button></div></div>
      <div class="toolbar"><select data-year>${Array.from({length: 10}, (_, i) => thisYear - i).map(y => `<option${y === st.year ? ' selected' : ''}>${y}</option>`).join('')}</select><div class="seg" data-metric><button data-m="harvested">${esc(t('harvested'))}</button><button data-m="tied">${esc(t('tied'))}</button></div></div>
      <div data-body class="repbody"><div class="loading"><div class="spin"></div></div></div>`;
    $('[data-year]', el).onchange = e => { st.year = +e.target.value; st.n = null; st.site = ''; st.block = ''; load(); };
    $('[data-metric]', el).onclick = e => { const b = e.target.closest('[data-m]'); if (b) { st.metric = b.dataset.m; draw(); } };
    $('[data-export]', el).onclick = () => exportNow();
    PC.wireX(el, () => PX.harvest({site: st.site}));
    { const yb = $('[data-yimp]', el); if (yb) yb.onclick = () => PX.yieldImport({onDone: () => load()}); }
    let loadSeq = 0;   // the year changed again while loading: only the newest answer is drawn
    async function load() {
      const my = ++loadSeq;
      $('[data-body]', el).innerHTML = '<div class="loading"><div class="spin"></div></div>';
      const y = st.year, sites = App.mySites();
      const [manual, seasonsArr] = await Promise.all([
        DPStore.list('manualSeasons', {where: [['season', '>=', `${y}-0`], ['season', '<=', `${y}-9`]]}),
        Promise.all(sites.map(s => PC.seasons(s))),
      ]);
      const seasons = Object.fromEntries(sites.map((s, i) => [s, seasonsArr[i]]));
      // the server keeps tying and harvest per tree and month: a few records instead of every tree row (12-22 speed review)
      PC.askYield();
      const y2 = {}, slow = [];
      const quick = Promise.all(sites.map(async s => {
        const ss = seasons[s].filter(x => x.year === y), ms = ss.map(x => PC.seasonMonths(seasons[s], x));
        if (!App.yieldReady || ms.includes(null)) { if (ss.length) slow.push(s); return; }
        await Promise.all(ss.map(async (x, i) => {
          const out = {}; (await Promise.all(ms[i].map(m => DPStore.get('yieldMonths', `${s}_${m}`)))).forEach(d => PC.addMonth(out, d));
          for (const [tree, v] of Object.entries(out)) (y2[tree] = y2[tree] || {})[x.key] = v;
        }));
      }));
      const [trees] = await Promise.all([Promise.all(sites.map(async s => [s, await PC.trees(s)])).then(Object.fromEntries), quick]);
      // gardens whose months can't be used (two seasons in one month, or the server has not worked them out yet): from the rows
      if (slow.length) {
        const end = slow.flatMap(s => seasons[s].filter(x => x.year === y).map(x => x.end)).concat(`${y + 1}-03-31`).sort().pop();
        const l = await DPStore.list('tasks', App.isMgmt() ? {where: [['type', 'in', ['tie', 'harvest']], ['date', '>=', `${y}-01-01`], ['date', '<=', end]]} : TaskOps.query(`${y}-01-01`, end));
        const mine = l.filter(x => ['tie', 'harvest'].includes(x.type) && L.onSites(x, slow)).map(x => ({...x, entries: Object.fromEntries(Object.entries(x.entries || {}).filter(([, e]) => e.tree && slow.includes(L.siteOfTree(e.tree))))}));
        Object.assign(y2, L.yieldByTree(mine, seasons));
      }
      if (my !== loadSeq) return;
      for (const [tree, by] of Object.entries(L.yieldByTree([], seasons, manual.filter(m => sites.includes(m.site))))) y2[tree] = {...(y2[tree] || {}), ...by};
      // flatten to rows {tree, site, block, year, n, tied, harvested}
      const rows = [], tmap = {};
      sites.forEach(s => trees[s].forEach(tr => { tmap[tr.id] = tr; }));
      for (const [tree, by] of Object.entries(y2)) for (const [k, v] of Object.entries(by)) {
        const site = tree.split('-')[0];
        const s = (seasons[site] || []).find(x => x.key === k) || (/^\d{4}-\d$/.test(k) ? L.manualSeason(k) : null);
        if (!s || s.year !== y) continue;
        rows.push({tree, site, block: (tmap[tree] || {}).block || '', n: s.n, manual: !!s.manual, ...v});
      }
      data = {rows, trees, seasons};
      draw();
    }
    const sum = (list, f) => list.reduce((a, r) => a + (r[f] || 0), 0);
    const living = list => list.filter(x => x.status !== 'dead').length;
    function level() {
      const rs = data.rows.filter(r => st.n == null || r.n === st.n);
      if (!st.site) return {kind: 'site', groups: App.mySites().map(s => ({key: s, label: App.siteName(s), rows: rs.filter(r => r.site === s), trees: living(data.trees[s])}))};
      const sr = rs.filter(r => r.site === st.site), tl = data.trees[st.site] || [];
      if (!st.block) return {kind: 'block', groups: [...App.blocksOf(st.site).map(b => ({key: b.id, label: b.name, rows: sr.filter(r => r.block === b.id), trees: living(tl.filter(x => x.block === b.id))})), {key: '-', label: t('noBlock'), rows: sr.filter(r => !r.block), trees: living(tl.filter(x => !x.block))}].filter(g => g.trees || g.rows.length)};
      const br = sr.filter(r => st.block === '-' ? !r.block : r.block === st.block);
      const byTree = {}; br.forEach(r => { const a = byTree[r.tree] || (byTree[r.tree] = {tied: 0, harvested: 0, manual: false}); a.tied += r.tied; a.harvested += r.harvested; a.manual = a.manual || r.manual; });
      return {kind: 'tree', groups: tl.filter(x => st.block === '-' ? !x.block : x.block === st.block).map(x => ({key: x.id, label: L.treeCode(x.id), rows: byTree[x.id] ? [{...byTree[x.id]}] : [], trees: 1, manual: byTree[x.id] && byTree[x.id].manual})).sort((a, b) => sum(b.rows, st.metric) - sum(a.rows, st.metric))};
    }
    function draw() {
      if (!data) return;
      $$('[data-m]', el).forEach(b => b.classList.toggle('on', b.dataset.m === st.metric));
      const ns = [...new Set(data.rows.map(r => r.n))].sort();
      const lv = level(), all = lv.groups.flatMap(g => g.rows);
      const tot = {tied: sum(all, 'tied'), harvested: sum(all, 'harvested'), trees: lv.groups.reduce((a, g) => a + g.trees, 0)};
      const crumbs = [[t('allSites'), {site: '', block: ''}], st.site && [App.siteName(st.site), {block: ''}], st.block && [st.block === '-' ? t('noBlock') : App.blockName(st.block), {}]].filter(Boolean);
      $('[data-body]', el).innerHTML = `<div class="chips" data-seasons><button class="chip ${st.n == null ? 'on' : ''}" data-n="">${esc(t('wholeYear'))}</button>${ns.map(n => `<button class="chip ${st.n === n ? 'on' : ''}" data-n="${n}">${esc(t('seasonN', {n}))}</button>`).join('')}</div>
        <div class="kpis"><div class="kpi"><small>${icon('tie')}${esc(t('tied'))}</small><b class="num">${fmt.n(tot.tied)}</b></div><div class="kpi"><small>${icon('fruit')}${esc(t('harvested'))}</small><b class="num">${fmt.n(tot.harvested)}</b></div>
          <div class="kpi"><small>${icon('tree')}${esc(t('avgPerTree'))}</small><b class="num">${tot.trees ? (tot[st.metric] / tot.trees).toFixed(1) : '—'}</b><small class="muted">${esc(t('overNTrees', {n: fmt.n(tot.trees)}))}</small></div>
          <div class="kpi ${tot.harvested > tot.tied ? 'warn' : ''}"><small>${esc(t('harvestVsTied'))}</small><b class="num">${tot.tied ? Math.round(tot.harvested / tot.tied * 100) + '%' : '—'}</b></div></div>
        <div class="crumbs">${crumbs.map(([l, set], i) => i < crumbs.length - 1 ? `<button data-crumb="${i}">${esc(l)}</button>${icon('chevR')}` : `<b>${esc(l)}</b>`).join('')}</div>
        ${!all.length && lv.kind !== 'tree' ? `<div class="card">${empty('fruit', t('noYieldYet', {y: st.year}), t('noYieldHint'))}</div>` : `<div class="cols2 wide-l"><div class="card pad0"><div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t(lv.kind === 'site' ? 'site' : lv.kind === 'block' ? 'block' : 'tree'))}</th><th class="r">${esc(t('tied'))}</th><th class="r">${esc(t('harvested'))}</th>${lv.kind !== 'tree' ? `<th class="r">${esc(t('trees'))}</th><th class="r">${esc(t('avgPerTree'))}</th>` : ''}<th class="r">${esc(t('diff'))}</th></tr></thead>
          <tbody>${lv.groups.map(g => { const a = sum(g.rows, 'tied'), h = sum(g.rows, 'harvested'), d = h - a; return `<tr class="${lv.kind !== 'tree' || true ? 'tap' : ''}" data-g="${esc(g.key)}"><td><b>${esc(g.label)}</b>${g.manual ? ` <span class="pill sm">${esc(t('handFilled'))}</span>` : ''}</td><td class="r num">${fmt.n(a)}</td><td class="r num">${fmt.n(h)}</td>${lv.kind !== 'tree' ? `<td class="r num">${fmt.n(g.trees)}</td><td class="r num"><b>${g.trees ? ((st.metric === 'tied' ? a : h) / g.trees).toFixed(1) : '—'}</b></td>` : ''}<td class="r num ${d > 0 ? 'bad' : ''}">${d > 0 ? '+' : ''}${fmt.n(d)}</td></tr>`; }).join('')}</tbody></table></div></div>
          <div class="card"><div class="card-h"><h3>${icon('chart')}${esc(t(st.metric))}</h3></div>${PC.bars(lv.groups.slice(0, 25).map(g => ({key: g.key, label: g.label, a: sum(g.rows, 'tied'), b: sum(g.rows, 'harvested')})), {a: t('tied'), b: t('harvested'), click: true})}</div></div>`}`;
      $('[data-seasons]', el).onclick = e => { const b = e.target.closest('[data-n]'); if (b) { st.n = b.dataset.n === '' ? null : +b.dataset.n; draw(); } };
      $$('[data-crumb]', el).forEach(b => b.onclick = () => { Object.assign(st, crumbs[+b.dataset.crumb][1]); draw(); });
      $$('[data-g], .hbar2[data-k]', el).forEach(r => r.onclick = () => {
        const k = r.dataset.g || r.dataset.k;
        if (lv.kind === 'site') st.site = k; else if (lv.kind === 'block') st.block = k; else return App.go('tree', {id: k});
        draw();
      });
    }
    function exportNow() {
      if (!data) return;
      PX.quick({title: t('nav_yield'), sub: String(st.year), async run(c, format) {
      const rows = [[t('year'), t('season'), t('site'), t('block'), t('treeNo'), t('tied'), t('harvested'), t('handFilled')]];
      data.rows.slice().sort((a, b) => a.tree.localeCompare(b.tree, undefined, {numeric: true})).forEach(r => rows.push([st.year, r.n, App.siteName(r.site), App.blockName(r.block), L.treeCode(r.tree), r.tied, r.harvested, r.manual ? '✓' : '']));
      if (rows.length < 2) return 0;
      await PX.save(format, t('nav_yield') + '-' + st.year, [{name: String(st.year), rows, widths: [8, 8, 16, 12, 10, 10, 10, 8]}], rows);
      return rows.length - 1;
      }});
    }
    load();
  }});


  // ---------- 绑果对收成 (pre-harvest vs post-harvest) ----------
  // How many fruits each tree was tied with (pre-harvest) against how many were really harvested (post-harvest),
  // day by day, so the tying count can be checked. Totals by site / block / tree / person, harvested ÷ tied,
  // red where more was harvested than tied, a daily chart (tap a day for its trees) and Excel / CSV.
  App.page('tievs', {title: 'nav_tievs', icon: 'chart', perm: 'reports', render(el, p) {
    const y = new Date().getFullYear(), today = DP.today();
    const st = {site: p.site || '', season: '', from: `${y}-01-01`, to: today, tab: '', day: null, red: false};
    let rows = [], seasons = [], trees = {}, seq = 0;
    el.innerHTML = DPUI.mtitle(t('nav_tievs')) + `<div class="pagehead"><p>${esc(t('tievsLead'))}</p><div class="row"><button class="btn line" data-xp>${icon('download')}${esc(t('x_export'))}</button></div></div>
      <div class="toolbar">${App.siteSel(st.site, {all: true})}<select data-season></select><input type="date" data-from max="${today}"><input type="date" data-to max="${today}"></div>
      <div data-body class="repbody"><div class="loading"><div class="spin"></div></div></div>`;
    const sel = $('select[data-site]', el), ss = $('[data-season]', el), fi = $('[data-from]', el), ti = $('[data-to]', el);
    sel.value = st.site;
    sel.onchange = async () => { st.site = sel.value; st.season = ''; st.tab = ''; st.day = null; await pickSeasons(); load(); };
    let picked = false;   // the person chose a period (then an empty one is shown as empty)
    ss.onchange = () => { picked = true; applyPeriod(ss.value); load(); };
    fi.onchange = ti.onchange = () => { st.season = 'custom'; ss.value = 'custom'; st.from = fi.value || ''; st.to = ti.value || today; if (st.from > st.to) [st.from, st.to] = [st.to, st.from]; load(); };
    $('[data-xp]', el).onclick = () => exportNow();
    const PRESETS = () => [...(lastR ? [['last', t('lastSeason')]] : []), ['y0', t('thisYear')], ['y1', t('lastYear')], ['d90', t('last90')], ['custom', t('customDates')]];
    let pickSeq = 0, lastR = null;   // lastR: the newest season over all gardens
    async function pickSeasons() {
      const my = ++pickSeq, site = st.site;
      const got = site ? (await PC.seasons(site)).slice().reverse() : [];
      // all gardens: the newest season first (the whole year reads every tree row of the year; it stays one tap away)
      const newest = site ? [] : (await Promise.all(App.mySites().map(s => PC.seasons(s)))).map(l => l[l.length - 1]).filter(Boolean);
      if (my !== pickSeq) return;   // another garden was picked meanwhile
      seasons = got; lastR = null;
      if (newest.length) {
        const end = newest.map(x => x.end).sort().pop(), near = newest.filter(x => (Date.parse(end) - Date.parse(x.end)) / 864e5 <= (App.settings.seasonGapDays || 60));
        lastR = {start: near.map(x => x.start).sort()[0], end};
      }
      ss.innerHTML = seasons.map(x => `<option value="s:${esc(x.key)}">${esc(L.seasonLabel(x))} · ${esc(fmt.date(x.start))} – ${esc(fmt.date(x.end))}</option>`).join('') + PRESETS().map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
      applyPeriod(seasons.length ? 's:' + seasons[0].key : lastR ? 'last' : 'y0');
    }
    function applyPeriod(v) {
      st.season = v; ss.value = v; st.day = null;
      if (v.startsWith('s:')) { const x = seasons.find(z => z.key === v.slice(2)); if (x) { st.from = x.start; st.to = x.end < today ? x.end : today; } }
      else if (v === 'last') { st.from = lastR.start; st.to = lastR.end < today ? lastR.end : today; }
      else if (v === 'y0') { st.from = `${y}-01-01`; st.to = today; }
      else if (v === 'y1') { st.from = `${y - 1}-01-01`; st.to = `${y - 1}-12-31`; }
      else if (v === 'd90') { st.from = DP.addDays(today, -89); st.to = today; }
      fi.value = st.from; ti.value = st.to;
    }
    let stopLive = null, lastSig = '';
    App.keep(() => { if (stopLive) stopLive(); });
    async function load() {
      const my = ++seq;   // a filter changed while loading: only the newest load draws
      if (stopLive) stopLive(); stopLive = null; lastSig = '';
      $('[data-body]', el).innerHTML = '<div class="loading"><div class="spin"></div></div>';
      const bad = e => { if (my !== seq) return; console.warn(e); $('[data-body]', el).innerHTML = `<div class="card">${empty('alert', t('netErr'))}</div>`; };
      try {
        const sites = st.site ? [st.site] : App.mySites(), from = st.from, to = st.to;
        await Promise.all(sites.map(async s2 => { trees[s2] = Object.fromEntries((await PC.trees(s2)).map(x => [x.id, x])); }));
        if (my !== seq) return;
        const q = App.isMgmt() ? {where: [['type', 'in', ['tie', 'harvest']], ['date', '>=', DP.addDays(from, -62)], ['date', '<=', to]]} : TaskOps.query(DP.addDays(from, -62), to);
        // kept live: opening the page again, or another garden in the same period, reads nothing
        stopLive = PC.liveTasks(q, tasks => { if (my !== seq || !el.isConnected) return; const out = rowsOf(tasks, sites), sig = JSON.stringify(out); if (sig === lastSig) return; lastSig = sig; rows = out;
          if (!out.length && st.season === 'last' && !picked) { applyPeriod('y0'); setTimeout(load, 0); return; }   // the newest season has nothing in it (its work was cancelled): this year instead
          draw(); }, bad);
      } catch (e) { bad(e); }
    }
    function rowsOf(tasks, sites) {
      const out = [];
      for (const tk of tasks) {
        if (tk.status === 'cancelled' || !['tie', 'harvest'].includes(tk.type) || !L.onSites(tk, sites)) continue;
        for (const e of Object.values(tk.entries || {})) {
          if (!e.tree || !(e.count > 0)) continue;
          const d = e.date || tk.date; if (d < st.from || d > st.to) continue;
          const es = L.taskSites(tk).length > 1 ? L.siteOfTree(e.tree) : tk.site;   // a task over several gardens: the tree's own garden
          if (!sites.includes(es)) continue;
          const tr = (trees[es] || {})[e.tree] || {};
          out.push({tree: e.tree, site: es, block: tr.block || tk.block || '', date: d, type: tk.type, n: +e.count, by: tk.imported || e.imp ? '' : e.by || ''});
        }
      }
      return out;
    }
    const agg = list => { const a = {pre: 0, post: 0}; for (const r of list) a[r.type === 'tie' ? 'pre' : 'post'] += r.n; return a; };
    const rate = a => a.pre ? Math.round(a.post / a.pre * 100) + '%' : '—';
    const groupBy = (list, key, label) => { const m = new Map(); for (const r of list) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return [...m].map(([k, l]) => ({key: k, label: label(k), ...agg(l), trees: new Set(l.map(r => r.tree)).size})); };
    function groups(tab) {
      if (tab === 'site') return groupBy(rows, r => r.site, s2 => App.siteName(s2));
      if (tab === 'block') return groupBy(rows, r => r.site + '|' + r.block, k => { const [s2, b] = k.split('|'); return (st.site ? '' : App.siteName(s2) + ' · ') + (b ? App.blockName(b) : t('noBlock')); });
      if (tab === 'worker') return groupBy(rows, r => r.by, k => k ? App.userName(k) : t('importedTag'));
      return groupBy(rows, r => r.tree, k => L.treeCode(k));
    }
    function draw() {
      const tab = st.tab || (st.site ? 'block' : 'site');
      const tot = agg(rows), byTree = groups('tree'), red = byTree.filter(g => g.post > g.pre), noPost = byTree.filter(g => g.pre && !g.post).length;
      // daily chart: only the days that have records
      const days = groupBy(rows, r => r.date, k => k).sort((a, b) => a.key.localeCompare(b.key)), mx = Math.max(1, ...days.map(d => Math.max(d.pre, d.post)));
      let list = groups(tab).sort((a, b) => (b.post - b.pre) - (a.post - a.pre) || b.pre - a.pre);
      if (tab === 'tree' && st.red) list = list.filter(g => g.post > g.pre);
      const dsel = st.day && days.find(d => d.key === st.day);
      const dayRows = dsel ? groupBy(rows.filter(r => r.date === st.day), r => r.tree, k => L.treeCode(k)).sort((a, b) => b.pre + b.post - a.pre - a.post) : [];
      const cum = dsel ? agg(rows.filter(r => r.date <= st.day)) : null;
      $('[data-body]', el).innerHTML = !rows.length ? `<div class="card">${empty('fruit', t('tievsNone'), t('tievsNoneHint'))}</div>` : `
        <div class="kpis"><div class="kpi"><small>${icon('tie')}${esc(t('tied'))}</small><b class="num">${fmt.n(tot.pre)}</b></div><div class="kpi"><small>${icon('fruit')}${esc(t('harvested'))}</small><b class="num">${fmt.n(tot.post)}</b></div>
          <div class="kpi ${tot.post > tot.pre ? 'bad' : ''}"><small>${esc(t('harvestVsTied'))}</small><b class="num">${rate(tot)}</b><small class="muted">${esc(t('tievsDiff', {n: fmt.n(tot.post - tot.pre)}))}</small></div>
          <button class="kpi ${red.length ? 'bad' : ''}" data-redk><small>${icon('alert')}${esc(t('tievsRed'))}</small><b class="num">${fmt.n(red.length)}</b><small class="muted">${esc(t('tievsNoPost', {n: fmt.n(noPost)}))}</small></button></div>
        <div class="card"><div class="card-h"><h3>${icon('chart')}${esc(t('tievsDaily'))}</h3><span class="row" style="gap:12px"><span class="muted sm"><i class="dot tie"></i> ${esc(t('tied'))}</span><span class="muted sm"><i class="dot harv"></i> ${esc(t('harvested'))}</span></span></div>
          <div class="dchart" data-dchart>${days.map(d => `<button class="dcol ${st.day === d.key ? 'on' : ''}" data-day="${esc(d.key)}" title="${esc(fmt.date(d.key))}"><span class="dbars"><i class="tie" style="height:${d.pre / mx * 100}%"></i><i class="harv" style="height:${d.post / mx * 100}%"></i></span><small>${esc(days[0].key.slice(0, 4) !== days[days.length - 1].key.slice(0, 4) ? d.key.slice(2).replace(/-/g, '/') : d.key.slice(5).replace('-', '/'))}</small></button>`).join('')}</div>
          <p class="muted sm">${esc(t(dsel ? 'tievsDayTapOff' : 'tievsDayTap'))}</p>
          ${dsel ? `<div class="dday"><div class="row sp"><b>${esc(fmt.date(dsel.key))}</b><span class="muted sm">${esc(t('tied'))} ${fmt.n(dsel.pre)} · ${esc(t('harvested'))} ${fmt.n(dsel.post)} · ${esc(t('tievsCum', {a: fmt.n(cum.pre), b: fmt.n(cum.post)}))}</span></div>
            <div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('tree'))}</th><th class="r">${esc(t('tied'))}</th><th class="r">${esc(t('harvested'))}</th></tr></thead><tbody>${dayRows.slice(0, 200).map(g => `<tr class="tap" data-tree="${esc(g.key)}"><td><b>${esc(g.label)}</b></td><td class="r num">${g.pre ? fmt.n(g.pre) : '—'}</td><td class="r num">${g.post ? fmt.n(g.post) : '—'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}</div>
        <div class="toolbar"><div class="seg" data-tab>${[...(st.site ? [] : ['site']), 'block', 'tree', 'worker'].map(k => `<button data-k="${k}" class="${tab === k ? 'on' : ''}">${esc(t('tievsBy_' + k))}</button>`).join('')}</div>
          ${tab === 'tree' ? `<label class="switch"><input type="checkbox" data-red ${st.red ? 'checked' : ''}><span></span>${esc(t('tievsOnlyRed'))}</label>` : ''}</div>
        <div class="card pad0"><div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('tievsBy_' + tab))}</th><th class="r">${esc(t('tied'))}</th><th class="r">${esc(t('harvested'))}</th><th class="r">${esc(t('diff'))}</th><th class="r">${esc(t('harvestVsTied'))}</th>${tab === 'tree' ? '' : `<th class="r">${esc(t('trees'))}</th>`}</tr></thead>
          <tbody>${list.slice(0, 600).map(g => { const d = g.post - g.pre; return `<tr class="${d > 0 ? 'redrow' : ''} ${tab === 'tree' ? 'tap' : ''}" ${tab === 'tree' ? `data-tree="${esc(g.key)}"` : ''}><td><b>${esc(g.label)}</b></td><td class="r num">${fmt.n(g.pre)}</td><td class="r num">${fmt.n(g.post)}</td><td class="r num ${d > 0 ? 'bad' : ''}">${d > 0 ? '+' : ''}${fmt.n(d)}</td><td class="r num ${d > 0 ? 'bad' : ''}">${rate(g)}</td>${tab === 'tree' ? '' : `<td class="r num">${fmt.n(g.trees)}</td>`}</tr>`; }).join('')}</tbody></table></div>
          ${list.length > 600 ? `<p class="muted sm" style="padding:10px 14px">${esc(t('x_moreRows', {n: list.length - 600}))}</p>` : ''}</div>
        <p class="muted sm">${esc(t('tievsNote'))}</p>`;
      const ch = $('[data-dchart]', el); if (ch && !st.day) ch.scrollLeft = ch.scrollWidth;
      $$('[data-day]', el).forEach(b => b.onclick = () => { const k = b.dataset.day, sl = ch.scrollLeft; st.day = st.day === k ? null : k; draw(); const c2 = $('[data-dchart]', el); if (c2) c2.scrollLeft = sl; });
      $$('[data-tree]', el).forEach(b => b.onclick = () => App.go('tree', {id: b.dataset.tree}));
      const tb = $('[data-tab]', el); if (tb) tb.onclick = e => { const b = e.target.closest('[data-k]'); if (b) { st.tab = b.dataset.k; draw(); } };
      const rd = $('[data-red]', el); if (rd) rd.onchange = () => { st.red = rd.checked; draw(); };
      const rk = $('[data-redk]', el); if (rk) rk.onclick = () => { st.tab = 'tree'; st.red = true; draw(); };
    }
    async function exportNow() {
      if (!rows.length) return DPUI.toast(t('x_none'), true);
      PX.quick({title: t('nav_tievs'), sub: `${st.from} – ${st.to}`, async run(c, format) {
      const head = g => [g, t('tied'), t('harvested'), t('diff'), t('harvestVsTied')];
      const line = g => [g.label, g.pre, g.post, g.post - g.pre, g.pre ? Math.round(g.post / g.pre * 1000) / 10 : ''];
      const sheet2 = (name, tab) => { const l = groups(tab).sort((a, b) => a.label.localeCompare(b.label, undefined, {numeric: true})); const rs = [head(t('tievsBy_' + tab)), ...l.map(line)]; return {name, rows: rs, red: l.flatMap((g, i) => g.post > g.pre ? [[i + 1, 3], [i + 1, 4]] : []), widths: [22, 12, 12, 10, 14]}; };
      const daily = [[t('date'), t('site'), t('block'), t('treeNo'), t('tied'), t('harvested'), t('by')]];
      const dm = new Map(); for (const r of rows) { const k = r.date + '|' + r.tree; const a = dm.get(k) || {r, pre: 0, post: 0, by: new Set()}; a[r.type === 'tie' ? 'pre' : 'post'] += r.n; a.by.add(r.by ? App.userName(r.by) : t('importedTag')); dm.set(k, a); }
      [...dm.values()].sort((a, b) => a.r.date.localeCompare(b.r.date) || a.r.tree.localeCompare(b.r.tree, undefined, {numeric: true})).forEach(a => daily.push([a.r.date, App.siteName(a.r.site), App.blockName(a.r.block), L.treeCode(a.r.tree), a.pre || '', a.post || '', [...a.by].join('、')]));
      const per = sheet2(t('tievsBy_tree'), 'tree');
      const base = t('nav_tievs') + '-' + st.from + '-' + st.to;
      await PX.save(format, base, [per, {name: t('tievsDaily'), rows: daily, widths: [12, 14, 12, 10, 12, 12, 18]}, sheet2(t('tievsBy_block'), 'block'), sheet2(t('tievsBy_site'), 'site'), sheet2(t('tievsBy_worker'), 'worker')], per.rows);
      return rows.length;
      }});
    }
    pickSeasons().then(load);
  }});

  // ---------- ranking ----------
  App.page('rank', {title: 'nav_rank', icon: 'trophy', perm: 'reports', render(el, p) {
    const st = {month: p.month || PC.monthOf(), site: ''};
    el.innerHTML = DPUI.mtitle(t('nav_rank')) + `<div class="pagehead"><p>${esc(t('rankLead'))}</p></div>
      <div class="toolbar">${PC.monthSel(st.month)}${App.siteSel('', {all: true})}</div><div data-body></div>`;
    $('[data-month]', el).onchange = e => { st.month = e.target.value; load(); };
    $('select[data-site]', el).onchange = e => { st.site = e.target.value; draw(); };
    let tasks = [], un = null;
    function load() { if (un) un(); const [a, b] = PC.monthRange(st.month); un = App.watch('tasks', {...TaskOps.query(a, b), noRows: true}, l => { tasks = l; draw(); }); }
    function draw() {
      const list = L.ranking(tasks.filter(x => !st.site || L.onSite(x, st.site)), App.users.filter(u => u.role === 'worker' || u.role === 'manager'), {points: App.settings.points || {}}).sort((a, b) => b.points - a.points || b.trees - a.trees);
      $('[data-body]', el).innerHTML = !list.length ? `<div class="card">${empty('trophy', t('noRankYet'))}</div>` : `
        <div class="podium">${list.slice(0, 3).map((r, i) => `<div class="pod p${i + 1}">${DPUI.av(r.user, 'lg')}<b>${esc(r.user.name)}</b><span class="num">${fmt.n(r.points)} ${esc(t('pts'))}</span><i>${i + 1}</i></div>`).join('')}</div>
        <div class="card pad0"><div class="tblwrap"><table class="tbl"><thead><tr><th>#</th><th>${esc(t('person'))}</th><th class="r">${esc(t('points'))}</th><th class="r">${esc(t('tasksApproved'))}</th><th class="r">${esc(t('treesRecorded'))}</th><th class="r">${esc(t('prunePerDay'))}</th><th class="r">${esc(t('daysWorked'))}</th><th class="r">${esc(t('returned'))}</th></tr></thead>
        <tbody>${list.map((r, i) => `<tr><td class="num">${i + 1}</td><td><span class="who">${DPUI.av(r.user, 'sm')}<span>${esc(r.user.name)}<small>${esc(L.roleLabel(r.user, App.settings))}</small></span></span></td><td class="r num"><b>${fmt.n(r.points)}</b></td><td class="r num">${fmt.n(r.done)}</td><td class="r num">${fmt.n(r.trees)}</td><td class="r num">${r.prunePerDay ? r.prunePerDay.toFixed(1) : '—'}</td><td class="r num">${r.days}</td><td class="r num ${r.returned ? 'bad' : ''}">${r.returned || '—'}</td></tr>`).join('')}</tbody></table></div></div>
        <p class="muted sm">${esc(t('rankNote'))}</p>`;
    }
    load();
  }});
})();
