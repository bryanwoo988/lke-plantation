// Dashboard: cards each person can reorder, hide and bring back (saved to their account).
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, empty, pill, toast} = DPUI;
  const L = DPLogic;
  const WIDGETS = [
    {id: 'kpis', icon: 'gauge', wide: true},
    {id: 'today', icon: 'tasks'},
    {id: 'review', icon: 'review'},
    {id: 'map', icon: 'map'},
    {id: 'season', icon: 'fruit'},
    {id: 'problems', icon: 'bug'},
    {id: 'rank', icon: 'trophy'},
    {id: 'measure', icon: 'gauge', wide: true},
    {id: 'stock', icon: 'box'},
    {id: 'news', icon: 'megaphone'},
  ];
  App.page('dash', {title: 'nav_dash', icon: 'dash', render(el) {
    const uid = App.user.uid;
    let pref = {order: WIDGETS.map(w => w.id), hidden: []}, editing = false, site = App.site();
    let tasks = [], probs = [], reviews = [], meas = [], moves = [], news = [], seasons = {}, mapApi = null;
    const D = {};
    el.innerHTML = `<div class="dash-h"><div><h1>${esc(t('helloName', {n: App.user.name.split(' ')[0]}))}</h1><p class="muted">${esc(fmt.day(DP.today()))}</p></div>
      <div class="row">${App.siteSel(site)}<button class="btn line" data-edit>${icon('grid')}<span>${esc(t('customize'))}</span></button></div></div><div class="dash" data-dash></div>`;
    const box = $('[data-dash]', el);
    App.keep(DPStore.watchDoc('prefs', uid, d => { if (d && d.dash) { pref = {order: d.dash.order || pref.order, hidden: d.dash.hidden || []}; WIDGETS.forEach(w => { if (!pref.order.includes(w.id)) pref.order.push(w.id); }); } draw(); }));
    $('select[data-site]', el).onchange = e => { site = e.target.value; App.setSite(site); loadSite(); draw(); };
    $('[data-edit]', el).onclick = () => { editing = !editing; $('[data-edit] span', el).textContent = editing ? t('done') : t('customize'); $('[data-edit]', el).classList.toggle('primary', editing); draw(); };
    const save = () => DPStore.set('prefs', uid, {dash: pref});

    // ---- data ----
    App.watch('tasks', TaskOps.query(DP.addDays(DP.today(), -120), DP.addDays(DP.today(), 7)), l => { tasks = l.filter(x => x.status !== 'cancelled'); draw(); });
    App.watch('problems', App.isMgmt() ? {where: [['status', 'in', ['open', 'seen']]]} : {where: [['site', 'in', App.mySites().slice(0, 30)]]}, l => { probs = l.filter(x => x.status !== 'resolved').sort((a, b) => b.at - a.at); draw(); });
    if (App.can('trees')) App.watch('reviews', {where: [['status', '==', 'open']]}, l => { reviews = App.isMgmt() ? l : l.filter(x => App.mySites().includes(x.site)); draw(); });
    App.watch('announcements', {order: ['at', 'desc'], limit: 5}, l => { news = l; draw(); });
    if (App.can('stock')) App.watch('stockMoves', {}, l => { moves = l; draw(); });
    let measUn = null;
    function loadSite() { if (measUn) measUn(); measUn = App.watch('measurements', {where: [['site', '==', site]], order: ['date', 'desc'], limit: 200}, l => { meas = l.filter(x => !x.deleted); draw(); }); }
    loadSite();
    Promise.all(App.mySites().map(async s => [s, await PC.seasons(s)])).then(l => { seasons = Object.fromEntries(l); draw(); });
    App.onData(() => draw());

    // ---- cards ----
    const today = DP.today();
    const W = {
      kpis() {
        const td = tasks.filter(x => x.date === today), done = td.filter(x => ['submitted', 'approved'].includes(x.status)).length;
        const wait = tasks.filter(x => x.status === 'submitted').length;
        const m = PC.monthOf(), harv = tasks.filter(x => x.type === 'harvest' && x.date.startsWith(m)).reduce((a, x) => a + L.entryList(x).reduce((b, e) => b + (+e.count || 0), 0), 0);
        return `<div class="kpis">
          <button class="kpi" data-go="tasks"><small>${icon('tasks')}${esc(t('todayTasks'))}</small><b class="num">${done}<small>/${td.length}</small></b><div class="progress"><i style="width:${td.length ? done / td.length * 100 : 0}%"></i></div></button>
          <button class="kpi ${wait ? 'warn' : ''}" data-go="tasks" data-p="flagged"><small>${icon('review')}${esc(t('waitingReview'))}</small><b class="num">${wait}</b></button>
          <button class="kpi ${probs.length ? 'bad' : ''}" data-go="problems"><small>${icon('bug')}${esc(t('openProblems'))}</small><b class="num">${probs.length}</b></button>
          <button class="kpi" data-go="yield"><small>${icon('fruit')}${esc(t('harvestedThisMonth'))}</small><b class="num">${fmt.n(harv)}</b></button></div>`;
      },
      today() {
        const td = tasks.filter(x => x.date === today);
        const by = {}; td.forEach(x => (by[x.site] = by[x.site] || []).push(x));
        const sites = Object.keys(by).sort((a, b) => App.mySites().indexOf(a) - App.mySites().indexOf(b));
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
        const rows = App.mySites().map(s => {
          const cs = PC.currentSeason(seasons[s] || []); if (!cs) return null;
          const l = tasks.filter(x => x.site === s && x.date >= cs.start && (x.type === 'tie' || x.type === 'harvest'));
          const sum = ty => l.filter(x => x.type === ty).reduce((a, x) => a + L.entryList(x).reduce((b, e) => b + (+e.count || 0), 0), 0);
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
      measure() {
        const items = (App.settings.measureItems || []).filter(i => i.onDash);
        if (!items.length) return empty('gauge', t('noDashMeasure'), t('noDashMeasureHint'));
        if (!meas.length) return empty('gauge', t('noReadings', {s: App.siteName(site)}));
        const blocks = App.blocksOf(site);
        return `<div class="mgrid">${items.map(it => {
          const series = blocks.map(b => ({name: b.name, pts: meas.filter(r => r.block === b.id && r.values && r.values[it.id] != null && r.values[it.id] !== '').map(r => ({x: Date.parse(r.date), y: +r.values[it.id]}))})).filter(s => s.pts.length);
          return `<div><div class="mg-h"><b>${esc(it.name)}</b>${it.unit ? `<small>${esc(it.unit)}</small>` : ''}${it.min != null || it.max != null ? `<span class="muted sm">${esc(t('normalRange'))} ${it.min ?? '…'}–${it.max ?? '…'}</span>` : ''}</div>${series.length ? PC.lineChart(series, {band: {min: it.min, max: it.max}, h: 170, unit: it.unit || ''}) : `<p class="muted sm">${esc(t('noData'))}</p>`}</div>`;
        }).join('')}</div>`;
      },
      stock() {
        const bal = L.stockBalance(moves, App.stockItems), low = App.stockItems.filter(i => i.low != null && i.low !== '' && bal[i.id] <= +i.low);
        if (!App.stockItems.length) return empty('box', t('noStockItems'), '', `<button class="btn sm primary" data-go="stock">${esc(t('nav_stock'))}</button>`);
        return low.length ? `<div class="list">${low.map(i => `<button class="li tap" data-go="stock"><span class="l-ic amber">${icon('box')}</span><span class="l-main"><b>${esc(i.name)}</b><small>${esc(t('lowAt', {n: i.low, u: i.unit || ''}))}</small></span><b class="num bad">${fmt.n(bal[i.id])} ${esc(i.unit || '')}</b></button>`).join('')}</div>` : empty('check', t('stockOk'));
      },
      news() { return news.length ? `<div class="list">${news.slice(0, 3).map(n => `<div class="li"><span class="l-ic brand">${icon('megaphone')}</span><span class="l-main"><b>${esc(n.title || '')}</b><small>${esc(n.text || '').slice(0, 90)} · ${esc(fmt.ago(n.at))}</small></span></div>`).join('')}</div>` : empty('megaphone', t('noNews'), '', App.can('people') ? `<button class="btn sm line" data-go="news">${esc(t('nav_news'))}</button>` : ''); },
    };
    const allowedW = w => ({review: App.can('review'), problems: App.can('problems'), rank: App.can('reports'), season: App.can('reports'), stock: App.can('stock'), measure: App.can('measure'), map: App.can('trees')}[w.id] ?? true);
    let dtm; function draw() { clearTimeout(dtm); dtm = setTimeout(draw0, 40); }
    function draw0() {
      const ws = pref.order.map(id => WIDGETS.find(w => w.id === id)).filter(w => w && allowedW(w) && (editing || !pref.hidden.includes(w.id)));
      box.classList.toggle('editing', editing);
      box.innerHTML = ws.map(w => {
        const hid = pref.hidden.includes(w.id);
        return `<section class="card wcard ${w.wide ? 'wide' : ''} ${hid ? 'dim' : ''}" data-w="${w.id}" ${editing ? 'draggable="true"' : ''}>
          <div class="card-h"><h3>${icon(w.icon)}${esc(t('w_' + w.id))}</h3>${editing ? `<div class="row"><button class="iconbtn sm" data-up title="${esc(t('moveUp'))}">${icon('chevU')}</button><button class="iconbtn sm" data-down title="${esc(t('moveDown'))}">${icon('chevD')}</button><button class="iconbtn sm" data-hide title="${esc(hid ? t('show') : t('hide'))}">${icon(hid ? 'eyeOff' : 'eye')}</button><span class="grip">${icon('grip')}</span></div>` : ''}</div>
          ${editing && hid ? `<p class="muted sm">${esc(t('hiddenCard'))}</p>` : W[w.id]()}</section>`;
      }).join('') + (editing ? `<div class="wide row center"><button class="btn ghost" data-reset>${icon('refresh')}${esc(t('resetLayout'))}</button></div>` : '');
      wire();
      const mb = $('[data-dmap]', box);
      if (mb) {
        if (!D.host) { D.host = document.createElement('div'); D.host.className = 'mapbox dashmap'; }
        mb.replaceWith(D.host);
        if (!mapApi) mapApi = DPMap.treeMap(D.host, {showLocate: false, popup: tr => PC.treePopup(tr, D.ctx || {}), onStat: s => { D.stat = t('mapStat', {n: fmt.n(s.located), r: s.red}); const x = $('[data-mapstat]', box); if (x) x.textContent = D.stat; }});
        if (D.site !== site) { D.site = site; if (D.stopT) D.stopT(); if (D.ctx && D.ctx.stop) D.ctx.stop(); D.trees = []; D.fit = true; D.stopT = PC.liveTrees(site, l => { D.trees = l; draw(); }); D.ctx = PC.siteCtx(site, c => { D.ctx = c; draw(); }); }
        mapApi.invalidate();
        mapApi.setData({trees: D.trees || [], blocks: App.blocksOf(site), ctx: D.ctx || {}});
        if (D.fit && (D.trees || []).length) { D.fit = false; setTimeout(() => mapApi.fit(), 80); }
        const x = $('[data-mapstat]', box); if (x && D.stat) x.textContent = D.stat;
      }
    }
    App.keep(() => mapApi && mapApi.destroy());
    function wire() {
      $$('[data-go]', box).forEach(b => b.onclick = () => App.go(b.dataset.go, {site: b.dataset.site, tab: b.dataset.p}));
      $$('[data-prob]', box).forEach(b => b.onclick = () => problemDetail(probs.find(x => x.id === b.dataset.prob)));
      $$('[data-task]', box).forEach(b => b.onclick = () => App.go('task', {id: b.dataset.task}));
      $$('.hbar2[data-k]', box).forEach(b => b.onclick = () => App.go('yield', {site: b.dataset.k}));
      if (!editing) return;
      const move = (id, d) => { const o = pref.order, i = o.indexOf(id), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; save(); draw(); };
      $$('[data-w]', box).forEach(c => {
        const id = c.dataset.w;
        c.querySelector('[data-up]').onclick = () => move(id, -1);
        c.querySelector('[data-down]').onclick = () => move(id, 1);
        c.querySelector('[data-hide]').onclick = () => { pref.hidden = pref.hidden.includes(id) ? pref.hidden.filter(x => x !== id) : [...pref.hidden, id]; save(); draw(); };
        c.ondragstart = e => { e.dataTransfer.setData('text/plain', id); c.classList.add('dragging'); };
        c.ondragend = () => c.classList.remove('dragging');
        c.ondragover = e => { e.preventDefault(); c.classList.add('over'); };
        c.ondragleave = () => c.classList.remove('over');
        c.ondrop = e => { e.preventDefault(); const from = e.dataTransfer.getData('text/plain'); if (!from || from === id) return; const o = pref.order.filter(x => x !== from); o.splice(o.indexOf(id), 0, from); pref.order = o; save(); draw(); };
      });
      const r = $('[data-reset]', box); if (r) r.onclick = () => { pref = {order: WIDGETS.map(w => w.id), hidden: []}; save(); draw(); toast(t('layoutReset')); };
    }
    draw();
  }});
})();
