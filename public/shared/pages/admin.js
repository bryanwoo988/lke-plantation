// Settings (general rules, gardens, varieties, task templates, problem kinds, measurement items, units),
// version page and my profile.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, pill, empty, ask, av} = DPUI;
  const L = DPLogic;
  // a save bar that says "not saved yet" holds back redraws (see App.onData below); every save lets them through again
  const saveSet = patch => { $$('.savebar.ready').forEach(x => x.classList.remove('ready')); return DPStore.set('settings', 'app', patch); };
  const saveS = (patch, what) => saveSet(patch).then(() => { App.audit('settings', what || Object.keys(patch).join(',')); toast(t('saved')); });
  const TABS = [['general', 'settings'], ['notif', 'bell'], ['sites', 'map'], ['types', 'tasks'], ['varieties', 'leaf'], ['problems', 'bug'], ['measure', 'soil'], ['units', 'box'], ['words', 'globe']];
  const UNIT_BUILTIN = ['bag', 'kg', 'L', 'bottle', 'pack', 'g', 'ml'], STOCK_BUILTIN = ['fertilizer', 'pesticide', 'other'];
  const BUILTIN_KINDS = ['pest', 'disease', 'trunkCrack', 'waterlog', 'fruitDrop', 'other'];
  const WS = {q: '', lang: DP.lang, changed: false, shown: 80, ready: false, focus: null};
  // 类别 and 单位 can be put in order by dragging; the new order is only kept here until 保存排列 is pressed
  const ORD = {}, SORTABLE = ['stockKinds', 'units'];
  const savedList = k => k === 'stockKinds' ? (App.settings.stockKinds || L.DEFAULT_SETTINGS.stockKinds) : (App.settings[k] || []);
  const curList = k => { const s = savedList(k); if (!ORD[k]) return s; return ORD[k].filter(x => s.includes(x)).concat(s.filter(x => !ORD[k].includes(x))); };
  const ordPending = () => SORTABLE.some(k => ORD[k]);
  let JUMP = null;   // a template just added: scroll to its card once it shows

  // features opened person by person (App.FEATS): one tab each, for the Super Admin only
  const featTabs = () => App.user.role === 'superadmin' ? App.FEATS.map(f => [f.id, f.icon]) : [];
  const FS = {q: '', tab: 'all'};
  App.page('settings', {title: 'nav_settings', icon: 'settings', perm: 'settings', render(el, p) {
    const tabs = [...featTabs(), ...TABS];
    let tab = tabs.some(x => x[0] === p.tab) ? p.tab : 'general';   // an old or mistyped link opens the first tab
    App.keepState(() => ({tab}));
    const ws = WS;   // kept across re-renders, so saving a word keeps the search, the list length and the place
    el.innerHTML = DPUI.mtitle(t('nav_settings')) + `<div class="settings"><nav class="snav">${tabs.map(([k, ic]) => `<button data-t="${k}">${icon(ic)}<span>${esc(t('set_' + k))}</span></button>`).join('')}</nav><div class="sbody" data-body></div></div>`;
    $('.snav', el).onclick = async e => { const b = e.target.closest('[data-t]'); if (!b || b.dataset.t === tab) return;
      if (ordPending()) { if (!(await ask(t('orderLeaveAsk'), {ok: t('orderDrop')}))) return; SORTABLE.forEach(k => delete ORD[k]); }
      tab = b.dataset.t; history.replaceState(history.state, '', '#/settings?tab=' + tab); draw(); };
    App.leaveGuard = () => ordPending() ? t('orderLeaveAsk') : '';
    const onOrder = () => { if (tab === 'sites' && el.isConnected) draw(); };
    addEventListener('dp-siteorder', onOrder);
    App.onLeave = () => { SORTABLE.forEach(k => delete ORD[k]); removeEventListener('dp-siteorder', onOrder); };
    App.onData(() => { if ($('.chips.sorting', el) || $('.savebar.ready', el)) return; if (!document.activeElement || !el.contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') draw(); });
    function draw() {
      $$('[data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === tab));
      const body = $('[data-body]', el); const S = App.settings;
      const feat = App.FEATS.find(f => f.id === tab);
      if (feat) { const F = feat.tab === 'ask' ? [askTab, wireAsk] : feat.parts ? [partTab, wireParts] : [featTab, wireFeat]; body.innerHTML = F[0](feat); F[1](body, feat); return; }
      body.innerHTML = `<div class="sec-h"><h2>${esc(t('set_' + tab))}</h2><p class="muted">${esc(t('setd_' + tab))}</p></div>` + ({
        general: () => `<div class="card stack">
          <label class="fieldrow"><span><b>${esc(t('seasonGap'))}</b><br><small class="muted">${esc(t('seasonGapHint'))}</small></span><span class="inwrap sm"><input type="number" min="14" max="240" name="seasonGapDays" value="${esc(S.seasonGapDays)}"><b class="post">${esc(t('days'))}</b></span></label>
          <label class="fieldrow"><span><b>${esc(t('farMetres'))}</b><br><small class="muted">${esc(t('farMetresHint'))}</small></span><span class="inwrap sm"><input type="number" min="5" max="500" name="farMetres" value="${esc(S.farMetres)}"><b class="post">m</b></span></label>
          ${['rainDayMm', 'rainDayEst'].map(k => `<label class="fieldrow"><span><b>${esc(t(k))}</b><br><small class="muted">${esc(t(k + 'Hint'))}</small></span><span class="inwrap sm"><input type="number" min="0.1" max="50" step="0.1" name="${k}" value="${esc(S[k])}"><b class="post">${esc(t('rn_mm'))}</b></span></label>`).join('')}
          <label class="fieldrow"><span><b>${esc(t('autoDeduct'))}</b><br><small class="muted">${esc(t('autoDeductHint'))}</small></span><span class="switch"><input type="checkbox" name="autoDeduct" ${S.autoDeduct ? 'checked' : ''}><span></span></span></label>
          <label class="fieldrow"><span><b>${esc(t('managersAdd'))}</b><br><small class="muted">${esc(t('managersAddHint'))}</small></span><span class="switch"><input type="checkbox" name="managersCanAddWorkers" ${S.managersCanAddWorkers ? 'checked' : ''} ${App.user.role !== 'superadmin' ? 'disabled' : ''}><span></span></span></label>
          <div class="savebar"><button class="btn primary block" data-save>${esc(t('save'))}</button></div></div>`,
        notif: () => notifTab(S),
        sites: () => `<div class="card addtop"><div class="card-h"><h3>${esc(t('addSite'))}</h3></div><div class="grid2"><label class="field"><span>${esc(t('siteCode'))}</span><input name="code" maxlength="4" placeholder="AX" style="text-transform:uppercase"><small>${esc(t('siteCodeHint'))}</small></label><label class="field"><span>${esc(t('siteName'))}</span><input name="name"></label></div><div class="savebar"><button class="btn primary block" data-adds>${icon('plus')}${esc(t('add'))}</button></div></div>
          <p class="muted sm ordnote">${icon('info')}${esc(t('sitesOrderMine'))}</p><div class="card pad0"><div class="list">${App.orderSites(App.sites.map(x => x.id)).map(id => App.sites.find(x => x.id === id)).filter(Boolean).map((s, i) => `<div class="li"><span class="l-ic brand"><b>${esc(s.id)}</b></span><span class="l-main"><input class="cellin" data-sn="${esc(s.id)}" value="${esc(s.name)}"></span><span class="l-end"><button class="iconbtn sm" data-up="${i}" ${i ? '' : 'disabled'}>${icon('chevU')}</button><button class="iconbtn sm" data-down="${i}" ${i < App.sites.length - 1 ? '' : 'disabled'}>${icon('chevD')}</button><button class="iconbtn sm" data-dels="${esc(s.id)}">${icon('trash')}</button></span></div>`).join('') || empty('map', t('noSites'))}</div></div>`,
        types: () => `<button class="btn primary block addtop" data-addtype>${icon('plus')}${esc(t('addTaskType'))}</button><div class="stack"><div class="card"><label class="fieldrow"><span><b>${esc(t('durChipsSet'))}</b><br><small class="muted">${esc(t('durChipsSetHint'))}</small></span><span class="switch"><input type="checkbox" data-durchips ${S.taskDurChips ? 'checked' : ''}><span></span></span></label></div>${App.types.map(ty => typeCard(ty)).join('')}</div>`,
        varieties: () => listEditor('varieties', S.varieties || [], x => L.varName(x)),
        problems: () => listEditor('problemKinds', S.problemKinds || [], k => window.problemKindName ? problemKindName(k) : k),
        words: () => wordsTab(),
        measure: () => `<button class="btn primary block addtop" data-addm>${icon('plus')}${esc(t('addMeasureItem'))}</button><div class="stack">${(S.measureItems || []).map((m, i, all) => `<div class="card mitem" data-mi="${i}"><div class="mi-ord"><span class="mi-no num" data-mino>${i + 1}</span><button type="button" class="iconbtn sm" data-mup title="${esc(t('moveUp'))}" aria-label="${esc(t('moveUp'))}" ${i ? '' : 'disabled'}>${icon('chevU')}</button><button type="button" class="iconbtn sm" data-mdn title="${esc(t('moveDown'))}" aria-label="${esc(t('moveDown'))}" ${i < all.length - 1 ? '' : 'disabled'}>${icon('chevD')}</button></div><div class="grid4"><label class="field"><span>${esc(t('soilItemName'))}</span><input data-f="name" value="${esc(m.name)}"></label><label class="field"><span>${esc(t('unit'))}</span><input data-f="unit" value="${esc(m.unit || '')}"></label><label class="field"><span>${esc(t('minNormal'))}</span><input data-f="min" type="number" step="any" value="${esc(m.min ?? '')}"></label><label class="field"><span>${esc(t('maxNormal'))}</span><input data-f="max" type="number" step="any" value="${esc(m.max ?? '')}"></label></div>
            <div class="row sp"><label class="switch"><input type="checkbox" data-f="onDash" ${m.onDash ? 'checked' : ''}><span></span>${esc(t('showOnDash'))}</label><span class="row">${m.id ? `<button class="btn sm ghost" data-trm="${i}">${icon('globe')}${esc(t('namesPerLang'))}</button>` : ''}<button class="btn sm ghost danger" data-delm="${i}">${icon('trash')}${esc(t('delete'))}</button></span></div></div>`).join('')}
            ${(S.measureItems || []).length ? `<div class="sendbar savebar" data-msbar><span class="sb-msg ok" data-msmsg>${esc(t('mi_allSaved'))}</span><button class="btn primary" data-savem disabled>${icon('check')}${esc(t('save'))}</button></div>` : ''}</div>`,
        units: () => {
          const sf = {...L.DEFAULT_SETTINGS.stockFields, ...(S.stockFields || {})}, seg = (k, m) => `<div class="seg sm" data-sfm="${esc(k)}">${['off', 'optional', 'required'].map(x => `<button data-m="${x}" class="${m === x ? 'on' : ''}">${esc(t('fm_' + x))}</button>`).join('')}</div>`;
          const um = (S.stockMode || 'usage') !== 'stock';
          return `<div class="stack"><div class="card"><div class="card-h"><h3>${esc(t('storeMode'))}</h3></div><div class="seg block2" data-smode><button data-m="usage" class="${um ? 'on' : ''}">${esc(t('modeUsage'))}</button><button data-m="stock" class="${um ? '' : 'on'}">${esc(t('modeStock'))}</button></div><p class="muted sm" style="margin-top:10px">${esc(t(um ? 'modeUsageHint' : 'modeStockHint'))}</p></div>
          <div><h3 class="sub-h">${esc(t('stockKinds'))}</h3>${listEditor('stockKinds', curList('stockKinds'), k => window.stockKindName ? stockKindName(k) : k)}</div>
          <div><h3 class="sub-h">${esc(t('set_unitsOnly'))}</h3>${listEditor('units', curList('units'), u => window.unitName ? unitName(u) : u)}</div>
          <div class="savebar orderbar" data-orderbar${ordPending() ? '' : ' hidden'}><p class="sm">${esc(t('orderUnsaved'))}</p><div class="row nowrap"><button class="btn ghost" data-ordx>${esc(t('cancel'))}</button><button class="btn primary grow" data-ordok>${icon('check')}${esc(t('orderSave'))}</button></div></div>
          <div class="card"><div class="card-h"><h3>${esc(t('stockForm'))}</h3></div><p class="muted sm">${esc(t('stockFormHint'))}</p>
            <div class="fmodes"><div class="fm"><span>${esc(t('item'))} · ${esc(t('quantity'))} · ${esc(t('date'))}</span>${pill(t('fm_required'), 'green')}</div>
            ${['supplier', 'site', 'block', 'person', 'note'].map(f => `<div class="fm"><span>${esc(t(f === 'person' ? 'sf_person' : f === 'supplier' ? 'sf_supplier' : f))}</span>${seg(f, sf[f])}</div>`).join('')}
            ${(S.stockCustom || []).map((c, i) => `<div class="fm" data-sc="${i}"><span class="inwrap grow"><input data-scn value="${esc(c.name)}"></span>${seg('c' + i, c.mode || 'optional')}<button class="iconbtn sm" data-scdel="${i}" aria-label="${esc(t('delete'))}">${icon('trash')}</button></div>`).join('')}</div>
            <button class="btn sm line" data-scadd style="margin-top:12px">${icon('plus')}${esc(t('addField'))}</button><div class="savebar"><button class="btn primary block" data-sfsave>${esc(t('save'))}</button></div></div></div>`;
        },
      }[tab])();
      wire(body);
      if (JUMP) { const c = body.querySelector(`[data-ty="${CSS.escape(JUMP)}"]`); if (c) { JUMP = null; setTimeout(() => c.scrollIntoView({behavior: 'smooth', block: 'start'}), 60); } }
    }
    // who has this feature: everyone with a switch; a tap saves at once and works on that person's phone right away
    function featRows(f) {
      const lv = u => DP.levelOf(u), q = FS.q.trim().toLowerCase();
      const all = App.users.filter(u => !u.deleted && u.active !== false).sort((a, b) => lv(a) - lv(b) || (a.name || '').localeCompare(b.name || ''));
      const inTab = (u, k) => k === 'all' || (k === 'management' ? ['management', 'superadmin'].includes(u.role) : u.role === k);
      const list = all.filter(u => inTab(u, FS.tab) && (!q || DP.uname(u.name).toLowerCase().includes(q) || (u.name || '').toLowerCase().includes(q) || (u.phone || '').includes(q.replace(/\D/g, '') || '§')));
      return {all, list, n: k => all.filter(u => inTab(u, k)).length, on: all.filter(u => App.feat(f.id, u)).length};
    }
    function featTab(f) {
      const r = featRows(f);
      return `<div class="sec-h"><h2>${esc(t('set_' + f.id))}</h2><p class="muted">${esc(t('setd_' + f.id))}</p></div>
        <div class="ft-only">${icon('lock')}<span>${esc(t('ft_onlySuper'))}</span></div>
        <div class="ft-sum"><div><b class="num" data-fton>${r.on}</b><span>${esc(t('ft_nOn'))}</span></div><div><b class="num" data-ftoff>${r.all.length - r.on}</b><span>${esc(t('ft_nOff'))}</span></div>${f.note ? `<p>${icon('download')}<span>${esc(t(f.id + 'Note'))}</span></p>` : ''}</div>
        <div class="ft-tools">${PC.searchBox(t('searchPerson'), FS.q)}<div class="seg" data-fttabs>${['all', 'management', 'manager', 'worker'].map(k => `<button type="button" data-k="${k}" class="${FS.tab === k ? 'on' : ''}">${esc(t(k === 'all' ? 'all' : 'role_' + k))}<b class="ft-n num">${r.n(k)}</b></button>`).join('')}</div></div>
        <div class="card pad0 ft-list" data-ftlist>${featList(f, r.list)}</div>`;
    }
    const featList = (f, list) => list.map(u => { const on = App.feat(f.id, u), name = DP.uname(u.name);
      return `<label class="ft-p${on ? ' on' : ''}">${av(u, 'sm')}<span class="ft-name"><b>${esc(name)}${u.id === App.user.uid ? `<em>${esc(t('you'))}</em>` : ''}</b><small>${esc(L.roleLabel(u, App.settings))} · ${esc((u.sites || []).length ? u.sites.map(App.siteName).join('、') : t('allSites'))}</small></span><span class="ft-st">${esc(t(on ? 'ft_on' : 'ft_off'))}</span><span class="switch"><input type="checkbox" data-ft="${esc(u.id)}" ${on ? 'checked' : ''} aria-label="${esc(name)}"><span></span></span></label>`; }).join('') || empty('users', t('nobodyHere'));
    function wireFeat(body, f) {
      const redraw = () => { const r = featRows(f); $('[data-ftlist]', body).innerHTML = featList(f, r.list); $('[data-fton]', body).textContent = r.on; $('[data-ftoff]', body).textContent = r.all.length - r.on; $$('[data-k]', body).forEach(b => b.classList.toggle('on', b.dataset.k === FS.tab)); };
      $('[data-q]', body).oninput = e => { FS.q = e.target.value; redraw(); };
      $('[data-fttabs]', body).onclick = e => { const b = e.target.closest('[data-k]'); if (b) { FS.tab = b.dataset.k; redraw(); } };
      $('[data-ftlist]', body).onchange = async e => {
        const c = e.target.closest('[data-ft]'); if (!c) return;
        const uid = c.dataset.ft, on = c.checked, name = App.userName(uid); c.blur();
        try { await App.setFeat(f.id, uid, on); } catch (x) { return redraw(); }   // refused: the app says so, the switch goes back
        App.audit(on ? 'featOn' : 'featOff', uid, {name: name + ' · ' + t('set_' + f.id)});
        toast(t(on ? 'ft_opened' : 'ft_closed', {n: name})); redraw();
      };
    }
    // 问我: three switches per person (ask, take the data out, get 新工作 filled in from a photo), a small i beside each, and how many questions a day for everyone (pages/ask.js)
    const ASK = {pop: '', days: null}, askMax = () => { const m = (App.access.askMe || {}).max; return m > 0 ? m : 100; };
    const askN = p => App.users.filter(u => !u.deleted && u.active !== false && App.feat(p, u)).length;
    const ASKW = {askMe: 'ask_swAsk', askData: 'ask_swData', askOrder: 'ask_swOrder'};
    const askRows = l => l.map(u => { const name = DP.uname(u.name), on = App.feat('askMe', u), d = App.feat('askData', u), o = App.feat('askOrder', u), sw = (p, c, dim) => `<label class="switch${dim ? ' dim' : ''}"><input type="checkbox" data-ak="${p}" data-u="${esc(u.id)}" ${c ? 'checked' : ''} ${dim ? 'disabled' : ''} aria-label="${esc(name + ' · ' + t(ASKW[p]))}"><span></span></label>`;
      return `<div class="q2"><div class="who">${av(u, 'sm')}<span class="ft-name"><b>${esc(name)}${u.id === App.user.uid ? `<em>${esc(t('you'))}</em>` : ''}</b><small>${esc(L.roleLabel(u, App.settings))} · ${esc((u.sites || []).length ? u.sites.map(App.siteName).join('、') : t('allSites'))}</small></span></div><div class="sw">${sw('askMe', on)}</div><div class="sw">${sw('askData', d, !on)}</div><div class="sw">${sw('askOrder', o, !on || !L.can(u, 'assign', App.settings))}</div></div>`; }).join('') || empty('users', t('nobodyHere'));
    const askHead = () => { const H = (k, w) => `<span class="h">${esc(t(w))}<button type="button" class="qi${ASK.pop === k ? ' on' : ''}" data-qi="${k}" aria-expanded="${ASK.pop === k}" aria-label="${esc(t(w) + ' · ' + t('ask_swI'))}">${icon('info')}</button></span>`;
      return `<span>${esc(t('nav_people'))}</span>${H('ask', 'ask_swAsk')}${H('data', 'ask_swData')}${H('order', 'ask_swOrder')}${ASK.pop ? `<div class="qpop ${ASK.pop}" role="note"><b>${esc(t({ask: 'ask_name', data: 'ask_swData', order: 'ask_swOrder'}[ASK.pop]))}</b>${esc(t({ask: 'ask_iAsk', data: 'ask_iData', order: 'ask_iOrder'}[ASK.pop]))}</div>` : ''}`; };
    const askUsed = () => t('ask_maxD', {a: ASK.days ? fmt.n((ASK.days.find(x => x.id === DP.today()) || {}).n || 0) : '…', b: ASK.days ? fmt.n(ASK.days.reduce((a, x) => a + (x.n || 0), 0)) : '…'});
    function askTab(f) {
      const r = featRows(f);
      return `<div class="sec-h"><h2>${esc(t('set_askMe'))}</h2><p class="muted">${esc(t('setd_askMe'))}</p></div>
        <div class="ft-only">${icon('lock')}<span>${esc(t('ft_onlySuper'))}</span></div>
        <div class="ft-sum two three"><div><b class="num" data-akn="askMe">${askN('askMe')}</b><span>${esc(t('ask_nAsk'))}</span></div><div><b class="num" data-akn="askData">${askN('askData')}</b><span>${esc(t('ask_nData'))}</span></div><div><b class="num" data-akn="askOrder">${askN('askOrder')}</b><span>${esc(t('ask_nOrder'))}</span></div></div>
        <div class="q-def">${icon('users')}<span>${esc(t('ask_def'))}</span></div>
        <div class="card qa-lim"><div><b>${esc(t('ask_max'))}</b><small data-akused>${esc(askUsed())}</small></div><div class="qa-st"><button type="button" data-akm="-10" aria-label="${esc(t('ask_less'))}">${icon('minus')}</button><b class="num" data-akmax>${askMax()}</b><button type="button" data-akm="10" aria-label="${esc(t('ask_plus'))}">${icon('plus')}</button></div></div>
        <div class="ft-tools">${PC.searchBox(t('searchPerson'), FS.q)}<div class="seg" data-fttabs>${['all', 'management', 'manager', 'worker'].map(k => `<button type="button" data-k="${k}" class="${FS.tab === k ? 'on' : ''}">${esc(t(k === 'all' ? 'all' : 'role_' + k))}<b class="ft-n num">${r.n(k)}</b></button>`).join('')}</div></div>
        <div class="card pad0 q2-l"><div class="q2 hd" data-akh>${askHead()}</div><div data-akl>${askRows(r.list)}</div></div>`;
    }
    function wireAsk(body, f) {
      const redraw = () => { $('[data-akl]', body).innerHTML = askRows(featRows(f).list); ['askMe', 'askData', 'askOrder'].forEach(p => { $(`[data-akn="${p}"]`, body).textContent = askN(p); }); $$('[data-k]', body).forEach(b => b.classList.toggle('on', b.dataset.k === FS.tab)); };
      const m0 = DP.today().slice(0, 8) + '01';
      if (!ASK.at || Date.now() - ASK.at > 3e4) { ASK.at = Date.now(); DPStore.list('askDays', {where: [['at', '>=', new Date(m0 + 'T00:00:00+08:00').getTime()]]}).then(l => { ASK.days = l.filter(x => x.id >= m0); const e = $('[data-akused]', body); if (e) e.textContent = askUsed(); }).catch(() => { ASK.at = 0; }); }
      $('[data-q]', body).oninput = e => { FS.q = e.target.value; redraw(); };
      $('[data-fttabs]', body).onclick = e => { const b = e.target.closest('[data-k]'); if (b) { FS.tab = b.dataset.k; redraw(); } };
      const head = $('[data-akh]', body); head.onclick = e => { const b = e.target.closest('[data-qi]'); if (!b && !e.target.closest('.qpop')) return; ASK.pop = b && ASK.pop !== b.dataset.qi ? b.dataset.qi : ''; head.innerHTML = askHead(); };
      let tm = null, want = null;   // several taps on + or − are saved once
      $$('[data-akm]', body).forEach(b => b.onclick = () => { want = Math.max(10, Math.min(1000, (want || askMax()) + +b.dataset.akm)); $('[data-akmax]', body).textContent = want; clearTimeout(tm); tm = setTimeout(async () => { const v = want; want = null; if (v === askMax()) return; try { await DPStore.set('access', 'askMe', {max: v}); App.audit('settings', 'askMe', {name: t('ask_max') + ' · ' + v}); toast(t('saved')); } catch (x) { draw(); } }, 700); });
      $('[data-akl]', body).onchange = async e => {
        const c = e.target.closest('[data-ak]'); if (!c) return;
        const p = c.dataset.ak, uid = c.dataset.u, on = c.checked, name = App.userName(uid); c.blur();
        try { await App.setFeat(p, uid, on); } catch (x) { return redraw(); }
        const w = t(ASKW[p]); App.audit(on ? 'featOn' : 'featOff', uid, {name: name + ' · ' + t('ask_name') + ' · ' + w});
        toast(`${t(on ? 'ft_opened' : 'ft_closed', {n: name})} · ${w}`); redraw();
      };
    }
    // a feature with several lists (填雨量: fill in, change, delete): one row per person, one switch per list, and a button per
    // group of people to switch a whole group at once. access/rainEdit.own: the person may change their own for 10 minutes
    const PT = {rainLog: ['raingauge', 'blue', 'nav_rain', 'rp_fillD'], rainEdit: ['edit', 'brand', 'rn_change', 'rp_editD'], rainDel: ['trash', 'red', 'delete', 'rp_delD'],
      soil: ['soil', 'green', 'sp_fill', 'sp_fillD'], soilEdit: ['edit', 'brand', 'rn_change', 'sp_editD'], soilDel: ['trash', 'red', 'delete', 'sp_delD']};
    const ptSw = (attr, on, name, lab = '') => `<label class="rp-s ${on ? 'on' : ''}"><span class="switch"><input type="checkbox" ${attr} ${on ? 'checked' : ''} aria-label="${esc(name)}"><span></span></span>${lab ? `<span class="rp-lab">${esc(lab)}</span>` : ''}</label>`;
    function partRows(f) {
      const {all, list} = featRows(f), P = f.parts, on = (u, p) => App.feat(p, u), searching = !!FS.q.trim();
      const row = u => { const name = DP.uname(u.name), me = u.id === App.user.uid; return `<div class="rp-r${me ? ' rp-me' : ''}"><span class="p">${av(u, 'sm')}<span class="ft-name"><b>${esc(name)}${me ? `<em>${esc(t('you'))}</em>` : ''}</b><small>${esc(L.roleLabel(u, App.settings))} · ${esc((u.sites || []).length ? u.sites.map(App.siteName).join('、') : t('allSites'))}</small></span></span>${P.map(p => `<span class="c">${ptSw(`data-pt="${p}" data-u="${esc(u.id)}"`, on(u, p), name + ' · ' + t(PT[p][2]), t(PT[p][2]))}</span>`).join('')}</div>`; };
      const G = ['superadmin', 'management', 'manager', 'worker'].map(r => [r, list.filter(u => u.role === r)]).filter(x => x[1].length);
      return `<div class="rp-r rp-h"><span>${esc(t('name'))}</span>${P.map(p => `<span class="c">${esc(t(PT[p][2]))}</span>`).join('')}</div>` + (G.length ? G.map(([r, l]) => (r === 'superadmin' || searching ? '' : `<div class="rp-r rp-g"><b>${esc(t('role_' + r))}</b>${P.map(p => { const a = l.every(u => on(u, p)); return `<span class="c"><button type="button" class="btn line" data-pg="${p}" data-r="${r}" data-on="${a ? '' : 1}" aria-label="${esc(t('role_' + r) + ' · ' + t(PT[p][2]) + ' · ' + t(a ? 'rp_allOff' : 'rp_allOn'))}">${esc(t(a ? 'rp_allOff' : 'rp_allOn'))}</button></span>`; }).join('')}</div>`) + l.map(row).join('')).join('') : empty('users', t('nobodyHere')));
    }
    function partTab(f) {
      const n = p => App.users.filter(u => !u.deleted && u.active !== false && App.feat(p, u)).length;
      FS.tab = 'all';
      return `<div class="sec-h"><h2>${esc(t('set_' + f.id))}</h2><p class="muted">${esc(t('setd_' + f.id))}</p></div>
        <div class="ft-only">${icon('lock')}<span>${esc(t('ft_onlySuper'))}</span></div>
        <div class="rp-l">${f.parts.map(p => `<div><span class="l-ic ${PT[p][1]}">${icon(PT[p][0])}</span><span><b>${esc(t(PT[p][2]))}<em data-ptn="${p}">${esc(t('rp_n', {n: n(p)}))}</em></b><small>${esc(t(PT[p][3]))}</small></span></div>`).join('')}</div>
        <div class="card rp-own"><span><b>${esc(t('rp_own'))}</b><small>${esc(t('rp_ownD'))}</small></span>${ptSw('data-own', (App.access[f.own || 'rainEdit'] || {}).own !== false, t('rp_own'))}</div>
        <div class="ft-tools">${PC.searchBox(t('searchPerson'), FS.q)}</div>
        <div class="card pad0 rp" data-rp>${partRows(f)}</div>`;
    }
    function wireParts(body, f) {
      const redraw = () => { $('[data-rp]', body).innerHTML = partRows(f); f.parts.forEach(p => { $(`[data-ptn="${p}"]`, body).textContent = t('rp_n', {n: App.users.filter(u => !u.deleted && u.active !== false && App.feat(p, u)).length}); }); };
      $('[data-q]', body).oninput = e => { FS.q = e.target.value; redraw(); };
      $('[data-own]', body).onchange = async e => { const on = e.target.checked; e.target.blur(); const ok = f.own || 'rainEdit'; try { await DPStore.set('access', ok, {own: on}); } catch (x) { return draw(); } App.audit(on ? 'featOn' : 'featOff', ok, {name: t('set_' + f.id) + ' · ' + t('rp_own')}); toast(t('saved')); };
      $('[data-rp]', body).onchange = async e => {
        const c = e.target.closest('[data-pt]'); if (!c) return;
        const p = c.dataset.pt, uid = c.dataset.u, on = c.checked, name = App.userName(uid); c.blur();
        try { await App.setFeat(p, uid, on); } catch (x) { return redraw(); }
        App.audit(on ? 'featOn' : 'featOff', uid, {name: name + ' · ' + t('set_' + p)}); toast(`${t(on ? 'ft_opened' : 'ft_closed', {n: name})} · ${t(PT[p][2])}`); redraw();
      };
      $('[data-rp]', body).onclick = async e => {
        const b = e.target.closest('[data-pg]'); if (!b) return;
        const p = b.dataset.pg, r = b.dataset.r, on = !!b.dataset.on, l = App.users.filter(u => !u.deleted && u.active !== false && u.role === r && App.feat(p, u) !== on); b.blur(); if (!l.length) return;
        try { await App.setFeats(p, Object.fromEntries(l.map(u => [u.id, on]))); } catch (x) { return redraw(); }
        App.audit(on ? 'featOn' : 'featOff', p, {name: `${t('role_' + r)} · ${t('set_' + p)} · ${l.map(u => DP.uname(u.name)).join('、')}`}); toast(`${t(on ? 'ft_opened' : 'ft_closed', {n: t('role_' + r)})} · ${t(PT[p][2])}`); redraw();
      };
    }
    function listEditor(key, list, label) {
      return `<div class="card"><form class="row addtop" data-addf="${key}"><div class="inwrap grow"><input name="v" placeholder="${esc(t('addNew'))}"></div><button class="btn primary">${icon('plus')}${esc(t('add'))}</button></form><div class="chips edit" data-list="${key}">${list.map((v, i) => `<span class="chip on"><button type="button" class="ctr" data-tr="${i}" title="${esc(t('namesPerLang'))}">${esc(label(v))}${icon('globe')}</button><button class="x" data-rm="${i}" aria-label="${esc(t('delete'))}">${icon('x')}</button></span>`).join('') || `<span class="muted">${esc(t('nothingYet'))}</span>`}</div>
        ${list.length ? `<p class="muted sm" style="margin-top:10px">${esc(t('tapToTranslate'))}${SORTABLE.includes(key) && list.length > 1 ? ' ' + esc(t('dragToOrder')) : ''}</p>` : ''}</div>`;
    }
    function typeCard(ty) {
      const fields = L.fieldsOfKind(ty.kind);
      return `<div class="card tcard" data-ty="${esc(ty.id)}"><div class="card-h"><h3><span class="l-ic brand">${icon(ty.icon || 'tasks')}</span>${esc(L.typeName(ty))}</h3><span class="row">${pill(t(ty.kind === 'tree' ? 'perTree' : 'perBlock'), ty.kind === 'tree' ? 'green' : 'blue')}${!ty.builtin ? `<button class="iconbtn sm" data-delty="${esc(ty.id)}">${icon('trash')}</button>` : ''}</span></div>
        <div class="grid3"><div class="field tname"><span>${esc(t('typeName'))}</span><div class="row nowrap"><input data-tf="name" value="${esc(ty.name || '')}" placeholder="${esc(ty.builtin ? DP.tIn(DP.lang, 'tt_' + ty.builtin) : '')}"><button type="button" class="iconbtn" data-trty="${esc(ty.id)}" title="${esc(t('namesPerLang'))}" aria-label="${esc(t('namesPerLang'))}">${icon('globe')}</button></div></div>
          <label class="field"><span>${esc(t('points'))}</span><input data-tf="points" type="number" min="0" step="0.5" value="${esc((App.settings.points || {})[ty.id] ?? 1)}"></label>
          ${ty.id === 'prune' || ty.kpi ? `<label class="field"><span>${esc(t('kpiPerDay'))}</span><input data-tf="kpiTarget" type="number" min="0" value="${esc(ty.kpiTarget ?? '')}" placeholder="${esc(t('optional'))}"></label>` : ''}</div>
        <div class="fmodes">${fields.map(f => `<div class="fm"><span>${esc(t('f_' + f))}${f === 'eremark' ? ` <small class="muted">${esc(t('perTreeRow'))}</small>` : ''}</span><div class="seg sm" data-fm="${f}">${(f === 'photo' && ty.kind === 'tree' ? ['optional', 'required'] : ['off', 'optional', 'required']).map(m => `<button data-m="${m}" class="${L.mode(ty, f) === m ? 'on' : ''}">${esc(t('fm_' + m))}</button>`).join('')}</div></div>`).join('')}</div>
        <div class="cfields"><h4>${esc(t('ownFields'))}</h4><p class="muted sm">${esc(t('ownFieldsHint'))}</p><div class="stack sm" data-cfs>${L.customOf(ty).map(c => cfRow(ty, {...c, saved: true})).join('')}</div>
          <button type="button" class="btn sm line" data-cfadd>${icon('plus')}${esc(t('addField'))}</button></div>
        <div class="savebar"><button class="btn primary block" data-savety="${esc(ty.id)}">${esc(t('save'))}</button></div></div>`;
    }
    // one of a template's own fields: name, kind of answer (text / number / choice + choices), off / optional / required
    function cfRow(ty, c) {
      const ty2 = c.type || 'text';
      return `<div class="cfrow" data-cf="${esc(c.id)}"><div class="row nowrap"><input data-cfn value="${esc(c.name || '')}" placeholder="${esc(t('fieldNamePh'))}">
          <select data-cft>${['text', 'number', 'choice'].map(k => `<option value="${k}"${k === ty2 ? ' selected' : ''}>${esc(t('cft_' + k))}</option>`).join('')}</select>
          ${c.saved ? `<button type="button" class="iconbtn sm" data-trcf="${esc(c.id)}" aria-label="${esc(t('namesPerLang'))}">${icon('globe')}</button>` : ''}<button type="button" class="iconbtn sm" data-cfdel aria-label="${esc(t('delete'))}">${icon('trash')}</button></div>
        <input data-cfo class="${ty2 === 'choice' ? '' : 'hide'}" value="${esc((c.options || []).join(', '))}" placeholder="${esc(t('choicesPh'))}">
        <div class="seg sm" data-cfm>${['off', 'optional', 'required'].map(m => `<button type="button" data-m="${m}" class="${(c.mode || 'optional') === m ? 'on' : ''}">${esc(t('fm_' + m))}</button>`).join('')}</div></div>`;
    }
    // Settings > 通知: for each kind of notice and each role, 不收 / 收到 / 必收; then the morning time and the
    // switch that lets management hear about all work, not only the work they gave out (Bryan 12-17)
    function notifTab(S) {
      const N = DPNotif, cfg = S.notif || {}, sup = App.user.role === 'superadmin';
      // a locked cell (always 必收) or one set by the switch below can't be picked here
      const sel = (k, r) => { const v = N.cell(cfg, k.id, r), fixed = (k.lock || []).includes(r) || (k.sw && r === 'management'); return `<select data-nc="${k.id}" data-r="${r}" class="nc-${v}"${fixed ? ` disabled data-fixed="${k.sw && r === 'management' ? 'sw' : 'lock'}"` : ''} aria-label="${esc(t('nk_' + k.id) + ' · ' + t('role_' + r))}">${['off', 'on', 'must'].map(x => `<option value="${x}"${x === v ? ' selected' : ''}>${esc(t('nc_' + x))}</option>`).join('')}</select>`; };
      return `<div data-nfwrap><div class="card nf-set"><div class="nf-row nf-head"><span></span>${N.ROLES.map(r => `<b>${esc(t('role_' + r))}</b>`).join('')}</div>
        ${N.GROUPS.filter(g => g !== 'system').map(g => `<div class="nf-g">${esc(t('ng_' + g))}</div>` + N.KINDS.filter(k => k.group === g).map(k => `<div class="nf-row"><span>${esc(t('nk_' + k.id))}</span>${N.ROLES.map(r => k.roles.includes(r) ? sel(k, r) : '<i class="nf-na">—</i>').join('')}</div>`).join('')).join('')}</div>
        <div class="card stack">
          <label class="fieldrow"><span><b>${esc(t('notifMorning'))}</b><br><small class="muted">${esc(t('notifMorningHint'))}</small></span><input type="time" min="04:00" max="12:00" name="nfMorning" value="${esc(cfg.morning || N.DEFAULTS.morning)}"></label>
          <label class="fieldrow"><span><b>${esc(t('notifMgmtChanges'))}</b><br><small class="muted">${esc(t('notifMgmtChangesHint'))}</small></span><span class="switch"><input type="checkbox" name="nfMgmtChanges" ${cfg.mgmtChanges !== false ? 'checked' : ''}><span></span></span></label>
          <label class="fieldrow"><span><b>${esc(t('notifMgmtAll'))}</b><br><small class="muted">${esc(t('notifMgmtAllHint'))}</small></span><span class="switch"><input type="checkbox" name="nfMgmtAll" ${cfg.mgmtAll ? 'checked' : ''}><span></span></span></label>
          ${sup ? `<label class="fieldrow"><span><b>${esc(t('notifSmsLowAt'))}</b><br><small class="muted">${esc(t('notifSysHint'))}</small></span><span class="inwrap sm"><input type="number" min="0" max="10000" step="1" name="nfSmsLow" value="${esc(cfg.smsLowAt ?? N.DEFAULTS.smsLowAt)}"><b class="post">USD</b></span></label>` : ''}</div>
        <div class="sendbar savebar" data-nfbar><span class="sb-msg ok" data-nfmsg>${esc(t('mi_allSaved'))}</span><button class="btn primary" data-nfsave disabled>${icon('check')}${esc(t('save'))}</button></div></div>`;
    }
    function wireNotif(body) {
      const bar = $('[data-nfbar]', body), wrap = $('[data-nfwrap]', body); if (!bar || !wrap) return;
      const dirty = on => { bar.classList.toggle('ready', on); $('[data-nfsave]', bar).disabled = !on; const m = $('[data-nfmsg]', bar); m.textContent = t(on ? 'mi_unsaved' : 'mi_allSaved'); m.classList.toggle('ok', !on); };
      wrap.addEventListener('change', e => { const s2 = e.target.closest('[data-nc]'); if (s2) s2.className = 'nc-' + s2.value;
        // the switch shows at once in the management cells it sets
        if (e.target.name === 'nfMgmtChanges') $$('[data-fixed="sw"]', wrap).forEach(x => { x.value = e.target.checked ? 'on' : 'off'; x.className = 'nc-' + x.value; });
        dirty(true); });
      wrap.addEventListener('input', () => dirty(true));
      $('[data-nfsave]', bar).onclick = () => {
        const old = App.settings.notif || {}, cells = {};
        $$('[data-nc]', body).forEach(x => { (cells[x.dataset.nc] = cells[x.dataset.nc] || {})[x.dataset.r] = x.value; });
        const sms = $('[name=nfSmsLow]', body);
        const notif = {...old, cells, morning: (v => v && v >= '04:00' && v <= '12:00' ? v : DPNotif.DEFAULTS.morning)($('[name=nfMorning]', body).value), mgmtAll: $('[name=nfMgmtAll]', body).checked, mgmtChanges: $('[name=nfMgmtChanges]', body).checked};
        if (sms) notif.smsLowAt = Math.max(0, +sms.value || 0);
        saveS({notif}, 'notif').then(() => dirty(false));
      };
    }
    function wire(body) {
      const S = App.settings, on = (q, f) => $$(q, body).forEach(b => b.onclick = e => f(b, e));
      on('[data-save]', () => saveS({seasonGapDays: +$('[name=seasonGapDays]', body).value || 60, farMetres: +$('[name=farMetres]', body).value || 30, rainDayMm: +$('[name=rainDayMm]', body).value || 1, rainDayEst: +$('[name=rainDayEst]', body).value || 1, autoDeduct: $('[name=autoDeduct]', body).checked, managersCanAddWorkers: $('[name=managersCanAddWorkers]', body).checked}));
      // gardens
      $$('[data-sn]', body).forEach(i => i.onchange = () => { const v = i.value.trim(); if (v) DPStore.set('sites', i.dataset.sn, {name: v}).then(() => { App.audit('siteEdit', i.dataset.sn, {name: v}); toast(t('saved')); }); });
      // the arrows move the garden in the person's own order (Bryan 01-01: the same order as the one dragged on the map, both ways);
      // sites.order, the order for everyone, is left as it is
      const reorder = (i, d) => { const l = App.orderSites(App.sites.map(x => x.id)); if (!l[i + d]) return; [l[i], l[i + d]] = [l[i + d], l[i]]; App.saveSiteOrder(l); draw(); };
      on('[data-up]', b => reorder(+b.dataset.up, -1)); on('[data-down]', b => reorder(+b.dataset.down, 1));
      on('[data-dels]', async b => { const id = b.dataset.dels, n = (await PC.trees(id)).length; if (n) return toast(t('siteHasTrees', {n}), true); if (await ask(t('deleteSiteAsk', {s: App.siteName(id)}), {danger: true, ok: t('delete')})) { await DPStore.set('sites', id, {deleted: true}); App.audit('siteDelete', id); } });
      on('[data-adds]', async () => { const code = $('[name=code]', body).value.trim().toUpperCase(), name = $('[name=name]', body).value.trim(); if (!/^[A-Z]{1,4}$/.test(code)) return toast(t('siteCodeBad'), true); if (!name) return toast(t('enterName'), true); const old = await DPStore.get('sites', code); if (old && !old.deleted) return toast(t('siteCodeUsed'), true); await DPStore.set('sites', code, {name, order: App.sites.length, deleted: false}); App.audit('siteAdd', code, {name}); toast(t('saved')); });
      // 类别 / 单位 order: drag, then 保存排列 (取消 puts the saved order back)
      SORTABLE.forEach(k => { const box = $(`[data-list="${k}"]`, body); if (box) DPUI.sortChips(box, order => {
        const base = curList(k), l = order.map(i => base[i]), same = l.join('\u0001') === savedList(k).join('\u0001');
        if (same) delete ORD[k]; else ORD[k] = l; draw(); }); });
      on('[data-ordx]', () => { SORTABLE.forEach(k => delete ORD[k]); draw(); });
      on('[data-ordok]', async () => { const patch = {}; SORTABLE.forEach(k => { if (ORD[k]) patch[k] = curList(k); }); if (!Object.keys(patch).length) return;
        await saveS(patch, 'order'); SORTABLE.forEach(k => delete ORD[k]); draw(); });
      // simple lists
      $$('[data-addf]', body).forEach(f => f.onsubmit = e => { e.preventDefault(); const k = f.dataset.addf, v = f.elements.v.value.trim(); if (!v) return; const l = SORTABLE.includes(k) ? curList(k) : S[k] || []; if (l.includes(v)) return toast(t('alreadyThere'), true); delete ORD[k]; saveS({[k]: [...l, v]}, k); });
      on('[data-rm]', async b => { const k = b.closest('[data-list]').dataset.list, l = (SORTABLE.includes(k) ? curList(k) : S[k] || []).slice(); const v = l[+b.dataset.rm]; if (await ask(t('removeAsk', {v: k === 'problemKinds' && BUILTIN_KINDS.includes(v) ? t('pk_' + v) : k === 'stockKinds' && window.stockKindName ? stockKindName(v) : v}), {ok: t('delete'), danger: true})) { l.splice(+b.dataset.rm, 1); delete ORD[k]; saveS({[k]: l}, k); } });
      // measurement items
      const readM = () => $$('[data-mi]', body).map(c => { const g = f => c.querySelector(`[data-f="${f}"]`); const old = (S.measureItems || [])[+c.dataset.mi] || {}; return {id: old.id || 'm' + DP.newId().slice(-6), name: g('name').value.trim(), unit: g('unit').value.trim(), min: g('min').value === '' ? null : +g('min').value, max: g('max').value === '' ? null : +g('max').value, onDash: g('onDash').checked}; });
      // a new item goes on top, right under the button, with its name ready to type (Bryan 12-16: at the bottom it was easy to miss)
      on('[data-addm]', () => saveS({measureItems: [{id: 'm' + DP.newId().slice(-6), name: t('newItem'), unit: '', min: null, max: null, onDash: false}, ...readM()]}, 'measureItems')
        .then(() => setTimeout(() => { const i = $('[data-mi="0"] [data-f="name"]', body); if (i) { i.scrollIntoView({block: 'center', behavior: 'smooth'}); i.focus({preventScroll: true}); i.select(); } }, 250)));
      // the save button stays in view at the bottom of the screen and lights up as soon as something is changed (Bryan 12-16: at the end of a long list it was hard to find)
      const msBar = $('[data-msbar]', body), msDirty = on => { if (!msBar) return; msBar.classList.toggle('ready', on); $('[data-savem]', msBar).disabled = !on; const m = $('[data-msmsg]', msBar); m.textContent = t(on ? 'mi_unsaved' : 'mi_allSaved'); m.classList.toggle('ok', !on); };
      if (msBar) $$('[data-mi] [data-f]', body).forEach(x => { x.addEventListener('input', () => msDirty(true)); x.addEventListener('change', () => msDirty(true)); });
      // order: the list here is the order of the rows on the dashboard's 土壤 card. A card moves at once on screen;
      // 保存 keeps the new order (Bryan 12-16)
      const msNumber = () => $$('[data-mi]', body).forEach((c, k, l) => { c.querySelector('[data-mino]').textContent = k + 1; c.querySelector('[data-mup]').disabled = !k; c.querySelector('[data-mdn]').disabled = k === l.length - 1; });
      const msMove = (btn, d) => {
        const c = btn.closest('[data-mi]'), to = d < 0 ? c.previousElementSibling : c.nextElementSibling;
        if (!to || !to.matches('[data-mi]')) return;
        const y = c.getBoundingClientRect().top;
        if (d < 0) to.before(c); else to.after(c);
        msNumber(); msDirty(true);
        window.scrollBy(0, c.getBoundingClientRect().top - y);   // the moved card stays under the finger, so it can be pressed again
        c.classList.remove('moved'); void c.offsetWidth; c.classList.add('moved');
        btn.focus({preventScroll: true});
      };
      $$('[data-mup]', body).forEach(x => x.onclick = () => msMove(x, -1));
      $$('[data-mdn]', body).forEach(x => x.onclick = () => msMove(x, 1));
      on('[data-savem]', () => { const l = readM(); if (l.some(x => !x.name)) return toast(t('enterName'), true); saveS({measureItems: l}, 'measureItems').then(() => msDirty(false)); });
      on('[data-delm]', async b => { if (await ask(t('deleteMeasureAsk'), {danger: true, ok: t('delete')})) { const l = readM(); l.splice(+b.dataset.delm, 1); saveS({measureItems: l}, 'measureItems'); } });
      // store form fields
      $$('[data-sfm]', body).forEach(sg => sg.onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; $$('[data-m]', sg).forEach(x => x.classList.toggle('on', x === b)); });
      const readSF = () => {
        const m = k => (($(`[data-sfm="${k}"] [data-m].on`, body) || {}).dataset || {}).m || 'off';
        const fields = Object.fromEntries(['supplier', 'site', 'block', 'person', 'note'].map(f => [f, m(f)]));
        const custom = $$('[data-sc]', body).map(r => { const i = +r.dataset.sc, old = (S.stockCustom || [])[i] || {}; return {id: old.id || 'c' + DP.newId().slice(-6), name: $('[data-scn]', r).value.trim(), mode: m('c' + i)}; });
        return {fields, custom};
      };
      const smode = $('[data-smode]', body); if (smode) smode.onclick = e => { const b = e.target.closest('[data-m]'); if (!b || b.classList.contains('on')) return; saveS({stockMode: b.dataset.m}, 'stockMode'); };
      on('[data-sfsave]', () => { const {fields, custom} = readSF(); if (custom.some(c => !c.name)) return toast(t('enterName'), true); saveS({stockFields: fields, stockCustom: custom}, 'stockFields'); });
      on('[data-scadd]', () => { const {fields, custom} = readSF(); saveS({stockFields: fields, stockCustom: [...custom.filter(c => c.name), {id: 'c' + DP.newId().slice(-6), name: t('newField'), mode: 'optional'}]}, 'stockFields'); });
      on('[data-scdel]', async b => { if (!await ask(t('removeAsk', {v: (S.stockCustom || [])[+b.dataset.scdel].name}), {danger: true, ok: t('delete')})) return; const {fields, custom} = readSF(); custom.splice(+b.dataset.scdel, 1); saveS({stockFields: fields, stockCustom: custom}, 'stockFields'); });
      // task types
      $$('[data-fm]', body).forEach(sg => sg.onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; $$('[data-m]', sg).forEach(x => x.classList.toggle('on', x === b)); });
      on('[data-savety]', b => saveType(b.closest('[data-ty]')));
      on('[data-delty]', async b => { if (!await ask(t('deleteTypeAsk'), {danger: true, ok: t('delete')})) return; const stored = (S.taskTypes || []).filter(x => x.id !== b.dataset.delty).concat({id: b.dataset.delty, deleted: true}); saveS({taskTypes: stored}, 'taskTypes'); });
      on('[data-addtype]', () => newType());
      const dch = $('[data-durchips]', body); if (dch) dch.onchange = () => saveS({taskDurChips: dch.checked}, 'taskDurChips');
      $$('[data-ty]', body).forEach(card => {
        const ty = App.typeOf(card.dataset.ty);
        card.addEventListener('click', async e => {
          const sg = e.target.closest('[data-cfm] [data-m]');
          if (sg) { $$('[data-m]', sg.parentElement).forEach(x => x.classList.toggle('on', x === sg)); return; }
          if (e.target.closest('[data-cfadd]')) { $('[data-cfs]', card).insertAdjacentHTML('beforeend', cfRow(ty, {id: 'f' + DP.newId().slice(-6), name: '', type: 'text', mode: 'optional'})); const r = $('[data-cfs]', card).lastElementChild; $('[data-cfn]', r).focus(); return; }
          const del = e.target.closest('[data-cfdel]');
          if (del) { const r = del.closest('[data-cf]'), name = $('[data-cfn]', r).value.trim(); if (name && L.customOf(ty).some(c => c.id === r.dataset.cf) && !(await ask(t('removeFieldAsk', {v: name}), {danger: true, ok: t('delete')}))) return; r.remove(); return; }
          const tr = e.target.closest('[data-trcf]');
          if (tr) { const c = L.customOf(ty).find(x => x.id === tr.dataset.trcf); if (c) nameSheet(specOf('cf', {ty, c})); return; }
          if (e.target.closest('[data-trty]')) nameSheet(specOf('type', ty));
        });
        card.addEventListener('change', e => { const s2 = e.target.closest('[data-cft]'); if (s2) s2.closest('[data-cf]').querySelector('[data-cfo]').classList.toggle('hide', s2.value !== 'choice'); });
      });
      // names per language: tap a variety / problem type / unit / stock kind chip, or a measurement item's button
      const CAT = {varieties: 'var', problemKinds: 'pk', units: 'unit', stockKinds: 'sk'};
      on('[data-tr]', b => { const k = b.closest('[data-list]').dataset.list, v = (SORTABLE.includes(k) ? curList(k) : (S[k] || []))[+b.dataset.tr]; if (v != null) nameSheet(specOf(CAT[k], v)); });
      on('[data-trm]', b => { const m = (S.measureItems || [])[+b.dataset.trm]; if (m && m.id) nameSheet(specOf('meas', m)); });
      if (tab === 'words') wireWords(body);
      if (tab === 'notif') wireNotif(body);
    }
    function saveType(card) {
      const id = card.dataset.ty, ty = App.typeOf(id), S = App.settings;
      const fields = Object.fromEntries($$('[data-fm]', card).map(sg => [sg.dataset.fm, ($('[data-m].on', sg) || {}).dataset.m || 'off']));
      const g = f => { const x = card.querySelector(`[data-tf="${f}"]`); return x ? x.value.trim() : ''; };
      const kt = g('kpiTarget');
      const custom = $$('[data-cf]', card).map(r => ({id: r.dataset.cf, name: $('[data-cfn]', r).value.trim(), type: $('[data-cft]', r).value,
        options: $('[data-cft]', r).value === 'choice' ? [...new Set($('[data-cfo]', r).value.split(/[,，、\n]/).map(x => x.trim()).filter(Boolean))] : [],
        mode: ($('[data-cfm] [data-m].on', r) || {dataset: {m: 'optional'}}).dataset.m}));
      if (custom.some(c => !c.name)) return toast(t('enterFieldName'), true);
      if (custom.some(c => c.type === 'choice' && !c.options.length)) return toast(t('enterChoices'), true);
      const entry = {...((S.taskTypes || []).find(x => x.id === id) || {id}), fields, custom, name: g('name') || null, ...(kt !== '' ? {kpiTarget: +kt} : {kpiTarget: null})};
      if (!ty.builtin) Object.assign(entry, {kind: ty.kind, icon: ty.icon, order: ty.order});
      const pts = g('points');
      saveS({taskTypes: (S.taskTypes || []).filter(x => x.id !== id).concat(entry), points: {...(S.points || {}), [id]: pts === '' ? 1 : +pts}}, 'taskTypes');
    }
    function newType() {
      const icons = ['tasks', 'leaf', 'drop', 'spray', 'scissors', 'sprout', 'tree', 'fruit', 'bug', 'gauge', 'box', 'flag'];
      let ic = 'tasks';
      const s = sheet({title: t('addTaskType'), body: `<label class="field"><span>${esc(t('typeName'))}<em>*</em></span><input name="n" placeholder="${esc(t('typeNamePh'))}"></label>
        <div class="field"><span>${esc(t('recordedPer'))}</span><div class="seg" data-k><button data-v="tree" class="on">${esc(t('perTree'))}</button><button data-v="block">${esc(t('perBlock'))}</button></div><small>${esc(t('recordedPerHint'))}</small></div>
        <div class="field"><span>${esc(t('icon'))}</span><div class="chips wrap" data-ic>${icons.map(i => `<button type="button" class="chip ico ${i === ic ? 'on' : ''}" data-i="${i}">${icon(i)}</button>`).join('')}</div></div>`,
        foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('add'))}</button>`});
      let kind = 'tree';
      s.q('[data-k]').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; kind = b.dataset.v; $$('[data-v]', s.el).forEach(x => x.classList.toggle('on', x === b)); };
      s.q('[data-ic]').onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; ic = b.dataset.i; $$('[data-i]', s.el).forEach(x => x.classList.toggle('on', x === b)); };
      s.q('[data-ok]').onclick = () => {
        const name = s.q('[name=n]').value.trim(); if (!name) return DPUI.miss(s.q('[name=n]'), t('enterName'));
        const fields = Object.fromEntries(L.fieldsOfKind(kind).map(f => [f, f === 'remark' || f === 'photo' ? 'optional' : 'off']));
        const ty = {id: 'c' + DP.newId().slice(0, 8), name, kind, icon: ic, order: 20 + App.types.length, fields};
        JUMP = ty.id; saveS({taskTypes: [...(App.settings.taskTypes || []), ty]}, 'taskTypes'); s.close();
      };
    }
    // ---------- 用语与翻译: every word of both apps, plus the names set in Settings, per language ----------
    function wordsTab() {
      if (!ws.ready) { Promise.all(DP.LANGS.map(l => DP.loadLang(l.id))).then(() => { ws.ready = true; if (tab === 'words') draw(); }); return `<div class="card"><div class="empty sm"><span class="spin"></span></div></div>`; }
      const undo = lastReplace();
      return `<div class="card stack"><div class="row wrap"><div class="inwrap grow">${icon('search')}<input data-wq type="search" value="${esc(ws.q)}" placeholder="${esc(t('wordsSearch'))}"></div>
          <select data-wl aria-label="${esc(t('language'))}">${DP.LANGS.map(l => `<option value="${l.id}"${l.id === ws.lang ? ' selected' : ''}>${esc(DP.langBoth(l.id))}</option>`).join('')}</select></div>
        <div class="row wrap sp"><label class="switch sm"><input type="checkbox" data-wchg ${ws.changed ? 'checked' : ''}><span></span>${esc(t('onlyChanged'))}</label>
          <span class="row wrap">${undo ? `<button class="btn line sm" data-wundo>${icon('undo')}${esc(t('undoReplace', {n: undo.items.length}))}</button>` : ''}<button class="btn line sm" data-wx>${icon('download')}${esc(t('wordsXfer'))}</button><button class="btn soft sm" data-fr>${icon('edit')}${esc(t('findReplace'))}</button></span></div>
        <p class="muted sm">${esc(t('wordsHint'))}</p></div>
        <div class="card pad0"><div class="list" data-wlist></div></div><div data-wmorebox></div>`;
    }
    function wireWords(body) {
      if (!ws.ready) return;
      const list = $('[data-wlist]', body), more = $('[data-wmorebox]', body);
      const paint = () => {
        const q = ws.q.trim().toLowerCase(), l = ws.lang;
        let rows = allTerms();
        const fk = ws.focus && ws.focus.until > Date.now() ? ws.focus.k : null, keep = x => fk && codeOf(x) === fk;   // the word just saved stays in view even if it no longer matches
        if (ws.changed) rows = rows.filter(x => keep(x) || x.changed());
        if (q) rows = rows.filter(x => keep(x) || (x.word || '').toLowerCase().includes(q) || DP.LANGS.some(g => x.text(g.id).toLowerCase().includes(q)));
        const show = rows.slice(0, ws.shown);
        let sec = '';
        list.innerHTML = show.map((x, i) => { const h = x.group !== sec ? `<div class="li-h">${esc(t(x.group))}</div>` : ''; sec = x.group;
          return h + `<button class="li" data-wi="${i}" data-wk="${esc(codeOf(x))}"><span class="l-main"><b>${esc(x.text(l))}</b><small>${esc(l === 'en' ? x.text('zh-Hans') : x.text('en'))}${x.what ? ' · ' + esc(x.what) : ''}</small></span><span class="l-end">${x.changed(l) ? pill(t('changedWord'), 'amber') : ''}${icon('chevR')}</span></button>`; }).join('') || empty('search', t('nothingFound'));
        list.onclick = e => { const b = e.target.closest('[data-wi]'); if (b) nameSheet(show[+b.dataset.wi]); };
        more.innerHTML = rows.length > show.length ? `<button class="btn line block" data-wmore>${esc(t('showMoreN', {n: rows.length - show.length}))}</button>` : '';
        const mb = $('[data-wmore]', more); if (mb) mb.onclick = () => { ws.shown += 120; paint(); };
        // back to the word just saved, so the list does not jump to the top
        const f = ws.focus;
        if (f && f.until > Date.now()) { const r = $$('[data-wk]', list).find(b => b.dataset.wk === f.k); if (r) { r.classList.add('flash'); const go = () => r.scrollIntoView && r.scrollIntoView({block: 'center'}); go(); requestAnimationFrame(go); } }
      };
      let tm; $('[data-wq]', body).oninput = e => { ws.q = e.target.value; ws.shown = 80; clearTimeout(tm); tm = setTimeout(paint, 150); };
      $('[data-wl]', body).onchange = e => { ws.lang = e.target.value; paint(); };
      $('[data-wchg]', body).onchange = e => { ws.changed = e.target.checked; ws.shown = 80; paint(); };
      $('[data-fr]', body).onclick = () => findReplace(ws.lang);
      $('[data-wx]', body).onclick = () => wordsXfer();
      const ub = $('[data-wundo]', body); if (ub) ub.onclick = undoReplace;
      paint();
    }
    draw();
  }});

  // ---------- one name or word in every language ----------
  // spec.word: a built-in word (changes go to settings.words[lang][key]); otherwise cat/key/base: a name typed in Settings
  // (changes go to settings.names[cat][key][lang]). Empty = the built-in word or the name as typed.
  const langIds = () => DP.LANGS.map(l => l.id);
  const codeOf = x => x.word ? 'w:' + x.word : 'n:' + x.cat + ':' + x.key;
  const marks = s => (String(s).match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(' ');
  function term(spec) {
    const own = l => {
      if (spec.word) { const v = ((App.settings.words || {})[l] || {})[spec.word]; return typeof v === 'string' ? v : ''; }
      const v = (((App.settings.names || {})[spec.cat] || {})[spec.key] || {})[l]; return typeof v === 'string' ? v : '';
    };
    const base = l => spec.word ? DP.builtIn(l, spec.word) : spec.base;
    return {...spec, own, base, text: l => own(l).trim() || base(l), changed: l => l ? !!own(l).trim() : langIds().some(x => own(x).trim())};
  }
  // a patch for App settings that sets one language's text of a term ('' clears it)
  function patchOf(x, l, v, into = {}) {
    if (x.word) { into.words = into.words || {}; (into.words[l] = into.words[l] || {})[x.word] = v; }
    else { into.names = into.names || {}; const c = into.names[x.cat] = into.names[x.cat] || {}; (c[x.key] = c[x.key] || {})[l] = v; }
    return into;
  }
  const PK = ['pest', 'disease', 'trunkCrack', 'waterlog', 'fruitDrop', 'other', 'unknown'], UB = ['bag', 'kg', 'L', 'bottle', 'pack', 'g', 'ml'], SB = ['fertilizer', 'pesticide', 'other'];
  function specOf(cat, v) {
    const S = App.settings;
    if (cat === 'type') return v.builtin && !v.name ? {word: 'tt_' + v.builtin, group: 'wg_items', what: t('nav_templates')} : {cat, key: v.id, base: v.name, group: 'wg_items', what: t('nav_templates')};
    if (cat === 'cf') return {cat, key: v.ty.id + ':' + v.c.id, base: v.c.name, group: 'wg_items', what: L.typeName(v.ty) + ' · ' + t('ownFields')};
    if (cat === 'opt') return {cat, key: v.ty.id + ':' + v.c.id + ':' + v.o, base: v.o, group: 'wg_items', what: L.typeName(v.ty) + ' · ' + L.cfName(v.ty, v.c)};
    if (cat === 'pk') return PK.includes(v) ? {word: 'pk_' + v, group: 'wg_items', what: t('set_problems')} : {cat, key: v, base: v, group: 'wg_items', what: t('set_problems')};
    if (cat === 'unit') return UB.includes(v) ? {word: 'u_' + v, group: 'wg_items', what: t('set_unitsOnly')} : {cat, key: v, base: v, group: 'wg_items', what: t('set_unitsOnly')};
    if (cat === 'sk') return SB.includes(v) ? {word: 'k_' + v, group: 'wg_items', what: t('stockKinds')} : {cat, key: v, base: v, group: 'wg_items', what: t('stockKinds')};
    if (cat === 'meas') return {cat, key: v.id, base: v.name, group: 'wg_items', what: t('set_measure')};
    if (cat === 'si') return {cat, key: v.id, base: v.name, group: 'wg_items', what: t(App.usageMode() ? 'nav_usage' : 'nav_stock') + ' · ' + t('stockItems')};
    return {cat: 'var', key: v, base: v, group: 'wg_items', what: t('set_varieties')};
  }
  // the names set in Settings first (templates, their fields and choices, varieties, problem types…), then every other word
  function allTerms() {
    const S = App.settings, out = [], seen = new Set(), add = sp => { const k = sp.word ? 'w:' + sp.word : sp.cat + ':' + sp.key; if (!seen.has(k)) { seen.add(k); out.push(term(sp)); } };
    for (const ty of App.types) { add(specOf('type', ty)); for (const c of L.customOf(ty)) { add(specOf('cf', {ty, c})); for (const o of c.options || []) add(specOf('opt', {ty, c, o})); } }
    (S.varieties || []).forEach(v => add(specOf('var', v)));
    (S.problemKinds || []).forEach(v => add(specOf('pk', v)));
    (S.measureItems || []).filter(m => m.id).forEach(m => add(specOf('meas', m)));
    (S.units || []).forEach(v => add(specOf('unit', v)));
    (S.stockKinds || L.DEFAULT_SETTINGS.stockKinds || []).forEach(v => add(specOf('sk', v)));
    (App.stockItems || []).forEach(i => add(specOf('si', i)));
    DP.wordKeys().filter(k => !/^(ln_)/.test(k)).sort((a, b) => DP.builtIn('en', a).localeCompare(DP.builtIn('en', b))).forEach(k => add({word: k, group: 'wg_all'}));
    return out;
  }
  // other pages open the same per-language names sheet (e.g. a store item's name)
  App.namesOf = (cat, v) => nameSheet(specOf(cat, v));
  async function nameSheet(spec) {
    await Promise.all(langIds().map(l => DP.loadLang(l)));
    const x = spec.text ? spec : term(spec);
    const s = sheet({title: t('namesPerLang'), body: `<p class="muted">${esc(t('namesPerLangHint'))}</p>${x.word ? `<p class="muted sm">${esc(t('wordKey'))}: <code>${esc(x.word)}</code></p>` : ''}
      ${langIds().map(l => `<label class="field"><span>${esc(DP.langBoth(l))}${x.changed(l) ? ' ' + pill(t('changedWord'), 'amber') : ''}</span><div class="row nowrap"><input data-l="${l}" value="${esc(x.own(l))}" placeholder="${esc(x.base(l))}" dir="auto"><button type="button" class="iconbtn sm" data-clr="${l}" aria-label="${esc(t('resetWord'))}" title="${esc(t('resetWord'))}">${icon('undo')}</button></div></label>`).join('')}`,
      foot: `<button class="btn ghost" data-all>${icon('undo')}${esc(t('resetAll'))}</button><span class="grow"></span><button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-save>${esc(t('save'))}</button>`});
    s.el.addEventListener('click', e => { const b = e.target.closest('[data-clr]'); if (b) s.q(`[data-l="${b.dataset.clr}"]`).value = ''; });
    s.q('[data-all]').onclick = () => $$('[data-l]', s.el).forEach(i => { i.value = ''; });
    s.q('[data-save]').onclick = async () => {
      const patch = {};
      for (const i of $$('[data-l]', s.el)) {
        let v = i.value.trim(); const l = i.dataset.l;
        if (v === x.base(l)) v = '';
        if (v && x.word && marks(v) !== marks(x.base(l))) return toast(t('keepMarks', {m: marks(x.base(l))}), true);
        if (v !== x.own(l).trim()) patchOf(x, l, v, patch);
      }
      s.close();
      WS.focus = {k: codeOf(x), until: Date.now() + 5000};
      if (Object.keys(patch).length) await saveS(patch, patch.words ? 'words' : 'names');
    };
  }
  // ---------- find and replace (like Word): one language, a preview of every change with a tick each ----------
  const lastReplace = () => { try { return JSON.parse(DP.ls.get('dp.lastReplace') || 'null'); } catch (e) { return null; } };
  async function undoReplace() {
    const u = lastReplace(); if (!u) return;
    if (!(await ask(t('undoReplaceAsk', {n: u.items.length}), {ok: t('undo')}))) return;
    const patch = {}; u.items.forEach(it => patchOf(it, u.lang, it.prev, patch));
    DP.ls.set('dp.lastReplace', ''); await saveS(patch, 'words');
  }
  async function findReplace(lang0) {
    await Promise.all(langIds().map(l => DP.loadLang(l)));
    let lang = lang0, hits = [];
    const s = sheet({title: t('findReplace'), body: `<label class="field"><span>${esc(t('language'))}</span><select data-l>${DP.LANGS.map(l => `<option value="${l.id}"${l.id === lang ? ' selected' : ''}>${esc(DP.langBoth(l.id))}</option>`).join('')}</select></label>
      <div class="grid2"><label class="field"><span>${esc(t('findWhat'))}</span><input data-f dir="auto"></label><label class="field"><span>${esc(t('replaceWith'))}</span><input data-r dir="auto"></label></div>
      <div class="row sp"><b data-n class="muted"></b><span class="row"><button type="button" class="btn ghost sm" data-tick="1">${esc(t('tickAll'))}</button><button type="button" class="btn ghost sm" data-tick="0">${esc(t('tickNone'))}</button></span></div>
      <div class="list frlist" data-p></div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go disabled>${esc(t('replaceTicked'))}</button>`});
    const mark = (txt, f) => txt.split(f).map(esc).join(`<mark>${esc(f)}</mark>`);
    const paint = () => {
      const f = s.q('[data-f]').value, r = s.q('[data-r]').value;
      hits = f ? allTerms().filter(x => x.text(lang).includes(f)).map(x => ({x, before: x.text(lang), after: x.text(lang).split(f).join(r), on: true})) : [];
      s.q('[data-p]').innerHTML = hits.slice(0, 300).map((h, i) => `<label class="li fr"><input type="checkbox" data-h="${i}" checked><span class="l-main"><span>${mark(h.before, f)}</span><small>→ ${esc(h.after)}</small></span></label>`).join('') + (hits.length > 300 ? `<p class="muted sm">${esc(t('moreNotShown', {n: hits.length - 300}))}</p>` : '');
      s.q('[data-n]').textContent = f ? t('foundN', {n: hits.length}) : '';
      s.q('[data-go]').disabled = !hits.length;
    };
    let tm; const later = () => { clearTimeout(tm); tm = setTimeout(paint, 200); };
    s.q('[data-f]').oninput = later; s.q('[data-r]').oninput = later;
    s.q('[data-l]').onchange = e => { lang = e.target.value; paint(); };
    s.q('[data-p]').onchange = e => { const c = e.target.closest('[data-h]'); if (c) hits[+c.dataset.h].on = c.checked; };
    s.el.addEventListener('click', e => { const b = e.target.closest('[data-tick]'); if (!b) return; const v = b.dataset.tick === '1'; hits.forEach(h => { h.on = v; }); $$('[data-h]', s.el).forEach(c => { c.checked = v; }); });
    s.q('[data-go]').onclick = async () => {
      const pick = hits.filter(h => h.on); if (!pick.length) return toast(t('nothingTicked'), true);
      const bad = pick.find(h => h.x.word && marks(h.after) !== marks(h.x.base(lang)));
      if (bad) return toast(t('keepMarks', {m: marks(bad.x.base(lang))}) + ' · ' + bad.before, true);
      if (!(await ask(t('replaceAsk', {n: pick.length, l: DP.langLabel(lang)}), {ok: t('replaceTicked')}))) return;
      const patch = {}, undo = {lang, items: []};
      for (const h of pick) { const v = h.after === h.x.base(lang) ? '' : h.after; undo.items.push({word: h.x.word, cat: h.x.cat, key: h.x.key, prev: h.x.own(lang)}); patchOf(h.x, lang, v, patch); }
      DP.ls.set('dp.lastReplace', JSON.stringify(undo));
      s.close(); await saveS(patch, 'words');
    };
  }

  // ---------- export every word to Excel / CSV for a translator, and bring the file back ----------
  // Columns: code (keep as is), item, then one column per language. Back in: a cell like the current text or blank
  // changes nothing; a different cell replaces that language's text. Every change is listed before 确认.
  function wordsTable() {
    const ls = langIds();
    return [[t('x_wCode'), t('x_wWhat'), ...ls.map(l => DP.langBoth(l) + ' (' + l + ')')],
      ...allTerms().map(x => [codeOf(x), x.what || t('wg_all'), ...ls.map(l => x.text(l))])];
  }
  const cellText = v => { let s = String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim(); if (/^'[=+@\-]/.test(s)) s = s.slice(1); return s; };
  function checkWords(rows) {
    const ls = langIds(), head = (rows[0] || []).map(h => String(h == null ? '' : h).trim());
    const cols = head.map(h => { const m = h.match(/\(([A-Za-z-]+)\)$/), id = m ? m[1] : h; return ls.includes(id) ? id : null; });
    if (!cols.some(Boolean)) return {err: t('x_wNoLang')};
    let ci = head.findIndex(h => h === t('x_wCode') || /code|代码|代碼|kod/i.test(h)); if (ci < 0) ci = 0;
    const byCode = new Map(allTerms().map(x => [codeOf(x), x]));
    const out = {changes: [], unknown: [], bad: [], same: 0, cells: 0};
    for (const row of rows.slice(1)) {
      const code = cellText(row[ci]); if (!code) continue;
      const x = byCode.get(code); if (!x) { out.unknown.push(code); continue; }
      const ch = [];
      cols.forEach((l, c) => {
        if (!l) return; const v = cellText(row[c]); if (!v || v === x.text(l).trim()) return;
        if (x.word && marks(v) !== marks(x.base(l))) { out.bad.push({x, l, v, need: marks(x.base(l))}); return; }
        ch.push({l, before: x.text(l), after: v});
      });
      if (ch.length) { out.changes.push({x, ch}); out.cells += ch.length; } else out.same++;
    }
    return out;
  }
  async function wordsXfer() {
    await Promise.all(langIds().map(l => DP.loadLang(l)));
    await PC.exportsReady(); const X = window.PX;
    let res = null;
    const s = sheet({title: t('wordsXfer'), wide: true, body: `<p class="muted">${esc(t('wordsXferLead'))}</p>
      <div class="row wrap"><button type="button" class="btn line" data-ex="xlsx">${icon('download')}${esc(t('exportExcel'))}</button><button type="button" class="btn ghost" data-ex="csv">${icon('download')}CSV</button></div>
      <label class="drop" data-drop>${icon('upload')}<b>${esc(t('x_pickFile'))}</b><small>.xlsx / .csv</small><input type="file" accept=".xlsx,.csv,text/csv" hidden></label><div data-res></div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-go disabled>${icon('check')}${esc(t('x_wApply'))}</button>`});
    const box = s.q('[data-res]'), go = s.q('[data-go]'), drop = s.q('[data-drop]'), inp = $('input', drop);
    $$('[data-ex]', s.el).forEach(b => b.onclick = async () => {
      const rows = wordsTable();
      try {
        if (b.dataset.ex === 'csv') X.csv(X.name(t('set_words'), 'csv'), rows);
        else await DPExcel.download(X.name(t('set_words'), 'xlsx'), [{name: t('set_words'), rows, widths: [26, 18, ...langIds().map(() => 30)]}]);
        App.audit('export', t('nav_words'));
      } catch (e) { toast(t('excelFail') + ' ' + (e.message || e), true); }
    });
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); };
    inp.onchange = () => { if (inp.files[0]) read(inp.files[0]); inp.value = ''; };
    const name = x => x.text(DP.lang) || codeOf(x);
    const list = (r, done) => r.changes.slice(0, 400).map(c => `<div class="li wchg"><span class="l-main"><b>${esc(name(c.x))}</b>${c.ch.map(h => `<small><span class="pill">${esc(DP.langLabel(h.l))}</span> <s>${esc(h.before)}</s> → <b>${esc(h.after)}</b></small>`).join('')}</span>${done ? `<span class="l-end">${icon('check')}</span>` : ''}</div>`).join('')
      + (r.changes.length > 400 ? `<p class="muted sm">${esc(t('moreNotShown', {n: r.changes.length - 400}))}</p>` : '');
    function draw(done) {
      const r = res;
      if (r.err) { box.innerHTML = empty('alert', r.err); go.disabled = true; return; }
      box.innerHTML = (done ? `<div class="okrow">${icon('check')}<b>${esc(t('x_wDone', {n: r.changes.length, m: r.cells}))}</b></div>` : '')
        + `<div class="kpis"><div class="kpi"><small>${esc(t('x_wTerms'))}</small><b class="num">${r.changes.length}</b></div><div class="kpi"><small>${esc(t('x_wCells'))}</small><b class="num">${r.cells}</b></div><div class="kpi"><small>${esc(t('x_wSame'))}</small><b class="num">${r.same}</b></div><div class="kpi ${r.unknown.length + r.bad.length ? 'bad' : ''}"><small>${esc(t('x_wSkipped'))}</small><b class="num">${r.unknown.length + r.bad.length}</b></div></div>`
        + (r.unknown.length ? `<div class="warnrow">${icon('alert')}<span>${esc(t('x_wUnknown', {n: r.unknown.length}))}: ${esc(r.unknown.slice(0, 20).join(', '))}${r.unknown.length > 20 ? ' …' : ''}</span></div>` : '')
        + (r.bad.length ? `<div class="warnrow">${icon('alert')}<span>${esc(t('x_wBad', {n: r.bad.length}))}<br>${r.bad.slice(0, 10).map(b => esc(DP.langLabel(b.l) + ' · ' + name(b.x) + ': ' + b.v + ' (' + t('keepMarks', {m: b.need}) + ')')).join('<br>')}</span></div>` : '')
        + (r.changes.length ? `<div class="list frlist">${list(r, done)}</div>` : (done ? '' : empty('check', t('x_wNoChange'))));
      go.disabled = done || !r.changes.length;
      if (done) { go.classList.add('hide'); const x = s.q('[data-x]'); if (x) x.textContent = t('done'); }
    }
    async function read(file) {
      box.innerHTML = `<div class="loading"><div class="spin"></div><span>${esc(t('reading'))}</span></div>`; go.disabled = true;
      let rows;
      try { rows = /\.csv$/i.test(file.name) || /csv/.test(file.type) ? X.parseCsv(await file.text()) : await DPExcel.readRows(await file.arrayBuffer()); }
      catch (e) { box.innerHTML = empty('alert', t('excelFail'), String(e.message || e)); return; }
      res = checkWords(rows || []); draw(false);
    }
    go.onclick = async () => {
      if (!res || !res.changes.length) return;
      const patch = {};
      for (const c of res.changes) for (const h of c.ch) patchOf(c.x, h.l, h.after === c.x.base(h.l) ? '' : h.after, patch);
      go.disabled = true;
      try { await DPStore.set('settings', 'app', patch); App.audit('settings', 'words import ' + res.cells); }
      catch (e) { go.disabled = false; return toast(String(e.message || e), true); }
      draw(true); toast(t('x_wDone', {n: res.changes.length, m: res.cells}));
    };
  }

  // shortcuts in 更多 and the side menu
  App.page('templates', {title: 'nav_templates', icon: 'tasks', perm: 'settings', render(el) { el.innerHTML = ''; location.replace('#/settings?tab=types'); }});
  App.page('words', {title: 'nav_words', icon: 'globe', perm: 'settings', render(el) { el.innerHTML = ''; location.replace('#/settings?tab=words'); }});

  // ---------- version ----------
  App.page('version', {title: 'nav_version', icon: 'info', render(el) {
    // the list of versions is fetched when this page opens (not at every start)
    if (!window.CHANGELOG) { el.innerHTML = DPUI.mtitle(t('nav_version')) + '<div class="center"><div class="spin"></div></div>'; App.loadChangelog().then(() => { if (el.isConnected && App.pages.version) App.pages.version.render(el); }); return; }
    el.innerHTML = DPUI.mtitle(t('nav_version')) + `<div class="card hero-card"><div class="h-ic">${DPUI.LOGO}</div><div class="grow"><h1>${esc(t(App.cfg.sub))}</h1><p>${esc(t('versionN', {v: window.APP_VERSION}))}${App.releaseText && App.releaseText() ? ' · ' + esc(App.releaseText()) : ''}${DP.demo ? ' · ' + esc(t('demoMode')) : ''}</p></div><button class="btn line" data-check>${icon('refresh')}${esc(t('checkUpdate'))}</button></div>
      <div class="sec-h"><h3>${esc(t('changelog'))}</h3></div>${App.changelogHtml(window.CHANGELOG || [])}`;
    // asks the server which version is live (never a saved copy); a newer one is put in by itself
    $('[data-check]', el).onclick = async () => {
      toast(t('checking'));
      const r = await DP.sw.checkLive();
      toast(r === 'new' ? t('updating') : r === 'same' ? t('upToDate') : t('refreshOffline'));
    };
  }});

  // ---------- my profile ----------
  // 我的通知: turn on phone alerts, one switch per kind this person gets (必收 ones cannot be switched off),
  // and quiet hours. A switch only stops the phone alert; the bell list in the app keeps every notice.
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function myNotifs(u) {
    const N = DPNotif, cfg = (App.settings && App.settings.notif) || {}, off = Array.isArray(u.notifOff) ? u.notifOff : [], q = N.quietOf(u);
    let push;
    if (window.DPPush && DPPush.supported()) {
      const st = DPPush.state();
      push = `<label class="fieldrow"><span><b>${esc(t('phoneNotifs'))}</b><small>${esc(t(st === 'granted' ? 'pushOn' : st === 'denied' ? 'pushBlocked' : 'pushOffHint'))}</small></span>${st === 'granted' ? `<span class="pill green">${icon('check')}${esc(t('on'))}</span>` : st === 'denied' ? '' : `<button class="btn sm primary" data-push>${icon('bell')}${esc(t('turnOn'))}</button>`}</label>`;
    } else push = `<p class="nf-hint">${icon('info')}<span>${esc(t(isIOS() && !standalone() ? 'pushNeedHome' : 'pushUnsupported'))}</span></p>`;
    const kinds = N.KINDS.filter(k => N.cell(cfg, k.id, u.role) !== 'off');
    const rows = N.GROUPS.map(g => { const l = kinds.filter(k => k.group === g); return l.length ? `<div class="nf-g">${esc(t('ng_' + g))}</div>` + l.map(k => `<label class="fieldrow nf-me"><span>${esc(t('nk_' + k.id))}</span>${N.cell(cfg, k.id, u.role) === 'must' ? `<span class="pill">${icon('lock')}${esc(t('mustPill'))}</span>` : `<span class="switch"><input type="checkbox" data-nk="${k.id}" ${off.includes(k.id) ? '' : 'checked'}><span></span></span>`}</label>`).join('') : ''; }).join('');
    return `<div class="card stack" data-mynf>${push}
      <label class="fieldrow"><span><b>${esc(t('quietHours'))}</b><br><small class="muted">${esc(t('quietHint'))}</small></span><span class="switch"><input type="checkbox" data-qon ${q.on ? 'checked' : ''}><span></span></span></label>
      <div class="grid2 nf-quiet${q.on ? '' : ' hide'}"><label class="field"><span>${esc(t('quietFrom'))}</span><input type="time" data-qf value="${esc(q.from || '22:00')}"></label><label class="field"><span>${esc(t('quietTo'))}</span><input type="time" data-qt value="${esc(q.to || '06:00')}"></label></div>
      <p class="muted sm nf-note">${esc(t('myNotifsHint'))}</p>${rows}</div>`;
  }
  // on My profile: one line with the state; the whole list is on its own page (Bryan 12-17: too long on the profile)
  function notifRow(u) {
    const q = DPNotif.quietOf(u), on = window.DPPush && DPPush.state() === 'granted';
    const sub = `${t('phoneNotifs')}: ${t(on ? 'on' : 'nfOff')}` + (q.on ? ` · ${t('quietHours')} ${q.from || '22:00'}–${q.to || '06:00'}` : '');
    return `<button type="button" class="card nf-link" data-mynfgo><span class="nf-ic">${icon('bell')}</span><span class="grow"><b>${esc(t('myNotifs'))}</b><small>${esc(sub)}</small></span>${icon('chevR')}</button>`;
  }
  App.page('mynotifs', {title: 'myNotifs', icon: 'bell', render(el) {
    const draw = () => {
      el.innerHTML = `<div class="pagehead"><button class="btn ghost sm" data-back>${icon('chevL')}${esc(t('back'))}</button></div>` + DPUI.mtitle(t('myNotifs')) + myNotifs(App.user);
      $('[data-back]', el).onclick = () => App.back('profile');
      const pb = $('[data-push]', el); if (pb) pb.onclick = async () => { pb.disabled = true; try { await DPPush.enable(); } catch (e) { toast(t('netErr'), true); } draw(); };
      wireMyNotifs(el, App.user);
    };
    draw();
    // redraw when the person's record changes, but not while a time is being typed
    App.keep(DPStore.watchDoc('users', App.user.uid, () => setTimeout(() => { if (!el.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT' || document.activeElement.type !== 'time') draw(); }, 30)));
  }});
  function wireMyNotifs(el, u) {
    const box = $('[data-mynf]', el); if (!box) return;
    box.addEventListener('change', e => {
      if (e.target.matches('[data-nk]')) {
        const shown = $$('[data-nk]', box), ids = shown.map(x => x.dataset.nk);
        const off = [...(Array.isArray(App.user.notifOff) ? App.user.notifOff : []).filter(k => !ids.includes(k)), ...shown.filter(x => !x.checked).map(x => x.dataset.nk)].slice(0, 40);
        return DPStore.set('users', u.uid, {notifOff: off}).then(() => toast(t('saved')));
      }
      if (e.target.matches('[data-qon],[data-qf],[data-qt]')) {
        const on = $('[data-qon]', box).checked; $('.nf-quiet', box).classList.toggle('hide', !on);
        const quiet = {on, from: $('[data-qf]', box).value || '22:00', to: $('[data-qt]', box).value || '06:00'};
        DPStore.set('users', u.uid, {quiet}).then(() => toast(t('saved')));
      }
    });
  }
  App.page('profile', {title: 'myProfile', icon: 'user', render(el) {
    const draw = () => {
      const u = App.user;
      el.innerHTML = DPUI.mtitle(t('myProfile')) + `<div class="card profile"><label class="pav">${av(u, 'xl')}<span class="pcam">${icon('camera')}</span><input type="file" accept="image/*" hidden></label>
        <div class="grow"><h2>${esc(u.name)}</h2><p class="muted">${esc(L.roleLabel(u, App.settings))} · ${esc(DP.showPhone(u.phone))}</p>${(u.sites || []).length ? `<div class="chips">${u.sites.map(s => `<span class="chip">${esc(App.siteName(s))}</span>`).join('')}</div>` : ''}</div></div>
        ${notifRow(u)}
        <div class="card stack">
          <label class="fieldrow"><span><b>${esc(t('language'))}</b></span><select data-lang>${DP.LANGS.filter(l => App.cfg.langs.includes(l.id)).map(l => `<option value="${l.id}"${l.id === DP.lang ? ' selected' : ''}>${esc(DP.langBoth(l.id))}</option>`).join('')}</select></label>
          <div class="fieldcol"><b>${esc(t('appearance'))}</b>${DPUI.themePicker()}</div>
          ${u.photo ? `<div class="row end"><button class="btn sm ghost" data-rmphoto>${esc(t('removePhoto'))}</button></div>` : ''}
          ${App.isMgmt() ? `<label class="fieldrow"><span><b>${esc(t('name'))}</b><small>${esc(u.name)}</small></span><button class="btn sm line" data-name>${icon('edit')}${esc(t('editName'))}</button></label>` : `<p class="muted sm">${esc(t('nameByMgmt'))}</p>`}</div>
        <button class="btn line danger block gapt" data-out>${icon('logout')}${esc(t('logout'))}</button>`;
      $('[data-lang]', el).onchange = e => DP.setLang(e.target.value);
      DPUI.bindThemePicker(el, draw);
      $('.pav input', el).onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        try { const blob = await DPPhotos.shrink(f, 320, 0.75); const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); await DPStore.set('users', u.uid, {photo: url}); toast(t('saved')); }
        catch (err) { toast(t('photoFail'), true); }
      };
      const pb = $('[data-push]', el); if (pb) pb.onclick = async () => { pb.disabled = true; try { await DPPush.enable(); } catch (e) { toast(t('netErr'), true); } draw(); };
      const nr = $('[data-mynfgo]', el); if (nr) nr.onclick = () => App.go('mynotifs');
      const nb = $('[data-name]', el); if (nb) nb.onclick = () => {
        const s = DPUI.sheet({title: t('editName'), body: `<label class="field"><span>${esc(t('name'))}</span><input name="n" maxlength="80" value="${esc(u.name)}"></label>`,
          foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
        const inp = s.q('input'); setTimeout(() => { inp.focus(); inp.select(); }, 50);
        const go = () => { const v = inp.value.trim(); if (!v) return inp.focus(); DPStore.set('users', u.uid, {name: v}); App.audit('nameSelf', u.uid, {name: v}); toast(t('saved')); s.close(); };
        s.q('[data-ok]').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
      };
      const rm = $('[data-rmphoto]', el); if (rm) rm.onclick = () => DPStore.set('users', u.uid, {photo: null});
      $('[data-out]', el).onclick = async () => { if (await ask(t('logoutAsk'), {ok: t('logout'), danger: true})) DP.login.out(); };
    };
    draw();
    App.keep(DPStore.watchDoc('users', App.user.uid, () => setTimeout(draw, 30)));
  }});
})();
