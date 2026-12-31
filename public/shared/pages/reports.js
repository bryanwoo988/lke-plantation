// Reports: yield drill-down (year > season > garden > block > tree, with average per tree) and the work ranking.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, empty, pill} = DPUI;
  const L = DPLogic;

  // ---------- yield ----------
  // A span of years at once (Bryan 12-31, his boss's feedback): from one year to another, or all; by season and site;
  // bar, line or pie chart (each person's pick is kept); a table of every year; tap a year for its sites, blocks and trees.
  // Years go by the day the fruit was tied or picked (Bryan 12-31: January 2026 fruit is 2026). Picking one season shows it whole,
  // under the year it began.
  const YPAL = ['var(--accent)', 'var(--info)', '#a855f7', '#14b8a6', 'var(--warn)', '#ec4899', '#84cc16', '#f97316', '#0ea5e9', '#64748b', '#b45309', '#e11d48'];
  const niceStep = v => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1)))); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= v) || 10 * p; };   // the smallest round step that is at least v
  App.page('yield', {title: 'nav_yield', icon: 'fruit', perm: 'reports', render(el, p) {
    const thisYear = new Date().getFullYear(), uid = App.user.uid, VKEY = 'dp.yieldView.' + uid;
    let view = (() => { try { return JSON.parse(DP.ls.get(VKEY) || 'null') || {}; } catch (e) { return {}; } })();
    if (!['bar', 'line', 'pie', 'season'].includes(view.type)) view.type = 'bar';
    const st = {y1: +p.y1 || 0, y2: +p.y2 || thisYear, n: p.n ? +p.n : null, site: p.site || '', block: p.block || '', focus: null, metric: 'harvested', hi: null, info: false, pick: null};
    if (p.year && !p.y1) st.y1 = st.y2 = +p.year;   // an old link to one year
    let first = thisYear, data = null, seasons = {}, trees = {};
    el.innerHTML = DPUI.mtitle(t('nav_yield')) + `<div class="pagehead"><p>${esc(t('yieldLead'))}</p><div class="row">${App.can('importTrees') ? `<button class="btn line" data-yimp>${icon('upload')}${esc(t('x_yieldImport'))}</button>` : ''}${PC.xbtn(t('x_harvest'))}<button class="btn line" data-export>${icon('download')}${esc(t('x_export'))}</button></div></div>
      <div class="card yfilters" data-filters></div>
      <div data-body class="repbody"><div class="loading"><div class="spin"></div></div></div>`;
    $('[data-export]', el).onclick = () => exportNow();
    PC.wireX(el, () => PX.harvest({site: st.site}));
    { const yb = $('[data-yimp]', el); if (yb) yb.onclick = () => PX.yieldImport({onDone: () => load()}); }
    // the chart picked on another device
    DPStore.get('prefs', uid).then(d => { const v = d && d.yieldView; if (v && ['bar', 'line', 'pie', 'season'].includes(v.type) && v.type !== view.type) { view = {...view, ...v}; DP.ls.set(VKEY, JSON.stringify(view)); draw(); } }).catch(() => {});
    const setType = k => { view = {...view, type: k}; DP.ls.set(VKEY, JSON.stringify(view)); DPStore.set('prefs', uid, {yieldView: {type: k}}).catch(() => {}); draw(); };

    const years = () => { const l = []; for (let y = st.y2; y >= st.y1; y--) l.push(y); return l; };
    const rangeText = () => st.y1 === st.y2 ? String(st.y1) : `${st.y1} – ${st.y2}`;
    function filters() {
      const opts = sel => { const l = []; for (let y = thisYear; y >= Math.min(first, thisYear); y--) l.push(`<option value="${y}"${y === sel ? ' selected' : ''}>${y}</option>`); return l.join(''); };
      const quick = [['now', t('thisYear'), thisYear, thisYear], ['3', t('y_last3'), thisYear - 2, thisYear], ['5', t('y_last5'), thisYear - 4, thisYear], ['all', t('y_allYears'), first, thisYear]];
      const ns = [...new Set(Object.values(seasons).flat().filter(s => s.year >= st.y1 && s.year <= st.y2).map(s => s.n).concat(data ? data.manualNs : []))].sort();
      $('[data-filters]', el).innerHTML = `
        <div class="yf yf-yr"><span class="yf-l">${esc(t('year'))}</span><div class="yf-range"><select data-y1 aria-label="${esc(t('rangeFrom'))}">${opts(st.y1)}</select><span class="muted">${esc(t('y_to'))}</span><select data-y2 aria-label="${esc(t('rangeTo'))}">${opts(st.y2)}</select></div>
          <div class="chips yf-quick">${quick.map(([k, w, a, b]) => `<button class="chip ${st.y1 === Math.min(a, thisYear) && st.y2 === b ? 'on' : ''}" data-q="${k}">${esc(w)}</button>`).join('')}</div></div>
        <div class="yf"><span class="yf-l">${esc(t('season'))}</span><div class="chips" data-seasons><button class="chip ${st.n == null ? 'on' : ''}" data-n="">${esc(t('wholeYear'))}</button>${ns.map(n => `<button class="chip ${st.n === n ? 'on' : ''}" data-n="${n}">${esc(t('seasonN', {n}))}</button>`).join('')}</div></div>
        ${App.mySites().length > 1 ? `<div class="yf"><span class="yf-l">${esc(t('site'))}</span><div class="chips" data-ysites><button class="chip ${!st.site ? 'on' : ''}" data-s="">${esc(t('allSites'))}</button>${App.mySitesInOrder().map(id => `<button class="chip ${id === st.site ? 'on' : ''}" data-s="${esc(id)}">${esc(App.siteName(id))}</button>`).join('')}</div></div>` : ''}
        <div class="yf"><span class="yf-l">${esc(t('y_show'))}</span><div class="seg" data-metric><button data-m="harvested" class="${st.metric === 'harvested' ? 'on' : ''}">${esc(t('harvested'))}</button><button data-m="tied" class="${st.metric === 'tied' ? 'on' : ''}">${esc(t('tied'))}</button></div></div>`;
      const f = $('[data-filters]', el);
      const setRange = (a, b) => { [a, b] = [Math.min(a, b), Math.max(a, b)]; if (a === st.y1 && b === st.y2) return; Object.assign(st, {y1: a, y2: b, focus: null}); load(); };
      $('[data-y1]', f).onchange = e => setRange(+e.target.value, st.y2);
      $('[data-y2]', f).onchange = e => setRange(st.y1, +e.target.value);
      $$('[data-q]', f).forEach(b => b.onclick = () => { const q = quick.find(x => x[0] === b.dataset.q); setRange(Math.min(q[2], thisYear), q[3]); });
      $('[data-seasons]', f).onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; const n = b.dataset.n === '' ? null : +b.dataset.n; if (n === st.n) return; st.n = n; st.focus = null; load(); };
      const ys = $('[data-ysites]', f); if (ys) ys.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; st.site = b.dataset.s; st.block = ''; st.hi = null; draw(); };
      $('[data-metric]', f).onclick = e => { const b = e.target.closest('[data-m]'); if (b) { st.metric = b.dataset.m; draw(); } };
    }

    // one season of one year (as before 1.5.2): the server's months where they can be used, else the rows
    async function seasonYear(y, sites, y2) {
      const quick = Promise.all(sites.map(async s => {
        const ss = seasons[s].filter(x => x.year === y), ms = ss.map(x => PC.seasonMonths(seasons[s], x));
        if (!App.yieldReady || ms.includes(null)) return ss.length ? s : null;
        await Promise.all(ss.map(async (x, i) => {
          const out = {}; (await Promise.all(ms[i].map(m => DPStore.get('yieldMonths', `${s}_${m}`)))).forEach(d => PC.addMonth(out, d));
          for (const [tree, v] of Object.entries(out)) (y2[tree] = y2[tree] || {})[x.key] = v;
        }));
        return null;
      }));
      const slow = (await quick).filter(Boolean);
      if (slow.length) {
        const end = slow.flatMap(s => seasons[s].filter(x => x.year === y).map(x => x.end)).concat(`${y + 1}-03-31`).sort().pop();
        const l = await DPStore.list('tasks', App.isMgmt() ? {where: [['type', 'in', ['tie', 'harvest']], ['date', '>=', `${y}-01-01`], ['date', '<=', end]]} : TaskOps.query(`${y}-01-01`, end));
        const mine = l.filter(x => ['tie', 'harvest'].includes(x.type) && L.onSites(x, slow)).map(x => ({...x, entries: Object.fromEntries(Object.entries(x.entries || {}).filter(([, e]) => e.tree && slow.includes(L.siteOfTree(e.tree))))}));
        for (const [tree, by] of Object.entries(L.yieldByTree(mine, seasons))) y2[tree] = {...(y2[tree] || {}), ...by};
      }
    }
    let loadSeq = 0;   // the choice changed again while loading: only the newest answer is drawn
    async function load() {
      const my = ++loadSeq;
      $('[data-body]', el).innerHTML = '<div class="loading"><div class="spin"></div></div>';
      const sites = App.mySites();
      PC.askYield();
      if (!data) {   // first time: seasons, trees and the earliest year with records
        const [ss, ts, m1, y1] = await Promise.all([Promise.all(sites.map(s => PC.seasons(s))), Promise.all(sites.map(s => PC.trees(s))),
          DPStore.list('manualSeasons', {order: ['season', 'asc'], limit: 1}).catch(() => []), DPStore.list('yieldMonths', {order: ['month', 'asc'], limit: 1}).catch(() => [])]);
        sites.forEach((s, i) => { seasons[s] = ss[i]; trees[s] = ts[i]; });
        const ys = [...ss.flat().map(s => s.year), ...m1.map(x => +String(x.season).slice(0, 4)), ...y1.map(x => +String(x.month).slice(0, 4))].filter(y => y > 1990 && y <= thisYear);
        first = ys.length ? Math.min(...ys) : thisYear;
        if (!st.y1) st.y1 = first;   // opens on all years (Bryan 12-31)
      }
      if (my !== loadSeq) return;
      const {y1, y2, n} = st, tmap = {};
      sites.forEach(s => (trees[s] || []).forEach(tr => { tmap[tr.id] = tr; }));
      const manual = (await DPStore.list('manualSeasons', {where: [['season', '>=', `${y1}-0`], ['season', '<=', `${y2}-9`]]})).filter(m => sites.includes(m.site));
      const rows = [];   // {tree, site, block, year, n, tied, harvested, manual}
      const push = (tree, year, v, extra = {}) => { const site = tree.split('-')[0]; if (!sites.includes(site) || !(v.tied || v.harvested)) return; rows.push({tree, site, block: (tmap[tree] || {}).block || '', year, tied: v.tied || 0, harvested: v.harvested || 0, ...extra}); };
      if (n == null) {
        // whole years, by the day of tying or picking: the server's months, else the rows
        if (App.yieldReady) {
          const l = await DPStore.list('yieldMonths', {where: [['month', '>=', `${y1}-01`], ['month', '<=', `${y2}-12`]]});
          const by = {};
          for (const d of l) { if (!sites.includes(d.site)) continue; const y = +d.month.slice(0, 4); const o = PC.addMonth({}, d); for (const [tree, v] of Object.entries(o)) { const k = tree + '|' + y, a = by[k] || (by[k] = {tree, y, tied: 0, harvested: 0}); a.tied += v.tied; a.harvested += v.harvested; } }
          Object.values(by).forEach(a => push(a.tree, a.y, a));
        } else {
          const l = await DPStore.list('tasks', App.isMgmt() ? {where: [['type', 'in', ['tie', 'harvest']], ['date', '>=', `${y1}-01-01`], ['date', '<=', `${y2}-12-31`]]} : TaskOps.query(`${y1}-01-01`, `${y2}-12-31`));
          const by = {};
          for (const tk of l) {
            if (tk.status === 'cancelled' || !['tie', 'harvest'].includes(tk.type)) continue;
            const f = tk.type === 'tie' ? 'tied' : 'harvested';
            for (const e of Object.values(tk.entries || {})) {
              if (!e || !e.tree || !(e.count > 0)) continue;
              const y = +String(e.date || tk.date).slice(0, 4); if (y < y1 || y > y2) continue;
              const k = e.tree + '|' + y, a = by[k] || (by[k] = {tree: e.tree, y, tied: 0, harvested: 0}); a[f] += Number(e.count);
            }
          }
          Object.values(by).forEach(a => push(a.tree, a.y, a));
        }
        manual.forEach(m => push(m.tree, +String(m.season).slice(0, 4), {tied: +m.tied || 0, harvested: +m.harvested || 0}, {manual: true}));
      } else {
        // one season, whole, under the year it began
        const by = {};
        await Promise.all(years().map(y => seasonYear(y, sites, by)));
        for (const [tree, ks] of Object.entries(L.yieldByTree([], seasons, manual))) by[tree] = {...(by[tree] || {}), ...ks};
        for (const [tree, ks] of Object.entries(by)) for (const [k, v] of Object.entries(ks)) {
          const site = tree.split('-')[0];
          const s = (seasons[site] || []).find(x => x.key === k) || (/^\d{4}-\d$/.test(k) ? L.manualSeason(k) : null);
          if (!s || s.n !== n || s.year < y1 || s.year > y2) continue;
          push(tree, s.year, v, {n: s.n, manual: !!s.manual});
        }
      }
      if (my !== loadSeq) return;
      data = {rows, manualNs: [...new Set(manual.map(m => +String(m.season).split('-')[1] || 1))]};
      draw();
    }
    const sum = (list, f) => list.reduce((a, r) => a + (r[f] || 0), 0);
    const living = list => list.filter(x => x.status !== 'dead').length;
    // the rows of the current site / block choice
    const inScope = rs => rs.filter(r => (!st.site || r.site === st.site) && (!st.block || (st.block === '-' ? !r.block : r.block === st.block)));
    const treesInScope = () => { const l = st.site ? (trees[st.site] || []) : App.mySites().flatMap(s => trees[s] || []); return living(st.block ? l.filter(x => st.block === '-' ? !x.block : x.block === st.block) : l); };
    // chart series: sites; in one site its blocks; in one block that block alone
    function series(rs) {
      if (st.block) return [{key: st.block, label: st.block === '-' ? t('noBlock') : App.blockName(st.block), rows: rs}];
      if (st.site) {
        const l = [...App.blocksOf(st.site).map(b => ({key: b.id, label: b.name, rows: rs.filter(r => r.block === b.id)})), {key: '-', label: t('noBlock'), rows: rs.filter(r => !r.block)}].filter(g => g.rows.length);
        return l.length ? l : [{key: st.site, label: App.siteName(st.site), rows: rs}];
      }
      return App.mySites().map(s => ({key: s, label: App.siteName(s), rows: rs.filter(r => r.site === s)})).filter(g => g.rows.length);
    }
    // the season's months, for the table in one-season view ("2025 年 11 月 – 2026 年 1 月")
    const seasonSpan = (y, rs) => {   // only the sites that have records in it
      const has = new Set(rs.filter(r => r.year === y).map(r => r.site));
      const l = Object.entries(seasons).filter(([s]) => has.has(s)).flatMap(([, v]) => v).filter(s => s.year === y && s.n === st.n);
      if (!l.length) return '';
      const a = l.map(s => s.start).sort()[0], z = l.map(s => s.end).sort().pop(), ym = d => t('y_ym', {y: d.slice(0, 4), m: +d.slice(5, 7)});
      return a.slice(0, 7) === z.slice(0, 7) ? ym(a) : `${ym(a)} – ${ym(z)}`;
    };
    let chartModel = null;
    function draw() {
      filters();
      if (!data) return;
      const m = st.metric, ys = years(), rs = inScope(data.rows), ser = series(rs);
      ser.forEach((g, i) => { g.color = YPAL[i % YPAL.length]; g.vals = ys.map(y => sum(g.rows.filter(r => r.year === y), m)); g.total = sum(g.rows, m); });
      const tot = ys.map(y => sum(rs.filter(r => r.year === y), m)), all = sum(rs, m), nT = treesInScope();
      const bestI = all ? tot.indexOf(Math.max(...tot)) : -1;
      const crumbs = [[t('allSites'), {site: '', block: ''}], st.site && [App.siteName(st.site), {block: ''}], st.block && [st.block === '-' ? t('noBlock') : App.blockName(st.block), {}]].filter(Boolean);
      const mName = t(m);
      if (!rs.length) {
        $('[data-body]', el).innerHTML = `${crumbs.length > 1 ? crumbsHtml(crumbs) : ''}<div class="card">${empty('fruit', t('noYieldYet', {y: rangeText()}), t('noYieldHint'))}</div>`;
        wireCrumbs(crumbs); return;
      }
      // every year, newest first
      const yr = ys.map((y, i) => ({y, tied: sum(rs.filter(r => r.year === y), 'tied'), h: sum(rs.filter(r => r.year === y), 'harvested'), v: tot[i]}));
      const prevOf = i => i + 1 < yr.length ? yr[i + 1].v : null;
      const table = `<div class="card pad0"><div class="card-h yth"><h3>${esc(t(st.n == null ? 'y_eachYear' : 'y_eachSeason', {n: st.n}))}</h3><small class="muted">${esc(t('y_tapYear'))}</small></div><div class="tblwrap"><table class="tbl ytbl"><thead><tr><th>${esc(t('year'))}</th><th class="r yc-t">${esc(t('tied'))}</th><th class="r">${esc(t('harvested'))}</th><th class="r yc-p">${esc(t('harvestVsTied'))}</th><th class="r">${esc(t('y_vsLast'))}</th></tr></thead>
        <tbody>${yr.map((r, i) => { const pv = prevOf(i), d = pv ? Math.round((r.v - pv) / pv * 100) : null, sp = st.n != null ? seasonSpan(r.y, rs) : '';
          return `<tr class="tap ${st.focus === r.y ? 'sel' : ''}" data-yr="${r.y}"><td><b>${r.y}</b>${bestI >= 0 && ys[bestI] === r.y && ys.length > 1 ? ` <span class="pill sm ybest">${esc(t('y_bestYear'))}</span>` : ''}${sp ? `<small class="muted ysp">${esc(sp)}</small>` : ''}</td><td class="r num yc-t">${fmt.n(r.tied)}</td><td class="r num">${fmt.n(r.h)}</td><td class="r num yc-p ${r.h > r.tied && r.tied ? 'ywarn' : ''}">${r.tied ? Math.round(r.h / r.tied * 100) + '%' : '—'}</td><td class="r num ${d == null ? '' : d >= 0 ? 'yup' : 'ydown'}">${d == null ? '—' : (d > 0 ? '+' : '') + d + '%'}</td></tr>`; }).join('')}</tbody></table></div></div>`;
      // the sites / blocks / trees of the year tapped (or of all the years shown)
      const scopeRows = st.focus ? rs.filter(r => r.year === st.focus) : rs, scopeName = st.focus ? String(st.focus) : rangeText();
      const lv = level(scopeRows);
      const drill = `<div class="card-h ydh"><h3>${esc(t('y_detailOf', {y: scopeName}))}</h3>${st.focus ? `<button class="btn sm ghost" data-unfocus>${icon('x')}${esc(rangeText())}</button>` : ''}</div>${crumbsHtml(crumbs)}
        <div class="cols2 wide-l"><div class="card pad0"><div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t(lv.kind === 'site' ? 'site' : lv.kind === 'block' ? 'block' : 'tree'))}</th><th class="r">${esc(t('tied'))}</th><th class="r">${esc(t('harvested'))}</th>${lv.kind !== 'tree' ? `<th class="r">${esc(t('avgPerTree'))}</th>` : ''}</tr></thead>
          <tbody>${lv.groups.map(g => { const a = sum(g.rows, 'tied'), h = sum(g.rows, 'harvested'); return `<tr class="tap" data-g="${esc(g.key)}"><td><b>${esc(g.label)}</b>${g.manual ? ` <span class="pill sm">${esc(t('handFilled'))}</span>` : ''}</td><td class="r num">${fmt.n(a)}</td><td class="r num ${h > a && a ? 'ywarn' : ''}">${fmt.n(h)}</td>${lv.kind !== 'tree' ? `<td class="r num">${g.trees ? (sum(g.rows, m) / g.trees / (st.focus ? 1 : ys.length)).toFixed(1) : '—'}</td>` : ''}</tr>`; }).join('')}</tbody></table></div></div>
          <div class="card"><div class="card-h"><h3>${icon('chart')}${esc(mName)}</h3></div>${PC.bars(lv.groups.slice(0, 25).map(g => ({key: g.key, label: g.label, a: sum(g.rows, 'tied'), b: sum(g.rows, 'harvested')})), {a: t('tied'), b: t('harvested'), click: true})}</div></div>`;
      const types = [['bar', 'y_bar', 'bars'], ['line', 'y_line', 'trend'], ['pie', 'y_pie', 'pie'], ['season', 'y_season', 'gantt']];
      const pieTitle = st.block ? t('y_byYear', {m: mName}) : st.site ? t('y_shareBlocks') : t('y_shareSites');
      const isS = view.type === 'season', title = isS ? (st.site ? t('y_seasonsOf', {s: App.siteName(st.site)}) : t('y_seasonsAll')) : view.type === 'pie' && !st.block ? pieTitle : t(st.n == null ? 'y_byYear' : 'y_bySeason', {m: mName, n: st.n});
      // how to read the chart (Bryan 12-31: behind an i, left of the chart buttons)
      const infoHtml = !st.info ? '' : isS ? `<div class="yz-info"><b>${esc(t('y_howRead'))}</b><ul><li>${esc(t('y_infoRows'))}</li><li><i class="yz-k tie"></i> ${esc(t('y_infoTie'))}</li><li><i class="yz-k pick"></i> ${esc(t('y_infoPick'))}</li><li>${esc(t('y_infoTap'))}</li><li>${esc(t('y_infoGap', {n: App.settings.seasonGapDays || 60}))}</li><li>${esc(t('y_infoOnlyPick'))}</li></ul></div>`
        : `<div class="yz-info"><b>${esc(t('y_howRead'))}</b><ul><li>${esc(t(view.type === 'pie' ? 'y_infoPie' : 'y_infoColors'))}</li><li>${esc(t(st.n == null ? 'y_note' : 'y_noteSeason'))}</li></ul></div>`;
      $('[data-body]', el).innerHTML = `
        <div class="kpis ykpis"><div class="kpi"><small>${esc(t('y_totalOf', {r: rangeText(), m: mName}))}</small><b class="num">${fmt.n(all)}</b><small class="muted">${esc(t('y_nYears', {n: ys.length}))}</small></div>
          <div class="kpi"><small>${esc(t('y_perYear'))}</small><b class="num">${fmt.n(Math.round(all / ys.length))}</b></div>
          <div class="kpi"><small>${esc(t('y_bestYear'))}</small><b class="num">${bestI >= 0 ? ys[bestI] : '—'}</b><small class="muted">${bestI >= 0 ? fmt.n(tot[bestI]) : ''}</small></div>
          <div class="kpi"><small>${esc(t('y_perTreeYear'))}</small><b class="num">${nT ? (all / ys.length / nT).toFixed(1) : '—'}</b><small class="muted">${esc(t('overNTrees', {n: fmt.n(nT)}))}</small></div></div>
        <div class="card ychartcard"><div class="card-h ych"><h3>${esc(title)}</h3><div class="yz-tools"><button class="iconbtn yz-i ${st.info ? 'on' : ''}" data-info aria-pressed="${st.info}" aria-label="${esc(t('y_howRead'))}" title="${esc(t('y_howRead'))}">${icon('info')}</button><div class="seg sm" data-types>${types.map(([k, w, ic]) => `<button data-t="${k}" class="${view.type === k ? 'on' : ''}" aria-pressed="${view.type === k}">${icon(ic)}${esc(t(w))}</button>`).join('')}</div></div></div>
          ${infoHtml}
          <div class="ychart" data-chart></div>
          ${isS ? `<div class="yz-leg"><span><i class="yz-k tie"></i>${esc(t('y_keyTie'))}</span><span><i class="yz-k pick"></i>${esc(t('y_keyPick'))}</span></div>` : ''}
          ${isS ? '' : ser.length > 1 && !(view.type === 'pie') ? `<small class="muted yleg-h">${esc(t(st.site ? 'y_tapBlock' : 'y_tapSite'))}</small><div class="yleg" data-leg>${view.type === 'line' ? `<span class="yl-all"><i></i>${esc(st.site ? App.siteName(st.site) : t('allSites'))}</span>` : ''}${ser.map(g => `<button class="${st.hi && st.hi !== g.key ? 'off' : ''} ${st.hi === g.key ? 'on' : ''}" data-hi="${esc(g.key)}"><i style="background:${g.color}"></i>${esc(g.label)}</button>`).join('')}</div>` : ''}
          ${isS ? '' : `<div class="ynote">${icon('info')}<span>${esc(t(st.n == null ? 'y_note' : 'y_noteSeason'))}</span></div>`}</div>
        ${table}
        <div class="ydrill" data-drill>${drill}</div>`;
      chartModel = {ys, ser, tot, bestI};
      drawChart();
      const b = $('[data-body]', el);
      $('[data-types]', b).onclick = e => { const x = e.target.closest('[data-t]'); if (x && x.dataset.t !== view.type) setType(x.dataset.t); };
      $('[data-info]', b).onclick = () => { st.info = !st.info; draw(); };
      const leg = $('[data-leg]', b); if (leg) leg.onclick = e => { const x = e.target.closest('[data-hi]'); if (!x) return; st.hi = st.hi === x.dataset.hi ? null : x.dataset.hi; $$('[data-hi]', leg).forEach(z => { z.classList.toggle('off', !!st.hi && z.dataset.hi !== st.hi); z.classList.toggle('on', z.dataset.hi === st.hi); }); drawChart(); };
      $$('[data-yr]', b).forEach(r => r.onclick = () => focusYear(+r.dataset.yr));
      const uf = $('[data-unfocus]', b); if (uf) uf.onclick = () => { st.focus = null; draw(); };
      wireCrumbs(crumbs);
      $$('[data-g], .hbar2[data-k]', b).forEach(r => r.onclick = () => {
        const k = r.dataset.g || r.dataset.k;
        if (lv.kind === 'site') { st.site = k; st.hi = null; } else if (lv.kind === 'block') { st.block = k; st.hi = null; } else return App.go('tree', {id: k});
        draw(); const d = $('[data-drill]', el); if (d && d.scrollIntoView) d.scrollIntoView({block: 'start', behavior: 'smooth'});
      });
    }
    const focusYear = y => { st.focus = st.focus === y ? null : y; draw(); if (st.focus) { const d = $('[data-drill]', el); if (d && d.scrollIntoView) d.scrollIntoView({block: 'start', behavior: 'smooth'}); } };
    const crumbsHtml = crumbs => `<div class="crumbs">${crumbs.map(([l], i) => i < crumbs.length - 1 ? `<button data-crumb="${i}">${esc(l)}</button>${icon('chevR')}` : `<b>${esc(l)}</b>`).join('')}</div>`;
    const wireCrumbs = crumbs => $$('[data-crumb]', el).forEach(b => b.onclick = () => { Object.assign(st, crumbs[+b.dataset.crumb][1]); st.hi = null; draw(); });
    function level(rs) {
      if (!st.site) return {kind: 'site', groups: App.mySites().map(s => ({key: s, label: App.siteName(s), rows: rs.filter(r => r.site === s), trees: living(trees[s] || [])})).filter(g => g.rows.length || g.trees)};
      const sr = rs.filter(r => r.site === st.site), tl = trees[st.site] || [];
      if (!st.block) return {kind: 'block', groups: [...App.blocksOf(st.site).map(b => ({key: b.id, label: b.name, rows: sr.filter(r => r.block === b.id), trees: living(tl.filter(x => x.block === b.id))})), {key: '-', label: t('noBlock'), rows: sr.filter(r => !r.block), trees: living(tl.filter(x => !x.block))}].filter(g => g.trees || g.rows.length)};
      const br = sr.filter(r => st.block === '-' ? !r.block : r.block === st.block);
      const byTree = {}; br.forEach(r => { const a = byTree[r.tree] || (byTree[r.tree] = {tied: 0, harvested: 0, manual: false}); a.tied += r.tied; a.harvested += r.harvested; a.manual = a.manual || !!r.manual; });
      return {kind: 'tree', groups: tl.filter(x => st.block === '-' ? !x.block : x.block === st.block).map(x => ({key: x.id, label: L.treeCode(x.id), rows: byTree[x.id] ? [{...byTree[x.id]}] : [], trees: 1, manual: byTree[x.id] && byTree[x.id].manual})).sort((a, b) => sum(b.rows, st.metric) - sum(a.rows, st.metric))};
    }

    // ---------- the seasons (Bryan 12-31): one row per garden, months across; light hatched = tying (first tying to first
    // picking), dark = picking (first to last picking, where the season ends); tap one for its days and counts ----------
    function drawSeasons(box, W, phone) {
      const one = !!st.site, sites = one ? [st.site] : App.mySites();
      const rows = sites.map(s => ({s, l: (seasons[s] || []).filter(x => !x.manual && x.year >= st.y1 && x.year <= st.y2 && (st.n == null || x.n === st.n))})).filter(r => r.l.length);
      if (!rows.length) { box.innerHTML = `<div class="yz-empty muted">${esc(t('y_noSeasons'))}</div>`; return; }
      const all = rows.flatMap(r => r.l), ya = +all.map(x => x.start).sort()[0].slice(0, 4), yz = +all.map(x => x.end).sort().pop().slice(0, 4);
      const months = (yz - ya + 1) * 12, from = Date.parse(`${ya}-01-01`), to = Date.parse(`${yz + 1}-01-01`);
      const zh = /^zh/.test(DP.lang), loc = DP.locale ? DP.locale() : undefined;
      const MF = new Intl.DateTimeFormat(loc, {month: zh ? 'numeric' : 'long'}), DF = new Intl.DateTimeFormat(loc, {month: 'long', day: 'numeric'}), DY = new Intl.DateTimeFormat(loc, {year: 'numeric', month: 'long', day: 'numeric'});
      const mName = m => MF.format(new Date(2001, m, 15)), dShort = d => DF.format(new Date(d + 'T12:00')), dLong = d => DY.format(new Date(d + 'T12:00'));
      const longest = Math.max(...Array.from({length: 12}, (_, m) => mName(m).length));
      const NW = phone ? 128 : 150, avail = W - NW - 2, minMw = Math.max(phone ? (one ? 28 : 34) : one ? 44 : 38, zh ? 0 : longest * 6.4 + 8);
      const padR = one ? 96 : 10, mw = Math.max(minMw, Math.min(96, (avail - padR) / months)), CW = Math.round(months * mw) + padR, top = 46, rowH = one ? 124 : 36, H = top + rows.length * rowH + 8;
      const X = d => (Date.parse(d) - from) / (to - from) * months * mw;
      let g = `<defs><pattern id="yztie" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--ysz-tie-bg)"/><rect width="2.4" height="6" fill="var(--ysz-tie)"/></pattern></defs>`, names = '';
      for (let m = 0; m < months; m++) {
        const x = m * mw, mo = m % 12;
        if (m % 2) g += `<rect x="${x.toFixed(1)}" y="${top - 8}" width="${mw.toFixed(1)}" height="${H - top}" class="yz-band"/>`;
        g += `<text x="${(x + mw / 2).toFixed(1)}" y="${top - 14}" text-anchor="middle" class="yz-m">${esc(mName(mo))}</text>`;
        if (!mo) g += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="2" y2="${H}" class="yz-yr"/><text x="${(x + 6).toFixed(1)}" y="15" class="yz-y">${esc(t('y_yr', {y: ya + m / 12}))}</text>`;
      }
      rows.forEach((r, i) => {
        const y0 = top + i * rowH, cy = y0 + (one ? 64 : rowH / 2 + 3), bh = one ? 26 : 14, rr = bh / 2.6;
        names += `<text x="${NW - 10}" y="${y0 + (one ? 69 : rowH / 2 + 7)}" text-anchor="end" class="yz-n">${esc(App.siteName(r.s))}</text>`;
        if (i) { g += `<line x1="0" x2="${CW}" y1="${y0}" y2="${y0}" class="yz-row"/>`; names += `<line x1="0" x2="${NW}" y1="${y0}" y2="${y0}" class="yz-row"/>`; }
        for (const x of r.l) {
          const kinds = !!x.kinds, t1 = kinds ? x.tie1 : null, p1 = kinds ? x.pick1 : x.start;
          const xs = X(t1 || p1), xp = p1 ? X(p1) : X(x.end) + mw * .15, xe = p1 ? Math.max(X(x.end), xp + 4) : xp, sk = `${r.s}|${x.key}`, on = st.pick === sk;
          let seg = '';
          if (t1) seg += `<rect x="${xs.toFixed(1)}" y="${cy - bh / 2}" width="${Math.max(4, xp - xs).toFixed(1)}" height="${bh}" rx="${rr}" fill="url(#yztie)" stroke="var(--ysz-tie)" stroke-width="1.2"/>`;
          if (p1) seg += `<rect x="${(xp - (t1 ? rr : 0)).toFixed(1)}" y="${cy - bh / 2}" width="${(xe - xp + (t1 ? rr : 0)).toFixed(1)}" height="${bh}" rx="${rr}" fill="var(--ysz-pick)"/>`;
          if (on) seg += `<rect x="${(xs - 3).toFixed(1)}" y="${cy - bh / 2 - 3}" width="${(xe - xs + 6).toFixed(1)}" height="${bh + 6}" rx="${rr + 2}" class="yz-on"/>`;
          let lab = '';
          if (one) {
            if (t1) lab += `<text x="${xs.toFixed(1)}" y="${cy - bh / 2 - 22}" class="yz-d">${esc(dShort(t1))}</text><text x="${xs.toFixed(1)}" y="${cy - bh / 2 - 8}" class="yz-ds">${esc(t('y_tieStart'))}</text>`;
            if (p1) lab += `<text x="${xp.toFixed(1)}" y="${cy + bh / 2 + 16}" class="yz-d" text-anchor="${t1 ? 'middle' : 'start'}">${esc(dShort(p1))}</text><text x="${xp.toFixed(1)}" y="${cy + bh / 2 + 30}" class="yz-ds" text-anchor="${t1 ? 'middle' : 'start'}">${esc(t('y_pickStart'))}</text>`;
            if (p1 && xe - xs > 120) lab += `<text x="${xe.toFixed(1)}" y="${cy - bh / 2 - 22}" class="yz-d" text-anchor="end">${esc(dShort(x.end))}</text><text x="${xe.toFixed(1)}" y="${cy - bh / 2 - 8}" class="yz-ds" text-anchor="end">${esc(t('y_pickEnd'))}</text>`;
            if (!p1) lab += `<text x="${(xp + 6).toFixed(1)}" y="${cy + 5}" class="yz-ds">${esc(t('y_noPickYet'))}</text>`;
          } else if (!phone && xe - xs >= 84) {
            lab += `<text x="${xs.toFixed(1)}" y="${cy - bh / 2 - 3}" class="yz-dt">${esc(dShort(t1 || p1))}</text><text x="${xe.toFixed(1)}" y="${cy - bh / 2 - 3}" class="yz-dt" text-anchor="end">${esc(dShort(x.end))}</text>`;
          }
          g += `<g class="ytap" data-sk="${esc(sk)}" role="button" aria-label="${esc(App.siteName(r.s) + ' ' + L.seasonLabel(x))}"><rect x="${(xs - 4).toFixed(1)}" y="${y0 + 2}" width="${(xe - xs + 8).toFixed(1)}" height="${rowH - 4}" fill="transparent"/>${seg}${lab}</g>`;
        }
      });
      // the season tapped: its days and counts
      let tip = '', tipAt = null;
      if (st.pick) {
        const [ps, pk] = st.pick.split('|'), r = rows.find(z => z.s === ps), x = r && r.l.find(z => z.key === pk);
        if (x) {
          const li = [];
          if (x.kinds && x.tie1) li.push(`${t('y_tieStart')} ${dLong(x.tie1)}`);
          const p1 = x.kinds ? x.pick1 : x.start;
          if (p1) { li.push(`${t('y_pickStart')} ${dLong(p1)}`); li.push(`${t('y_pickEnd')} ${dLong(x.end)}`); } else li.push(t('y_noPickYet'));
          if (x.kinds) li.push([x.tie1 ? `${t('tied')} ${fmt.n(x.tied)}` : t('y_noTieRec'), p1 ? `${t('harvested')} ${fmt.n(x.harvested)}` : ''].filter(Boolean).join(' · '));
          tip = `<div class="yz-tip ${phone ? 'below' : ''}" data-tip><b>${esc(App.siteName(ps))} · ${esc(L.seasonLabel(x))}</b>${li.map(z => `<span>${esc(z)}</span>`).join('')}<button class="iconbtn sm yz-x" data-tipx aria-label="${esc(t('close'))}">${icon('x')}</button></div>`;
          tipAt = {x: X((x.kinds && x.tie1) || p1 || x.start), y: top + rows.indexOf(r) * rowH + rowH - 2, r: top + rows.indexOf(r) * rowH + 2, H};
        }
      }
      const inTip = tip && !phone ? tip.replace('<div class="yz-tip ', `<div style="left:${Math.max(0, tipAt.x).toFixed(0)}px;top:${tipAt.y.toFixed(0)}px" class="yz-tip `) : '';
      const keep = (box.querySelector('.yz-scroll') || {}).scrollLeft;
      box.innerHTML = `<div class="yz-wrap"><svg class="yz-names" viewBox="0 0 ${NW} ${H}" width="${NW}" height="${H}">${names}</svg><div class="yz-scroll" data-yzs><div class="yz-in" style="width:${CW}px"><svg viewBox="0 0 ${CW} ${H}" width="${CW}" height="${H}" role="img" aria-label="${esc(t('y_season'))}">${g}</svg>${inTip}</div></div></div>${phone ? tip : ''}${CW > avail + 2 ? `<small class="muted yz-swipe">${esc(t('y_swipe'))}</small>` : ''}`;
      const sc = $('[data-yzs]', box);
      sc.scrollLeft = keep != null ? keep : sc.scrollWidth;   // opens on the newest months
      const tb = !phone && $('[data-tip]', box);
      if (tb && tipAt) {   // the season tapped is in view, and its box stays inside the chart's visible part
        if (tipAt.x < sc.scrollLeft || tipAt.x > sc.scrollLeft + sc.clientWidth - 40) sc.scrollLeft = Math.max(0, tipAt.x - 30);
        if (tipAt.y + tb.offsetHeight > tipAt.H && tipAt.r - tb.offsetHeight >= 0) tb.style.top = (tipAt.r - tb.offsetHeight) + 'px';   // low rows: above the row
        const tw = tb.offsetWidth; tb.style.left = Math.max(sc.scrollLeft + 4, Math.min(sc.scrollLeft + sc.clientWidth - tw - 4, tipAt.x)) + 'px';
      }
      $$('[data-sk]', box).forEach(z => z.onclick = () => { st.pick = st.pick === z.dataset.sk ? null : z.dataset.sk; drawChart(); });
      const tx = $('[data-tipx]', box); if (tx) tx.onclick = e => { e.stopPropagation(); st.pick = null; drawChart(); };
    }

    // ---------- the chart (drawn to the card's own width, so text stays the same size on every screen) ----------
    function drawChart() {
      const box = $('[data-chart]', el); if (!box || !chartModel) return;
      const {ys, ser, tot, bestI} = chartModel, W = Math.max(260, Math.round(box.clientWidth || 600)), phone = W < 520;
      const yl = [...ys].reverse(), totL = [...tot].reverse(), best = bestI >= 0 ? ys[bestI] : null;   // oldest on the left
      const dim = k => st.hi && st.hi !== k;
      if (view.type === 'season') return drawSeasons(box, W, phone);
      if (view.type === 'pie') {
        const parts = st.block ? yl.map((y, i) => ({key: String(y), label: String(y), color: YPAL[i % YPAL.length], total: totL[i]})).filter(x => x.total) : ser.filter(g => g.total);
        const all = parts.reduce((a, g) => a + g.total, 0) || 1, R = phone ? Math.min(110, (W - 20) / 2) : 128, r0 = R * .6, cx = R + 8, cy = R + 8;
        let a0 = -Math.PI / 2;
        const pt = (r, a) => `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
        const arcs = parts.map(g => {
          const a1 = a0 + g.total / all * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, out = st.hi === g.key ? 8 : 0, mid = (a0 + a1) / 2, dx = out * Math.cos(mid), dy = out * Math.sin(mid);
          const d = parts.length === 1 ? `M${pt(R, -Math.PI / 2)}A${R},${R} 0 1 1 ${pt(R, Math.PI * 1.5 - .0001)}L${pt(r0, Math.PI * 1.5 - .0001)}A${r0},${r0} 0 1 0 ${pt(r0, -Math.PI / 2)}Z` : `M${pt(R, a0)}A${R},${R} 0 ${big} 1 ${pt(R, a1)}L${pt(r0, a1)}A${r0},${r0} 0 ${big} 0 ${pt(r0, a0)}Z`;
          a0 = a1; return `<path d="${d}" fill="${g.color}" stroke="var(--surface)" stroke-width="2.5" transform="translate(${dx.toFixed(1)},${dy.toFixed(1)})" opacity="${dim(g.key) ? .3 : 1}" data-hi="${esc(g.key)}" class="ytap"/>`;
        }).join('');
        const shown = st.hi ? parts.find(g => g.key === st.hi) : null;
        box.innerHTML = `<div class="ypie"><svg viewBox="0 0 ${cx * 2} ${cy * 2}" width="${cx * 2}" height="${cy * 2}" role="img" aria-label="${esc(t('y_pie'))}">${arcs}
          <text x="${cx}" y="${cy - 6}" text-anchor="middle" class="yt-s">${esc(shown ? shown.label : rangeText())}</text><text x="${cx}" y="${cy + 20}" text-anchor="middle" class="yt-b">${fmt.n(shown ? shown.total : all)}</text></svg>
          <div class="ypie-l">${parts.map(g => `<button class="ypr ${dim(g.key) ? 'off' : ''} ${st.hi === g.key ? 'on' : ''}" data-hi="${esc(g.key)}"><i style="background:${g.color}"></i><span>${esc(g.label)}</span><b class="num">${fmt.n(g.total)}</b><small>${Math.round(g.total / all * 100)}%</small></button>`).join('')}</div></div>`;
        $$('[data-hi]', box).forEach(x => x.onclick = () => { st.hi = st.hi === x.dataset.hi ? null : x.dataset.hi; drawChart(); });
        return;
      }
      const hiS = st.hi ? ser.find(s => s.key === st.hi) : null;   // a site picked in the line chart: its own scale, so its ups and downs show
      const maxV = Math.max(1, ...(view.type === 'bar' ? totL : hiS ? hiS.vals : [...totL, ...ser.flatMap(g => g.vals)]));
      const step = niceStep(maxV * 1.12 / 4), top = step * 4;
      const labs = [0, 1, 2, 3, 4].map(i => fmt.n(step * i)), padL = 12 + Math.max(...labs.map(x => x.length)) * (phone ? 6.6 : 7.2), padR = 10, padT = 30, padB = 30;
      const Hh = phone ? 250 : 320, cw = W - padL - padR, ch = Hh - padT - padB, n = yl.length, slot = cw / n;
      const y = v => padT + ch - v / top * ch, x = i => padL + slot * (i + .5);
      const fs = phone ? 11 : 12, every = Math.ceil(36 / slot), showTot = slot >= (phone ? 40 : 46);
      let g = labs.map((l, i) => `<line x1="${padL}" x2="${W - padR}" y1="${y(step * i)}" y2="${y(step * i)}" class="${i ? 'yg' : 'yg0'}"/><text x="${padL - 8}" y="${y(step * i) + 4}" text-anchor="end" class="yt-a">${l}</text>`).join('');
      g += yl.map((yy, i) => (n - 1 - i) % every ? '' : `<text x="${x(i)}" y="${Hh - 9}" text-anchor="middle" class="yt-x ${st.focus === yy ? 'on' : ''}">${yy}</text>`).join('');
      if (view.type === 'bar') {
        const bw = Math.min(58, slot * .62);
        g += yl.map((yy, i) => {
          const vals = ser.map(s => ({k: s.key, c: s.color, v: [...s.vals].reverse()[i]}));
          let acc = 0, segs = '';
          for (const s of vals) { if (!s.v) continue; const y0 = y(acc), y1 = y(acc + s.v); acc += s.v; segs += `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, y0 - y1).toFixed(1)}" fill="${s.c}" opacity="${dim(s.k) ? .22 : 1}"/>`; }
          const hiV = st.hi ? (vals.find(s => s.k === st.hi) || {}).v || 0 : null, label = hiV != null ? hiV : acc;
          const lab = (showTot || st.focus === yy || yy === best) && label ? `<text x="${x(i)}" y="${y(acc) - 8}" text-anchor="middle" class="yt-v ${yy === best && hiV == null ? 'best' : ''}" font-size="${fs}">${fmt.n(label)}</text>` : '';
          return `<g class="ytap" data-y="${yy}">${st.focus === yy ? `<rect x="${(x(i) - slot / 2).toFixed(1)}" y="${padT - 6}" width="${slot.toFixed(1)}" height="${ch + 6}" class="yfocus"/>` : ''}<rect x="${(x(i) - slot / 2).toFixed(1)}" y="${padT}" width="${slot.toFixed(1)}" height="${ch}" fill="transparent"/>${segs}${lab}${yy === best && hiV == null && ys.length > 1 ? `<text x="${x(i)}" y="${y(acc) - (showTot || st.focus === yy || yy === best ? 24 : 8)}" text-anchor="middle" class="yt-star">★</text>` : ''}</g>`;
        }).join('');
      } else {
        const line = (vals, col, w, cls, op) => vals.length < 2 ? vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${w + 2}" fill="${col}" opacity="${op}"/>`).join('') : `<polyline points="${vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" class="${cls}" opacity="${op}"/>${vals.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${w + 1.2}" fill="var(--surface)" stroke="${col}" stroke-width="${w * .8}" opacity="${op}"/>`).join('')}`;
        const tl = hiS ? [...hiS.vals].reverse() : totL;
        if (hiS) g += `<polygon points="${x(0)},${y(0)} ${tl.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} ${x(n - 1)},${y(0)}" class="yarea"/>` + line(tl, hiS.color, 3.2, '', 1);
        else {
          if (ser.length > 1) g += ser.map(s => line([...s.vals].reverse(), s.color, 2, '', 1)).join('');
          g += `<polygon points="${x(0)},${y(0)} ${totL.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} ${x(n - 1)},${y(0)}" class="yarea"/>` + line(totL, 'var(--ink)', 3, ser.length > 1 ? 'ydash' : '', 1);
        }
        g += yl.map((yy, i) => `<g class="ytap" data-y="${yy}"><rect x="${(x(i) - slot / 2).toFixed(1)}" y="${padT}" width="${slot.toFixed(1)}" height="${ch}" fill="transparent"/>${(showTot || st.focus === yy || yy === best) && tl[i] ? `<text x="${x(i)}" y="${y(tl[i]) - 11}" text-anchor="middle" class="yt-v ${yy === best && !st.hi ? 'best' : ''}" font-size="${fs}">${fmt.n(tl[i])}</text>` : ''}</g>`).join('');
      }
      box.innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" width="100%" style="aspect-ratio:${W}/${Hh};display:block" role="img" aria-label="${esc(t(view.type === 'bar' ? 'y_bar' : 'y_line'))}">${g}</svg>`;
      $$('[data-y]', box).forEach(z => z.onclick = () => focusYear(+z.dataset.y));
    }
    // the chart follows the card's width (turning a phone or tablet, opening the side menu)
    if (window.ResizeObserver) { let lw = 0; const ro = new ResizeObserver(PC.debounce(() => { const bx = $('[data-chart]', el); if (!bx) return; const w = Math.round(bx.clientWidth); if (w && w !== lw) { lw = w; drawChart(); } }, 120)); ro.observe(el); App.keep(() => ro.disconnect()); }

    function exportNow() {
      if (!data) return;
      PX.quick({title: t('nav_yield'), sub: rangeText(), async run(c, format) {
      const rows = [[t('year'), t('season'), t('site'), t('block'), t('treeNo'), t('tied'), t('harvested'), t('handFilled')]];
      inScope(data.rows).slice().sort((a, b) => a.year - b.year || a.tree.localeCompare(b.tree, undefined, {numeric: true})).forEach(r => rows.push([r.year, r.n || (st.n == null ? '' : st.n), App.siteName(r.site), App.blockName(r.block), L.treeCode(r.tree), r.tied, r.harvested, r.manual ? '✓' : '']));
      if (rows.length < 2) return 0;
      await PX.save(format, t('nav_yield') + '-' + rangeText().replace(/ – /, '-'), [{name: rangeText().replace(/ – /, '-'), rows, widths: [8, 8, 16, 12, 10, 10, 10, 8]}], rows);
      return rows.length - 1;
      }});
    }
    filters();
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
