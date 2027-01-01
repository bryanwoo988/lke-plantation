// Task pages for managers and up: list with filters, one task (check, approve, return, fix), new task.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, pill, empty, av} = DPUI;
  const L = DPLogic;

  const RANGES = {today: () => [DP.today(), DP.today()], tomorrow: () => [DP.addDays(DP.today(), 1), DP.addDays(DP.today(), 1)],
    upcoming: () => [DP.addDays(DP.today(), 1), DP.addDays(DP.today(), 120)],
    // 本周 = Monday to Sunday of this week, 本月 = the 1st to the last day of this month (future days included)
    week: () => { const d = DP.today(), wd = (new Date(d + 'T12:00:00').getDay() + 6) % 7, a = DP.addDays(d, -wd); return [a, DP.addDays(a, 6)]; },
    month: () => { const d = DP.today(), a = d.slice(0, 8) + '01', n = new Date(+d.slice(0, 4), +d.slice(5, 7), 0).getDate(); return [a, d.slice(0, 8) + String(n).padStart(2, '0')]; },
    quarter: () => [DP.addDays(DP.today(), -92), DP.addDays(DP.today(), 7)],
    // longer looks back (Bryan 12-16: back-filled August and September work could not be seen with 近 3 个月 at most)
    half: () => [DP.addDays(DP.today(), -183), DP.addDays(DP.today(), 7)],
    year: () => { const y = DP.today().slice(0, 4); return [y + '-01-01', y + '-12-31']; },
    all: () => ['2000-01-01', DP.addDays(DP.today(), 366)],
    // 自选日期: the two days picked last on this phone
    custom: () => { try { const v = JSON.parse(DP.ls.get('dp.trc') || 'null'); if (Array.isArray(v) && v[0] && v[1]) return v; } catch (e) {} return [DP.addDays(DP.today(), -30), DP.today()]; }};
  const LONG = ['quarter', 'half', 'year', 'all', 'custom'];   // these lists start with the newest unless the person flipped it
  const TABS = ['all', 'overdue', 'doing', 'submitted', 'returned', 'approved', 'flagged'];   // doing = given out and not finished (todo + doing)

  // ---------------- list ----------------
  // 列表 / 日历: two ways to see the same work; the 园地 / 类型 / 人员 filters count for both
  const TOP_TABS = ['all', 'overdue', 'doing', 'submitted'];   // the rest sit under 更多
  // a colour per work type for the calendar bars (red = overdue and grey = done are kept for those)
  const TCOL = {tie: '#c99a1e', harvest: '#e07b24', prune: '#8a5cd6', measure: '#1a9aa0', water: '#2a7cff', weed: '#3a9d4a', fertilize: '#8d6e3f', spray: '#d6458f'};
  const XCOL = ['#0a7a5c', '#5b6ee1', '#b8860b', '#c2185b', '#00897b', '#6d4c41', '#7b1fa2', '#3f7fbf'];
  const typeCol = id => { const ty = App.typeOf(id) || {}; if (TCOL[ty.builtin || id]) return TCOL[ty.builtin || id]; const i = App.types.filter(x => !TCOL[x.builtin || x.id]).findIndex(x => x.id === id); return XCOL[(i < 0 ? 0 : i) % XCOL.length]; };
  const isDone = x => x.status === 'submitted' || x.status === 'approved';
  // one colour scheme for the calendar, the timeline and the Excel export: colour by work type, garden, person or state
  const PAL = ['#2a7cff', '#e8590c', '#8b5cf6', '#0ea5a4', '#d6458f', '#65a30d', '#b8860b', '#4f46e5', '#0891b2', '#c2410c', '#7b1fa2', '#00897b'];
  const STC = {todo: '#5b6ee1', doing: '#e0a100', returned: '#e8590c', submitted: '#8b5cf6', approved: '#2e9e5b', overdue: '#e0393e'};
  const WC = window.WorkColors = {
    BY: ['type', 'site', 'who', 'status'],
    key: (x, by, who) => by === 'site' ? L.taskSites(x)[0] || '' : by === 'who' ? (who && (x.assignees || []).includes(who) ? who : (x.assignees || [])[0] || '') : by === 'status' ? (L.timeState(x) === 'overdue' ? 'overdue' : L.stShow(x.status)) : x.type,
    // colours for the keys on screen: gardens / people keep their own colour where they can, and two never share one
    colors(by, keys) {
      const m = new Map();
      if (by === 'type') { keys.forEach(k => m.set(k, typeCol(k))); return m; }
      if (by === 'status') { keys.forEach(k => m.set(k, STC[k] || '#8d877b')); return m; }
      const list = by === 'site' ? App.sites : App.users, gi = k => { const i = list.findIndex(x => x.id === k); return i < 0 ? 999 : i; };
      const used = new Set();
      for (const k of keys.slice().sort((a, b) => gi(a) - gi(b))) {
        if (!k) { m.set(k, '#8d877b'); continue; }
        let c = PAL[gi(k) % PAL.length]; if (used.has(c)) c = PAL.find(x => !used.has(x)) || c;
        used.add(c); m.set(k, c);
      }
      return m;
    },
    label: (by, k) => by === 'site' ? App.siteName(k) : by === 'who' ? (k ? App.userName(k) : '—') : by === 'status' ? t(k === 'overdue' ? 'ts_overdue' : 'st_' + k) : App.typeName(k),
    order: (by, keys) => by === 'status' ? ['overdue', 'todo', 'doing', 'returned', 'submitted', 'approved'].filter(k => keys.includes(k)) : keys.slice().sort((a, b) => WC.label(by, a).localeCompare(WC.label(by, b), undefined, {numeric: true})),
    isDone,
  };
  // ---------------- timeline: one row per block / garden / work type / person, one bar per task ----------------
  const pad2 = n => String(n).padStart(2, '0');
  function tlRange(at, span) {
    const y = +at.slice(0, 4), m = +at.slice(5, 7);
    if (span === 'year') return [y + '-01-01', y + '-12-31'];
    const m0 = span === 'quarter' ? Math.floor((m - 1) / 3) * 3 + 1 : m, n = span === 'quarter' ? 3 : 1;
    const end = new Date(y, m0 - 1 + n, 0);
    return [`${y}-${pad2(m0)}-01`, `${end.getFullYear()}-${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}`];
  }
  // the rows and their bars; the Excel export uses the same (WorkTimeline.model)
  function tlModel(list, {rows: by, a, b, sites, who = ''}) {
    const R = new Map(), add = (key, label, sort, x, top, name) => { const r = R.get(key) || {key, label, sort, top, name: name || label, items: []}; if (x) r.items.push(x); R.set(key, r); };
    const sOrder = id => { const i = App.sites.findIndex(x => x.id === id); return i < 0 ? 999 : i; };
    // blocks / gardens with no work are shown too, so a gap stands out
    if (by === 'block') for (const sId of sites) for (const bl of App.blocksOf(sId)) add(bl.id, App.siteName(sId) + ' · ' + bl.name, [sOrder(sId), 1, bl.name], null, App.siteName(sId), bl.name);
    if (by === 'site') for (const sId of sites) add(sId, App.siteName(sId), [sOrder(sId)], null);
    for (const x of list) {
      if (by === 'block') { if (x.block) { const bl = App.blocks.find(z => z.id === x.block); add(x.block, App.siteName(bl ? bl.site : x.site) + ' · ' + (bl ? bl.name : x.block), [sOrder(bl ? bl.site : x.site), 1, bl ? bl.name : ''], x, App.siteName(bl ? bl.site : x.site), bl ? bl.name : x.block); }
        else for (const sId of L.taskSites(x).filter(z => sites.includes(z))) add('site:' + sId, App.siteName(sId) + ' · ' + t('wholeSite'), [sOrder(sId), 0, ''], x, App.siteName(sId), t('wholeSite')); }
      else if (by === 'site') L.taskSites(x).filter(z => sites.includes(z)).forEach(sId => add(sId, App.siteName(sId), [sOrder(sId)], x));
      else if (by === 'type') add(x.type, App.typeName(x.type), [App.typeName(x.type)], x);
      else (x.assignees && x.assignees.length ? x.assignees : ['']).filter(u => !who || u === who).forEach(u => add(u || '-', u ? App.userName(u) : '—', [u ? App.userName(u) : '~'], x));
    }
    const cmp = (p1, p2) => { for (let i = 0; i < Math.max(p1.length, p2.length); i++) { const u = p1[i] ?? '', v = p2[i] ?? ''; const c = typeof u === 'number' && typeof v === 'number' ? u - v : String(u).localeCompare(String(v), undefined, {numeric: true}); if (c) return c; } return 0; };
    return [...R.values()].sort((r1, r2) => cmp(r1.sort, r2.sort)).map(r => {
      const lanes = [], bars = r.items.slice().sort((m, n) => m.date.localeCompare(n.date) || L.dueOf(n).localeCompare(L.dueOf(m))).map(x => {
        const s0 = x.date < a ? a : x.date, e0 = L.dueOf(x) > b ? b : L.dueOf(x);
        let ln = lanes.findIndex(z => z < s0); if (ln < 0) { ln = lanes.length; lanes.push(''); } lanes[ln] = e0;
        return {x, s: s0, e: e0, lane: ln, cutL: x.date < a, cutR: L.dueOf(x) > b};
      });
      return {...r, bars, lanes: Math.max(1, lanes.length)};
    });
  }
  window.WorkTimeline = {model: tlModel, range: tlRange};
  App.page('tasks', {title: 'nav_tasks', icon: 'tasks', perm: 'assign', render(el, p) {
    const st = {view: p.view || DP.ls.get('dp.tview') || 'list', range: p.range || DP.ls.get('dp.tr') || 'week', tab: (p.tab === 'todo' ? 'doing' : p.tab) || 'all', site: p.site ?? (DP.ls.get('dp.tsite') || ''), type: p.type || '', who: p.who || '', q: '',
      mon: p.mon || DP.today().slice(0, 7), day: p.day || '', sort: DP.ls.get('dp.tsort') || '', colBy: WC.BY.includes(DP.ls.get('dp.tcolby')) ? DP.ls.get('dp.tcolby') : 'type', hide: new Set()};   // sort: '' = as before (近3个月 newest first, others earliest first), 'new' / 'old' = the person's pick, kept on this phone
    if (!RANGES[st.range]) st.range = 'week';
    if (!['cal', 'tl'].includes(st.view)) st.view = 'list';
    Object.assign(st, {tlSpan: ['month', 'quarter', 'year'].includes(p.tlSpan || DP.ls.get('dp.tlspan')) ? p.tlSpan || DP.ls.get('dp.tlspan') : 'month', tlAt: p.tlAt || DP.today(),
      tlRows: ['block', 'site', 'type', 'who'].includes(DP.ls.get('dp.tlrows')) ? DP.ls.get('dp.tlrows') : 'block'});
    App.keepState(() => ({view: st.view, tlSpan: st.tlSpan, tlAt: st.tlAt, range: st.range, tab: st.tab, site: st.site, type: st.type, who: st.who, mon: st.mon, day: st.day}));
    let tasks = [], ctasks = [], ttasks = [];
    const siteHtml = () => App.siteSel(st.site, {all: true}).replace('data-site', 'data-tsite').replace('<select', `<select aria-label="${esc(t('site'))}"`);
    const typeHtml = () => `<select data-type aria-label="${esc(t('x_types'))}"><option value="">${esc(t('allTypes'))}</option>${App.types.map(ty => `<option value="${ty.id}"${ty.id === st.type ? ' selected' : ''}>${esc(L.typeName(ty))}</option>`).join('')}</select>`;
    const whoHtml = () => `<select data-who aria-label="${esc(t('assignees'))}"><option value="">${esc(t('everyone'))}</option>${App.users.filter(u => u.active !== false).map(u => `<option value="${u.id}"${u.id === st.who ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select>`;
    // phone: title and 新工作 on one line; the three filters sit behind one 筛选 button, chosen ones show as chips
    el.innerHTML = `<div class="tp-top">${DPUI.mtitle(t('nav_tasks'))}<div class="row tp-acts">${PC.xbtn().replace('class="btn line"', `class="btn line sm ico tp-x" title="${esc(t('x_export'))}" aria-label="${esc(t('x_export'))}"`)}<button class="btn primary sm tp-new" data-new>${icon('plus')}${esc(t('newTask'))}</button></div></div>
      <div class="pagehead tp-head"><p>${esc(t('tasksLead'))}</p><div class="row">${PC.xbtn()}<button class="btn primary" data-new>${icon('plus')}${esc(t('newTask'))}</button></div></div>
      <div class="toolbar tasksbar">
        <div class="vrow"><div class="seg" data-view role="group" aria-label="${esc(t('tasksView'))}"><button data-v="list" aria-label="${esc(t('viewList'))}" title="${esc(t('viewList'))}">${icon('list')}<span class="tp-lb">${esc(t('viewList'))}</span></button><button data-v="cal" aria-label="${esc(t('viewCal'))}" title="${esc(t('viewCal'))}">${icon('cal')}<span class="tp-lb">${esc(t('viewCal'))}</span></button><button data-v="tl" aria-label="${esc(t('viewTl'))}" title="${esc(t('viewTl'))}">${icon('gantt')}<span class="tp-lb">${esc(t('viewTl'))}</span></button></div>
        <button class="pickbtn" data-timebtn aria-label="${esc(t('timeRange'))}"></button>
        <button class="pickbtn tp-filt" data-filt aria-haspopup="dialog">${icon('filter')}<span>${esc(t('tFilter'))}</span><b data-fn hidden></b></button></div>
        <div class="frow3">${siteHtml()}${typeHtml()}${whoHtml()}</div>
      </div>
      <div class="chips tp-fchips" data-fchips hidden></div>
      <div data-lv><div class="chips" data-tabs></div><div data-up></div><div data-list></div></div>
      <div data-cv hidden><div class="card tcal" data-tcal></div><div data-cday></div></div>
      <div data-tv hidden><div class="card ttl" data-ttl></div></div>`;
    const q = s => $(s, el);
    q('[data-type]').value = st.type; q('[data-who]').value = st.who;
    $$('[data-new]', el).forEach(b => b.onclick = () => App.go('newtask', {site: st.site}));
    // the chosen filters as chips (phone), each with × to drop it; the 筛选 button shows how many are on
    const fchips = () => {
      const on = [st.site && ['site', App.siteLabel(st.site)], st.type && ['type', L.typeName(App.typeOf(st.type) || {id: st.type})], st.who && ['who', (App.users.find(u => u.id === st.who) || {}).name || st.who]].filter(Boolean);
      const box = q('[data-fchips]'); box.hidden = !on.length;
      box.innerHTML = on.map(([k, lb]) => `<button type="button" class="chip on sm" data-fx="${k}">${esc(lb)}${icon('x')}</button>`).join('');
      const n = q('[data-fn]'); n.hidden = !on.length; n.textContent = on.length; q('[data-filt]').classList.toggle('has', !!on.length);
    };
    const setF = (k, v) => { st[k] = v; if (k === 'site') DP.ls.set('dp.tsite', v); const sel = q(k === 'site' ? '[data-tsite]' : k === 'type' ? '[data-type]' : '[data-who]'); if (sel) sel.value = v; fchips(); draw(); };
    q('[data-fchips]').onclick = e => { const b = e.target.closest('[data-fx]'); if (b) setF(b.dataset.fx, ''); };
    q('[data-filt]').onclick = () => {
      const f = sheet({title: t('tFilter'), body: `<div class="stack">${App.mySites().length ? `<label class="field"><span>${esc(t('site'))}</span>${siteHtml()}</label>` : ''}<label class="field"><span>${esc(t('x_types'))}</span>${typeHtml()}</label><label class="field"><span>${esc(t('assignees'))}</span>${whoHtml()}</label></div>`,
        foot: `<button class="btn ghost" data-fclr>${esc(t('clear'))}</button><button class="btn primary" data-x>${esc(t('done'))}</button>`});
      const ss = f.q('[data-tsite]'); if (ss) ss.onchange = e => setF('site', e.target.value);
      f.q('[data-type]').onchange = e => setF('type', e.target.value);
      f.q('[data-who]').onchange = e => setF('who', e.target.value);
      f.q('[data-fclr]').onclick = () => { setF('site', ''); setF('type', ''); setF('who', ''); f.close(); };
    };
    $$('[data-xp]', el).forEach(b => b.onclick = e => DPUI.menu(e.currentTarget, [{id: 'plan', label: t('x_plan')}, {id: 'work', label: t('x_work')}], k => {
      if (k === 'work') PX.work({site: st.site});
      if (k === 'plan') PX.plan({site: st.site, type: st.type, who: st.who, hide: st.view === 'list' ? [] : [...st.hide], colBy: st.colBy, rows: st.tlRows, span: st.view === 'tl' ? st.tlSpan : 'month', at: st.view === 'tl' ? st.tlAt : st.view === 'cal' ? st.mon + '-01' : DP.today()});
    }));
    q('[data-view]').onclick = e => { const b = e.target.closest('[data-v]'); if (b && b.dataset.v !== st.view) { st.view = b.dataset.v; DP.ls.set('dp.tview', st.view); load(); } };
    // the time choice is one button (e.g. 本周) that opens the list of choices
    const setRange = k => { st.range = k; DP.ls.set('dp.tr', st.range); load(); };
    // 自选日期: a small sheet with the first and last day
    const pickDays = () => {
      const [a0, b0] = RANGES.custom();
      const s = sheet({title: t('r_custom'), body: `<div class="grid2"><label class="field"><span>${esc(t('rangeFrom'))}</span><input type="date" name="a" value="${esc(a0)}"></label><label class="field"><span>${esc(t('rangeTo'))}</span><input type="date" name="b" value="${esc(b0)}"></label></div>`,
        foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('rangeShow'))}</button>`});
      s.q('[data-ok]').onclick = () => { let a = s.q('[name=a]').value, b = s.q('[name=b]').value; if (!a || !b) return toast(t('rangeNeedBoth'), true); if (b < a) [a, b] = [b, a];
        DP.ls.set('dp.trc', JSON.stringify([a, b])); s.close(); setRange('custom'); };
    };
    q('[data-timebtn]').onclick = e => DPUI.menu(e.currentTarget, Object.keys(RANGES).map(k => ({id: k, label: t('r_' + k), on: k === st.range})), k => { if (!k || !RANGES[k]) return; if (k === 'custom') return pickDays(); setRange(k); });
    q('[data-tsite]').onchange = e => setF('site', e.target.value);
    q('[data-type]').onchange = e => setF('type', e.target.value);
    q('[data-who]').onchange = e => setF('who', e.target.value);
    fchips();
    q('[data-tabs]').onclick = e => {
      const b = e.target.closest('[data-tab]'); if (b) { st.tab = b.dataset.tab; draw(); return; }
      const m = e.target.closest('[data-moretabs]'); if (m) DPUI.menu(m, TABS.filter(k => !TOP_TABS.includes(k)).map(k => ({id: k, label: tabName(k) + ' · ' + count(k), on: k === st.tab})), k => { if (k && TABS.includes(k)) { st.tab = k; draw(); } });
    };
    q('[data-list]').onclick = e => { if (e.target.closest('[data-tsort]')) { const nw = st.sort ? st.sort === 'new' : LONG.includes(st.range); st.sort = nw ? 'old' : 'new'; DP.ls.set('dp.tsort', st.sort); draw(); return; } const b = e.target.closest('[data-task]'); if (b) App.go('task', {id: b.dataset.task}); };
    // tasks that start after this range: a line "N more coming up" that opens Upcoming, so they are never thought lost
    let un = null, unUp = null, later = [], rangeEnd = '';
    q('[data-up]').onclick = e => { if (e.target.closest('[data-goup]')) { st.range = 'upcoming'; DP.ls.set('dp.tr', st.range); load(); } };
    const fit = x => (!st.site || L.onSite(x, st.site)) && (!st.type || x.type === st.type) && (!st.who || (x.assignees || []).includes(st.who));
    const tabName = k => t(k === 'all' ? 'all' : k === 'flagged' ? 'flagged' : k === 'overdue' ? 'ts_overdue' : 'st_' + k);
    const isTab = (x, k) => k === 'all' || (k === 'flagged' ? L.taskFlags(x).length > 0 : k === 'overdue' ? L.timeState(x) === 'overdue' : L.stShow(x.status) === k);
    const count = k => tasks.filter(fit).filter(x => isTab(x, k)).length;
    // the calendar shows whole weeks, Monday first
    const grid = () => { const a0 = st.mon + '-01', n = new Date(+st.mon.slice(0, 4), +st.mon.slice(5, 7), 0).getDate(), z = st.mon + '-' + String(n).padStart(2, '0');
      return [DP.addDays(a0, -((new Date(a0 + 'T12:00:00').getDay() + 6) % 7)), DP.addDays(z, 6 - (new Date(z + 'T12:00:00').getDay() + 6) % 7)]; };
    function load() {
      $$('[data-v]', el).forEach(b => b.classList.toggle('on', b.dataset.v === st.view));
      const tb = q('[data-timebtn]'); tb.hidden = st.view !== 'list'; tb.dataset.r = st.range; tb.classList.add('on');
      const cr = st.range === 'custom' ? RANGES.custom() : null;
      const yr = String(new Date().getFullYear()), shortD = d => d.slice(0, 4) === yr ? DP.intl('DateTimeFormat', {day: 'numeric', month: 'short'}).format(new Date(d + 'T12:00:00')) : fmt.date(d);   // this year's dates without the year
      tb.innerHTML = `${icon('cal')}<span>${esc(cr ? shortD(cr[0]) + ' – ' + shortD(cr[1]) : t('r_' + st.range))}</span>${icon('chevD')}`;
      q('[data-lv]').hidden = st.view !== 'list'; q('[data-cv]').hidden = st.view !== 'cal'; q('[data-tv]').hidden = st.view !== 'tl';
      if (un) { un(); un = null; } if (unUp) { unUp(); unUp = null; } later = [];
      if (st.view === 'tl') {
        const [a, b] = tlRange(st.tlAt, st.tlSpan);
        q('[data-ttl]').innerHTML = '<div class="center"><div class="spin"></div></div>';
        un = TaskOps.watch(DP.addDays(a, -L.MAX_DAYS), b, l => { ttasks = l.filter(x => x.status !== 'cancelled' && x.date <= b && L.dueOf(x) >= a); draw(); }, {noRows: true});
        return;
      }
      if (st.view === 'cal') {
        const [a, b] = grid();
        q('[data-tcal]').innerHTML = '<div class="center"><div class="spin"></div></div>'; q('[data-cday]').innerHTML = '';
        un = TaskOps.watch(DP.addDays(a, -L.MAX_DAYS), b, l => { ctasks = l.filter(x => x.status !== 'cancelled' && x.date <= b && L.dueOf(x) >= a); draw(); }, {noRows: true});
        return;
      }
      const [a, b] = RANGES[st.range]();
      q('[data-list]').innerHTML = '<div class="center"><div class="spin"></div></div>';
      // look back far enough to catch tasks that started earlier and still run (or are overdue) in this range
      un = TaskOps.watch(DP.addDays(a, -L.MAX_DAYS), b, l => { tasks = l.filter(x => x.status !== 'cancelled' && (st.range === 'upcoming' ? x.date >= a : L.inRange(x, a, b))); draw(); }, {noRows: true});   // 接下来: only work that has not started yet
      rangeEnd = b;
      const upEnd = RANGES.upcoming()[1];
      if (st.range !== 'upcoming' && b < upEnd) unUp = TaskOps.watch(DP.addDays(b, 1), upEnd, l => { later = l.filter(x => x.status !== 'cancelled' && x.date > rangeEnd); draw(); }, {noRows: true});
    }
    let dtm; function draw() { clearTimeout(dtm); dtm = setTimeout(() => { if (!el.isConnected || !q('[data-tabs]')) return; st.view === 'cal' ? drawCal() : st.view === 'tl' ? drawTl() : draw0(); }, 40); }   // many snapshots in a row draw once; not after the page was left
    function draw0() {
      const base = tasks.filter(fit);
      // status: the four used most, the rest under 更多 (a chosen one from 更多 shows on that button)
      const shown = TOP_TABS.filter(k => k !== 'overdue' || count(k) || st.tab === k), hid = !TOP_TABS.includes(st.tab);
      q('[data-tabs]').innerHTML = shown.map(k => `<button class="chip ${st.tab === k ? 'on' : ''} ${k === 'overdue' ? 'bad' : ''}" data-tab="${k}">${esc(tabName(k))}<small>${count(k)}</small></button>`).join('')
        + `<button class="chip ${hid ? 'on' : ''}" data-moretabs aria-haspopup="menu">${esc(hid ? tabName(st.tab) : t('moreTabs'))}${hid ? `<small>${count(st.tab)}</small>` : ''}${icon('chevD')}</button>`;
      const nUp = later.filter(fit).length;
      q('[data-up]').innerHTML = nUp && st.range !== 'upcoming' ? `<button class="upline" data-goup>${icon('cal')}<span>${esc(t('upcomingMore', {n: nUp}))}</span>${icon('chevR')}</button>` : '';
      const newest = st.sort ? st.sort === 'new' : LONG.includes(st.range);
      const list = base.filter(x => isTab(x, st.tab)).sort((a, b) => (newest ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || (b.createdAt || 0) - (a.createdAt || 0)); // Bryan 12-16: a small button flips newest / oldest first
      if (!list.length) { q('[data-list]').innerHTML = `<div class="card">${empty('tasks', t('noTasks'), t('noTasksHint'), `<button class="btn primary" data-new2>${icon('plus')}${esc(t('newTask'))}</button>`)}</div>`; const n = q('[data-new2]'); if (n) n.onclick = () => App.go('newtask'); return; }
      // 全部: work not finished yet sits on top (Bryan 12-22), the rest by day below; for people who check work, work waiting for a check too
      const pinOf = x => x.status === 'returned' ? 0 : L.timeState(x) === 'overdue' ? 1 : ['todo', 'doing'].includes(x.status) ? 2 : x.status === 'submitted' && App.can('review') ? 3 : -1;
      const pinned = st.tab === 'all' ? list.filter(x => pinOf(x) >= 0).sort((a, b) => pinOf(a) - pinOf(b) || L.dueOf(a).localeCompare(L.dueOf(b)) || a.date.localeCompare(b.date)) : [];
      const rest = pinned.length ? list.filter(x => pinOf(x) < 0) : list;
      const days = [...new Set(rest.map(x => x.date))];
      // the sort button sits at the right of the first day's title row (Bryan 12-16: 「新到旧 放在今天那一行的右边」)
      const sortBtn = `<button class="btn sm ghost tsort" data-tsort title="${esc(t('sortFlip'))}" aria-label="${esc(t('sortFlip'))}">${icon(newest ? 'sortD' : 'sortU')}<span>${esc(t(newest ? 'sortNewFirst' : 'sortOldFirst'))}</span></button>`;
      q('[data-list]').innerHTML = (pinned.length ? `<div class="sec-h"><h2>${esc(t('pinnedOpen'))}</h2><span class="pill sm">${pinned.length}</span></div>
        <div class="card pad0 list">${pinned.map(PC.taskRow).join('')}</div>` : '') + days.map((d, k) => `<div class="sec-h${k ? '' : ' has-sort'}"><h2>${esc(PC.dayLabel(d))}${PC.dayLabel(d) !== fmt.day(d) ? ` <small class="muted">${esc(fmt.day(d))}</small>` : ''}</h2>${k ? '' : sortBtn}<span class="pill sm">${rest.filter(x => x.date === d).length}</span></div>
        <div class="card pad0 list">${rest.filter(x => x.date === d).map(PC.taskRow).join('')}</div>`).join('');
    }
    // 日历: one bar per task from its start to its due day, coloured by work type; overdue red, done grey.
    // Tapping a day shows that day's work below, with 新工作 starting that day (no range picking here).
    const LANES = 3;
    function drawCal() {
      const [a, b] = grid(), td = DP.today(), by = st.colBy, kOf = x => WC.key(x, by, st.who), all0 = ctasks.filter(fit), base = all0.filter(x => !st.hide.has(kOf(x)));
      if (!st.day || st.day < a || st.day > b) st.day = td.slice(0, 7) === st.mon ? td : '';
      const cmap = WC.colors(by, [...new Set(all0.map(kOf))]), col = x => cmap.get(kOf(x)) || '#8d877b';
      const cls = x => (isDone(x) ? ' dn' : '') + (by !== 'status' && L.timeState(x) === 'overdue' ? ' od' : '');
      const wd = [...Array(7)].map((_, i) => new Intl.DateTimeFormat(DP.locale(), {weekday: 'narrow'}).format(new Date(Date.UTC(2024, 0, 1 + i, 12))));
      const dn = (x, y) => Math.round((Date.parse(y + 'T12:00:00') - Date.parse(x + 'T12:00:00')) / 864e5);
      let weeks = '';
      for (let w = a; w <= b; w = DP.addDays(w, 7)) {
        const we = DP.addDays(w, 6), lanes = [], hidden = [0, 0, 0, 0, 0, 0, 0];
        const segs = base.filter(x => x.date <= we && L.dueOf(x) >= w).map(x => ({x, s: x.date < w ? w : x.date, e: L.dueOf(x) > we ? we : L.dueOf(x)}))
          .sort((m, n) => m.s.localeCompare(n.s) || n.e.localeCompare(m.e) || (m.x.createdAt || 0) - (n.x.createdAt || 0));
        let bars = '';
        for (const g of segs) {
          let ln = lanes.findIndex(z => z < g.s); if (ln < 0) { ln = lanes.length; lanes.push(''); } lanes[ln] = g.e;
          const c1 = dn(w, g.s), c2 = dn(w, g.e);
          if (ln >= LANES) { for (let i = c1; i <= c2; i++) hidden[i]++; continue; }
          bars += `<span class="tb${g.x.date < w ? ' cl' : ''}${L.dueOf(g.x) > we ? ' cr' : ''}${cls(g.x)}" style="grid-column:${c1 + 1}/${c2 + 2};grid-row:${ln + 2};--tc:${col(g.x)}">${isDone(g.x) ? '✓ ' : ''}${esc(App.typeName(g.x.type))}</span>`;
        }
        const nL = Math.max(2, Math.min(LANES, lanes.length)), more = hidden.some(Boolean);
        const days = [...Array(7)].map((_, i) => DP.addDays(w, i));
        weeks += `<div class="tw" style="grid-template-rows:24px repeat(${nL},17px)${more ? ' 15px' : ''}">
          ${days.map((d, i) => `<button type="button" class="tw-d${d.slice(0, 7) !== st.mon ? ' out' : ''}${d === td ? ' td' : ''}${d === st.day ? ' sel' : ''}" data-day="${d}" style="grid-column:${i + 1}" aria-label="${esc(fmt.day(d))}"><span>${+d.slice(8)}</span></button>`).join('')}
          ${bars}${more ? hidden.map((n, i) => n ? `<span class="tm" style="grid-column:${i + 1};grid-row:${nL + 2}">+${n}</span>` : '').join('') : ''}</div>`;
      }
      // the legend: every colour in this month; tap one to hide / show it (a quick filter of its own)
      const inMon = all0.filter(x => x.date <= b && L.dueOf(x) >= a), keys = WC.order(by, [...new Set(inMon.map(kOf))]);
      const anyDone = inMon.some(isDone), anyOd = by !== 'status' && inMon.some(x => L.timeState(x) === 'overdue');
      q('[data-tcal]').innerHTML = `<div class="tc-h"><button type="button" class="iconbtn sm" data-tm="-1" aria-label="${esc(t('prevMonth'))}">${icon('chevL')}</button><b>${esc(fmt.month(st.mon))}</b><button type="button" class="iconbtn sm" data-tm="1" aria-label="${esc(t('nextMonth'))}">${icon('chevR')}</button>
          <button type="button" class="btn line sm" data-ttoday>${esc(t('today'))}</button></div>
        <div class="tw-w">${wd.map(x => `<i>${esc(x)}</i>`).join('')}</div>${weeks}
        ${legendHtml(by, keys, cmap, anyDone, anyOd)}`;
      const box = q('[data-cday]'), d = st.day;
      if (!d) { box.innerHTML = `<p class="muted center-t">${esc(t('calTapDay'))}</p>`; return; }
      const dl = base.filter(x => x.date <= d && L.dueOf(x) >= d).sort((m, n) => m.date.localeCompare(n.date) || (n.createdAt || 0) - (m.createdAt || 0));
      box.innerHTML = `<div class="sec-h"><h2>${esc(PC.dayLabel(d))}${PC.dayLabel(d) !== fmt.day(d) ? ` <small class="muted">${esc(fmt.day(d))}</small>` : ''}</h2><button class="btn primary sm" data-calnew>${icon('plus')}${esc(t('newTask'))}</button></div>
        ${dl.length ? `<div class="card pad0 list">${dl.map(PC.taskRow).join('')}</div>` : `<div class="card"><p class="muted">${esc(t('noTasksDay'))}</p></div>`}`;
    }
    // ---------------- timeline: one row per block / garden / work type / person, one bar per task, a month, a quarter or a year ----------------
    const tlLabel = () => { const [a] = tlRange(st.tlAt, st.tlSpan), y = a.slice(0, 4); return st.tlSpan === 'year' ? y : st.tlSpan === 'quarter' ? `${y} Q${Math.floor((+a.slice(5, 7) - 1) / 3) + 1}` : fmt.month(a.slice(0, 7)); };
    const dIdx = (a, d) => Math.round((Date.parse(d + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5);
    const legendHtml = (by, keys, cmap, anyDone, anyOd) => `<div class="tc-cbrow"><span>${esc(t('colBy'))}</span><div class="seg full sm" data-colby role="group" aria-label="${esc(t('colBy'))}">${WC.BY.map(k => `<button type="button" data-cb="${k}" class="${k === by ? 'on' : ''}" aria-pressed="${k === by}">${esc(t('colBy_' + k))}</button>`).join('')}</div></div>
        <div class="tc-lg">${keys.map(k => `<button type="button" class="${st.hide.has(k) ? 'off' : ''}" data-lk="${esc(k)}" aria-pressed="${!st.hide.has(k)}"><i style="background:${cmap.get(k)}"></i>${esc(WC.label(by, k))}</button>`).join('')}
          ${st.hide.size ? `<button type="button" class="lg-all" data-lkall>${esc(t('lgShowAll'))}</button>` : ''}</div>
        ${keys.length ? `<div class="tc-lg2">${anyDone ? `<span><i class="s dn"></i>${esc(t('lgDone'))}</span>` : ''}${anyOd ? `<span><i class="s od"></i>${esc(t('lgOverdue'))}</span>` : ''}<span class="muted">${esc(t('lgTapHide'))}</span></div>` : ''}`;
    const legendClick = (e, redraw) => {
      const lk = e.target.closest('[data-lk]'); if (lk) { const k = lk.dataset.lk; st.hide.has(k) ? st.hide.delete(k) : st.hide.add(k); redraw(); return true; }
      if (e.target.closest('[data-lkall]')) { st.hide.clear(); redraw(); return true; }
      const cb = e.target.closest('[data-cb]'); if (cb) { const k = cb.dataset.cb; if (WC.BY.includes(k) && k !== st.colBy) { st.colBy = k; st.hide.clear(); DP.ls.set('dp.tcolby', k); redraw(); } return true; }
      return false;
    };
    let tlScrolled = '';
    function drawTl() {
      const box = q('[data-ttl]'); if (!box) return;
      const [a, b] = tlRange(st.tlAt, st.tlSpan), n = dIdx(a, b) + 1, td = DP.today(), by = st.colBy, kOf = x => WC.key(x, by, st.who);
      const all0 = ttasks.filter(fit), list = all0.filter(x => !st.hide.has(kOf(x)));
      const sites = st.site ? [st.site] : App.mySites();
      const rows = tlModel(list, {rows: st.tlRows, a, b, sites, who: st.who});
      const cmap = WC.colors(by, [...new Set(all0.map(kOf))]), keys = WC.order(by, [...new Set(all0.map(kOf))]);
      const LH = 22, LW = innerWidth < 600 ? 112 : 190, cs = getComputedStyle(box), room = (box.clientWidth || 0) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - LW - 10, W = Math.max(st.tlSpan === 'year' ? (innerWidth >= 900 ? 2 : 3) : st.tlSpan === 'quarter' ? 10 : (innerWidth >= 900 ? 26 : 30), Math.floor(room / n * 10) / 10), full = n * W;
      const days = [...Array(n)].map((_, i) => DP.addDays(a, i));
      // header: months on top; days (a month), Mondays (a quarter) or nothing (a year) below
      const mons = []; days.forEach((d, i) => { const m = d.slice(0, 7); if (!mons.length || mons[mons.length - 1].m !== m) mons.push({m, i, n: 0}); mons[mons.length - 1].n++; });
      const monName = m => st.tlSpan === 'month' ? fmt.month(m) : DP.intl('DateTimeFormat', {month: st.tlSpan === 'year' && innerWidth < 600 ? 'narrow' : 'short'}).format(new Date(m + '-15T12:00:00'));
      const wd = d => new Date(d + 'T12:00:00').getDay();
      const sub = st.tlSpan === 'month' ? days.map((d, i) => `<span class="tl-dd${wd(d) % 6 === 0 ? ' we' : ''}${d === td ? ' td' : ''}" style="left:${i * W}px;width:${W}px">${+d.slice(8)}</span>`).join('')
        : st.tlSpan === 'quarter' ? days.map((d, i) => wd(d) === 1 ? `<span class="tl-dd wk${d <= td && td < DP.addDays(d, 7) ? ' td' : ''}" style="left:${i * W}px">${+d.slice(8)}</span>` : '').join('') : '';
      const ti = dIdx(a, td), todayLine = ti >= 0 && ti < n ? `<i class="tl-now" style="left:${LW + ti * W + W / 2}px"></i>` : '';
      // weekends lightly shaded (a month or a quarter): one stripe per Saturday-Sunday
      const shade = st.tlSpan === 'year' ? '' : days.map((d, i) => wd(d) === 6 ? `<i class="tl-we" style="left:${i * W}px;width:${W * 2}px"></i>` : '').join('');
      const barTxt = x => st.tlRows === 'type' ? (x.block ? App.blockName(x.block) : App.siteName(x.site)) : App.typeName(x.type);
      const tip = x => [App.typeName(x.type), x.block ? App.siteName(x.site) + ' · ' + App.blockName(x.block) : L.taskSites(x).map(App.siteName).join('、'), fmt.date(x.date) + (L.dueOf(x) !== x.date ? ' – ' + fmt.date(L.dueOf(x)) : ''), (x.assignees || []).map(App.userName).join('、'), t(L.timeState(x) === 'overdue' ? 'ts_overdue' : 'st_' + L.stShow(x.status))].filter(Boolean).join('\n');
      const rowHtml = r => `<div class="tl-row" style="height:${Math.max(r.lanes * LH + 6, r.top ? 34 : 0)}px"><div class="tl-lab${r.top ? ' two' : ''}" style="width:${LW}px" title="${esc(r.label)}">${r.top ? `<span class="tl-l2"><i>${esc(r.top)}</i><b>${esc(r.name)}</b></span>` : `<b>${esc(r.label)}</b>`}${r.bars.length ? `<small>${r.bars.length}</small>` : ''}</div>
        <div class="tl-track" style="width:${full}px">${shade}${r.bars.map(g => { const w = (dIdx(g.s, g.e) + 1) * W; return `<button type="button" class="tl-bar${isDone(g.x) ? ' dn' : ''}${by !== 'status' && L.timeState(g.x) === 'overdue' ? ' od' : ''}${g.cutL ? ' cl' : ''}${g.cutR ? ' cr' : ''}" data-task="${esc(g.x.id)}" title="${esc(tip(g.x))}" style="left:${dIdx(a, g.s) * W + 1}px;width:${Math.max(3, w - 2)}px;top:${g.lane * LH + 3}px;--tc:${cmap.get(kOf(g.x)) || '#8d877b'}">${w >= 34 ? `${isDone(g.x) ? '✓ ' : ''}${esc(barTxt(g.x))}` : ''}</button>`; }).join('')}</div></div>`;
      const spans = ['month', 'quarter', 'year'], rowsBy = ['block', 'site', 'type', 'who'];
      box.innerHTML = `<div class="tc-h tl-h"><button type="button" class="iconbtn sm" data-tlm="-1" aria-label="${esc(t('prevMonth'))}">${icon('chevL')}</button><b>${esc(tlLabel())}</b><button type="button" class="iconbtn sm" data-tlm="1" aria-label="${esc(t('nextMonth'))}">${icon('chevR')}</button>
          <button type="button" class="btn line sm" data-tltoday>${esc(t('today'))}</button></div>
        <div class="tl-ctl"><div class="seg sm" data-tlspan>${spans.map(k => `<button type="button" data-k="${k}" class="${k === st.tlSpan ? 'on' : ''}">${esc(t('tlSpan_' + k))}</button>`).join('')}</div>
          <label class="tl-rows"><span>${esc(t('tlRows'))}</span><select data-tlrows>${rowsBy.map(k => `<option value="${k}"${k === st.tlRows ? ' selected' : ''}>${esc(t(k === 'block' ? 'tlRow_block' : 'colBy_' + k))}</option>`).join('')}</select></label></div>
        ${rows.length ? `<div class="tl-scroll" data-tlscroll><div class="tl-inner" style="width:${LW + full}px">
          <div class="tl-head"><div class="tl-corner" style="width:${LW}px"></div><div class="tl-hd" style="width:${full}px">${mons.map(o => `<span class="tl-mo" style="left:${o.i * W}px;width:${o.n * W}px">${o.n * W >= 24 ? esc(monName(o.m)) : ''}</span>`).join('')}${sub ? `<div class="tl-sub">${sub}</div>` : ''}</div></div>
          ${rows.map(rowHtml).join('')}${todayLine}</div></div>` : `<p class="muted center-t">${esc(t('tlNone'))}</p>`}
        ${legendHtml(by, keys, cmap, all0.some(isDone), by !== 'status' && all0.some(x => L.timeState(x) === 'overdue'))}`;
      // open at today (or the start), once per period
      const sc = box.querySelector('[data-tlscroll]'), key = a + st.tlSpan;
      if (sc && tlScrolled !== key) { tlScrolled = key; sc.scrollLeft = ti >= 0 && ti < n ? Math.max(0, ti * W - (sc.clientWidth - LW) / 3) : 0; }
      else if (sc && tlKeepX != null) sc.scrollLeft = tlKeepX;
      if (sc) sc.onscroll = () => { tlKeepX = sc.scrollLeft; };
    }
    let tlKeepX = null;
    const tlMove = k => { const [a] = tlRange(st.tlAt, st.tlSpan), y = +a.slice(0, 4), m = +a.slice(5, 7), step = st.tlSpan === 'year' ? 12 : st.tlSpan === 'quarter' ? 3 : 1, d = new Date(y, m - 1 + k * step, 1);
      st.tlAt = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`; tlKeepX = null; load(); };
    q('[data-ttl]').onclick = e => {
      if (legendClick(e, drawTl)) return;
      const m = e.target.closest('[data-tlm]'); if (m) return tlMove(+m.dataset.tlm);
      if (e.target.closest('[data-tltoday]')) { st.tlAt = DP.today(); tlScrolled = ''; return load(); }
      const sp = e.target.closest('[data-tlspan] [data-k]'); if (sp) { st.tlSpan = sp.dataset.k; DP.ls.set('dp.tlspan', st.tlSpan); tlScrolled = ''; return load(); }
      const bar = e.target.closest('[data-task]'); if (bar) App.go('task', {id: bar.dataset.task});
    };
    q('[data-ttl]').onchange = e => { if (e.target.matches('[data-tlrows]')) { st.tlRows = e.target.value; DP.ls.set('dp.tlrows', st.tlRows); drawTl(); } };
    const moveMon = n => { const [y, m] = st.mon.split('-').map(Number), dt = new Date(y, m - 1 + n, 1); st.mon = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0'); st.day = ''; load(); };
    q('[data-tcal]').onclick = e => {
      const m = e.target.closest('[data-tm]'); if (m) return moveMon(+m.dataset.tm);
      if (legendClick(e, drawCal)) return;
      if (e.target.closest('[data-ttoday]')) { const td = DP.today(); st.day = td; if (st.mon !== td.slice(0, 7)) { st.mon = td.slice(0, 7); load(); } else drawCal(); return; }
      const d = e.target.closest('[data-day]'); if (!d) return;
      st.day = d.dataset.day;
      if (st.day.slice(0, 7) !== st.mon) { st.mon = st.day.slice(0, 7); load(); } else drawCal();
      const c = q('[data-cday]'); if (c && c.scrollIntoView && innerWidth < 900) setTimeout(() => { try { c.scrollIntoView({behavior: 'smooth', block: 'nearest'}); } catch (x) {} }, 60);
    };
    q('[data-cday]').onclick = e => {
      if (e.target.closest('[data-calnew]')) return App.go('newtask', {site: st.site, date: st.day});
      const b = e.target.closest('[data-task]'); if (b) App.go('task', {id: b.dataset.task});
    };
    load();
    App.onData(draw);
  }});

  // ---------------- one task ----------------
  // planned trees: "RA 21, RA 22" (the first 10, then "and N more")
  const treesShort = ids => ids.slice(0, 10).map(L.treeCode).join(', ') + (ids.length > 10 ? ' ' + t('andMore', {n: ids.length - 10}) : '');
  // how many of the planned trees were written down, on top of the check card: green when all, red with the missing ones
  const planNote = tk => { const g = App.typeOf(tk.type).kind === 'tree' && L.planGap(tk); if (!g) return '';
    return g.missing.length ? `<div class="note red plan-gap">${icon('alert')}<span><b>${esc(t('planDoneN', {d: g.done, n: g.n}))}</b> · ${esc(t('planMissing', {list: treesShort(g.missing)}))}</span></div>`
      : `<div class="note green plan-gap">${icon('check')}<span><b>${esc(t('planDoneN', {d: g.done, n: g.n}))}</b></span></div>`; };
  App.page('task', {title: 'taskDetail', icon: 'tasks', nav: 'tasks', perm: 'assign', render(el, p) {
    let tk, chatJump = !!p.chat;
    const chat = PC.chat(p.id, () => tk);
    const draw = () => {
      if (tk === undefined) { el.innerHTML = '<div class="loading"><div class="spin"></div></div>'; return; }
      if (!tk) { el.innerHTML = `<div class="card">${empty('tasks', t('taskGone'))}</div>`; return; }
      const ty = App.typeOf(tk.type), entries = L.entryList(tk), sessions = L.sessionList(tk), flags = L.taskFlags(tk);
      const early = ['todo', 'doing', 'returned'].includes(tk.status);   // not sent yet: the button finishes it
      const canReview = App.can('review') && (App.isMgmt() || tk.by === App.user.uid || L.onSites(tk, App.mySites()));
      const edits = Object.values(tk.edits || {}).sort((a, b) => b.at - a.at);
      const v = tk.values || {};
      const valueRows = (L.TASK_FIELDS[ty.kind] || []).filter(f => f !== 'photo' && f !== 'remark' && L.mode(ty, f) !== 'off' && (v[f] != null && v[f] !== '')).map(f => [t('f_' + f), esc(fmtVal(f, v[f]))])
        .concat(L.customOf(ty).filter(c => v[L.cfKey(c)] != null && v[L.cfKey(c)] !== '').map(c => [L.cfName(ty, c), esc(cfVal(ty, c, v[L.cfKey(c)]))]))
        .concat(L.mode(ty, 'remark') !== 'off' && v.remark ? [[t('f_remark'), esc(v.remark)]] : []);
      el.innerHTML = `
        <div class="pagehead"><button class="btn ghost sm" data-back>${icon('chevL')}${esc(t('back'))}</button><span class="grow"></span>
          <button class="btn line sm" data-copy>${icon('copy')}${esc(t('copyTask'))}</button>
          ${['todo', 'doing', 'returned'].includes(tk.status) ? `<button class="btn line sm" data-edit>${icon('edit')}${esc(t('editTask'))}</button>` : ''}</div>
        <div class="hero-card">
          <span class="h-ic">${icon(ty.icon || 'tasks')}</span>
          <div class="grow"><h2>${esc(L.typeName(ty))}</h2><p>${esc(PC.taskWhere(tk))} · ${esc(PC.daysText(tk))}</p></div>
          ${PC.statusPill(tk.status)}
        </div>
        ${tk.status === 'todo' && (tk.assignees || []).length ? `<p class="hint nostart">${icon('stTodo')}<span>${esc(t('noneStarted'))}</span></p>` : ''}
        ${PC.moveNotes(tk, 'task')}
        ${early && (tk.assignees || []).length ? `<button class="btn line block remindbtn" data-remind>${icon('bell')}${esc(t('remindBtn'))}</button>` : ''}
        ${flags.length ? `<div class="note red">${icon('flag')}<span>${flags.map(f => esc(t('flag_' + f))).join('<br>')}</span></div>` : ''}
        ${tk.status === 'returned' && tk.review ? `<div class="note red">${icon('undo')}<span>${esc(t('returnedBecause', {who: DP.uname(tk.review.byName) || '', r: '\u0000'})).replace('\u0000', () => PC.trHtml('rv:' + tk.id + ':' + (tk.returnedCount || 0), tk.review.reason || '', PC.reasonTr(tk.review), {inline: true}))}</span></div>` : ''}
        <div class="cols" style="margin-top:16px">
          <div class="stack">
            <div class="card"><div class="card-h"><h3>${esc(t('details'))}</h3></div>
              ${PC.kv([[t('site'), esc(L.taskSites(tk).map(App.siteLabel).join('、'))], [t('block'), esc(App.blockName(tk.block) || (tk.kind === 'block' ? t('wholeSite') : '—')) + (tk.kind === 'block' && !L.hasOutline(tk, App.blocksOfTask(tk)) ? `<small class="muted block">${esc(t('noOutlineNote'))}</small>` : '')], [t('date'), esc(L.multiDay(tk) ? fmt.date(tk.date) + ' → ' + fmt.date(L.dueOf(tk)) : fmt.date(tk.date)) + ' ' + PC.timePill(tk, true)],
                [t('assignees'), (tk.assignees || []).length ? `<span class="plines">${tk.assignees.map(PC.personLine).join('')}</span>` : '—'], [t('createdBy'), esc(DP.uname(tk.byName) || App.userName(tk.by))],
                (tk.planTrees || []).length ? [t('planTrees'), esc(tk.planTrees.map(L.treeCode).join(', '))] : null,
                tk.plan && tk.plan.amount ? [t('planAmount'), esc(tk.plan.amount)] : null, tk.plan && tk.plan.product ? [t('f_product'), esc(stockName(tk.plan.product))] : null,
                tk.note ? [t('instructions'), PC.noteHtml(tk)] : null, ...valueRows,
                tk.submittedAt ? [t('submittedAt'), esc(fmt.dt(tk.backfill && tk.createdAt ? tk.createdAt : tk.submittedAt)) + '<br>' + PC.gpsLink(tk.submitGps)] : null])}
            </div>
            ${TaskMats.card(tk, tk.status !== 'cancelled' && (App.can('assign') || canReview))}
            ${ty.kind === 'block' && !tk.backfill ? `<div class="card"><div class="card-h"><h3>${esc(t('startFinish'))}</h3>${sessions.some(s => s.startGps || s.endGps) ? `<button class="btn sm soft" data-smap>${icon('map')}${esc(t('onMap'))}</button>` : ''}</div>
              ${sessions.length ? `<div class="timeline">${sessions.map(s => sessionHtml(tk, s)).join('')}</div>` : `<p class="muted">${esc(t('notStarted'))}</p>`}</div>` : ''}
            ${ty.kind === 'tree' ? `<div class="card pad0"><div class="card-h"><h3>${esc(t('treeRows'))}</h3><span class="pill">${entries.length}</span>${sumLine(tk, entries)}</div>
              ${entries.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('tree'))}</th>${entryCols(ty).map(f => `<th class="${['count', 'girth'].includes(f) ? 'r' : ''}">${esc(t('f_' + f))}</th>`).join('')}<th>${esc(t('photos'))}</th><th>${esc(t('who'))}</th><th>${esc(t('time'))}</th>${canReview ? '<th></th>' : ''}</tr></thead>
                <tbody>${entries.map(e => `<tr class="${(e.checks || []).length ? 'warnrow' : ''}"><td><a href="#/tree?id=${esc(e.tree)}"><b>${esc(L.treeCode(e.tree))}</b></a>${(e.checks || []).map(c => ` <span class="pill red sm" title="${esc(t('chk_' + c.kind))}">${esc(t('chk_' + c.kind))}</span>`).join('')}</td>
                  ${entryCols(ty).map(f => `<td class="${['count', 'girth'].includes(f) ? 'r num' : ''}">${f === 'gps' ? (e.gps ? `<button class="linkbtn" data-epin="${e.id}">${icon('pin')}</button>` : '') : esc(e[f] ?? '')}</td>`).join('')}
                  <td>${PC.rowPhoto(tk, e.id)}</td><td>${esc(App.userName(e.by))}</td><td class="muted">${esc(fmt.dt(e.at))}</td>${canReview ? `<td><button class="btn ghost sm ico" data-eedit="${e.id}" title="${esc(t('fix'))}">${icon('edit')}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
                : `<div class="empty sm"><p>${esc(t('noRowsYet'))}</p></div>`}</div>` : ''}
          </div>
          <div class="stack">
            ${chat.html()}
            <div class="card"><div class="card-h"><h3>${esc(t('photos'))}</h3><span class="pill">${Object.keys(tk.photos || {}).length}</span></div>${Object.keys(tk.photos || {}).length ? PC.photos(tk) : `<p class="muted">${esc(t('noPhotos'))}</p>`}</div>
            ${canReview && tk.status !== 'cancelled' ? `<div class="card review"><div class="card-h"><h3>${esc(t('check'))}</h3></div>
              ${tk.status === 'approved' ? `<div class="note green">${icon('check')}<span>${esc(t('approvedBy', {who: DP.uname((tk.review || {}).byName) || '', at: fmt.dt((tk.review || {}).at)}))}</span></div>` : ''}
              ${planNote(tk)}
              ${tk.status === 'approved' ? '' : `<p class="sub">${esc(t(tk.status === 'submitted' ? 'checkLead' : ty.kind === 'tree' ? 'finishLeadTree' : 'checkLeadEarly'))}</p>`}
              <div class="row">${tk.status !== 'approved' ? `<button class="btn primary grow" data-ok>${icon('check')}${esc(t(early ? 'finishTask' : 'approve'))}</button>` : ''}
                <button class="btn danger grow" data-ret>${icon('undo')}${esc(t('returnTask'))}</button></div>
              ${ty.kind === 'block' || valueRows.length ? `<button class="btn line block" data-vedit style="margin-top:10px">${icon('edit')}${esc(t('fixValues'))}</button>` : ''}
            </div>` : ''}
            <div class="card"><div class="card-h"><h3>${esc(t('history'))}</h3></div><div class="timeline">${historyHtml(tk, edits)}</div></div>
          </div>
        </div>
        ${tk.status !== 'approved' ? `<div class="cancelrow"><button class="btn danger" data-cancel>${icon('trash')}${esc(t('cancelTask'))}</button></div>` : ''}`;
      PC.wirePhotos(el, tk, {col: 'tasks', id: tk.id});
      PC.wireRowPhotos(el, tk, {title: eid => { const e = entries.find(x => x.id === eid); return e ? L.treeCode(e.tree) : ''; }});
      chat.mount(el); if (chatJump) { chatJump = false; setTimeout(() => chat.focus(), 300); }
      const on = (s, f) => { const b = $(s, el); if (b) b.onclick = f; };
      on('[data-back]', () => App.back('tasks'));
      // a task still open (nobody sent it) is finished here by the manager after looking at the trees and photos
      on('[data-ok]', async () => {
        // planned trees missing: say which, and ask once; the answer is kept with the approval (Bryan 12-19)
        const g = ty.kind === 'tree' && L.planGap(tk), miss = g && g.missing.length ? g.missing : null;
        if (miss) { if (!await DPUI.ask(t('planMissAsk', {n: miss.length, list: treesShort(miss)}), {ok: t(early ? 'finishAnyway' : 'approveAnyway'), danger: true})) return; }
        else if (early && !await DPUI.ask(t('finishAsk', {n: entries.length}), {ok: t('finishTask')})) return;
        await TaskOps.approve(tk, miss ? {planMissing: miss} : {}); toast(t(early ? 'finishedToast' : 'approvedToast')); });
      on('[data-ret]', () => returnSheet(tk));
      on('[data-cancel]', async () => { if (await DPUI.ask(t('cancelTaskAsk'), {danger: true, ok: t('cancelTask')})) { await TaskOps.cancel(tk); App.back('tasks'); } });
      on('[data-edit]', () => editTaskSheet(tk));
      on('[data-copy]', () => { COPY = tk; App.go('newtask', {copy: tk.id}); });
      on('[data-remind]', () => remindSheet(tk));
      on('[data-vedit]', () => valuesSheet(tk));
      on('[data-matedit]', () => TaskMats.editSheet(tk));
      PC.wireSessPins(el, tk);
      on('[data-smap]', () => PC.sessMap(L.typeName(ty), tk, sessions));
      $$('[data-eedit]', el).forEach(b => b.onclick = () => entrySheet(tk, b.dataset.eedit));
      $$('[data-epin]', el).forEach(b => b.onclick = () => { const e = tk.entries[b.dataset.epin]; PC.pointsMap(L.treeCode(e.tree), [{...e.gps, label: L.treeCode(e.tree)}]); });
    };
    // one doc: watch by id (works in both stores)
    App.keep(DPStore.watchDoc('tasks', p.id, d => { tk = d; draw(); TaskOps.checkAgg(d); }));   // all its rows are here: its summary is checked against them
    App.onData(() => tk && draw());
  }});
  let COPY = null;   // the task 复制 was pressed on (so the form fills in at once, without reading it again)
  const stockName = id => { const s = App.stockItems.find(x => x.id === id); return s ? s.name : id; };
  const cfVal = window.TaskCfVal = (ty, c, v) => c.type === 'choice' ? L.optName(ty, c, v) : String(v);
  const fmtVal = (f, v) => f === 'percent' ? v + '%' : f === 'product' ? stockName(v) : f === 'weather' ? t('w_' + v) : v;
  const entryCols = ty => L.ENTRY_FIELDS.filter(f => L.mode(ty, f) !== 'off');
  const sumLine = (tk, entries) => {
    const n = entries.reduce((a, e) => a + (Number(e.count) || 0), 0);
    return ['tie', 'harvest'].includes(tk.type) ? `<span class="pill brand">${esc(t('totalFruits', {n: fmt.n(n)}))}</span>` : '';
  };
  function sessionHtml(tk, s) {
    const f = L.sessionFlags(tk, s);
    // the place: the block it was in or near; with a location but no block outline nearby, the location itself; else why there is none
    const why = e => e && e !== 'nogps' ? ' (' + esc(t('gpsWhy_' + e)) + ')' : '';
    const where = (w, g, e) => w ? (w.inside ? esc(App.blockName(w.block)) : esc(t('nearBlock', {b: App.blockName(w.block), m: w.dist}))) : g ? PC.gpsLink(g) : esc(t('noGps')) + why(e);
    return `<div class="tl"><span class="tl-ic">${icon('play')}</span><div class="tl-b">${PC.sessWho(s)}
      <small>${esc(t('start'))} ${esc(fmt.dt(s.startAt))} · <span class="${f.includes('startOutside') ? 'bad' : ''}">${where(s.startBlock, s.startGps, s.startGpsErr)}</span></small>
      ${s.endAt ? `<small>${esc(t('finish'))} ${esc(fmt.dt(s.endAt))} · <span class="${f.includes('endOutside') ? 'bad' : ''}">${where(s.endBlock, s.endGps, s.endGpsErr)}</span>${s.percent != null ? ` · ${esc(String(s.percent))}%` : ''}</small>` : `<small class="warn">${esc(t('stillWorking'))}</small>`}
      ${f.filter(x => x !== 'startNear').length ? `<small class="bad">${icon('flag')} ${esc(t('outsideNote'))}</small>` : ''}</div>${PC.sessPin(tk, s)}</div>`;
  }
  function historyHtml(tk, edits) {
    // moved work was opened by the worker who moved, not by the one who gave out the first task
    const ev = [tk.movedFrom ? {at: tk.createdAt, ic: 'move', txt: t('moveTitle') + ' · ' + (DP.uname(tk.movedFrom.name) || App.userName(tk.movedFrom.by))} : {at: tk.createdAt, ic: 'plus', txt: t('h_created', {who: DP.uname(tk.byName) || App.userName(tk.by)})}];
    for (const s of L.sessionList(tk)) { ev.push({at: s.startAt, ic: 'play', txt: t('h_start', {who: App.userName(s.by)})}); if (s.endAt) ev.push({at: s.endAt, ic: 'flag', txt: t('h_finish', {who: App.userName(s.by)})}); }
    // 补录 (old work filled in later): sent by whoever filled it in, at the time they did; the stored time stays the work's day,
    // which 准时完成 and the reports go by (Bryan 01-01)
    if (tk.backfill) ev.push({at: tk.createdAt, ic: 'send', txt: t('h_submitted', {who: DP.uname(tk.byName) || App.userName(tk.by)})});
    else if (tk.submittedAt) ev.push({at: tk.submittedAt, ic: 'send', txt: t('h_submitted', {who: App.userName(tk.submittedBy)})});
    if (tk.review) ev.push({at: tk.review.at, ic: tk.review.result === 'approved' ? 'check' : 'undo', txt: t('h_' + tk.review.result, {who: DP.uname(tk.review.byName) || ''}) + (tk.review.reason ? ' · ' + (PC.reasonTr(tk.review) || tk.review.reason) : '') + ((tk.review.planMissing || []).length ? ' · ' + t('h_planMissing', {n: tk.review.planMissing.length, list: treesShort(tk.review.planMissing)}) : '')});
    for (const r of tk.reminds || []) ev.push({at: r.at, ic: 'bell', txt: t('h_remind', {who: DP.uname(r.name) || App.userName(r.by), to: (r.to || []).map(App.userName).join(', '), msg: r.text || ''})});
    for (const e of edits) ev.push({at: e.at, ic: 'edit', txt: t('h_edit', {who: DP.uname(e.byName) || ''}) + ' · ' + Object.keys(e.to).map(k => `${t('f_' + k)}: ${e.from[k] ?? '—'} → ${e.to[k]}`).join(', ')});
    ev.forEach((x, i) => { x.i = i; });   // same time (filled in and checked at once): the later step on top
    return ev.filter(x => x.at).sort((a, b) => b.at - a.at || b.i - a.i).map(x => `<div class="tl"><span class="tl-ic">${icon(x.ic)}</span><div class="tl-b">${esc(x.txt)}<small>${esc(fmt.dt(x.at))}</small></div></div>`).join('');
  }
  // a short message to the workers of this task, always on their phone (Bryan 12-18)
  // also from the work page: a manager who is on the task too opens it there (Bryan 12-21)
  PC.remindSheet = tk => remindSheet(tk);
  function remindSheet(tk) {
    const ppl = (tk.assignees || []).filter(id => id !== App.user.uid).map(id => App.userOf(id) || {id, name: App.userName(id)});
    const s = sheet({title: t('remindBtn'), sub: App.typeName(tk.type), body: `<div class="stack">
        <div class="field"><span>${esc(t('remindWho'))}<em>*</em></span><div class="list remindwho">${ppl.map(u => `<label class="li"><input type="checkbox" name="rw" value="${esc(u.id)}" checked>
          <span class="l-main"><b>${esc(u.name || '')}</b>${(u.pushTokens || []).length ? '' : `<small class="bad">${esc(t('remindNoPhone'))}</small>`}</span>${(u.pushTokens || []).length ? '' : PC.contact(u)}</label>`).join('')}</div></div>
        <label class="field"><span>${esc(t('remindText'))}<em>*</em></span><textarea name="rt" maxlength="200" placeholder="${esc(t('remindPh'))}"></textarea></label>
        <p class="muted sm">${esc(t('remindNote'))}</p></div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go>${icon('bell')}${esc(t('remindSend'))}</button>`});
    s.q('[data-go]').onclick = async e => {
      const to = [...s.el.querySelectorAll('[name=rw]:checked')].map(x => x.value), text = s.q('[name=rt]').value.trim();
      if (!to.length) return toast(t('remindPick'), true);
      if (!text) { s.q('[name=rt]').focus(); return toast(t('remindNeed'), true); }
      const b = e.currentTarget; b.disabled = true;
      try {
        const r = await DP.callFn('remindWork', {task: tk.id, to, text});
        s.close();
        if (r.sent.length) toast(t('remindSent', {n: r.sent.length}));
        if (r.soon.length) toast(t('remindSoon', {names: r.soon.map(App.userName).join(', ')}), true);
      } catch (er) { b.disabled = false; toast(t(er && er.code === 'net' ? 'remindNet' : 'remindFail'), true); }
    };
  }
  function returnSheet(tk) {
    const s = sheet({title: t('returnTask'), sub: App.typeName(tk.type), body: `<label class="field"><span>${esc(t('returnReason'))}<em>*</em></span><textarea name="r" placeholder="${esc(t('returnReasonPh'))}"></textarea></label>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn danger" data-go>${icon('undo')}${esc(t('returnTask'))}</button>`});
    s.q('[data-go]').onclick = async () => { const r = s.q('[name=r]').value.trim(); if (!r) return s.q('[name=r]').focus(); await TaskOps.ret(tk, r); s.close(); toast(t('returnedToast')); };
  }
  function entrySheet(tk, eid) {
    const ty = App.typeOf(tk.type), e = tk.entries[eid];
    const fields = entryCols(ty).filter(f => ['count', 'variety', 'girth', 'eremark'].includes(f));
    const s = sheet({title: t('fixRow'), sub: L.treeCode(e.tree), body: `<label class="field"><span>${esc(t('tree'))}</span><input name="tree" value="${esc(L.treeCode(e.tree))}"></label>
      ${fields.map(f => f === 'variety' ? `<label class="field"><span>${esc(t('f_variety'))}</span><select name="variety"><option value=""></option>${App.settings.varieties.map(v => `<option value="${esc(v)}"${v === e.variety ? ' selected' : ''}>${esc(L.varName(v))}</option>`).join('')}</select></label>`
        : `<label class="field"><span>${esc(t('f_' + f))}</span><input name="${f}" ${f === 'eremark' ? '' : 'type="number" inputmode="decimal" step="any"'} value="${esc(e[f] ?? '')}"></label>`).join('')}
      <p class="muted">${esc(t('fixLogNote'))}</p>`,
      foot: `<button class="btn danger" data-del>${icon('trash')}</button><span class="grow"></span><button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-save>${esc(t('save'))}</button>`});
    s.q('[data-save]').onclick = async () => {
      const patch = {}; const tree = L.treeKey(s.q('[name=tree]').value, tk.site);
      if (tree && tree !== e.tree) { const tr = await PC.findTree(tree); if (!tr) return toast(t('treeNotFound', {id: L.treeCode(tree)}), true); patch.tree = tree; }
      for (const f of fields) { const v = s.q(`[name=${f}]`).value; patch[f] = ['count', 'girth'].includes(f) ? (v === '' ? null : Number(v)) : v; }
      await TaskOps.editEntry(tk, eid, patch); s.close(); toast(t('saved'));
    };
    s.q('[data-del]').onclick = async () => { if (await DPUI.ask(t('deleteRowAsk'), {danger: true, ok: t('delete')})) { await TaskOps.editEntry(tk, eid, {removed: true}); await TaskOps.removeEntry(tk, eid); s.close(); } };
  }
  function valuesSheet(tk) {
    const ty = App.typeOf(tk.type), v = tk.values || {};
    const fs = (L.TASK_FIELDS[ty.kind] || []).filter(f => f !== 'photo' && L.mode(ty, f) !== 'off');
    const cs = L.customOf(ty).filter(c => c.mode !== 'off' || v[L.cfKey(c)] != null);
    const s = sheet({title: t('fixValues'), body: taskInputs(ty, fs, cs, v) + `<p class="muted">${esc(t('fixLogNote'))}</p>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-save>${esc(t('save'))}</button>`});
    s.q('[data-save]').onclick = async () => { const patch = {}; [...fs, ...cs.map(L.cfKey)].forEach(f => { const x = s.q(`[name="${f}"]`); if (x) patch[f] = x.value; }); await TaskOps.editValues(tk, patch); s.close(); toast(t('saved')); };
  }
  // an input for one task-level field (also used by the worker app)
  const fieldInput = window.TaskFieldInput = (f, val = '', req = false) => {
    const lab = `<span>${esc(t('f_' + f))}${req ? '<em>*</em>' : ''}</span>`;
    if (f === 'percent') return `<label class="field">${lab}<div class="seg full" data-pct>${[25, 50, 75, 100].map(n => `<button type="button" data-v="${n}" class="${String(val) === String(n) ? 'on' : ''}">${n}%</button>`).join('')}</div><input name="percent" type="hidden" value="${esc(val ?? '')}"></label>`;
    if (f === 'product') return `<label class="field">${lab}<select name="product"><option value=""></option>${App.stockItems.map(i => `<option value="${i.id}"${i.id === val ? ' selected' : ''}>${esc(DPLogic.itemName(i))}</option>`).join('')}</select></label>`;
    if (f === 'weather') return `<label class="field">${lab}<select name="weather"><option value=""></option>${['sunny', 'cloudy', 'drizzle', 'rain'].map(w => `<option value="${w}"${w === val ? ' selected' : ''}>${esc(t('w_' + w))}</option>`).join('')}</select></label>`;
    if (f === 'remark') return `<label class="field">${lab}<textarea name="remark">${esc(val ?? '')}</textarea></label>`;
    return `<label class="field">${lab}<input name="${f}" value="${esc(val ?? '')}" ${f === 'amount' ? `placeholder="${esc(t('amountPh'))}"` : ''}></label>`;
  };
  // a template's own field (text / number / choice)
  const cfInput = window.CustomFieldInput = (ty, c, val = '', req = false) => {
    const k = L.cfKey(c), lab = `<span>${esc(L.cfName(ty, c))}${req ? '<em>*</em>' : ''}</span>`;
    if (c.type === 'choice') return `<label class="field">${lab}<select name="${k}"><option value=""></option>${[...new Set([...(c.options || []), ...(val && !(c.options || []).includes(val) ? [val] : [])])].map(o => `<option value="${esc(o)}"${o === val ? ' selected' : ''}>${esc(L.optName(ty, c, o))}</option>`).join('')}</select></label>`;
    if (c.type === 'number') return `<label class="field">${lab}<input name="${k}" type="number" step="any" inputmode="decimal" value="${esc(val ?? '')}"></label>`;
    return `<label class="field">${lab}<input name="${k}" value="${esc(val ?? '')}"></label>`;
  };
  // the task-level fields in order: built-in ones, the template's own fields, then the remark (a plain note)
  const taskInputs = window.TaskInputs = (ty, fs, cs, v, req = () => false) => fs.filter(f => f !== 'remark').map(f => fieldInput(f, v[f], req(f))).join('')
    + cs.map(c => cfInput(ty, c, v[L.cfKey(c)] ?? '', c.mode === 'required')).join('') + (fs.includes('remark') ? fieldInput('remark', v.remark, req('remark')) : '');
  window.wirePct = root => $$('[data-pct]', root).forEach(seg => seg.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; $$('button', seg).forEach(x => x.classList.toggle('on', x === b)); seg.parentElement.querySelector('[name=percent]').value = b.dataset.v; });

  function editTaskSheet(tk) {
    // a manager can add a garden to work already under way (someone was sent to another place); a task on one block keeps its garden
    const canSites = !tk.block, sites = L.taskSites(tk).slice(), all = [...new Set([...sites, ...App.mySites()])];
    const wsOf = () => [...new Map(sites.flatMap(x => App.workersOf(x)).map(u => [u.id, u])).values()].filter(u => DP.levelOf(u) >= DP.levelOf(App.user) || App.isMgmt() || (tk.assignees || []).includes(u.id));
    const sel = new Set(tk.assignees || []);
    // the same choices as 新工作 (trees, amount, product, 用料, who may finish); 用料 only while the work is still open
    const ty = App.typeOf(tk.type), wfOn = L.workerCanFinish(tk, ty), plan = {...(tk.plan || {})}, matsOk = L.mode(ty, 'mats') !== 'off' && !['approved', 'cancelled'].includes(tk.status);
    const whoHtml = () => wsOf().map(u => `<button type="button" class="chip ${sel.has(u.id) ? 'on' : ''}" data-u="${u.id}">${esc(u.name)}</button>`).join('');
    const s = sheet({title: t('editTask'), body: `<div class="grid2"><label class="field"><span>${esc(t('startDate'))}</span><input type="date" name="date" value="${esc(tk.date)}"></label><label class="field"><span>${esc(t('dueDate'))}</span><input type="date" name="due" value="${esc(L.dueOf(tk))}"></label></div>
      ${canSites ? `<div class="field"><span>${esc(t('sitesPick'))}</span><div class="chips wrap" data-esites>${App.orderSites(all).map(x => `<button type="button" class="chip ${sites.includes(x) ? 'on' : ''}" data-es="${esc(x)}">${esc(App.siteName(x))}</button>`).join('')}</div><small>${esc(t('sitesEditNote'))}</small></div>` : ''}
      <div class="field"><span>${esc(t('assignees'))}</span><div class="chips wrap" data-who>${whoHtml()}</div></div>
      ${ty.kind === 'tree' ? `<label class="field"><span>${esc(t('planTrees'))}</span><input name="trees" value="${esc((tk.planTrees || []).map(L.treeCode).join(', '))}" placeholder="${esc(t('planTreesPh'))}"></label>` : ''}
      ${ty.kind === 'block' && L.mode(ty, 'amount') !== 'off' ? `<label class="field"><span>${esc(t('planAmount'))}</span><input name="amount" value="${esc(plan.amount || '')}" placeholder="${esc(t('planAmountPh'))}"></label>` : ''}
      ${L.mode(ty, 'product') !== 'off' ? `<label class="field"><span>${esc(t('f_product'))}</span><select name="product"><option value=""></option>${App.stockItems.map(i => `<option value="${i.id}"${i.id === plan.product ? ' selected' : ''}>${esc(DPLogic.itemName(i))}</option>`).join('')}</select></label>
        <label class="fieldrow"><span><b>${esc(t('showRecipe'))}</b><br><small class="muted">${esc(t('showRecipeNote'))}</small></span><span class="switch"><input type="checkbox" name="recipe"${tk.showRecipe ? ' checked' : ''}><i></i></span></label>` : ''}
      ${matsOk ? '<div data-ematsed></div>' : ''}
      <label class="field"><span>${esc(t('instructions'))}</span><textarea name="note">${esc(tk.note || '')}</textarea></label>
      <label class="fieldrow wfin"><span><b>${esc(t('workerFinish'))}</b><br><small class="muted">${esc(t(wfOn ? 'workerFinishOn' : 'workerFinishOff'))}</small></span><span class="switch"><input type="checkbox" name="wfin"${wfOn ? ' checked' : ''}><i></i></span></label>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-save>${esc(t('save'))}</button>`});
    const days = () => { const d = s.q('[name=date]').value || tk.date, u = s.q('[name=due]').value || d; return Math.max(1, Math.round((Date.parse(u + 'T12:00:00') - Date.parse(d + 'T12:00:00')) / 864e5) + 1); };
    const mb = s.q('[data-ematsed]');
    const med = mb ? TaskMats.editor(mb, {type: ty.id, req: L.mode(ty, 'mats') === 'required', mats: tk.mats || [], each: tk.matsEach || undefined, rounds: tk.rounds}, () => ({days: days(), blocks: 1})) : null;
    const wf = s.q('[name=wfin]'); if (wf) wf.onchange = () => { const sm = wf.closest('.fieldrow').querySelector('small'); if (sm) sm.textContent = t(wf.checked ? 'workerFinishOn' : 'workerFinishOff'); };
    s.q('[data-who]').onclick = e => { const b = e.target.closest('[data-u]'); if (!b) return; sel.has(b.dataset.u) ? sel.delete(b.dataset.u) : sel.add(b.dataset.u); b.classList.toggle('on'); };
    if (canSites) s.q('[data-esites]').onclick = e => {
      const b = e.target.closest('[data-es]'); if (!b) return; const x = b.dataset.es;
      if (sites.includes(x)) { if (sites.length < 2) return toast(t('sitesOneLeft')); sites.splice(sites.indexOf(x), 1); } else sites.push(x);
      b.classList.toggle('on', sites.includes(x)); s.q('[data-who]').innerHTML = whoHtml();
    };
    s.q('[data-save]').onclick = async () => {
      const date = s.q('[name=date]').value || tk.date, oldDue = L.dueOf(tk);
      let due = s.q('[name=due]').value || date;
      // only the start was moved: the end moves with it, so the work keeps its number of days (a one-day task stays one day)
      if (date !== tk.date && due === oldDue) due = DP.addDays(date, Math.round((Date.parse(oldDue + 'T12:00:00') - Date.parse(tk.date + 'T12:00:00')) / 864e5));
      if (due < date) return toast(t('dueBeforeStart'), true);
      if (DP.addDays(date, L.MAX_DAYS - 1) < due) return toast(t('dueTooLong', {n: L.MAX_DAYS}), true);
      const patch = {date, due: due > date ? due : null, assignees: [...sel], note: s.q('[name=note]').value};
      const f = k => s.q(`[name=${k}]`);
      if (f('trees')) patch.planTrees = L.treeList(f('trees').value, tk.site);
      if (f('amount') || f('product')) { const np = {...plan}; if (f('amount')) np.amount = f('amount').value; if (f('product')) np.product = f('product').value; patch.plan = np; }
      if (f('recipe')) patch.showRecipe = f('recipe').checked;
      if (f('wfin') && f('wfin').checked !== wfOn) patch.workerFinish = f('wfin').checked;   // an old task keeps how it worked until the switch is changed
      if (med) { if (med.half()) return med.showHalf(); const m = med.get(); patch.mats = m.mats; patch.matsEach = TaskMats.eachOf({...tk, ...patch}, m.each); patch.rounds = m.rounds; patch.matsAt = DPStore.serverNow(); }
      if (canSites && sites.join() !== L.taskSites(tk).join()) Object.assign(patch, {site: sites[0], sites: sites.slice()});
      await TaskOps.editTask(tk, patch); s.close(); toast(t('saved'));
    };
  }

  // ---------------- new task ----------------
  App.page('newtask', {title: 'newTask', icon: 'plus', nav: 'tasks', perm: 'assign', render(el, p) {
    const st = {type: p.type || '', site: p.site || App.site(), sites: [p.site || App.site()].filter(Boolean), blocks: new Set(p.block ? [p.block] : []), date: p.date || DP.today(), days: 1, who: new Set(), trees: p.trees || '', note: p.note || '', done: null, mats: null, plan: {}, recipe: false, from: null, wfin: false, photo: null};
    let med = null, pick = p.date && !p.copy ? 'end' : 'start', calMon = st.date.slice(0, 7), guideTo = null;
    const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5);
    // 复制任务: the same work, garden, blocks, people and 用料, starting the day after the old one ended, for as many days
    const copyFrom = tk => {
      const due = L.dueOf(tk);
      Object.assign(st, {type: tk.type, site: tk.site, sites: L.taskSites(tk).filter(x => App.mySites().includes(x)).length ? L.taskSites(tk).filter(x => App.mySites().includes(x)) : [tk.site], blocks: new Set(tk.block ? [tk.block] : []), who: new Set(tk.assignees || []),
        days: Math.max(1, Math.min(L.MAX_DAYS, dayDiff(tk.date, due) + 1)), date: DP.addDays(due, 1), note: tk.note || '',
        trees: (tk.planTrees || []).map(L.treeCode).join(', '), mats: (tk.mats || []).length ? {mats: tk.mats, each: tk.matsEach || 'day', rounds: TaskMats.roundsOf(tk)} : null,
        plan: {...(tk.plan || {})}, recipe: !!tk.showRecipe, wfin: L.workerCanFinish(tk, App.typeOf(tk.type)), from: tk});
      calMon = st.date.slice(0, 7);
    };
    // from a photo that 「问我」 read (帮我开单, pages/askphoto.js): filled in, never sent by itself; blocks and people are picked here
    const fillFrom = x => { Object.assign(st, {type: x.type, site: x.site, sites: [x.site], date: x.date, days: Math.max(1, Math.min(L.MAX_DAYS, x.days)), mats: x.mats && x.mats.mats.length ? x.mats : null, photo: x}); calMon = st.date.slice(0, 7); pick = 'start'; };
    // the first step that still needs something, for the bar at the bottom
    const missing = () => !st.type ? 'pickTypeShort' : !st.who.size ? 'pickPeopleShort' : '';
    // move the page so a step's card is in view (below the top bar)
    const goStep = sel => { const c = $(sel, el); if (!c) return; const tb = document.querySelector('.top'), off = (tb ? tb.getBoundingClientRect().bottom : 64) + 12, top = c.getBoundingClientRect().top + (window.scrollY || 0) - off; try { window.scrollTo({top: Math.max(0, top), behavior: 'smooth'}); } catch (e) { window.scrollTo(0, Math.max(0, top)); } c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); };
    // a task that ended before today is 补录 (back-filling old records) unless switched off
    const pastDone = () => App.typeOf(st.type).kind === 'block' && st.date < DP.today() && (st.done != null ? st.done : DP.addDays(st.date, st.days - 1) < DP.today());
    const draw = () => {
      st.site = st.sites[0] || st.site;
      const ty = st.type ? App.typeOf(st.type) : null, blocks = st.sites.flatMap(x => App.blocksOf(x)), many = st.sites.length > 1;
      [...st.blocks].forEach(id => { if (!blocks.some(b => b.id === id)) st.blocks.delete(id); });
      const ws = [...new Map(st.sites.flatMap(x => App.workersOf(x)).map(u => [u.id, u])).values()].filter(u => u.active !== false && (App.isMgmt() || DP.levelOf(u) > DP.levelOf(App.user) || u.id === App.user.uid));
      [...st.who].forEach(id => { if (!ws.some(u => u.id === id)) st.who.delete(id); });
      const chips = !!App.settings.taskDurChips;
      el.innerHTML = DPUI.mtitle(t('newTask')) + `<form class="stack formpage" novalidate>
        ${st.from ? `<div class="note info">${icon('copy')}<span>${esc(t('copiedFrom', {x: L.typeName(App.typeOf(st.from.type)) + ' · ' + PC.taskWhere(st.from) + ' · ' + PC.daysText(st.from)}))}</span></div>` : ''}
        ${st.photo ? `<div class="note info" data-photonote>${icon('camera')}<span>${esc(st.photo.note)}</span></div>` : ''}
        <div class="card" data-step="1"><div class="card-h"><span class="stepn">1</span><h3>${esc(t('pickType'))}</h3></div>
          <div class="typegrid">${App.types.filter(x => x.active !== false).map(x => `<button type="button" class="typebtn ${x.id === st.type ? 'on' : ''}" data-ty="${x.id}"><span class="t-ic">${icon(x.icon || 'tasks')}</span><b>${esc(L.typeName(x))}</b><small>${esc(t('kind_' + x.kind))}</small></button>`).join('')}</div></div>
        <div class="card ${ty ? '' : 'dim'}" data-step="2"><div class="card-h"><span class="stepn">2</span><h3>${esc(t('where'))}</h3></div>
          <div class="stack"><div class="field"><span>${esc(t('sitesPick'))}</span><div class="chips wrap" data-nsites>${App.mySitesInOrder().map(x => `<button type="button" class="chip ${st.sites.includes(x) ? 'on' : ''}" data-ns="${esc(x)}">${esc(App.siteName(x))}</button>`).join('')}</div><small>${esc(t(many ? 'sitesManyNote' : 'sitesPickNote'))}</small></div>
          ${ty ? `<div class="field"><span>${esc(t('pickBlocksOpt'))}</span>
            ${blocks.length ? `<div class="chips wrap" data-blocks>${blocks.map(b => `<button type="button" class="chip ${st.blocks.has(b.id) ? 'on' : ''}" data-b="${b.id}">${esc((many ? App.siteName(b.site) + ' · ' : '') + b.name)}</button>`).join('')}</div>${ty.kind === 'block' ? `<small data-blocknote>${esc(t(st.blocks.size ? 'multiBlockNote' : 'wholeSiteNote'))}</small>` : ''}`
              : ty.kind === 'block' ? `<small>${esc(t('wholeSiteNote'))}</small>` : `<div class="note">${icon('info')}<span>${esc(t('noBlocksYet'))}</span></div>`}</div>
          ${ty.kind === 'tree' ? `<label class="field"><span>${esc(t('planTrees'))}</span><input name="trees" value="${esc(st.trees)}" placeholder="${esc(t('planTreesPh'))}"><small>${esc(t('planTreesNote'))}</small></label>` : ''}` : ''}
          ${ty ? `<button type="button" class="btn soft nextbtn" data-next="3">${esc(t('nextStep'))}${icon('chevD')}</button>` : ''}</div></div>
        <div class="card ${ty ? '' : 'dim'}" data-step="3"><div class="card-h"><span class="stepn">3</span><h3>${esc(t('whenWho'))}</h3></div>
          <div class="stack"><div class="field"><span>${esc(t('workDates'))}</span>
            <div class="dbx2" data-dbx></div>
            <div class="rcal" data-cal></div><small data-calhint></small></div>
          ${chips ? `<div class="field"><span>${esc(t('howLong'))}</span><div class="chips wrap" data-dur>${[1, 3, 5, 7, 30, 60].map(n => `<button type="button" class="chip" data-n="${n}">${esc(n === 1 ? t('durOneDay') : n === 30 ? t('durMonth') : n === 60 ? t('durTwoMonths') : t('durNDays', {n}))}</button>`).join('')}</div>
            <div class="row duerow"><span class="inwrap sm"><input type="number" name="days" min="1" max="${L.MAX_DAYS}" inputmode="numeric" value="${st.days}"><b class="post">${esc(t('days'))}</b></span><span class="muted">→ ${esc(t('dueDate'))}</span><input type="date" name="due" value="${esc(DP.addDays(st.date, st.days - 1))}" min="${esc(st.date)}" style="max-width:190px"></div>
            <small>${esc(t('dueHint'))}</small></div>` : ''}
          <div data-pastbox></div>
          <div class="field" data-whofield><span>${esc(t('assignees'))}<em>*</em></span>${ws.length ? `<div class="people-pick" data-who>${ws.map(u => `<button type="button" class="pp ${st.who.has(u.id) ? 'on' : ''}" data-u="${u.id}" aria-pressed="${st.who.has(u.id)}">${av(u, 'sm')}<span>${esc(u.name)}<small>${esc(L.roleLabel(u, App.settings))}</small></span><span class="pp-k">${icon('check')}</span></button>`).join('')}</div><p class="who-sel" data-whosel>${whoSel()}</p>` : `<div class="note">${icon('info')}<span>${esc(t('noWorkersHere'))}</span></div>`}</div>
          ${ty ? `<button type="button" class="btn soft nextbtn" data-next="4">${esc(t('nextStep'))}${icon('chevD')}</button>` : ''}</div></div>
        <div class="card ${ty ? '' : 'dim'}" data-step="4"><div class="card-h"><span class="stepn">4</span><h3>${esc(t('instructions'))}</h3></div>
          <div class="stack">${ty && ty.kind === 'block' && L.mode(ty, 'amount') !== 'off' ? `<label class="field"><span>${esc(t('planAmount'))}</span><input name="amount" value="${esc(st.plan.amount || '')}" placeholder="${esc(t('planAmountPh'))}"></label>` : ''}
          ${ty && L.mode(ty, 'product') !== 'off' ? `<label class="field"><span>${esc(t('f_product'))}</span><select name="product"><option value=""></option>${App.stockItems.map(i => `<option value="${i.id}"${i.id === st.plan.product ? ' selected' : ''}>${esc(DPLogic.itemName(i))}</option>`).join('')}</select></label>
            <label class="fieldrow"><span><b>${esc(t('showRecipe'))}</b><br><small class="muted">${esc(t('showRecipeNote'))}</small></span><span class="switch"><input type="checkbox" name="recipe"${st.recipe ? ' checked' : ''}><i></i></span></label>` : ''}
          ${ty && L.mode(ty, 'mats') !== 'off' ? '<div data-matsed></div>' : ''}
          <label class="field"><span>${esc(t('noteForWorkers'))}</span><textarea name="note" placeholder="${esc(t('noteForWorkersPh'))}">${esc(st.note)}</textarea></label>
          ${ty ? `<div class="note info">${icon('info')}<span>${esc(fieldSummary(ty))}</span></div>` : ''}</div></div>
        ${ty ? `<label class="fieldrow wfin"><span><b>${esc(t('workerFinish'))}</b><br><small class="muted">${esc(t(st.wfin ? 'workerFinishOn' : 'workerFinishOff'))}</small></span><span class="switch"><input type="checkbox" name="wfin"${st.wfin ? ' checked' : ''}><i></i></span></label>` : ''}
        <div class="sendbar" data-sendbar><span class="sb-msg" data-sbmsg></span><span class="sb-sum" data-sbsum></span><div class="row nowrap"><button type="button" class="btn ghost" data-cancel>${esc(t('cancel'))}</button><button class="btn primary lg" data-send>${icon('send')}${esc(t('sendTask'))}</button></div></div>
      </form>`;
      const f = $('form', el);
      // what is about to be sent, so nobody has to scroll up to check (Bryan 01-01): the work, the gardens, the dates; a part not chosen yet is left out
      const sum = () => { const s = $('[data-sbsum]', el); if (!s) return; const end = DP.addDays(st.date, Math.max(1, st.days || 1) - 1);
        const parts = [st.type ? App.typeName(st.type) : '', (n => n.length > 2 ? t('sumSitesMore', {a: n.slice(0, 2).join('、'), n: n.length}) : n.join('、'))(st.sites.map(x => App.siteName(x)).filter(Boolean)),
          st.date ? (end > st.date ? t('sumDates', {a: fmt.day(st.date), b: fmt.day(end), n: st.days}) : fmt.day(st.date)) : ''].filter(Boolean);
        s.textContent = parts.join(' · '); s.title = s.textContent; s.hidden = !parts.length; };
      f.addEventListener('click', () => setTimeout(sum, 0)); f.addEventListener('input', () => setTimeout(sum, 0)); f.addEventListener('change', () => setTimeout(sum, 0));
      const bar = () => { sum(); const m = missing(), b = $('[data-sbmsg]', el); if (!b) return; b.textContent = m ? t('stillNeed', {x: t(m)}) : t(pastDone() ? 'checkBackfill' : 'checkSend'); b.classList.toggle('ok', !m); $('[data-sendbar]', el).classList.toggle('ready', !m);
        // finished past work is 补录, so the button says so (Bryan 01-01)
        const sb = $('[data-send]', el); if (sb) { const lbl = t(pastDone() ? 'backfillBtn' : 'sendTask'); if (sb.dataset.lbl !== lbl) { sb.dataset.lbl = lbl; sb.innerHTML = icon(pastDone() ? 'check' : 'send') + esc(lbl); } } };
      bar();
      if (f.elements.wfin) f.elements.wfin.onchange = () => { st.wfin = f.elements.wfin.checked; const sm = f.elements.wfin.closest('.fieldrow').querySelector('small'); if (sm) sm.textContent = t(st.wfin ? 'workerFinishOn' : 'workerFinishOff'); };
      $$('[data-d]', el).forEach(b => b.classList.toggle('on', b.dataset.d === st.date));
      // 补录 switch (only for a start date before today) and the 用料 box, which follows the days and blocks picked
      const pastBox = () => { const pb = $('[data-pastbox]', el); if (!pb) return; pb.innerHTML = st.date < DP.today() && App.typeOf(st.type).kind === 'block' ? `<label class="fieldrow"><span><b>${esc(t('backfillDone'))}</b><br><small class="muted">${esc(t('backfillDoneNote'))}</small></span><span class="switch"><input type="checkbox" data-pastdone${pastDone() ? ' checked' : ''}><i></i></span></label>` : '';
        const c = $('[data-pastdone]', pb); if (c) c.onchange = () => { st.done = c.checked; bar(); }; };
      pastBox();
      const mb = $('[data-matsed]', el);
      med = mb ? TaskMats.editor(mb, {type: ty.id, req: L.mode(ty, 'mats') === 'required', mats: st.mats && st.mats.mats, each: st.mats ? st.mats.each : undefined, rounds: st.mats ? st.mats.rounds : undefined}, () => ({days: st.days, blocks: ty.kind === 'block' ? Math.max(1, st.blocks.size) : 1})) : null;
      let lastDays = st.days;
      const follow = () => { pastBox(); bar(); if (med && (st.days > 1) !== (lastDays > 1)) { st.mats = med.raw(); med.refresh(); } else if (med) med.update(); lastDays = st.days; };
      // one calendar: the first tap is the start, the second the end (the same day twice, or no second tap = one day)
      const cal = () => {
        const box = $('[data-cal]', el); if (!box) return;
        const end = DP.addDays(st.date, st.days - 1), first = calMon + '-01', loc = DP.locale(), td = DP.today();
        const lead = (new Date(first + 'T12:00:00').getDay() + 6) % 7, nDays = new Date(+calMon.slice(0, 4), +calMon.slice(5, 7), 0).getDate();
        const wd = [...Array(7)].map((_, i) => new Intl.DateTimeFormat(loc, {weekday: 'narrow'}).format(new Date(Date.UTC(2024, 0, 1 + i, 12))));
        let cells = '';
        for (let i = 0; i < lead; i++) cells += '<span></span>';
        for (let d = 1; d <= nDays; d++) { const v = calMon + '-' + String(d).padStart(2, '0');
          const c = [v === st.date ? 'cs' : '', v === end ? 'ce' : '', v > st.date && v < end ? 'ci' : '', v === td ? 'td' : ''].filter(Boolean).join(' ');
          cells += `<button type="button" class="d ${c}" data-cd="${v}">${d}</button>`; }
        box.innerHTML = `<div class="rc-h"><button type="button" class="iconbtn sm" data-cm="-1" aria-label="${esc(t('prevMonth'))}">${icon('chevL')}</button><b>${esc(fmt.month(calMon))}</b><button type="button" class="iconbtn sm" data-cm="1" aria-label="${esc(t('nextMonth'))}">${icon('chevR')}</button></div>
          <div class="rc-g">${wd.map(x => `<i>${esc(x)}</i>`).join('')}${cells}</div>`;
        // two boxes above the calendar (Bryan 12-16): 开始日期 and 结束日期; the box being filled is marked, an empty end = one day
        $('[data-dbx]', el).innerHTML = `<button type="button" class="dbx ${pick === 'start' ? 'on' : ''}" data-pk="start"><small>${esc(t('startDate'))}</small><b>${esc(fmt.day(st.date))}</b></button>
          <span class="dbx-a">${icon('chevR')}</span>
          <div class="dbx ${pick === 'end' ? 'on' : ''} ${st.days > 1 ? '' : 'empty'}"><button type="button" class="dbx-b" data-pk="end"><small>${esc(t('endDate'))}</small><b>${esc(st.days > 1 ? fmt.day(end) : t('endDateEmpty'))}</b></button>${st.days > 1 ? `<button type="button" class="dbx-x" data-endclr aria-label="${esc(t('endDateClear'))}" title="${esc(t('endDateClear'))}">${icon('x')}</button>` : ''}</div>
          <small class="dbx-n muted">${esc(st.days === 1 ? t('durOneDay') : t('durNDays', {n: st.days}))}</small>`;
        $('[data-calhint]', el).textContent = t(pick === 'end' ? 'calTapEnd' : 'calTapStart');
      };
      const tapDay = v => {
        // a new start keeps the end day when the end is still after it; otherwise it is one day again
        if (pick === 'start') { const end = DP.addDays(st.date, st.days - 1); st.date = v; st.days = st.days > 1 && end > v && dayDiff(v, end) + 1 <= L.MAX_DAYS ? dayDiff(v, end) + 1 : 1; pick = 'end'; }
        else if (v < st.date) { st.date = v; st.days = 1; pick = 'end'; }
        else { const n = dayDiff(st.date, v) + 1; if (n > L.MAX_DAYS) return toast(t('dueTooLong', {n: L.MAX_DAYS}), true); st.days = n; pick = 'start'; if (!st.who.size) guideTo = '[data-whofield]'; }
        dated();
        if (guideTo) { const g = guideTo; guideTo = null; setTimeout(() => goStep(g), 120); }
      };
      // after the dates change: the calendar, the optional days box and the 用料 box follow
      const dated = () => { cal(); if (f.elements.days) showDur(); else follow(); };
      // days ↔ due date: type how many days and the due date fills in, or pick the due date and the days follow
      const showDur = () => { f.elements.days.value = st.days; f.elements.due.value = DP.addDays(st.date, st.days - 1); f.elements.due.min = st.date; $$('[data-n]', el).forEach(x => x.classList.toggle('on', +x.dataset.n === st.days)); cal(); follow(); };
      const setDays = n => { st.days = Math.max(1, Math.min(L.MAX_DAYS, Math.round(+n) || 1)); showDur(); };
      if (f.elements.days) {
        showDur();
        f.elements.days.oninput = () => { const n = +f.elements.days.value; if (n >= 1) { st.days = Math.min(L.MAX_DAYS, Math.round(n)); f.elements.due.value = DP.addDays(st.date, st.days - 1); $$('[data-n]', el).forEach(x => x.classList.toggle('on', +x.dataset.n === st.days)); cal(); follow(); } };
        f.elements.days.onchange = () => setDays(f.elements.days.value);
        f.elements.due.onchange = () => { const v = f.elements.due.value; if (!v) return showDur(); const n = dayDiff(st.date, v) + 1; if (n < 1) { toast(t('dueBeforeStart'), true); return showDur(); } if (n > L.MAX_DAYS) toast(t('dueTooLong', {n: L.MAX_DAYS}), true); setDays(n); };
      } else cal();
      f.onclick = e => {
        const nb = e.target.closest('[data-n]'); if (nb) { setDays(nb.dataset.n); pick = 'start'; cal(); return; }
        if (e.target.closest('[data-endclr]')) { st.days = 1; pick = 'end'; dated(); return; }
        const pk = e.target.closest('[data-pk]'); if (pk) { pick = pk.dataset.pk; const v = pick === 'end' && st.days > 1 ? DP.addDays(st.date, st.days - 1) : st.date; calMon = v.slice(0, 7); cal(); return; }
        const cd = e.target.closest('[data-cd]'); if (cd) { tapDay(cd.dataset.cd); return; }
        const cm = e.target.closest('[data-cm]'); if (cm) { const [y, m] = calMon.split('-').map(Number), dt = new Date(y, m - 1 + +cm.dataset.cm, 1); calMon = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0'); cal(); return; }
        const nx = e.target.closest('[data-next]'); if (nx) { goStep(`[data-step="${nx.dataset.next}"]`); return; }
        const ty2 = e.target.closest('[data-ty]'); if (ty2) { const first = !st.type; save(); st.type = ty2.dataset.ty; draw(); if (first || !st.from) setTimeout(() => goStep('[data-step="2"]'), 80); return; }
        const b = e.target.closest('[data-b]'); if (b) { st.blocks.has(b.dataset.b) ? st.blocks.delete(b.dataset.b) : st.blocks.add(b.dataset.b); b.classList.toggle('on'); const bn = $('[data-blocknote]', el); if (bn) bn.textContent = t(st.blocks.size ? 'multiBlockNote' : 'wholeSiteNote'); follow(); return; }
        const u = e.target.closest('[data-u]'); if (u) { st.who.has(u.dataset.u) ? st.who.delete(u.dataset.u) : st.who.add(u.dataset.u); u.classList.toggle('on'); u.setAttribute('aria-pressed', st.who.has(u.dataset.u)); const ws = $('[data-whosel]', el); if (ws) ws.innerHTML = whoSel(); bar(); return; }
        const d = e.target.closest('[data-d]'); if (d) { st.date = d.dataset.d; calMon = st.date.slice(0, 7); pick = 'start'; dated(); }
        if (e.target.closest('[data-cancel]')) App.back('tasks');
      };
      $$('[data-ns]', el).forEach(b => b.onclick = () => { const x = b.dataset.ns; save();
        if (st.sites.includes(x)) { if (st.sites.length < 2) return toast(t('sitesOneLeft')); st.sites = st.sites.filter(y => y !== x); } else st.sites = [...st.sites, x];
        st.site = st.sites[0]; App.setSite(st.site); draw(); });
      // who is chosen, in words above the send bar (the chips alone made it hard to see — Bryan 12-19)
      function whoSel() { const n = [...st.who].map(App.userName).filter(Boolean); return n.length ? `${icon('check')}<b>${esc(t('whoPicked', {n: n.length}))}</b> ${esc(n.join('、'))}` : esc(t('whoNone')); }
      async function sameOpen(ty, blocks) {
        try {
          // only the chosen people's work (not the whole company's day), without its tree rows; a work of several days
          // that began earlier and still runs on these days counts too
          const who = [...st.who], end = DP.addDays(st.date, st.days - 1), from = DP.addDays(st.date, -L.MAX_DAYS), parts = [];
          for (let i = 0; i < who.length; i += 30) parts.push(DPStore.list('tasks', {noRows: true, where: [['assignees', 'array-contains-any', who.slice(i, i + 30)], ['date', '>=', from], ['date', '<=', end]]}));
          const l = (await Promise.race([Promise.all(parts), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 3000))])).flat();
          for (const x of l) {
            if (x.deleted || x.type !== ty.id || !['todo', 'doing', 'returned'].includes(x.status)) continue;
            if (L.dueOf(x) < st.date) continue;   // ended before this one starts
            if (!blocks.includes(x.block || null) || !L.taskSites(x).some(y => st.sites.includes(y))) continue;
            const both = (x.assignees || []).filter(u => st.who.has(u)); if (both.length) return {block: x.block, site: x.site, who: both.map(App.userName).join('、')};
          }
        } catch (e) { /* offline or slow: no check, the work is still sent */ }
        return null;
      }
      function save() { if (f.elements.note) st.note = f.elements.note.value; if (f.elements.trees) st.trees = f.elements.trees.value; if (med) st.mats = med.raw();   // also the rows that are not finished yet: choosing another garden must not lose them
       
        if (f.elements.amount) st.plan.amount = f.elements.amount.value; if (f.elements.product) st.plan.product = f.elements.product.value; if (f.elements.recipe) st.recipe = f.elements.recipe.checked; if (f.elements.wfin) st.wfin = f.elements.wfin.checked; }
      f.onsubmit = async e => {
        e.preventDefault(); save();
        if (!ty) { goStep('[data-step="1"]'); return toast(t('pickTypeShort'), true); }
        if (!st.who.size) return DPUI.miss($('[data-who]', el) || $('[data-whofield]', el), t('pickPeopleFirst'));
        if (med && med.half()) return med.showHalf();
        const mats = med ? med.get() : {mats: []}, done = pastDone();
        if (med && L.mode(ty, 'mats') === 'required' && done && !mats.mats.length) return DPUI.miss($('[data-matsed]', el), t('needField', {f: t('f_mats')}));
        if (mats.mats.length) TaskMats.remember(ty.id, mats.mats, mats.each, mats.rounds);
        const planTrees = L.treeList(st.trees, st.site);
        const plan = {}; if (f.elements.amount && f.elements.amount.value) plan.amount = f.elements.amount.value; if (f.elements.product && f.elements.product.value) plan.product = f.elements.product.value;
        const blocks = st.blocks.size ? [...st.blocks] : [null];
        // the same work, the same day, the same place and some of the same people already open: ask first (Bryan 12-19)
        if (!done) { const dup = await sameOpen(ty, ty.kind === 'block' ? blocks : [blocks.length === 1 ? blocks[0] : null]); if (dup && !await DPUI.ask(t('dupTaskAsk', {w: App.typeName(ty.id), b: dup.block ? App.blockName(dup.block) : App.siteName(dup.site), who: dup.who}), {ok: t('sendAnyway')})) return; }
        const btn = $('[data-send]', f); if (btn.disabled) return;
        // one more look before it goes out (Bryan 01-01): what, where, when, who and the 用料, in a window;
        // 回去改, Esc or a tap outside keep everything as it was filled in
        btn.disabled = true;
        const okGo = await confirmSend(ty, blocks, mats, done);
        if (!okGo) { btn.disabled = false; return; }
        let last = null;
        for (const b of ty.kind === 'block' ? blocks : [blocks.length === 1 ? blocks[0] : null])
          last = await TaskOps.create({type: ty.id, site: ty.kind === 'block' && b ? (App.blocks.find(x => x.id === b) || {}).site || st.site : st.site, sites: ty.kind === 'block' && b ? null : st.sites, block: b, date: st.date, due: DP.addDays(st.date, st.days - 1), assignees: [...st.who], note: st.note, planTrees, plan, showRecipe: !!(f.elements.recipe && f.elements.recipe.checked), mats: mats.mats, matsEach: mats.each, rounds: mats.rounds, done, workerFinish: !!st.wfin});
        if (st.photo && window.DPAskUI) DPAskUI.filed(st.photo.key);
        // 补录 many in a row: stay on this page with a clean form (Bryan 12-16: the old choices staying made him afraid of
        // entering something wrong). 「复制上次配方」 in 用料 still brings back the last materials when he wants them.
        if (done) { toast(t('backfillSaved', {n: ty.kind === 'block' ? blocks.length : 1})); Object.assign(st, {type: '', site: App.site(), sites: [App.site()].filter(Boolean), blocks: new Set(), date: DP.today(), days: 1, who: new Set(), trees: '', note: '', done: null, mats: null, plan: {}, recipe: false, from: null, wfin: false, photo: null}); med = null; calMon = st.date.slice(0, 7); pick = 'start'; draw(); window.scrollTo(0, 0); return; }
        toast(t('taskSent', {n: ty.kind === 'block' ? blocks.length : 1}));
        App.go('tasks', {range: st.date <= DP.today() ? 'today' : st.date === DP.addDays(DP.today(), 1) ? 'tomorrow' : 'upcoming'}); // show the list the new task is in
      };
    };
    // the window that shows what is about to be sent; resolves true only on 确认派工作 / 确认补录, and only once
    function confirmSend(ty, blocks, mats, done) {
      return new Promise(res => {
        let ans = false;
        const end = DP.addDays(st.date, st.days - 1), who = [...st.who].map(App.userName).filter(Boolean), bl = blocks.filter(Boolean).map(App.blockName);
        const row = (k, v, cls = '') => v ? `<div class="cf-r ${cls}"><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '';
        const list = (a, k = 'cf_count') => a.length > 1 ? `<span class="cf-n">${esc(t(k, {n: a.length}))}</span> ${esc(a.join('、'))}` : esc(a.join('、'));
        const body = `${done ? `<div class="note info">${icon('info')}<span>${esc(t('cf_backNote'))}</span></div>` : ''}
          <dl class="cf-list">${row(t('task'), `<b>${esc(App.typeName(ty.id))}</b>`)}${row(t('site'), list(st.sites.map(x => App.siteName(x))))}${row(t('block'), bl.length ? list(bl) : '')}
          ${row(t('workDates'), esc(end > st.date ? t('sumDates', {a: fmt.day(st.date), b: fmt.day(end), n: st.days}) : fmt.day(st.date)))}
          ${row(t('assignees'), list(who, 'cf_countPeople'))}${row(t('f_mats'), mats.mats.length ? esc(TaskMats.text(mats.mats, mats.each, mats.rounds)) : '')}${row(t('noteForWorkers'), st.note.trim() ? esc(st.note.trim()) : '', 'pre')}</dl>`;
        const s = sheet({title: t(done ? 'cf_titleBack' : 'cf_title'), body,
          foot: `<button type="button" class="btn ghost" data-no>${icon('chevL')}${esc(t('cf_back'))}</button><button type="button" class="btn primary" data-ok>${icon(done ? 'check' : 'send')}${esc(t(done ? 'cf_okBack' : 'cf_ok'))}</button>`,
          onClose: () => res(ans)});
        s.el.classList.add('cf-sheet');
        s.q('[data-no]').onclick = () => s.close();
        s.q('[data-ok]').onclick = e => { if (ans) return; ans = true; e.currentTarget.disabled = true; s.close(); };
      });
    }
    const fieldSummary = ty => t('workerFills') + ': ' + L.fieldsOfKind(ty.kind).filter(f => L.mode(ty, f) !== 'off').map(f => t('f_' + f) + (L.mode(ty, f) === 'required' ? '*' : '')).join('、');
    if (!st.type && App.types[0]) st.type = '';
    if (p.copy) {
      el.innerHTML = '<div class="loading"><div class="spin"></div></div>';
      const tk = COPY && COPY.id === p.copy ? COPY : null;
      (tk ? Promise.resolve(tk) : DPStore.get('tasks', p.copy).catch(() => null)).then(x => { if (App.cur && App.cur.id !== 'newtask') return; if (x) copyFrom(x); else toast(t('taskGone'), true); draw(); });
    } else if (p.fill && window.DPAskUI) {
      el.innerHTML = '<div class="loading"><div class="spin"></div></div>';
      DPAskUI.order(p.fill).catch(() => null).then(x => { if (App.cur && App.cur.id !== 'newtask') return; if (x) fillFrom(x); else toast(t('ask_pGone'), true); draw(); });
    } else draw();
  }});
})();
