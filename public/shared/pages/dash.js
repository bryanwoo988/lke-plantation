// Dashboard: cards each person can move, resize, hide and bring back (saved to their account).
// Computer / iPad: a 12-column grid; drag a card by its title bar to move it, drag its right edge,
// bottom edge or corner to resize (snaps to the grid, no overlaps, the rest flows around it).
// Phone: one column; the height can still be changed.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, empty, pill, toast} = DPUI;
  const L = DPLogic;
  const WIDGETS = [
    {id: 'kpis', icon: 'gauge', wide: true, w: 12},
    {id: 'today', icon: 'tasks'},
    {id: 'review', icon: 'review'},
    {id: 'map', icon: 'map'},
    {id: 'season', icon: 'fruit'},
    {id: 'problems', icon: 'bug'},
    {id: 'rank', icon: 'trophy'},
    {id: 'measure', icon: 'soil', wide: true, w: 12},
    {id: 'stock', icon: 'box'},
    {id: 'news', icon: 'megaphone'},
  ];
  const COLS = 12, ROW = 8, GAP = 16, MIN_W = 3, MIN_H = 120;
  const defW = w => w.w || 6;
  // last trees and red-tree data per garden, so opening the dashboard again (or tapping 總覽 again) shows them at once, never an empty map with 0
  const MEMO = {};
  App.page('dash', {title: 'nav_dash', icon: 'dash', render(el) {
    const uid = App.user.uid;
    const LAY_KEY = 'dp.dash.' + uid, layNow = () => { try { const d = JSON.parse(DP.ls.get(LAY_KEY) || 'null'); return d && Array.isArray(d.order) ? d : null; } catch (e) { return null; } };
    let pref = {order: WIDGETS.map(w => w.id), hidden: [], lay: {}, ...(layNow() || {})}, editing = false, site = App.site();
    WIDGETS.forEach(w => { if (!pref.order.includes(w.id)) pref.order.push(w.id); });
    // 用量记录 chart look (type, colour, numbers shown) is kept per person: on this phone at once, and on the account for other phones
    const UV_KEY = 'dp.usageView.' + uid, UV_DEF = {type: 'bar', color: 'green', nums: true};
    let UV = (() => { try { return {...UV_DEF, ...(JSON.parse(DP.ls.get(UV_KEY) || 'null') || {})}; } catch (e) { return {...UV_DEF}; } })(), lastUV = null;
    const saveUV = () => { DP.ls.set(UV_KEY, JSON.stringify(UV)); lastUV = JSON.stringify(UV); return DPStore.set('prefs', uid, {usageView: UV}).catch(() => {}); };
    let tasks = [], probs = [], reviews = [], meas = [], moves = [], news = [], seasons = {}, mapApi = null;
    const D = {};
    el.innerHTML = `<div class="dash-h"><div><h1>${esc(t('helloName', {n: DP.firstName(App.user.name)}))}</h1><p class="muted">${esc(fmt.day(DP.today()))}</p></div>${DPUI.refreshBtn()}
      <div class="row">${App.siteSel(site)}<button class="btn ghost" data-reset hidden title="${esc(t('resetLayout'))}" aria-label="${esc(t('resetLayout'))}">${icon('refresh')}<span>${esc(t('resetLayout'))}</span></button><button class="btn line" data-edit>${icon('grid')}<span>${esc(t('customize'))}</span></button></div></div>${App.syncLine()}<div class="dash" data-dash></div>`;
    const box = $('[data-dash]', el);
    if (App.smsWarn) App.smsWarn(el, box);
    let lastDash = null; // only a change to the dashboard layout redraws it (the map lock is saved in the same place)
    // the garden order this person dragged on the map page (Bryan 01-01: the dashboard follows it, left to right there = top to bottom here)
    const mine = () => App.orderSites(App.mySites());
    const putOrder = () => { const s = $('select[data-site]', el); if (s) mine().forEach(id => { const o = [...s.options].find(x => x.value === id); if (o) s.appendChild(o); }); };
    App.keep(DPStore.watchDoc('prefs', uid, d => { if (d && App.keepSiteOrder(d.siteOrder)) { putOrder(); draw(); } if (d && d.usageView) { const v = JSON.stringify(d.usageView); if (v !== lastUV) { lastUV = v; UV = {...UV_DEF, ...d.usageView}; DP.ls.set(UV_KEY, v); if (JSON.stringify((d && d.dash) || null) === lastDash) return draw(); } } const k = JSON.stringify((d && d.dash) || null); if (k === lastDash) return; lastDash = k; if (d && d.dash) { pref = {order: d.dash.order || pref.order, hidden: d.dash.hidden || [], lay: d.dash.lay || {}}; WIDGETS.forEach(w => { if (!pref.order.includes(w.id)) pref.order.push(w.id); }); DP.ls.set(LAY_KEY, JSON.stringify(pref)); } draw(); }, () => {}));
    $('select[data-site]', el).onchange = e => { site = e.target.value; App.setSite(site); loadSite(); draw(); };
    $('[data-edit]', el).onclick = () => { if (endDrag) endDrag(true); editing = !editing; $('[data-edit] span', el).textContent = editing ? t('done') : t('customize'); $('[data-edit]', el).classList.toggle('primary', editing); $('[data-edit]', el).classList.toggle('line', !editing); $('[data-reset]', el).hidden = !editing; draw(); };
    const save = () => { DP.ls.set(LAY_KEY, JSON.stringify(pref)); return DPStore.set('prefs', uid, {dash: pref}); };
    // small layout by screen width, not by device: a folded foldable uses it, unfolded uses the big one
    const LK = () => window.innerWidth < 600 ? 'ph' : 'lg';
    const lay = () => { const k = LK(); if (!pref.lay[k]) pref.lay = {...pref.lay, [k]: {size: {}}}; return pref.lay[k]; };
    const order = () => { const o = pref.order; return [...o, ...WIDGETS.map(w => w.id).filter(x => !o.includes(x))]; };
    const sizes = () => lay().size || {};

    // ---- data ----
    App.watch('tasks', {...TaskOps.query(DP.addDays(DP.today(), -210), DP.addDays(DP.today(), 7)), noRows: true}, l => { tasks = l.filter(x => x.status !== 'cancelled'); draw(); });
    App.watch('problems', {where: [['status', 'in', ['open', 'seen']]]}, l => { const my = App.isMgmt() ? null : App.mySites(); probs = l.filter(x => !my || my.includes(x.site)).sort((a, b) => b.at - a.at); draw(); });
    if (App.can('trees')) App.watch('reviews', {where: [['status', '==', 'open']]}, l => { reviews = App.isMgmt() ? l : l.filter(x => App.mySites().includes(x.site)); draw(); });
    App.watch('announcements', {order: ['at', 'desc'], limit: 5}, l => { news = l; draw(); });
    // stock in/out needs every move for the balances; 用量记录 only needs the months shown (more are read when going back)
    let movesUn = null, movesFrom = '', movesBad = false;
    const watchMoves = from => { if (movesUn) movesUn(); movesFrom = from; movesUn = App.watch('stockMoves', from ? {where: [['date', '>=', from + '-01']]} : {}, l => { moves = l; movesBad = false; draw(); }, () => { movesBad = true; setTimeout(draw, 0); }); };
    // with the balances the server keeps (stock.js), the low-stock card reads those and the records only for the usage card's months
    let bals = null;
    if (App.can('stock')) { const d0 = new Date(); d0.setDate(1); d0.setMonth(d0.getMonth() - 2); if (App.usageMode()) watchMoves(DP.ymd(d0).slice(0, 7)); else if (!App.stockReady) watchMoves('');
      if (App.stockReady && !App.usageMode()) App.watch('stockBal', {}, l => { bals = l; draw(); }); }
    let measUn = null;
    function loadSite() { if (measUn) measUn(); measUn = null; if (!App.feat('soil')) { meas = []; return; } measUn = App.watch('measurements', {where: [['site', '==', site]], order: ['date', 'desc'], limit: 200}, l => { meas = l.filter(x => !x.deleted); draw(); }); }
    loadSite();
    Promise.all(App.mySites().map(async s => [s, await PC.seasons(s)])).then(l => { seasons = Object.fromEntries(l); draw(); });
    App.onData(() => draw());

    // ---- cards ----
    const today = DP.today();
    const W = {
      kpis() {
        const td = tasks.filter(x => L.inRange(x, today, today)), over = tasks.filter(x => L.timeState(x, today) === 'overdue').length, done = td.filter(x => ['submitted', 'approved'].includes(x.status)).length;
        const wait = tasks.filter(x => x.status === 'submitted').length;
        const m = PC.monthOf(), harv = tasks.filter(x => x.type === 'harvest').reduce((a, x) => a + L.rowSums(x).reduce((b, r) => b + (r.d.startsWith(m) ? r.n : 0), 0), 0);   // by the day each row was recorded
        return `<div class="kpis">
          <button class="kpi" data-go="tasks"><small>${icon('tasks')}${esc(t('todayTasks'))}</small><b class="num">${done}<small>/${td.length}</small></b><div class="progress"><i style="width:${td.length ? done / td.length * 100 : 0}%"></i></div></button>
          <button class="kpi ${wait ? 'warn' : ''}" data-go="tasks" data-p="flagged"><small>${icon('review')}${esc(t('waitingReview'))}</small><b class="num">${wait}</b></button>
          <button class="kpi ${probs.length ? 'bad' : ''}" data-go="problems"><small>${icon('bug')}${esc(t('openProblems'))}</small><b class="num">${probs.length}</b></button>
          ${over ? `<button class="kpi bad" data-go="tasks" data-p="overdue"><small>${icon('clock')}${esc(t('ts_overdue'))}</small><b class="num">${over}</b></button>` : ''}
          <button class="kpi" data-go="yield"><small>${icon('fruit')}${esc(t('harvestedThisMonth'))}</small><b class="num">${fmt.n(harv)}</b></button></div>`;
      },
      today() {
        const td = tasks.filter(x => L.inRange(x, today, today));
        const by = {}; td.forEach(x => (by[x.site] = by[x.site] || []).push(x));
        const sites = Object.keys(by).sort((a, b) => mine().indexOf(a) - mine().indexOf(b));
        return !td.length ? empty('tasks', t('noTasksToday'), '', App.can('assign') ? `<button class="btn sm primary" data-go="newtask">${icon('plus')}${esc(t('newTask'))}</button>` : '')
          : sites.map(s => { const l = by[s], d = l.filter(x => ['submitted', 'approved'].includes(x.status)).length, doing = l.filter(x => x.status === 'doing').length; return `<button class="hbar tap" data-go="tasks" data-site="${esc(s)}"><span><b>${esc(App.siteName(s))}</b><small>${esc(t('doneOfN', {d, n: l.length}))}${doing ? ' · ' + esc(t('nDoing', {n: doing})) : ''}</small></span><div class="track"><i style="width:${d / l.length * 100}%"></i><i class="b2" style="width:${doing / l.length * 100}%"></i></div></button>`; }).join('');
      },
      review() {
        const l = tasks.filter(x => x.status === 'submitted').sort((a, b) => (a.submittedAt || 0) - (b.submittedAt || 0));
        return (reviews.length ? `<button class="warnrow tap" data-go="reviews">${icon('review')}<span>${esc(t('nTreeReviews', {n: reviews.length}))}</span>${icon('chevR')}</button>` : '') +
          (l.length ? `<div class="list">${l.slice(0, 6).map(PC.taskRow).join('')}</div>${l.length > 6 ? `<button class="btn sm ghost block" data-go="tasks">${esc(t('seeAllN', {n: l.length}))}</button>` : ''}` : (reviews.length ? '' : empty('check', t('nothingToReview'))));
      },
      map() { return `<div class="mapbox dashmap" data-dmap></div><div class="row sp"><span class="muted sm" data-mapstat></span><button class="btn sm line" data-go="map" data-site="${esc(site)}">${icon('map')}${esc(t('openMap'))}</button></div>`; },
      season() {
        const rows = mine().map(s => {
          const cs = PC.currentSeason(seasons[s] || []); if (!cs) return null;
          const l = tasks.filter(x => L.onSite(x, s) && (x.type === 'tie' || x.type === 'harvest'));
          // a row counts in the season by the day it was recorded (a task can start before the season does); only this garden's trees
          const sum = ty => l.filter(x => x.type === ty).reduce((a, x) => a + L.rowSums(x, s).reduce((b, r) => b + (r.d >= cs.start ? r.n : 0), 0), 0);
          return {key: s, label: App.siteName(s), a: sum('tie'), b: sum('harvest')};
        }).filter(Boolean);
        return rows.length ? PC.bars(rows, {a: t('tied'), b: t('harvested'), click: true}) : empty('fruit', t('noSeasonNow'), t('noSeasonNowHint'));
      },
      problems() { return probs.length ? `<div class="list">${probs.slice(0, 5).map(x => `<button class="li tap" data-prob="${esc(x.id)}"><span class="l-ic red">${icon('bug')}</span><span class="l-main"><b>${esc(problemKindName(x.kind))}</b><small>${esc((x.tree ? L.treeCode(x.tree) + ' · ' : '') + App.siteName(x.site))} · ${esc(fmt.ago(x.at))}</small></span>${pill(t('ps_' + x.status), x.status === 'open' ? 'red' : 'amber')}</button>`).join('')}</div>` : empty('check', t('noProblems')); },
      rank() {
        const [a] = PC.monthRange(PC.monthOf());
        const r = L.ranking(tasks.filter(x => x.date >= a), App.users.filter(u => u.role === 'worker' || u.role === 'manager'), {points: App.settings.points || {}}).sort((x, y) => y.points - x.points).slice(0, 5);
        return r.length ? `<div class="list">${r.map((x, i) => `<div class="li"><span class="rk r${i + 1}">${i + 1}</span>${DPUI.av(x.user, 'sm')}<span class="l-main"><b>${esc(x.user.name)}</b><small>${esc(t('nTasksNTrees', {a: x.done, b: x.trees}))}</small></span><b class="num">${fmt.n(x.points)}</b></div>`).join('')}</div>` : empty('trophy', t('noRankYet'));
      },
      // 土壤 card: one garden, one place (a block, or the whole garden) at a time, so it is always clear where the numbers
      // come from (Bryan 12-16: a lone pH chart did not say which garden or block). One short row per item, so a lab
      // report with many items still fits; tapping a row opens its trend.
      measure() {
        const items = (App.settings.measureItems || []).filter(i => i.onDash);
        if (!items.length) return empty('soil', t('noDashMeasure'), t('noDashMeasureHint'));
        if (!meas.length) return empty('soil', t('noReadings', {s: App.siteName(site)}));
        const blocks = App.blocksOf(site), has = new Set(meas.map(r => r.block || ''));
        const places = [...blocks.filter(b => has.has(b.id)).map(b => ({id: b.id, name: b.name})), ...(has.has('') ? [{id: '', name: t('wholeSite')}] : []),
          ...[...has].filter(x => x && !blocks.some(b => b.id === x)).map(x => ({id: x, name: App.blockName(x) || x}))];
        const newest = [...meas].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
        if (M.site !== site || !places.some(x => x.id === M.blk)) { M.site = site; M.blk = (newest && newest.block) || ''; M.open = null; }
        const place = places.find(x => x.id === M.blk) || places[0];
        const rows = meas.filter(r => (r.block || '') === place.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const val = (r, it) => r && r.values && r.values[it.id] != null && r.values[it.id] !== '' && isFinite(+r.values[it.id]) ? +r.values[it.id] : null;
        const lastDate = rows[0] && rows[0].date;
        const has0 = v => v != null && v !== '';
        const list = items.map(it => {
          const hist = rows.filter(r => val(r, it) != null), r = hist[0], v = val(r, it), prev = hist[1] ? val(hist[1], it) : null;
          const lo = has0(it.min) ? +it.min : null, hi = has0(it.max) ? +it.max : null, u = it.unit || '';
          const rng = lo != null && hi != null ? `${fmt.n(lo, 3)}–${fmt.n(hi, 3)}` : lo != null ? `≥ ${fmt.n(lo, 3)}` : hi != null ? `≤ ${fmt.n(hi, 3)}` : '';
          const st = v == null ? '' : lo != null && v < lo ? 'low' : hi != null && v > hi ? 'high' : rng ? 'ok' : '';
          let bar = '';
          if (v != null && rng) {
            const a = lo ?? Math.min(v, hi), b2 = hi ?? Math.max(v, lo), span = Math.max(b2 - a, Math.abs(v) * .2, .1);
            const x0 = Math.min(a, v) - span * .35, x1 = Math.max(b2, v) + span * .35, pc = x => Math.max(0, Math.min(100, (x - x0) / (x1 - x0) * 100));
            bar = `<span class="ms-bar" aria-hidden="true"><i class="ms-z" style="left:${lo != null ? pc(lo) : 0}%;right:${hi != null ? 100 - pc(hi) : 0}%"></i><i class="ms-m ${st}" style="left:${pc(v)}%"></i></span>`;
          }
          const dv = v != null && prev != null ? v - prev : null;
          const open = M.open === it.id && hist.length;
          const chart = open ? `<div class="ms-chart">${PC.lineChart([{name: place.name, pts: hist.map(x => ({x: Date.parse(x.date), y: val(x, it)}))}], {band: {min: it.min, max: it.max}, unit: u, key: 'm_' + it.id, head: false, noBandTitle: true})}</div>` : '';
          return `<div class="ms-item${open ? ' open' : ''}"><button type="button" class="ms-row" data-mo="${esc(it.id)}" aria-expanded="${open ? 'true' : 'false'}"${hist.length ? '' : ' disabled'}>
            <span class="ms-n"><b>${esc(DPLogic.measName(it))}</b><small>${rng ? esc(t('normalRange') + ' ' + rng) : esc(t('ms_noRange'))}${r && r.date !== lastDate ? ' · ' + esc(fmt.date(r.date)) : ''}</small></span>
            ${bar || '<span class="ms-bar none"></span>'}
            <span class="ms-v">${v == null ? `<b class="muted">—</b>` : `<b class="num">${esc(fmt.n(v, 3))}</b>${u ? `<small>${esc(u)}</small>` : ''}`}${st ? `<em class="${st === 'ok' ? 'good' : 'bad'}">${esc(t(st === 'ok' ? 'tc_ok' : 'ms_' + st))}</em>` : dv != null ? `<em>${dv > 0 ? '▲' : dv < 0 ? '▼' : '='} ${dv ? esc(fmt.n(Math.abs(dv), 3)) : ''}</em>` : ''}</span>
            ${hist.length ? `<span class="ms-chev">${icon('chevR')}</span>` : '<span class="ms-chev"></span>'}
          </button>${chart}</div>`;
        }).join('');
        const chips = places.length > 1 ? `<div class="ms-pl" role="group" aria-label="${esc(t('block'))}">${places.map(x => `<button type="button" data-mb="${esc(x.id)}" class="${x.id === place.id ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>` : '';
        return `<div class="ms" data-ms><div class="ms-h">${icon('pin')}<b>${esc(App.siteName(site))} · ${esc(place.name)}</b><span>${esc(t('ms_latest', {d: lastDate ? fmt.date(lastDate) : '—'}))}</span></div>
          ${chips}<div class="ms-list">${list}</div>${App.can('measure') ? `<button type="button" class="btn sm line ms-more" data-go="measure" data-site="${esc(site)}">${esc(t('ms_all'))}</button>` : ''}</div>`;
      },
      stock() {
        if (App.usageMode()) return usageChart();
        if (App.stockReady && !bals) return '<div class="center"><div class="spin"></div></div>';   // not the last two months' records as if they were all
        const bal = bals ? L.stockBalFrom(bals, App.stockItems) : L.stockBalance(moves, App.stockItems), low = App.stockItems.filter(i => i.low != null && i.low !== '' && bal[i.id] <= +i.low);
        if (!App.stockItems.length) return empty('box', t('noStockItems'), '', `<button class="btn sm primary" data-go="stock">${esc(t('nav_stock'))}</button>`);
        return low.length ? `<div class="list">${low.map(i => `<button class="li tap" data-go="stock"><span class="l-ic amber">${icon('box')}</span><span class="l-main"><b>${esc(i.name)}</b><small>${esc(t('lowAt', {n: i.low, u: i.unit || ''}))}</small></span><b class="num bad">${fmt.n(bal[i.id])} ${esc(i.unit || '')}</b></button>`).join('')}</div>` : empty('check', t('stockOk'));
      },
      news() { return news.length ? `<div class="list">${news.slice(0, 3).map(n => `<div class="li"><span class="l-ic brand">${icon('megaphone')}</span><span class="l-main"><b>${esc(n.title || '')}</b><small>${esc(n.text || '').slice(0, 90)} · ${esc(fmt.ago(n.at))}</small></span></div>`).join('')}</div>` : empty('megaphone', t('noNews'), '', App.can('people') ? `<button class="btn sm line" data-go="news">${esc(t('nav_news'))}</button>` : ''); },
    };
    // ---- 用量记录 card: what was used this month, per item, kept apart by unit (kg is never measured against litres).
    // Month, garden and a settings button sit on one row; the person picks the chart (bars / circle / by day), the colour,
    // and whether numbers show. Tap a bar, a circle part or a day for the records behind it.
    const U = {month: PC.monthOf(), site: '', kind: '', open: null, day: null, cfg: false};
    const addMonth = (m, d) => { const [y, mo] = m.split('-').map(Number), x = new Date(y, mo - 1 + d, 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); };
    const itemById = id => (App.stockItems || []).find(i => i.id === id);
    const UCOL = {green: 152, blue: 212, amber: 32, purple: 268, red: 352};
    const UCOLS = ['green', 'blue', 'amber', 'purple', 'red', 'multi'];
    // one colour: shades of it, darkest for the biggest; many colours: a different colour per item
    const ucol = (i, n) => UV.color === 'multi' ? PC.PAL[i % PC.PAL.length] : `hsl(${UCOL[UV.color] ?? 152}, 58%, ${Math.round(36 + (n > 1 ? i / (n - 1) : 0) * 30)}%)`;
    const swatch = c => c === 'multi' ? 'conic-gradient(' + PC.PAL.slice(0, 6).map((x, i) => `${x} ${i * 60}deg ${(i + 1) * 60}deg`).join(',') + ')' : `hsl(${UCOL[c]}, 58%, 42%)`;
    const uqty = (v, u) => `${esc(fmt.n(v, 3))}<small>${esc(u)}</small>`;
    function usageChart() {
      const kinds = App.settings.stockKinds || L.DEFAULT_SETTINGS.stockKinds || [];
      const list = moves.filter(m => !m.deleted && m.dir === 'out' && (m.date || '').startsWith(U.month) && (!U.site || m.site === U.site) && (!U.kind || ((itemById(m.item) || {}).kind || 'other') === U.kind));
      const by = {}; for (const m of list) { const r = by[m.item] || (by[m.item] = {id: m.item, qty: 0, n: 0}); r.qty += +m.qty || 0; r.n++; }
      const rows = Object.values(by).map(r => ({...r, it: itemById(r.id) || {name: '?', unit: ''}})).sort((a, b) => b.qty - a.qty);
      const un = u => window.unitName ? unitName(u) : u, kn = k => window.stockKindName ? stockKindName(k) : k;
      // one row: month · garden (the chart settings button sits in the card's title row, so the garden name has room)
      const head = `<div class="ubar-h"><div class="ubar-mn"><button class="iconbtn sm" data-um="-1" aria-label="${esc(t('prevMonth'))}">${icon('chevL')}</button><b class="ubar-m">${esc(fmt.month(U.month))}</b><button class="iconbtn sm" data-um="1" aria-label="${esc(t('nextMonth'))}" ${U.month >= PC.monthOf() ? 'disabled' : ''}>${icon('chevR')}</button></div>
        <select class="sm" data-us aria-label="${esc(t('allSites'))}"><option value="">${esc(t('allSites'))}</option>${mine().map(s => `<option value="${esc(s)}" ${U.site === s ? 'selected' : ''}>${esc(App.siteName(s))}</option>`).join('')}</select>
        </div>
        ${U.cfg ? `<div class="ucfg">
          <div class="ucfg-r"><span>${esc(t('usageChartKind'))}</span><div class="seg sm" role="group">${[['bar', 'uv_bar', 'list'], ['ring', 'uv_ring', 'chart'], ['day', 'uv_day', 'cal']].map(([k, w, ic]) => `<button type="button" data-ut="${k}" class="${UV.type === k ? 'on' : ''}" aria-pressed="${UV.type === k}">${icon(ic)}${esc(t(w))}</button>`).join('')}</div></div>
          <div class="ucfg-r"><span>${esc(t('usageColour'))}</span><div class="uswatch" role="group">${UCOLS.map(c => `<button type="button" data-uc="${c}" class="${UV.color === c ? 'on' : ''}" aria-pressed="${UV.color === c}" title="${esc(t('col_' + c))}" aria-label="${esc(t('col_' + c))}" style="background:${swatch(c)}"></button>`).join('')}</div></div>
          <div class="ucfg-r"><span>${esc(t('usageShowNums'))}</span><label class="switch sm"><input type="checkbox" data-unum ${UV.nums ? 'checked' : ''} aria-label="${esc(t('usageShowNums'))}"><span></span></label></div></div>` : ''}
        <div class="chips scroll ubar-k"><button class="chip ${U.kind ? '' : 'on'}" data-uk="">${esc(t('all'))}</button>${kinds.map(k => `<button class="chip ${U.kind === k ? 'on' : ''}" data-uk="${esc(k)}">${esc(kn(k))}</button>`).join('')}</div>`;
      if (!rows.length && movesBad) return head + empty('alert', t('usageLoadFail'));
      if (!rows.length) return head + empty('box', t('usageNoneMonth'), '', App.can('stock') ? `<button class="btn sm primary" data-go="stock">${icon('plus')}${esc(t('usageAdd'))}</button>` : '');
      // keep different units apart: each unit has its own group and its own scale
      const units = [...new Set(rows.map(r => r.it.unit || ''))], groups = units.map(u => ({u, rows: rows.filter(r => (r.it.unit || '') === u)}));
      const showUnit = units.length > 1 || units[0];
      const place = m => [m.site ? App.siteName(m.site) : '', m.block ? App.blockName(m.block) : ''].filter(Boolean).join(' · ') || t('noSite');
      const detail = r => { const days = list.filter(m => m.item === r.id).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
        return `<div class="ubar-d"><div class="row sp"><small class="muted">${esc(kn(r.it.kind || 'other'))} · ${esc(t('usageCount', {n: r.n}))}</small><button class="btn sm ghost" data-go="stock">${esc(t('usageAll'))}${icon('chevR')}</button></div>
          ${days.map(m => `<div class="ubar-row"><span class="num">${esc(fmt.date(m.date))}</span><span class="grow">${esc(place(m))}</span><b class="num">${esc(fmt.n(+m.qty || 0, 3))} ${esc(un(r.it.unit || ''))}</b></div>`).join('')}</div>`; };
      const sum = `<p class="usum muted">${esc(t('usageSummary', {n: list.length, m: rows.length}))}</p>`;
      const body = groups.map(g => {
        const n = g.rows.length, top = g.rows[0].qty || 1, total = g.rows.reduce((a, r) => a + r.qty, 0);
        const gh = showUnit || (UV.nums && UV.type === 'bar') ? `<div class="ugrp"><span>${esc(showUnit ? (un(g.u) || t('usageNoUnit')) : '')}</span>${UV.nums && UV.type === 'bar' ? `<b class="num">${esc(t('total'))} ${uqty(total, un(g.u))}</b>` : ''}</div>` : '';
        if (UV.type === 'ring') {
          const R = 52, C = 2 * Math.PI * R; let at = 0;
          const segs = g.rows.map((r, i) => { const len = total ? r.qty / total * C : 0, s = `<circle class="useg ${U.open && U.open !== r.id ? 'dim' : ''}" data-ui="${esc(r.id)}" cx="66" cy="66" r="${R}" fill="none" stroke="${ucol(i, n)}" stroke-width="22" stroke-dasharray="${Math.max(0, len - (n > 1 ? 1.5 : 0)).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-at).toFixed(2)}" transform="rotate(-90 66 66)"><title>${esc(L.itemName(r.it))}</title></circle>`; at += len; return s; }).join('');
          const mid = UV.nums ? `<text x="66" y="66" text-anchor="middle" class="uring-v">${esc(fmt.n(total, 1))}</text><text x="66" y="84" text-anchor="middle" class="uring-u">${esc(un(g.u))}</text>` : `<text x="66" y="71" text-anchor="middle" class="uring-u">${esc(un(g.u))}</text>`;
          return gh + `<div class="uring"><svg viewBox="0 0 132 132" width="132" height="132" role="img" aria-label="${esc(un(g.u))}">${segs}${mid}</svg>
            <div class="uleg">${g.rows.map((r, i) => `<button class="uleg-i ${U.open === r.id ? 'on' : ''}" data-ui="${esc(r.id)}" aria-expanded="${U.open === r.id}"><i style="background:${ucol(i, n)}"></i><span class="ub-l">${esc(L.itemName(r.it))}</span>${UV.nums ? `<b class="num">${uqty(r.qty, un(g.u))}<small class="upc">${Math.round(total ? r.qty / total * 100 : 0)}%</small></b>` : ''}</button>`).join('')}</div></div>
            ${g.rows.filter(r => r.id === U.open).map(detail).join('')}`;
        }
        if (UV.type === 'day') {
          const [y, mo] = U.month.split('-').map(Number), N = new Date(y, mo, 0).getDate(), W = 320, H = 132, P = {l: 4, r: 4, t: UV.nums ? 16 : 6, b: 18};
          const per = [...Array(N)].map((_, d) => { const ds = U.month + '-' + String(d + 1).padStart(2, '0'); return {ds, by: g.rows.map(r => list.filter(m => m.item === r.id && m.date === ds).reduce((a, m) => a + (+m.qty || 0), 0))}; });
          const mx = Math.max(...per.map(p => p.by.reduce((a, v) => a + v, 0)), 0) || 1, cw = (W - P.l - P.r) / N, bw = Math.max(2, cw * 0.68);
          let svg = `<svg class="uday" style="aspect-ratio:${W}/${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(un(g.u))}"><line class="uday-ax" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>`;
          per.forEach((p, d) => { let yy = H - P.b; const x = P.l + d * cw + (cw - bw) / 2, dim = U.day && U.day !== p.ds;
            p.by.forEach((v, i) => { if (!v) return; const h = v / mx * (H - P.t - P.b); yy -= h; svg += `<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="1.5" fill="${ucol(i, n)}" ${dim ? 'opacity=".3"' : ''}/>`; });
            svg += `<rect class="uday-hit" data-ud="${p.ds}" x="${(P.l + d * cw).toFixed(1)}" y="0" width="${cw.toFixed(1)}" height="${H}"><title>${esc(fmt.date(p.ds))}</title></rect>`; });
          [1, 10, 20, N].forEach(d => { svg += `<text class="uday-t" x="${(P.l + (d - 0.5) * cw).toFixed(1)}" y="${H - 4}" text-anchor="middle">${d}</text>`; });
          if (UV.nums) svg += `<text class="uday-t" x="${P.l}" y="10">${esc(fmt.n(mx, 1))} ${esc(un(g.u))}</text>`;
          svg += '</svg>';
          const leg = n > 1 ? `<div class="uleg row wrap">${g.rows.map((r, i) => `<span class="uleg-k"><i style="background:${ucol(i, n)}"></i>${esc(L.itemName(r.it))}</span>`).join('')}</div>` : `<div class="uleg row wrap"><span class="uleg-k"><i style="background:${ucol(0, 1)}"></i>${esc(L.itemName(g.rows[0].it))}</span></div>`;
          return gh + svg + leg;
        }
        // bars: each item on two lines (colour mark, name, amount and share; then a wide bar), biggest first, one colour each
        return gh + `<div class="ubars">${g.rows.map((r, i) => { const open = U.open === r.id, pct = Math.max(2, r.qty / top * 100), c = ucol(i, n);
          return `<button class="ubar ${open ? 'on' : ''}" data-ui="${esc(r.id)}" aria-expanded="${open}"><span class="ub-top"><i class="ub-dot" style="background:${c}"></i><span class="ub-l">${esc(L.itemName(r.it))}</span>${UV.nums ? `<b class="num">${uqty(r.qty, un(r.it.unit || ''))}</b><small class="upc">${Math.round(total ? r.qty / total * 100 : 0)}%</small>` : ''}</span><span class="ub-t"><i style="width:${pct.toFixed(1)}%;background-color:${c}"></i></span></button>${open ? detail(r) : ''}`; }).join('')}</div>`;
      }).join('');
      // by day: the records of the day tapped
      let dayBox = '';
      if (UV.type === 'day' && U.day) { const dl = list.filter(m => m.date === U.day);
        dayBox = `<div class="ubar-d"><div class="row sp"><b>${esc(fmt.day(U.day))}</b><button class="iconbtn sm" data-udx aria-label="${esc(t('close'))}">${icon('x')}</button></div>
          ${dl.length ? dl.map(m => { const it = itemById(m.item) || {name: '?', unit: ''}; return `<div class="ubar-row"><span class="grow"><b>${esc(L.itemName(it))}</b> · ${esc(place(m))}</span><b class="num">${esc(fmt.n(+m.qty || 0, 3))} ${esc(un(it.unit || ''))}</b></div>`; }).join('') : `<p class="muted sm">${esc(t('usageNoneDay'))}</p>`}</div>`; }
      return head + sum + body + dayBox;
    }
    const M = {site: null, blk: '', open: null};
    function wireMeas(b) {
      if (!b || !b.querySelector('[data-ms]')) return;
      const again = () => { b.innerHTML = W.measure(); wireMeas(b); $$('[data-go]', b).forEach(x => x.onclick = () => App.go(x.dataset.go, {site: x.dataset.site})); fitRows(); };
      $$('[data-mb]', b).forEach(x => x.onclick = () => { M.blk = x.dataset.mb; again(); });
      $$('[data-mo]', b).forEach(x => x.onclick = () => { M.open = M.open === x.dataset.mo ? null : x.dataset.mo; again(); });
    }
    function wireUsage(b) {
      if (!b || !App.usageMode()) return;
      const again = () => { b.innerHTML = usageChart(); wireUsage(b); $$('[data-go]', b).forEach(x => x.onclick = () => App.go(x.dataset.go, {site: x.dataset.site})); fitRows(); };
      $$('[data-um]', b).forEach(x => x.onclick = () => { U.month = addMonth(U.month, +x.dataset.um); U.open = null; U.day = null; if (movesFrom && U.month < movesFrom) watchMoves(U.month); again(); });
      const sel = $('[data-us]', b); if (sel) sel.onchange = () => { U.site = sel.value; U.open = null; U.day = null; again(); };
      $$('[data-uk]', b).forEach(x => x.onclick = () => { U.kind = x.dataset.uk; U.open = null; U.day = null; again(); });
      $$('[data-ui]', b).forEach(x => x.onclick = () => { U.open = U.open === x.dataset.ui ? null : x.dataset.ui; again(); });
      $$('[data-ud]', b).forEach(x => x.onclick = () => { U.day = U.day === x.dataset.ud ? null : x.dataset.ud; again(); });
      const dx = $('[data-udx]', b); if (dx) dx.onclick = () => { U.day = null; again(); };
      const cf = b.closest('.wcard') && b.closest('.wcard').querySelector('.card-h [data-ucfg]');
      if (cf) { cf.classList.toggle('on', !!U.cfg); cf.setAttribute('aria-expanded', String(!!U.cfg)); cf.onclick = () => { U.cfg = !U.cfg; again(); }; }
      $$('[data-ut]', b).forEach(x => x.onclick = () => { UV = {...UV, type: x.dataset.ut}; U.open = null; U.day = null; saveUV(); again(); });
      $$('[data-uc]', b).forEach(x => x.onclick = () => { UV = {...UV, color: x.dataset.uc}; saveUV(); again(); });
      const nm = $('[data-unum]', b); if (nm) nm.onchange = () => { UV = {...UV, nums: nm.checked}; saveUV(); again(); };
    }
    const allowedW = w => ({review: App.can('review'), problems: App.can('problems'), rank: App.can('reports'), season: App.can('reports'), stock: App.can('stock'), measure: App.can('measure'), map: App.can('trees') && App.can('map')}[w.id] ?? true);
    let RO = null, dtm; function draw() { clearTimeout(dtm); dtm = setTimeout(draw0, 40); }
    function draw0() {
      if (dragOn) { redrawLater = true; return; } // new data while a card is being dragged: redraw after the drop
      dropLeftovers();
      const ws = order().map(id => WIDGETS.find(w => w.id === id)).filter(w => w && allowedW(w) && (editing || !pref.hidden.includes(w.id)));
      box.classList.toggle('editing', editing);
      const keepH = box.offsetHeight; if (keepH) box.style.minHeight = keepH + 'px'; // the page keeps its place while the cards are rebuilt
      box.innerHTML = ws.map(w => {
        const hid = pref.hidden.includes(w.id);
        const sz = sizes()[w.id] || {}, cw = Math.min(COLS, Math.max(MIN_W, sz.w || defW(w))), ch = sz.h ? Math.max(MIN_H, sz.h) : 0;
        return `<section class="card wcard ${ch ? 'fixed' : ''} ${hid ? 'dim' : ''}" data-w="${w.id}" data-cw="${cw}" style="--cw:${cw};--cwm:${Math.max(6, cw)};${ch ? `height:${ch}px;` : ''}">
          <div class="card-h" ${editing ? 'data-move' : ''}><h3>${editing ? `<span class="grip">${icon('grip')}</span>` : ''}${icon(w.icon)}${esc(t(w.id === 'stock' && App.usageMode() ? 'w_usage' : 'w_' + w.id))}</h3>${!editing && w.id === 'stock' && App.usageMode() && !hid ? `<button class="iconbtn sm" data-ucfg aria-expanded="false" title="${esc(t('usageLook'))}" aria-label="${esc(t('usageLook'))}">${icon('settings')}</button>` : ''}${editing ? `<div class="row"><button class="iconbtn sm" data-up title="${esc(t('moveUp'))}">${icon('chevU')}</button><button class="iconbtn sm" data-down title="${esc(t('moveDown'))}">${icon('chevD')}</button><button class="iconbtn sm" data-hide title="${esc(hid ? t('show') : t('hide'))}">${icon(hid ? 'eyeOff' : 'eye')}</button></div>` : ''}</div>
          <div class="wbody">${editing && hid ? `<p class="muted sm">${esc(t('hiddenCard'))}</p>` : W[w.id]()}</div>
          ${editing ? `<span class="wr wr-e" data-rs="e"></span><span class="wr wr-s" data-rs="s"></span><span class="wr wr-se" data-rs="se" title="${esc(t('dragResize'))}">${icon('resize')}</span>` : ''}</section>`;
      }).join('') + (editing ? `<div class="wide wfoot row center" style="--cw:12;--cwm:12"><span class="muted sm">${esc(t(LK() === 'ph' ? 'dashEditHintP' : 'dashEditHint'))}</span></div>` : '');
      wire();
      fitRows();
      if (RO) { RO.disconnect(); RO.observe(box); $$('.wcard', box).forEach(c => RO.observe(c)); }
      requestAnimationFrame(() => requestAnimationFrame(() => { box.style.minHeight = ''; }));
      const mb = $('[data-dmap]', box);
      if (mb) {
        if (!D.host) { D.host = document.createElement('div'); D.host.className = 'mapbox dashmap'; }
        mb.replaceWith(D.host);
        if (!mapApi) mapApi = DPMap.treeMap(D.host, {showLocate: false, popup: tr => PC.treePopup(tr, D.ctx || {}), onStat: s => { if (!D.trees) return; D.stat = t('mapStat', {n: fmt.n(s.located), r: s.red}); const x = $('[data-mapstat]', box); if (x) x.textContent = D.stat; }});
        if (D.site !== site) {
          if (D.site === undefined) mapApi.map.on('moveend', () => { if (D.site && D.trees) { const c = mapApi.map.getCenter(); MEMO[D.site] = {...MEMO[D.site], view: {c: [c.lat, c.lng], z: mapApi.map.getZoom()}}; } });
          D.site = site; if (D.stopT) D.stopT(); if (D.ctx && D.ctx.stop) D.ctx.stop();
          const m = MEMO[site] || {}; D.trees = PC.treesNow(site) || m.trees || null; D.ctxNow = m.ctx || null; D.stat = m.stat || '';
          // same garden seen before in this visit: open exactly where it was, with no zoom animation
          D.fit = !m.view; if (m.view) mapApi.map.setView(m.view.c, m.view.z, {animate: false});
          D.stopT = PC.liveTrees(site, l => { D.trees = l; MEMO[site] = {...MEMO[site], trees: l}; draw(); });
          D.ctx = PC.siteCtx(site, c => { D.ctx = c; D.ctxNow = c; MEMO[site] = {...MEMO[site], ctx: c}; draw(); });
        }
        mapApi.invalidate();
        // until this garden's trees are known, keep what is shown (no blank map, no 0)
        if (D.trees) mapApi.setData({trees: D.trees, blocks: App.blocksOf(site), ctx: D.ctxNow || {}});
        if (D.trees && D.stat) MEMO[site] = {...MEMO[site], stat: D.stat};
        if (D.fit && D.trees && D.trees.length) { D.fit = false; setTimeout(() => mapApi.fit(), 80); }
        const x = $('[data-mapstat]', box); if (x && D.stat) x.textContent = D.stat;
      }
    }
    App.keep(() => mapApi && mapApi.destroy());
    const phone = () => LK() === 'ph';
    // each card takes as many 8px grid rows as its height needs, so cards of any height pack without gaps
    function fitRows() {
      // all heights are read first and written after, so the page is laid out once, not once per card
      const cs = $$('.wcard,.wfoot', box), hs = cs.map(c => c.classList.contains('fixed') ? parseFloat(c.style.height) || c.offsetHeight : c.scrollHeight || c.offsetHeight);
      cs.forEach((c, i) => { const v = 'span ' + Math.max(1, Math.ceil((hs[i] + GAP) / ROW)); if (c.style.gridRowEnd !== v) c.style.gridRowEnd = v; });
    }
    function afterResize() { fitRows(); if (mapApi) mapApi.invalidate(); }
    // every card is watched too: a card that grows after it was placed (a longer list, a chart filled in) gets its room
    // again, so the next card never sits on top of it
    if (window.ResizeObserver) { RO = new ResizeObserver(() => { clearTimeout(RO.t); RO.t = setTimeout(afterResize, 60); }); RO.observe(box); App.keep(() => RO.disconnect()); }
    const onWin = () => afterResize(); window.addEventListener('resize', onWin); App.keep(() => window.removeEventListener('resize', onWin));
    let dragOn = false, endDrag = null, redrawLater = false;
    // nothing from a drag may stay on screen: stop it when the page is left
    const dropLeftovers = () => { if (endDrag) endDrag(true); $$('.wghost').forEach(g => g.parentNode.removeChild(g)); document.documentElement.classList.remove('wdragging'); };
    App.keep(dropLeftovers);
    const scrollParent = n => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p; } return document.scrollingElement || document.documentElement; };
    function wire() {
      $$('[data-go]', box).forEach(b => b.onclick = () => App.go(b.dataset.go, {site: b.dataset.site, tab: b.dataset.p}));
      $$('[data-prob]', box).forEach(b => b.onclick = () => problemDetail(probs.find(x => x.id === b.dataset.prob)));
      $$('[data-task]', box).forEach(b => b.onclick = () => App.go('task', {id: b.dataset.task}));
      $$('.hbar2[data-k]', box).forEach(b => b.onclick = () => App.go('yield', {site: b.dataset.k}));
      wireUsage($('[data-w="stock"] .wbody', box));
      wireMeas($('[data-w="measure"] .wbody', box));
      if (!editing) return;
      const move = (id, d) => { const o = order().slice(), i = o.indexOf(id), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; pref.order = o; save(); draw(); };
      $$('[data-w]', box).forEach(c => {
        const id = c.dataset.w;
        c.querySelector('[data-up]').onclick = () => move(id, -1);
        c.querySelector('[data-down]').onclick = () => move(id, 1);
        c.querySelector('[data-hide]').onclick = () => { pref.hidden = pref.hidden.includes(id) ? pref.hidden.filter(x => x !== id) : [...pref.hidden, id]; save(); draw(); };
        // move: grab the title bar (or, with a mouse, anywhere on the card; on a touch screen hold the card a moment).
        // The card follows the finger 1:1, a blue "drop here" box shows exactly where it will land, other cards slide out of the way.
        c.onpointerdown = e => {
          if (e.button > 0 || dragOn || e.target.closest('button,a,input,select,textarea,[data-rs]')) return;
          const onHead = !!e.target.closest('[data-move]'), touch = e.pointerType === 'touch';
          const x0 = e.clientX, y0 = e.clientY, pid = e.pointerId;
          const L1 = [];
          const on = (n, ev, f, o) => { n.addEventListener(ev, f, o); L1.push([n, ev, f, o]); };
          const offAll = () => { while (L1.length) { const [n, ev, f, o] = L1.pop(); n.removeEventListener(ev, f, o); } };
          // before the drag starts, listen on the whole window (the card may lose the finger once it moves in the page)
          const mine = ev => ev.pointerId === pid;
          if (onHead || !touch) {
            // start after a few pixels, so a plain click still works
            e.preventDefault();
            on(window, 'pointermove', ev => { if (mine(ev) && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) { offAll(); begin(x0, y0, ev); } }, true);
            on(window, 'pointerup', ev => { if (mine(ev)) offAll(); }, true); on(window, 'pointercancel', ev => { if (mine(ev)) offAll(); }, true);
            return;
          }
          // touch on the card body: the page may scroll; a still finger for 350ms starts the drag
          let tm = setTimeout(() => { tm = 0; offAll(); if (navigator.vibrate) navigator.vibrate(12); begin(x0, y0); }, 350);
          const stop = () => { if (tm) { clearTimeout(tm); tm = 0; } offAll(); };
          on(window, 'pointermove', ev => { if (mine(ev) && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) stop(); }, true);
          on(window, 'pointerup', ev => { if (mine(ev)) stop(); }, true); on(window, 'pointercancel', ev => { if (mine(ev)) stop(); }, true);

          function begin(sx, sy, first) {
            dragOn = true;
            const r = c.getBoundingClientRect(), dx = sx - r.left, dy = sy - r.top;
            const ghost = c.cloneNode(true); ghost.classList.add('wghost'); ghost.removeAttribute('data-w');
            Object.assign(ghost.style, {width: r.width + 'px', height: r.height + 'px', left: '0px', top: '0px', transform: `translate3d(${r.left}px,${r.top}px,0)`});
            $$('[data-rs]', ghost).forEach(x => x.parentNode.removeChild(x));
            document.body.appendChild(ghost);
            c.classList.add('wph'); box.classList.add('moving'); document.documentElement.classList.add('wdragging');
            const tag = document.createElement('div'); tag.className = 'wph-tag'; tag.innerHTML = `${icon('grid')}<span>${esc(t('dropHere'))}</span>`; c.appendChild(tag);
            let px = sx, py = sy, raf = 0, ended = false;
            const scroller = scrollParent(box), winScroll = scroller === document.scrollingElement || scroller === document.documentElement;
            // the area where the finger can be: below the top bar, above the bottom bar (phones)
            const area = () => {
              const sr = winScroll ? {top: 0, bottom: innerHeight} : scroller.getBoundingClientRect();
              let top = Math.max(0, sr.top), bottom = Math.min(innerHeight, sr.bottom);
              const dock = document.querySelector('.dock'); if (dock && dock.offsetHeight) bottom = Math.min(bottom, dock.getBoundingClientRect().top);
              const head = document.querySelector('.topbar,.top'); if (winScroll && head && getComputedStyle(head).position === 'fixed') top = Math.max(top, head.getBoundingClientRect().bottom);
              return {top, bottom};
            };
            const frame = () => {
              raf = 0;
              ghost.style.transform = `translate3d(${px - dx}px,${py - dy}px,0) rotate(.6deg) scale(1.02)`;
              // near the top or bottom edge the page scrolls by itself, faster the closer the finger is to the edge
              const a = area(), edge = Math.min(110, (a.bottom - a.top) / 4); let sp = 0;
              if (py < a.top + edge) sp = -Math.ceil(Math.min(1, (a.top + edge - py) / edge) * 22);
              else if (py > a.bottom - edge) sp = Math.ceil(Math.min(1, (py - (a.bottom - edge)) / edge) * 22);
              if (sp) {
                const before = winScroll ? scrollY : scroller.scrollTop;
                if (winScroll) window.scrollBy(0, sp); else scroller.scrollTop += sp;
                if ((winScroll ? scrollY : scroller.scrollTop) === before) sp = 0; // at the end already
              }
              place();
              if (sp && !ended) raf = requestAnimationFrame(frame);
            };
            const kick = () => { if (!raf && !ended) raf = requestAnimationFrame(frame); };
            function place() {
              const cards = $$('[data-w]', box).filter(x => x !== c);
              if (!cards.length) return;
              const bw = box.getBoundingClientRect().width;
              let best = null, bd = Infinity;
              for (const x of cards) {
                const q = x.getBoundingClientRect();
                const ddx = px < q.left ? q.left - px : px > q.right ? px - q.right : 0, ddy = py < q.top ? q.top - py : py > q.bottom ? py - q.bottom : 0;
                const d = ddx * ddx + ddy * ddy; if (d < bd) { bd = d; best = {x, q}; }
              }
              const {x, q} = best, wide = q.width > bw * 0.6;
              const before = py < q.top || (py <= q.bottom && (wide ? py < q.top + q.height / 2 : px < q.left + q.width / 2));
              if (before ? x.previousElementSibling === c : x.nextElementSibling === c) return; // already there
              flip(() => box.insertBefore(c, before ? x : x.nextSibling));
            }
            function flip(change) {
              // the other cards glide to their new place, no jumping
              const els = $$('[data-w]', box), r0 = new Map(els.map(x => [x, x.getBoundingClientRect()]));
              change();
              els.forEach(x => {
                if (x === c) return;
                const a = r0.get(x), b2 = x.getBoundingClientRect(), mx = a.left - b2.left, my = a.top - b2.top;
                if (!mx && !my) return;
                x.style.transition = 'none'; x.style.transform = `translate(${mx}px,${my}px)`;
                requestAnimationFrame(() => { x.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; x.style.transform = ''; clearTimeout(x._ft); x._ft = setTimeout(() => { x.style.transition = ''; }, 260); });
              });
            }
            const clean = () => {
              if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
              if (tag.parentNode) tag.parentNode.removeChild(tag);
              c.classList.remove('wph'); box.classList.remove('moving'); document.documentElement.classList.remove('wdragging');
              dragOn = false; if (endDrag === finish) endDrag = null;
            };
            // finish(true): stop at once (page left, Done pressed, data redrawn); finish(): drop with a short glide
            function finish(now) {
              if (ended) return; ended = true;
              offAll(); if (raf) cancelAnimationFrame(raf); raf = 0;
              const seen = $$('[data-w]', box).map(x => x.dataset.w); pref.order = [...seen, ...order().filter(x => !seen.includes(x))]; save();
              if (now === true || !c.isConnected) { clean(); return; }
              const q = c.getBoundingClientRect();
              ghost.style.transition = 'transform .2s cubic-bezier(.2,.8,.2,1), box-shadow .2s';
              ghost.style.transform = `translate3d(${q.left}px,${q.top}px,0)`; ghost.classList.add('settle');
              setTimeout(() => { clean(); afterResize(); if (redrawLater) { redrawLater = false; draw(); } }, 210);
            }
            endDrag = finish;
            // follow the finger or mouse on the whole window: moving the card in the page can make the card itself lose it
            const pos = (x, y) => { px = x; py = y; kick(); };
            on(window, 'pointermove', ev => { if (mine(ev)) pos(ev.clientX, ev.clientY); }, true);
            on(window, 'pointerup', ev => { if (mine(ev)) finish(); }, true);
            // a touch pointer can be "cancelled" by the browser while the finger is still down; the touch events below decide then
            on(window, 'pointercancel', ev => { if (mine(ev) && !touch) finish(); }, true);
            on(document, 'touchmove', ev => { if (ev.cancelable) ev.preventDefault(); const tt = ev.touches[0]; if (tt) pos(tt.clientX, tt.clientY); }, {passive: false, capture: true});
            on(document, 'touchend', ev => { if (!ev.touches.length) finish(); }, true);
            on(document, 'touchcancel', () => finish(), true);
            on(window, 'blur', () => finish());
            on(document, 'visibilitychange', () => { if (document.hidden) finish(); });
            if (first) { px = first.clientX; py = first.clientY; }
            kick();
          }
        };
        // resize: right edge = width, bottom edge = height, corner = both. Double-click the corner for automatic height.
        $$('[data-rs]', c).forEach(g => {
          g.onpointerdown = e => {
            e.preventDefault(); e.stopPropagation(); g.setPointerCapture(e.pointerId); c.classList.add('resizing');
            const mode = g.dataset.rs, r0 = c.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, gw = box.clientWidth, colW = (gw - GAP * (COLS - 1)) / COLS, one = phone();
            const w0 = +c.dataset.cw; let nw = w0, nh = (sizes()[id] || {}).h || 0;
            g.onpointermove = ev => {
              if (mode !== 's' && !one) { nw = Math.min(COLS, Math.max(MIN_W, Math.round((r0.width + ev.clientX - x0 + GAP) / (colW + GAP)))); c.style.setProperty('--cw', nw); c.style.setProperty('--cwm', Math.max(6, nw)); c.dataset.cw = nw; }
              if (mode !== 'e') { nh = Math.max(MIN_H, Math.round((r0.height + ev.clientY - y0) / ROW) * ROW); c.style.height = nh + 'px'; c.classList.add('fixed'); }
              fitRows();
            };
            g.onpointerup = g.onpointercancel = () => {
              g.onpointermove = g.onpointerup = g.onpointercancel = null; c.classList.remove('resizing');
              lay().size = {...sizes(), [id]: {w: nw, h: nh || null}}; save(); afterResize();
            };
          };
          if (g.dataset.rs === 'se') g.ondblclick = () => { lay().size = {...sizes(), [id]: {w: +c.dataset.cw, h: null}}; save(); draw(); };
        });
      });
    }
    $('[data-reset]', el).onclick = async () => { if (!await DPUI.ask(t('resetLayoutAsk'), {ok: t('resetLayout')})) return; const k = LK(); pref.lay = {...pref.lay, [k]: {size: {}}}; pref.hidden = []; pref.order = WIDGETS.map(w => w.id); DP.ls.set(LAY_KEY, JSON.stringify(pref)); DPStore.set('prefs', uid, {dash: {...pref, lay: {[k]: DPStore.del()}}}); draw(); toast(t('layoutReset')); };
    // crossing between phone and big-screen width switches to that layout
    let lk0 = LK(); const onBp = () => { if (LK() !== lk0) { lk0 = LK(); draw(); } }; window.addEventListener('resize', onBp); App.keep(() => window.removeEventListener('resize', onBp));
    draw();
  }});
})();
