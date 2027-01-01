// Worker app home: today's and tomorrow's work in big cards, announcements, quick actions.
// Managers see their gardens' progress, work waiting for checking and open problems on top.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, empty, pill} = DPUI;
  const L = DPLogic;
  const ACT = {todo: 'startWork', doing: 'continueWork', returned: 'fixWork', submitted: 'viewWork', approved: 'viewWork'};

  const bigCard = tk => {
    const ty = App.typeOf(tk.type), n = L.treeCount(tk), ret = tk.status === 'returned';
    return `<button class="taskcard ${ret ? 'ret' : ''} st-${tk.status}" data-work="${esc(tk.id)}">
      <span class="tc-ic">${icon(ty.icon || 'tasks')}</span>
      <span class="tc-b"><b>${esc(App.typeName(tk.type))}</b><small>${esc(App.taskSiteNames(tk))}${tk.block ? ' · ' + esc(App.blockName(tk.block)) : tk.kind === 'block' ? ' · ' + esc(t('wholeSite')) : ''}</small>
        ${ret && tk.review && tk.review.reason ? `<span class="tc-note">${icon('undo')}${esc(PC.reasonTr(tk.review) || tk.review.reason)}</span>` : tk.note ? `<span class="tc-note">${PC.noteTr(tk) ? PC.noteHtml(tk, {full: false}) : esc(tk.note)}</span>` : (tk.planTrees || []).length ? `<span class="tc-note">${icon('tree')}${esc(PC.treeRange(tk.planTrees))}</span>` : ''}
        <span class="tc-m">${tk.date > DP.today() ? `<span class="pill blue">${icon('cal')}${esc(t('startsOn', {d: PC.dayLabel(tk.date)}))}</span>` : ''}${PC.timePill(tk)}${PC.statusPill(tk.status, true)}${L.multiDay(tk) && !['submitted', 'approved'].includes(tk.status) ? `<span class="pill">${icon('cal')}${esc(t('dueOn', {d: PC.dayLabel(L.dueOf(tk))}))}</span>` : ''}${ty.kind === 'tree' && n ? `<span class="pill">${icon('tree')}${n}</span>` : ''}${(tk.assignees || []).length > 1 ? PC.people(tk.assignees) : ''}</span></span>
      <span class="tc-go">${esc(t(ACT[tk.status] || 'viewWork'))}${icon('chevR')}</span></button>`;
  };
  PC.bigTaskCard = bigCard;

  // menu counts, watched while the app is open (the home page also counts them, the same way, for its own cards)
  App.badgeWatch = () => {
    const me = App.user.uid, today = DP.today(), subs = [];
    subs.push(DPStore.watch('tasks', l => { const d = DP.today(); App.badge('home', l.filter(x => ['todo', 'doing', 'returned'].includes(x.status) && x.date <= d).length); },
      {noRows: true, where: [['assignees', 'array-contains', me], ['date', '>=', DP.addDays(today, -L.MAX_DAYS)], ['date', '<=', DP.addDays(today, 120)]]}));
    if (App.isManager()) {
      subs.push(DPStore.watch('tasks', l => App.badge('tasks', l.length), {noRows: true, where: [['status', '==', 'submitted'], ...(App.isMgmt() ? [] : [['site', 'in', App.siteIn()]])]}));
      subs.push(DPStore.watch('problems', l => { const my = App.mySites(); App.badge('problems', l.filter(x => my.includes(x.site)).length); }, {where: [['status', '==', 'open']]}));
    }
    return subs;
  };
  App.page('home', {title: 'nav_home', icon: 'home', render(el, p) {
    const mgr = App.isManager(), me = App.user.uid, today = DP.today(), tmr = DP.addDays(today, 1);
    let mine = [], all = [], news = [], probs = [], reviews = 0;
    el.innerHTML = `<div class="hello"><div><h1>${esc(t('helloName', {n: DP.firstName(App.user.name)}))}</h1><p>${esc(fmt.day(today))}</p></div>${DPUI.refreshBtn()}${DPUI.av(App.user, 'lg')}</div>${App.syncLine()}<div data-body><div class="loading"><div class="spin"></div></div></div>`;
    // my own work (managers can be given work too)
    App.watch('tasks', {noRows: true, where: [['assignees', 'array-contains', me], ['date', '>=', DP.addDays(today, -L.MAX_DAYS)], ['date', '<=', DP.addDays(today, 120)]]}, l => { mine = l.filter(x => x.status !== 'cancelled'); draw(); });
    if (mgr) {
      TaskOps.watch(DP.addDays(today, -L.MAX_DAYS), tmr, l => { all = l.filter(x => x.status !== 'cancelled'); draw(); }, {noRows: true});
      App.watch('tasks', {noRows: true, where: [['status', '==', 'submitted'], ...(App.isMgmt() ? [] : [['site', 'in', App.siteIn()]])]}, l => { reviews = l.length; App.badge('tasks', l.length); draw(); });
      App.watch('problems', {where: [['status', '==', 'open']]}, l => { const my = App.mySites(); probs = l.filter(x => my.includes(x.site)); App.badge('problems', probs.length); draw(); });   // open ones only (resolved ones pile up over the years)
    }
    App.watch('announcements', {order: ['at', 'desc'], limit: 10}, l => { news = mineNews(l).filter(n => n.pin || Date.now() - n.at < 7 * 864e5); draw(); });
    const rain = window.DPRainLog ? DPRainLog.homeCard(() => draw()) : () => '';   // 填雨量, for the people it is switched on for
    App.onData(draw);
    if (p && p.rain) { const sd = p.rain; App.markHere({rain: ''}); let once = false; App.onData(() => { if (once || !App.sites.length || !el.isConnected) return; once = true; if (window.DPRainLog) DPRainLog.daySheet(sd); }); }   // a rain notice was opened
    let dtm; function draw() { clearTimeout(dtm); dtm = setTimeout(draw0, 30); }
    function draw0() {
      const open = mine.filter(x => ['todo', 'doing', 'returned'].includes(x.status));
      const now = open.filter(x => x.date <= today || x.status !== 'todo').sort((a, b) => (b.status === 'returned') - (a.status === 'returned') || (b.status === 'doing') - (a.status === 'doing') || (L.timeState(b) === 'overdue') - (L.timeState(a) === 'overdue') || L.dueOf(a).localeCompare(L.dueOf(b)));
      const later = mine.filter(x => x.date > today && x.status === 'todo').sort((a, b) => a.date.localeCompare(b.date)); // work that starts on a later day
      const doneToday = mine.filter(x => x.date === today && ['submitted', 'approved'].includes(x.status));
      let h = '';
      if (news.length) h += `<div class="stack gapb">${news.slice(0, 2).map(n => `<button class="card news-c tap" data-go="news">${PC.newsCard(n)}</button>`).join('')}</div>`;
      h += rain();
      if (mgr) {
        const td = all.filter(x => L.inRange(x, today, today)), by = {};
        td.forEach(x => DPLogic.taskSites(x).forEach(s => (by[s] = by[s] || []).push(x)));   // work in several gardens shows under each
        h += `<div class="kpis three gapb"><button class="kpi ${reviews ? 'warn' : ''}" data-go="tasks"><small>${icon('review')}${esc(t('waitingReview'))}</small><b class="num">${reviews}</b></button>
          <button class="kpi ${probs.length ? 'bad' : ''}" data-go="problems"><small>${icon('bug')}${esc(t('openProblems'))}</small><b class="num">${probs.length}</b></button>
          <button class="kpi" data-go="tasks"><small>${icon('tasks')}${esc(t('todayTasks'))}</small><b class="num">${td.filter(x => ['submitted', 'approved'].includes(x.status)).length}<small>/${td.length}</small></b></button></div>
          <div class="card"><div class="card-h"><h3>${icon('tasks')}${esc(t('todayProgress'))}</h3><button class="btn sm primary" data-go="newtask">${icon('plus')}${esc(t('newTask'))}</button></div>
          ${Object.keys(by).length ? Object.entries(by).map(([s, l]) => { const d = l.filter(x => ['submitted', 'approved'].includes(x.status)).length, doing = l.filter(x => x.status === 'doing').length; return `<button class="hbar tap" data-go="tasks"><span><b>${esc(App.siteName(s))}</b><small>${esc(t('doneOfN', {d, n: l.length}))}${doing ? ' · ' + esc(t('nDoing', {n: doing})) : ''}</small></span><div class="track"><i style="width:${d / l.length * 100}%"></i><i class="b2" style="width:${doing / l.length * 100}%"></i></div></button>`; }).join('') : empty('tasks', t('noTasksToday'))}</div>`;
      }
      if (now.length || !mgr) h += `<div class="sec-h"><h2>${esc(t('myWorkToday'))}</h2>${doneToday.length ? `<span class="pill green">${icon('check')}${esc(t('nDone', {n: doneToday.length}))}</span>` : ''}</div>` +
        (now.length ? `<div class="stack">${now.map(bigCard).join('')}</div>` : `<div class="card">${empty(doneToday.length ? 'check' : 'sun', doneToday.length ? t('allDoneToday') : t('noWorkToday'), doneToday.length ? t('allDoneTodayHint') : t('noWorkTodayHint'))}</div>`);
      if (later.length) h += `<div class="sec-h"><h2>${esc(t('laterWork'))}</h2></div><div class="stack">${later.map(bigCard).join('')}</div>`;
      h += `<div class="tiles quick"><button class="tile" data-go="report"><span class="t-ic red">${icon('bug')}</span><span>${esc(t('reportProblem'))}</span></button>
        <button class="tile" data-go="mine"><span class="t-ic">${icon('history')}</span><span>${esc(t('nav_mine'))}</span></button>
        ${mgr && App.can('map') ? `<button class="tile" data-go="map"><span class="t-ic">${icon('map')}</span><span>${esc(t('nav_map'))}</span></button>` : `<button class="tile" data-go="news"><span class="t-ic">${icon('megaphone')}</span><span>${esc(t('nav_news'))}</span></button>`}${App.feat('soil') ? `<button class="tile" data-go="measure"><span class="t-ic">${icon('soil')}</span><span>${esc(t('nav_measure'))}</span></button>` : ''}</div>`;
      const body = $('[data-body]', el); if (!body) return;   // the page was left before this draw ran
      body.innerHTML = h;
      if (window.DPRainLog) DPRainLog.wireHome(body);
      $$('[data-work]', el).forEach(b => b.onclick = () => App.go('work', {id: b.dataset.work}));
      $$('[data-go]', el).forEach(b => b.onclick = () => App.go(b.dataset.go));
      App.badge('home', open.filter(x => x.date <= today).length);
    }
  }});

  // ---------- my records ----------
  App.page('mine', {title: 'nav_mine', short: 'dock_mine', icon: 'history', render(el) {
    let month = PC.monthOf(), list = [], un = null;
    el.innerHTML = DPUI.mtitle(t('nav_mine')) + `<div class="toolbar">${PC.monthSel(month, 12)}</div><div data-body></div>`;
    $('[data-month]', el).onchange = e => { month = e.target.value; load(); };
    function load() { if (un) un(); const [a, b] = PC.monthRange(month); un = App.watch('tasks', {noRows: true, where: [['assignees', 'array-contains', App.user.uid], ['date', '>=', a], ['date', '<=', b]]}, l => { list = l.filter(x => x.status !== 'cancelled'); draw(); }); }
    function draw() {
      const r = L.ranking(list, [App.user], {points: App.settings.points || {}})[0] || {done: 0, trees: 0, points: 0, prunePerDay: 0, days: 0};
      const byDay = {}; list.forEach(x => (byDay[x.date] = byDay[x.date] || []).push(x));
      const days = Object.keys(byDay).sort().reverse();
      $('[data-body]', el).innerHTML = `<div class="kpis gapb"><div class="kpi"><small>${esc(t('tasksApproved'))}</small><b class="num">${r.done}</b></div><div class="kpi"><small>${esc(t('treesRecorded'))}</small><b class="num">${fmt.n(r.trees)}</b></div><div class="kpi"><small>${esc(t('points'))}</small><b class="num">${fmt.n(r.points)}</b></div><div class="kpi"><small>${esc(t('daysWorked'))}</small><b class="num">${r.days}</b></div></div>
        ${days.length ? days.map(d => `<div class="sec-h"><h3>${esc(PC.dayLabel(d))}</h3></div><div class="card pad0 list">${byDay[d].map(tk => `<button class="li tap" data-work="${esc(tk.id)}"><span class="l-ic brand">${icon(PC.typeIcon(tk.type))}</span><span class="l-main"><b>${esc(App.typeName(tk.type))}</b><small>${esc(PC.taskWhere(tk))}</small></span><span class="l-end">${PC.statusPill(tk.status, true)}${icon('chevR')}</span></button>`).join('')}</div>`).join('') : `<div class="card">${empty('history', t('noRecords'))}</div>`}`;
      $$('[data-work]', el).forEach(b => b.onclick = () => App.go('work', {id: b.dataset.work}));
    }
    load();
  }});
})();
