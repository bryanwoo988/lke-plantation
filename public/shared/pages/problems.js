// Problem reports (pests, disease, cracked trunk…): anyone reports with photos; managers mark seen, fix the kind,
// open a task, and resolve. Reviews: tree rows that differ from the tree profile (variety, location).
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, pill, empty} = DPUI;
  const L = DPLogic;
  const kindName = k => ['pest', 'disease', 'trunkCrack', 'waterlog', 'fruitDrop', 'other', 'unknown'].includes(k) ? t('pk_' + k) : L.nameIn('pk', k, k);
  window.problemKindName = kindName;
  const ST = {open: 'red', seen: 'amber', resolved: 'green'};
  // open and seen ones all (few); solved ones only the newest 300, read when that tab is opened (they pile up over the years)
  const mine = l => App.isMgmt() ? l : l.filter(x => App.mySites().includes(x.site));
  const SOLVED_MAX = 300;

  // ---------- report a problem (everyone) ----------
  App.page('report', {title: 'reportProblem', icon: 'bug', render(el, p) {
    const pick = PC.photoPicker();
    let site = p.site || App.site(), kind = '', tree = null;
    el.innerHTML = DPUI.mtitle(t('reportProblem'), t('reportLead')) + `<form class="stack formpage narrow" novalidate>
      <div class="card stack">
        <label class="field"><span>${esc(t('site'))}</span>${App.siteSel(site)}</label>
        <label class="field"><span>${esc(t('treeNo'))}</span>${PC.treeInput('tree', site)}<small>${esc(t('treeOptional'))}</small></label>
        <div class="field"><span>${esc(t('whatProblem'))}<em>*</em></span><div class="kindgrid" data-kinds>${[...(App.settings.problemKinds || []), 'unknown'].map(k => `<button type="button" class="kindbtn" data-k="${esc(k)}">${icon({pest: 'bug', disease: 'leaf', trunkCrack: 'tree', waterlog: 'drop', fruitDrop: 'fruit', unknown: 'info'}[k] || 'alert')}<span>${esc(kindName(k))}</span></button>`).join('')}</div></div>
        <div class="field"><span>${esc(t('photos'))}</span><div data-pickbox>${pick.html()}</div></div>
        <label class="field"><span>${esc(t('note'))}</span><textarea name="note" placeholder="${esc(t('problemNotePh'))}"></textarea></label>
        <button class="btn primary lg block">${icon('send')}${esc(t('sendReport'))}</button>
      </div></form>`;
    const f = $('form', el);
    const box = $('[data-pickbox]', el); const redraw = () => { box.innerHTML = pick.html(); pick.wire(box.firstElementChild, redraw); }; redraw();
    $('select[data-site]', el).onchange = e => { site = e.target.value; App.setSite(site); ti.site(); };
    const ti = PC.wireTreeInput(f, 'tree', () => site, tr => { tree = tr; }, {sites: App.mySites, onTag: id => {
      const s = L.siteOfTree(id), sel = $('select[data-site]', el);
      if (s !== site) { site = s; App.setSite(s); if (sel) sel.value = s; }
      ti.put(id); }});
    if (p.tree) { f.elements.tree.value = DPLogic.treeCode(p.tree); ti.check(); }
    $('[data-kinds]', el).onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; $$('[data-k]', el).forEach(x => x.classList.toggle('on', x === b)); };
    f.onsubmit = async e => {
      e.preventDefault();
      if (!kind) return DPUI.miss($('[data-kinds]', el), t('pickKindFirst'));
      if (f.elements.tree.value.trim()) { await ti.check(); tree = ti.get(); if (!tree) return DPUI.miss(f.elements.tree, t('treeNotFound', {id: f.elements.tree.value})); }
      const btn = $('button.primary', f); btn.disabled = true; btn.lastChild.textContent = t('sending');
      const g = TaskOps.slim(await TaskOps.gps());
      const id = await DPStore.add('problems', {site: tree ? tree.site : site, tree: tree ? tree.id : null, block: tree ? tree.block || null : (g ? (L.blockAt(g, App.blocksOf(site)) || {}).block || null : null),
        kind, note: f.elements.note.value.trim(), gps: g, by: App.user.uid, byName: App.user.name, at: Date.now(), status: 'open'});
      await pick.save('problems', id);
      toast(t('reportSent')); App.go(App.cfg.home(App.user));
    };
  }});

  // ---------- list for managers and up ----------
  App.page('problems', {title: 'nav_problems', icon: 'bug', perm: 'problems', render(el, p) {
    const st = {tab: p.tab || 'open', site: p.site && App.sites.some(x => x.id === p.site) ? p.site : ''};
    App.keepState(() => ({tab: st.tab, site: st.site}));
    let list = [];
    el.innerHTML = DPUI.mtitle(t('nav_problems')) + `<div class="pagehead"><p>${esc(t('problemsLead'))}</p><div class="row">${PC.xbtn()}<button class="btn primary" data-new>${icon('plus')}${esc(t('reportProblem'))}</button></div></div>
      <div class="toolbar"><div class="seg" data-tabs>${['open', 'seen', 'resolved'].map(k => `<button data-t="${k}">${esc(t('ps_' + k))}<b class="badge" data-n="${k}"></b></button>`).join('')}</div>${App.siteSel(st.site, {all: true})}</div><div data-list></div>`;
    $('[data-new]', el).onclick = () => App.go('report');
    PC.wireX(el, () => PX.problems({site: st.site}));
    $('[data-tabs]', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { st.tab = b.dataset.t; App.markHere({tab: st.tab === 'open' ? '' : st.tab}); watchSolved(); draw(); } };
    $('select[data-site]', el).onchange = e => { st.site = e.target.value; App.markHere({site: st.site}); draw(); };
    $('[data-list]', el).onclick = e => { const b = e.target.closest('[data-pid]'); if (b) detail(list.find(x => x.id === b.dataset.pid)); };
    let live = [], solved = [], unSolved = null;
    const merge = () => { list = [...live, ...solved].sort((a, b) => b.at - a.at); draw(); openAsked(); };
    App.watch('problems', {where: [['status', 'in', ['open', 'seen']]]}, l => { live = mine(l); merge(); });
    const watchSolved = () => { if (unSolved || st.tab !== 'resolved') return;
      const got = l => { solved = mine(l).sort((a, b) => b.at - a.at).slice(0, SOLVED_MAX); merge(); };
      // just after an update the database may still be making the list it needs (a few minutes): then all solved ones, as before
      unSolved = App.watch('problems', {where: [['status', '==', 'resolved']], order: ['at', 'desc'], limit: SOLVED_MAX}, got,
        e => { if (e && /failed-precondition/.test(e.code || '')) App.watch('problems', {where: [['status', '==', 'resolved']]}, got); }); };
    watchSolved();
    // opened from a notice: shown even when it is an old solved one
    const openAsked = () => { if (!p.id) return; const want = p.id, x = list.find(y => y.id === want); p.id = null; App.markHere({id: ''});
      if (x) detail(x); else DPStore.get('problems', want).then(d => { if (d && el.isConnected) detail(d); }).catch(() => {}); };
    function draw() {
      $$('[data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === st.tab));
      const base = list.filter(x => !st.site || x.site === st.site);
      ['open', 'seen'].forEach(k => { const n = $(`[data-n="${k}"]`, el); n.textContent = base.filter(x => x.status === k).length || ''; });
      const rows = base.filter(x => x.status === st.tab).slice(0, 200);
      $('[data-list]', el).innerHTML = rows.length ? `<div class="cards">${rows.map(probCard).join('')}</div>` : `<div class="card">${empty('check', t('noProblems'))}</div>`;
      PC.fillWaiting(el);
    }
  }});
  function probCard(x) {
    const ps = PC.photoList(x);
    return `<button class="pcard" data-pid="${esc(x.id)}">${ps.length ? PC.photoGrid(ps, {small: true}) : `<div class="noimg">${icon('bug')}</div>`}
      <div class="pc-b"><div class="row"><b class="grow">${esc(kindName(x.kind))}</b>${pill(t('ps_' + x.status), ST[x.status])}</div>
      <small>${esc(x.tree ? L.treeCode(x.tree) + ' · ' : '')}${esc(App.siteName(x.site))}</small>
      ${x.note ? `<p>${esc(x.note)}</p>` : ''}<small class="muted">${esc(DP.uname(x.byName) || App.userName(x.by))} · ${esc(fmt.ago(x.at))}</small></div></button>`;
  }
  window.problemCard = probCard;
  function detail(x) {
    if (!x) return;
    const can = App.can('problems');
    const s = sheet({title: kindName(x.kind), sub: `${x.tree ? L.treeCode(x.tree) + ' · ' : ''}${App.siteName(x.site)} · ${fmt.dt(x.at)}`, wide: true, body: `
      ${pill(t('ps_' + x.status), ST[x.status])}
      ${PC.photos(x, {add: can && x.status !== 'resolved', col: 'problems', id: x.id})}
      <div class="row wrap"><button class="btn line sm" data-share>${icon('share')}${esc(t('shareReport'))}</button></div>
      ${x.note ? `<p class="big-text">${esc(x.note)}</p>` : ''}
      ${PC.kv([[t('reportedBy'), `<span class="pline"><span>${esc(DP.uname(x.byName) || App.userName(x.by))}</span>${PC.contact(App.userOf(x.by))}</span>`], [t('site'), esc(App.siteLabel(x.site))], [t('tree'), x.tree ? `<a href="#/tree?id=${esc(x.tree)}">${esc(L.treeCode(x.tree))}</a>` : '—'], [t('block'), esc(App.blockName(x.block) || '—')], [t('location'), PC.gpsLink(x.gps)],
        x.seenBy ? [t('ps_seen'), esc(App.userName(x.seenBy) + ' · ' + fmt.dt(x.seenAt))] : null, x.resolvedBy ? [t('ps_resolved'), esc(App.userName(x.resolvedBy) + ' · ' + fmt.dt(x.resolvedAt)) + (x.resolveNote ? '<br>' + esc(x.resolveNote) : '')] : null, x.task ? [t('task'), `<a href="#/task?id=${esc(x.task)}">${esc(t('openTask'))}</a>`] : null])}
      ${can ? `<label class="field"><span>${esc(t('fixKind'))}</span><select name="kind">${[...(App.settings.problemKinds || []), 'unknown'].map(k => `<option value="${esc(k)}"${k === x.kind ? ' selected' : ''}>${esc(kindName(k))}</option>`).join('')}</select></label>` : ''}`,
      foot: can ? `${x.status === 'open' ? `<button class="btn line" data-seen>${icon('eye')}${esc(t('markSeen'))}</button>` : ''}
        ${x.status !== 'resolved' ? `<button class="btn soft" data-task>${icon('tasks')}${esc(t('makeTask'))}</button><button class="btn primary" data-res>${icon('check')}${esc(t('resolve'))}</button>` : `<button class="btn line" data-reopen>${icon('undo')}${esc(t('reopen'))}</button>`}` : `<button class="btn primary" data-x>${esc(t('ok'))}</button>`});
    PC.wirePhotos(s.el, x, {col: 'problems', id: x.id});
    let live = x; PC.prefetchPhotos(PC.photoList(x));
    const unLive = DPStore.watchDoc('problems', x.id, d => { if (!s.el.isConnected) return unLive && unLive(); if (d) { live = d; PC.prefetchPhotos(PC.photoList(d)); } }); App.keep(unLive);
    s.q('[data-share]').onclick = () => PC.shareWith(shareText(live), PC.photoList(live), 'LKE-' + (live.tree ? L.treeCode(live.tree) : 'report'));
    const on = (q, f) => { const b = s.q(q); if (b) b.onclick = f; };
    const kindSel = s.q('[name=kind]'); if (kindSel) kindSel.onchange = () => { DPStore.set('problems', x.id, {kind: kindSel.value, kindFixedBy: App.user.uid}); toast(t('saved')); };
    on('[data-seen]', () => { DPStore.set('problems', x.id, {status: 'seen', seenBy: App.user.uid, seenAt: Date.now()}); s.close(); });
    on('[data-reopen]', () => { DPStore.set('problems', x.id, {status: 'open'}); s.close(); });
    on('[data-res]', async () => {
      const r = sheet({title: t('resolve'), body: `<label class="field"><span>${esc(t('resolveNote'))}</span><textarea name="n" placeholder="${esc(t('resolveNotePh'))}"></textarea></label>`, foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go>${esc(t('resolve'))}</button>`});
      r.q('[data-go]').onclick = () => { DPStore.set('problems', x.id, {status: 'resolved', resolvedBy: App.user.uid, resolvedAt: Date.now(), resolveNote: r.q('[name=n]').value.trim()}); r.close(); s.close(); toast(t('resolvedToast')); };
    });
    on('[data-task]', () => { s.close(); if (App.cur && App.cur.id === 'problems') App.markHere({id: x.id}); App.go('newtask', {type: 'spray', site: x.site, block: x.block || '', note: `${kindName(x.kind)}${x.tree ? ' · ' + L.treeCode(x.tree) : ''}${x.note ? ' · ' + x.note : ''}`, from: x.id}); });
  }
  window.problemDetail = detail;
  // the text that goes with the photos when a report is shared (WhatsApp etc.), in the user's language
  function shareText(x) {
    const where = [x.tree ? t('tree') + ' ' + L.treeCode(x.tree) : '', App.siteName(x.site), App.blockName(x.block) || ''].filter(Boolean).join(' · ');
    const map = PC.mapsLink(x.gps);
    return [`【${t('problemReport')}】${kindName(x.kind)}`, where, x.note ? `${t('note')}: ${x.note}` : '',
      `${t('reportedBy')}: ${DP.uname(x.byName) || App.userName(x.by)} · ${fmt.dt(x.at)}`,
      `${t('status')}: ${t('ps_' + x.status)}`, map ? `${t('location')}: ${map}` : ''].filter(Boolean).join('\n');
  }
  window.problemShareText = shareText;

  // ---------- reviews: worker rows that differ from the tree profile ----------
  App.page('reviews', {title: 'nav_reviews', icon: 'review', perm: 'trees', render(el) {
    let list = [];
    el.innerHTML = DPUI.mtitle(t('nav_reviews')) + `<div class="pagehead"><p>${esc(t('reviewsLead'))}</p></div><div data-list></div>`;
    App.watch('reviews', {where: [['status', '==', 'open']]}, l => { list = l.sort((a, b) => b.at - a.at); draw(); });
    function draw() {
      $('[data-list]', el).innerHTML = list.length ? `<div class="card pad0 list">${list.map(r => `<div class="li rv"><span class="l-ic ${r.kind === 'variety' ? 'gold' : 'blue'}">${icon(r.kind === 'variety' ? 'leaf' : 'pin')}</span>
        <span class="l-main"><b>${esc(L.treeCode(r.tree))} · ${esc(t('chk_' + r.kind))}</b><small>${r.kind === 'variety' ? esc(t('varietyDiff', {a: L.varName(r.from) || '—', b: L.varName(r.to)})) : esc(t('locationDiff', {m: r.dist}))} · ${esc(DP.uname(r.byName) || '')} · ${esc(fmt.ago(r.at))}</small></span>
        <span class="l-end">${r.kind === 'location' ? `<button class="btn sm line ico" data-map="${r.id}" title="${esc(t('onMap'))}">${icon('map')}</button>` : ''}<button class="btn sm soft" data-keep="${r.id}">${esc(t('keepOld'))}</button><button class="btn sm primary" data-use="${r.id}">${esc(t('useNew'))}</button></span></div>`).join('')}</div>`
        : `<div class="card">${empty('check', t('noReviews'))}</div>`;
    }
    $('[data-list]', el).onclick = async e => {
      const b = e.target.closest('[data-keep],[data-use],[data-map]'); if (!b) return;
      const r = list.find(x => x.id === (b.dataset.keep || b.dataset.use || b.dataset.map));
      if (b.dataset.map) return PC.pointsMap(L.treeCode(r.tree), [r.from && {...r.from, label: t('oldLoc'), color: '#9aa5a0'}, {...r.to, label: t('newLoc'), color: '#2a7cff'}].filter(Boolean));
      if (b.dataset.use) {
        const patch = r.kind === 'variety' ? {variety: r.to} : {lat: r.to.lat, lng: r.to.lng, locBy: r.by, locAt: r.at};
        await DPStore.set('trees', r.tree, patch);
        App.audit('treeEdit', r.tree, {from: r.from, to: r.to, via: 'review'});
      }
      await DPStore.set('reviews', r.id, {status: b.dataset.use ? 'applied' : 'kept', doneBy: App.user.uid, doneAt: Date.now()});
      toast(t('saved'));
    };
  }});
})();
