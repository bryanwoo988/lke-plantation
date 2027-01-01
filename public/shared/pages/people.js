// People: accounts (phone number = login), roles and what each role may do, login records, change log.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, pill, empty, ask, av} = DPUI;
  const L = DPLogic;
  const ROLE_C = {superadmin: 'gold', management: 'blue', manager: 'green', worker: ''};
  // roles I may give: superadmin → all below, management → manager/worker, manager → worker if allowed
  const mayGive = () => ({superadmin: ['management', 'manager', 'worker'], management: ['manager', 'worker'], manager: App.settings.managersCanAddWorkers ? ['worker'] : []}[App.user.role] || []);
  App.canAddPeople = () => mayGive().length > 0;

  async function saveUser(d) {
    if (DP.demo) {
      const all = await DPStore.list('users');
      if (all.some(u => u.phone === d.phone && u.id !== d.uid)) throw Object.assign(new Error('x'), {code: 'phone-used'});
      const id = d.uid || DP.newId();
      const {uid, ...rest} = d;
      await DPStore.set('users', id, {...rest, ...(uid ? {} : {createdAt: Date.now()})});
      return {uid: id};
    }
    return DP.callFn('saveUser', d);
  }
  const errText = c => ({'phone-used': t('phoneUsed'), 'bad-phone': t('badPhone'), 'bad-name': t('badName'), 'permission-denied': t('noPermission'), 'bad-role': t('noPermission'), net: t('netErr')}[c] || t('saveFail'));

  App.page('people', {title: 'nav_people', icon: 'users', perm: 'people', render(el, p) {
    const st = {tab: p.tab || 'all', q: ''};
    App.keepState(() => ({tab: st.tab}));
    el.innerHTML = DPUI.mtitle(t('nav_people')) + `<div class="pagehead"><p>${esc(t('peopleLead'))}</p><div class="row">${PC.xbtn()}${App.canAddPeople() ? `<button class="btn primary" data-add>${icon('plus')}${esc(t('addPerson'))}</button>` : ''}</div></div>
      <div class="toolbar"><div class="seg" data-tabs>${['all', 'management', 'manager', 'worker', 'inactive'].map(k => `<button data-t="${k}">${esc(t(k === 'all' ? 'all' : k === 'inactive' ? 'inactive' : 'role_' + k))}<b class="badge sm" data-n="${k}"></b></button>`).join('')}</div>${PC.searchBox(t('searchPerson'))}</div><div data-list></div>`;
    const add = $('[data-add]', el); if (add) add.onclick = () => editPerson(null);
    $('[data-tabs]', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { st.tab = b.dataset.t; draw(); } };
    $('[data-q]', el).oninput = e => { st.q = e.target.value.trim().toLowerCase(); draw(); };
    let last = {}, shown = [];
    PC.wireX(el, () => PX.people(shown, last));
    App.watch('logins', {order: ['at', 'desc'], limit: 300}, l => { last = {}; l.forEach(x => { if (!last[x.uid]) last[x.uid] = x.at; }); draw(); });
    App.onData(draw);
    function draw() {
      const vis = App.users.filter(u => !u.deleted).filter(u => App.isMgmt() || (u.role === 'worker' && (!(App.user.sites || []).length || (u.sites || []).some(s => App.mySites().includes(s)))) || u.id === App.user.uid);
      const test = {all: u => u.active !== false, inactive: u => u.active === false, management: u => u.active !== false && (u.role === 'management' || u.role === 'superadmin'), manager: u => u.active !== false && u.role === 'manager', worker: u => u.active !== false && u.role === 'worker'};
      $$('[data-t]', el).forEach(b => { b.classList.toggle('on', b.dataset.t === st.tab); b.querySelector('b').textContent = vis.filter(test[b.dataset.t]).length || ''; });
      const list = vis.filter(test[st.tab]).filter(u => !st.q || (u.name || '').toLowerCase().includes(st.q) || (u.phone || '').includes(st.q.replace(/\D/g, '') || '§'))
        .sort((a, b) => DP.levelOf(a) - DP.levelOf(b) || (a.name || '').localeCompare(b.name || ''));
      shown = list;
      $('[data-list]', el).innerHTML = list.length ? `<div class="card pad0"><div class="tblwrap"><table class="tbl ptbl"><thead><tr><th>${esc(t('person'))}</th><th>${esc(t('phone'))}</th><th>${esc(t('role'))}</th><th>${esc(t('sites'))}</th><th>${esc(t('language'))}</th><th>${esc(t('lastLogin'))}</th></tr></thead><tbody>
        ${list.map(u => `<tr class="tap" data-u="${esc(u.id)}"><td><span class="who">${av(u, 'sm')}<span><b>${esc(DP.uname(u.name))}</b>${u.id === App.user.uid ? `<small>${esc(t('you'))}</small>` : ''}</span></span></td><td class="num"><span class="pline">${esc(DP.showPhone(u.phone))}${PC.contact(u)}</span></td>
          <td>${pill(L.roleLabel(u, App.settings), ROLE_C[u.role])}${u.active === false ? ' ' + pill(t('inactive'), 'grey') : ''}</td><td>${(u.sites || []).length ? esc(u.sites.map(App.siteName).join('、')) : `<span class="muted">${esc(t('allSites'))}</span>`}</td>
          <td>${esc(u.lang ? DP.langLabel(u.lang) : '—')}</td><td class="muted">${last[u.id] ? esc(fmt.ago(last[u.id])) : '—'}</td></tr>`).join('')}</tbody></table></div></div>` : `<div class="card">${empty('users', t('nobodyHere'))}</div>`;
    }
    $('[data-list]', el).onclick = e => { const r = e.target.closest('[data-u]'); if (r) editPerson(App.users.find(u => u.id === r.dataset.u)); };
  }});

  function editPerson(u) {
    const me = App.user, give = mayGive();
    const editable = !u ? give.length : (u.id !== me.uid && give.includes(u.role) && L.canManage(me, u));
    const nameOk = !u || DP.isMgmt(me);
    let cc = '+60'; const ph = u ? u.phone : '';
    for (const [c] of DP.COUNTRIES) if (ph.startsWith(c)) { cc = c; break; }
    const role0 = u ? u.role : give[give.length - 1];
    // gardens this sheet can hand out (a manager with only some gardens sees only those); an empty saved list means all
    const pick = DP.isMgmt(me) || !(me.sites || []).length ? App.sites.map(x => x.id) : App.sites.map(x => x.id).filter(x => me.sites.includes(x));
    const ALLR = ['management', 'superadmin'];
    const sel = new Set(u ? ((u.sites || []).length ? u.sites.filter(x => pick.includes(x)) : pick) : (ALLR.includes(role0) ? pick : []));
    const custom = r => (App.settings.roles || []).filter(x => x.base === r);
    const s = sheet({title: u ? DP.uname(u.name) : t('addPerson'), sub: u ? L.roleLabel(u, App.settings) : t('addPersonHint'), wide: true, body: `
      ${u && (PC.canContact(u) || PC.canDm(u)) ? `<div class="crow">${PC.contact(u, {label: true})}</div>` : ''}
      ${u && !editable ? `<div class="warnrow">${icon('lock')}<span>${esc(u.id === me.uid ? t('cantEditSelf') : t('cantEditHigher'))}</span></div>` : ''}
      <div class="grid2">
        <label class="field phf"><span>${esc(t('name'))}<em>*</em></span><input name="name" value="${esc(u ? u.name : '')}" ${editable && nameOk ? '' : 'disabled'} autocomplete="off"></label>
        <label class="field phf"><span>${esc(t('phone'))}<em>*</em></span><div class="phone"><select name="cc" ${editable ? '' : 'disabled'}>${DP.COUNTRIES.map(([c, n]) => `<option value="${c}"${c === cc ? ' selected' : ''}>${n} ${c}</option>`).join('')}</select><input name="p" type="tel" inputmode="tel" value="${esc(ph.replace(cc, ''))}" ${editable ? '' : 'disabled'} placeholder="12-345 6789"></div></label>
        <label class="field"><span>${esc(t('role'))}</span><select name="role" ${editable ? '' : 'disabled'}>${(u && !give.includes(u.role) ? [u.role] : give).map(r => `<option value="${r}"${r === role0 ? ' selected' : ''}>${esc(t('role_' + r))}</option>`).join('')}</select></label>
        <label class="field" data-cr><span>${esc(t('customRole'))}</span><select name="roleId" ${editable ? '' : 'disabled'}></select></label>
        <label class="field"><span>${esc(t('language'))}</span><select name="lang" ${editable ? '' : 'disabled'}>${DP.LANGS.map(l => `<option value="${l.id}"${(u ? u.lang : 'zh-Hans') === l.id ? ' selected' : ''}>${esc(DP.langBoth(l.id))}</option>`).join('')}</select></label>
      </div>
      <div class="field"><span>${esc(t('sites'))}</span><small>${esc(t('sitesHint'))}</small><div class="chips wrap" data-sites><button type="button" class="chip" data-sall ${editable ? '' : 'disabled'}>${icon('check')} ${esc(t('allSites'))}</button>${App.orderSites(App.sites.filter(x => pick.includes(x.id)).map(x => x.id)).map(id => App.sites.find(x => x.id === id)).map(x => `<button type="button" class="chip ${sel.has(x.id) ? 'on' : ''}" data-s="${esc(x.id)}" ${editable ? '' : 'disabled'}>${esc(x.name)}</button>`).join('')}</div></div>
      ${u ? `<label class="switch"><input type="checkbox" name="active" ${u.active !== false ? 'checked' : ''} ${editable ? '' : 'disabled'}><span></span>${esc(t('activeAccount'))}</label><p class="muted sm">${esc(t('inactiveHint'))}</p>` : ''}
      <div data-po></div>
      ${u ? `<div data-hist></div>` : ''}`,
      foot: editable ? `${u ? `<button class="btn ghost danger" data-del>${icon('trash')}</button>` : ''}<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>` : `<button class="btn primary" data-x>${esc(t('ok'))}</button>`});
    const fillCustom = () => { const r = s.q('[name=role]').value, l = custom(r); s.q('[data-cr]').hidden = !l.length; s.q('[name=roleId]').innerHTML = `<option value="">${esc(t('role_' + r))} (${esc(t('standard'))})</option>${l.map(x => `<option value="${esc(x.id)}"${u && u.roleId === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}`; };
    // per-person permissions: only Management and Super Admin set them, and not for Super Admin (who has everything)
    const po = {...((u && u.permOver) || {})}, poEdit = DP.isMgmt(me) && editable;
    const drawPO = () => {
      const r = s.q('[name=role]').value, rid = s.q('[name=roleId]').value || null, box = s.q('[data-po]');
      if (!DP.isMgmt(me) || r === 'superadmin') { box.innerHTML = ''; return; }
      const keys = r === 'worker' ? ['map'] : Object.keys(L.PERMS).filter(p => p !== 'roles');   // a worker: only 地图 (Bryan 01-01)
      const who = {role: r, roleId: rid};
      box.innerHTML = `<div class="sec-h"><h4>${icon('shield')} ${esc(t('personPerms'))}</h4><p class="muted sm">${esc(t('personPermsHint'))}</p></div><div class="fmodes">${keys.map(p => {
        const def = L.roleCan(who, p, App.settings), cur = typeof po[p] === 'boolean' ? (po[p] ? 'on' : 'off') : 'def';
        return `<div class="fm"><span><b>${esc(t('perm_' + p))}</b><small class="muted block">${esc(t('permd_' + p))}</small></span><div class="seg sm" data-po="${p}">${[['def', t('po_default', {v: t(def ? 'po_on' : 'po_off')})], ['on', t('po_on')], ['off', t('po_off')]].map(([k, l]) => `<button type="button" data-m="${k}" class="${cur === k ? 'on' : ''}" ${poEdit ? '' : 'disabled'}>${esc(l)}</button>`).join('')}</div></div>`; }).join('')}</div>`;
      $$('[data-po]', box).forEach(sg => sg.onclick = e => { const b = e.target.closest('[data-m]'); if (!b || b.disabled) return; const p = sg.dataset.po; if (b.dataset.m === 'def') delete po[p]; else po[p] = b.dataset.m === 'on'; drawPO(); });
    };
    const allOn = () => pick.length && pick.every(x => sel.has(x));
    const drawSites = () => { $$('[data-s]', s.q('[data-sites]')).forEach(b => b.classList.toggle('on', sel.has(b.dataset.s))); s.q('[data-sall]').classList.toggle('on', allOn()); };
    // choosing Management or Super Admin ticks every garden (they can still untick some)
    s.q('[name=role]').onchange = () => { fillCustom(); drawPO(); if (ALLR.includes(s.q('[name=role]').value)) { pick.forEach(x => sel.add(x)); drawSites(); } };
    fillCustom(); drawPO(); s.q('[name=roleId]').onchange = drawPO;
    s.q('[data-sites]').onclick = e => {
      if (e.target.closest('[data-sall]')) { if (e.target.closest('[data-sall]').disabled) return; const on = allOn(); sel.clear(); if (!on) pick.forEach(x => sel.add(x)); return drawSites(); }
      const b = e.target.closest('[data-s]'); if (!b || b.disabled) return; sel.has(b.dataset.s) ? sel.delete(b.dataset.s) : sel.add(b.dataset.s); drawSites(); };
    drawSites();
    if (u) DPStore.list('logins', {where: [['uid', '==', u.id]], order: ['at', 'desc'], limit: 5}).then(l => { const h = s.q('[data-hist]'); if (h && l.length) h.innerHTML = `<div class="sec-h"><h4>${esc(t('recentLogins'))}</h4></div><div class="list">${l.map(x => `<div class="li"><span class="l-ic">${icon(x.app === 'workers' ? 'phone' : 'dash')}</span><span class="l-main"><b>${esc(fmt.dt(x.at))}</b><small>${esc(t('app_' + (x.app || 'workers')))}</small></span>${x.lat ? PC.gpsLink(x) : ''}</div>`).join('')}</div>`; }).catch(() => {});
    const ok = s.q('[data-ok]');
    if (ok) ok.onclick = async () => {
      const name = s.q('[name=name]').value.trim(), phone = DP.normPhone(s.q('[name=p]').value, s.q('[name=cc]').value);
      if (!name) return DPUI.miss(s.q('[name=name]'), t('badName'));
      if (!phone) return DPUI.miss(s.q('[name=p]'), t('badPhone'));
      if (!sel.size) return DPUI.miss(s.q('[data-sites]'), t('pickSites'));
      const d = {uid: u ? u.id : null, name, phone, role: s.q('[name=role]').value, roleId: s.q('[name=roleId]').value || null, lang: s.q('[name=lang]').value, sites: allOn() && pick.length === App.sites.length ? [] : pick.filter(x => sel.has(x)), active: u ? s.q('[name=active]').checked : true};
      if (DP.isMgmt(me)) d.permOver = d.role === 'superadmin' ? {} : d.role === 'worker' ? ('map' in po ? {map: po.map} : {}) : po;
      const oldPO = JSON.stringify((u && u.permOver) || {}), permChanged = DP.isMgmt(me) && JSON.stringify(d.permOver || {}) !== oldPO;
      ok.disabled = true;
      try {
        const r = await saveUser(d);
        App.audit(u ? 'userEdit' : 'userAdd', r.uid, {name, role: d.role, active: d.active});
        if (permChanged) App.audit('permChange', r.uid, {name, before: oldPO, after: JSON.stringify(d.permOver || {})});
        s.close(); toast(u ? t('saved') : t('personAdded', {n: name}));
      } catch (e) { ok.disabled = false; toast(errText(e.code), true); }
    };
    const del = s.q('[data-del]');
    if (del) del.onclick = async () => {
      if (!await ask(t('deletePersonAsk', {n: u.name}), {danger: true, ok: t('delete')})) return;
      try {
        if (DP.demo) await DPStore.set('users', u.id, {active: false, deleted: true}); else await DP.callFn('deleteUser', {uid: u.id});
        App.audit('userDelete', u.id, {name: u.name}); s.close(); toast(t('deleted'));
      } catch (e) { toast(errText(e.code), true); }
    };
  }
  App.editPerson = editPerson;

  // ---------- roles & permissions ----------
  App.page('roles', {title: 'nav_roles', icon: 'shield', perm: 'roles', render(el) {
    el.innerHTML = DPUI.mtitle(t('nav_roles')) + `<div class="pagehead"><p>${esc(t('rolesLead'))}</p><button class="btn primary" data-add>${icon('plus')}${esc(t('newCustomRole'))}</button></div><div data-body class="stack"></div>`;
    $('[data-add]', el).onclick = () => roleSheet(null);
    App.onData(draw);
    function draw() {
      const perms = App.settings.perms || {};
      const bases = ['management', 'manager', 'worker'];
      const has = (p, r) => (perms[p] || L.PERMS[p] || []).includes(r);
      const customs = App.settings.roles || [];
      $('[data-body]', el).innerHTML = `<div class="card pad0"><div class="card-h pad"><h3>${icon('shield')}${esc(t('standardRoles'))}</h3><span class="muted sm">${esc(t('superAlways'))}</span></div><div class="tblwrap"><table class="tbl perm"><thead><tr><th>${esc(t('permission'))}</th>${bases.map(r => `<th class="c">${esc(t('role_' + r))}</th>`).join('')}</tr></thead>
        <tbody>${Object.keys(L.PERMS).map(p => `<tr><td><b>${esc(t('perm_' + p))}</b><small class="muted block">${esc(t('permd_' + p))}</small></td>${bases.map(r => `<td class="c"><label class="switch sm"><input type="checkbox" data-p="${p}" data-r="${r}" ${has(p, r) ? 'checked' : ''} ${(p === 'roles' || p === 'settings') && r !== 'management' ? 'disabled' : ''} ${App.user.role !== 'superadmin' && r === 'management' ? 'disabled' : ''}><span></span></label></td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
        <div class="card"><div class="card-h"><h3>${icon('users')}${esc(t('customRoles'))}</h3></div>${customs.length ? `<div class="list">${customs.map(c => `<button class="li tap" data-c="${esc(c.id)}"><span class="l-ic brand">${icon('shield')}</span><span class="l-main"><b>${esc(c.name)}</b><small>${esc(t('basedOn', {r: t('role_' + c.base)}))} · ${esc(t('nPeople', {n: App.users.filter(u => u.roleId === c.id).length}))}</small></span>${icon('chevR')}</button>`).join('')}</div>` : empty('shield', t('noCustomRoles'), t('customRolesHint'))}</div>`;
      $$('[data-p]', el).forEach(c => c.onchange = async () => {
        const p = c.dataset.p, r = c.dataset.r; const cur = new Set(perms[p] || L.PERMS[p]);
        c.checked ? cur.add(r) : cur.delete(r);
        await DPStore.set('settings', 'app', {perms: {...perms, [p]: [...cur]}}); App.audit('permEdit', p, {role: r, on: c.checked}); toast(t('saved'));
      });
      $$('[data-c]', el).forEach(b => b.onclick = () => roleSheet(customs.find(x => x.id === b.dataset.c)));
    }
    function roleSheet(c) {
      const base = c ? c.base : 'manager';
      const s = sheet({title: c ? c.name : t('newCustomRole'), wide: true, body: `<div class="grid2"><label class="field"><span>${esc(t('roleName'))}<em>*</em></span><input name="n" value="${esc(c ? c.name : '')}" placeholder="${esc(t('roleNamePh'))}"></label>
        <label class="field"><span>${esc(t('basedOnLevel'))}</span><select name="b">${['management', 'manager', 'worker'].map(r => `<option value="${r}"${r === base ? ' selected' : ''}>${esc(t('role_' + r))}</option>`).join('')}</select></label></div>
        <p class="muted sm">${esc(t('customRoleHint'))}</p><div class="list" data-perms></div>`,
        foot: `${c ? `<button class="btn ghost danger" data-del>${icon('trash')}</button>` : ''}<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
      const fill = () => { const b = s.q('[name=b]').value; const pp = c && c.base === b ? c.perms || {} : {};
        s.q('[data-perms]').innerHTML = Object.keys(L.PERMS).filter(p => p !== 'roles' && p !== 'settings').map(p => { const def = ((App.settings.perms || {})[p] || L.PERMS[p]).includes(b); return `<label class="li"><span class="l-main"><b>${esc(t('perm_' + p))}</b><small>${esc(t('permd_' + p))}</small></span><span class="switch"><input type="checkbox" data-pp="${p}" ${(p in pp ? pp[p] : def) ? 'checked' : ''}><span></span></span></label>`; }).join(''); };
      fill(); s.q('[name=b]').onchange = fill;
      s.q('[data-ok]').onclick = async () => {
        const name = s.q('[name=n]').value.trim(); if (!name) return DPUI.miss(s.q('[name=n]'), t('enterName'));
        const r = {id: c ? c.id : 'r' + DP.newId().slice(0, 8), name, base: s.q('[name=b]').value, perms: Object.fromEntries($$('[data-pp]', s.el).map(x => [x.dataset.pp, x.checked]))};
        const roles = (App.settings.roles || []).filter(x => x.id !== r.id).concat(r);
        await DPStore.set('settings', 'app', {roles}); App.audit('roleSave', r.id, {name}); s.close(); toast(t('saved'));
      };
      const d = s.q('[data-del]'); if (d) d.onclick = async () => {
        const n = App.users.filter(u => u.roleId === c.id).length;
        if (!await ask(n ? t('deleteRoleUsedAsk', {n}) : t('deleteRoleAsk', {r: c.name}), {danger: true, ok: t('delete')})) return;
        await DPStore.set('settings', 'app', {roles: (App.settings.roles || []).filter(x => x.id !== c.id)}); App.audit('roleDelete', c.id, {name: c.name}); s.close();
      };
    }
  }});

  // ---------- login records ----------
  App.page('logins', {title: 'nav_logins', icon: 'history', perm: 'audit', render(el) {
    const st = {month: PC.monthOf(), who: ''};
    el.innerHTML = DPUI.mtitle(t('nav_logins')) + `<div class="pagehead"><p>${esc(t('loginsLead'))}</p></div>
      <div class="toolbar">${PC.monthSel(st.month)}<select data-who><option value="">${esc(t('everyone'))}</option>${App.users.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select></div>
      <div class="cols2 wide-l"><div class="card pad0" data-list></div><div class="card pad0"><div class="mapbox" style="height:420px" data-lm></div></div></div>`;
    let list = [], un = null, m = null;
    const lm = $('[data-lm]', el);
    Object.assign(window.L.Control.Zoom.prototype.options, {zoomInTitle: t('zoomIn'), zoomOutTitle: t('zoomOut')}); m = window.L.map(lm).setView([3.9, 102.4], 7); lm.style.position = 'relative'; const gx = DPMap.gestures(m, lm, {lock: false}); App.keep(() => { gx.off(); m.remove(); });
    window.L.tileLayer(DPMap.LAYERS.std.url, {maxZoom: 19, attribution: DPMap.LAYERS.std.attr}).addTo(m);
    const g = window.L.featureGroup().addTo(m);
    $('[data-month]', el).onchange = e => { st.month = e.target.value; load(); };
    $('[data-who]', el).onchange = e => { st.who = e.target.value; draw(); };
    function load() { if (un) un(); const [a, b] = PC.monthRange(st.month); un = App.watch('logins', {where: [['at', '>=', Date.parse(a + 'T00:00:00')], ['at', '<=', Date.parse(b + 'T23:59:59')]], order: ['at', 'desc']}, l => { list = l; draw(); }); }
    function draw() {
      const l = list.filter(x => !st.who || x.uid === st.who);
      $('[data-list]', el).innerHTML = l.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('time'))}</th><th>${esc(t('person'))}</th><th>${esc(t('app'))}</th><th>${esc(t('location'))}</th></tr></thead><tbody>${l.slice(0, 400).map(x => `<tr ${x.lat ? `data-ll="${+x.lat},${+x.lng}"` : ''} class="${x.lat ? 'tap' : ''}"><td class="num">${esc(fmt.dt(x.at))}</td><td>${esc(x.name || App.userName(x.uid))}</td><td>${esc(t('app_' + (x.app || 'workers')))}</td><td>${x.lat ? `${icon('pin')} <small>±${esc(x.acc ? String(Math.round(+x.acc) || '?') : '?')}m</small>` : `<span class="muted">—</span>`}</td></tr>`).join('')}</tbody></table></div>` : empty('history', t('noLogins'));
      g.clearLayers();
      l.filter(x => x.lat).forEach(x => window.L.circleMarker([x.lat, x.lng], {radius: 7, color: '#fff', weight: 2, fillColor: '#0a5440', fillOpacity: .9}).bindTooltip(`${esc(x.name || '')} · ${esc(fmt.dt(x.at))}`).addTo(g));
      if (g.getBounds().isValid()) m.fitBounds(g.getBounds().pad(0.2), {maxZoom: 16});
      $$('[data-ll]', el).forEach(r => r.onclick = () => { const [a, b] = r.dataset.ll.split(',').map(Number); m.setView([a, b], 17); });
    }
    setTimeout(() => m.invalidateSize(), 100);
    load();
  }});

  // ---------- change log ----------
  App.page('audit', {title: 'nav_audit', icon: 'list', perm: 'audit', render(el) {
    const st = {month: PC.monthOf(), who: '', q: ''};
    el.innerHTML = DPUI.mtitle(t('nav_audit')) + `<div class="pagehead"><p>${esc(t('auditLead'))}</p></div>
      <div class="toolbar">${PC.monthSel(st.month)}<select data-who><option value="">${esc(t('everyone'))}</option>${App.users.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>${PC.searchBox(t('search'))}</div><div class="card pad0" data-list></div>`;
    let list = [], un = null;
    $('[data-month]', el).onchange = e => { st.month = e.target.value; load(); };
    $('[data-who]', el).onchange = e => { st.who = e.target.value; draw(); };
    $('[data-q]', el).oninput = e => { st.q = e.target.value.trim().toLowerCase(); draw(); };
    function load() { if (un) un(); const [a, b] = PC.monthRange(st.month); un = App.watch('audit', {where: [['at', '>=', Date.parse(a + 'T00:00:00')], ['at', '<=', Date.parse(b + 'T23:59:59')]], order: ['at', 'desc']}, l => { list = l; draw(); }); }
    const text = x => t('a_' + x.action, {t: x.target ? L.treeCode(x.target) : ''}) + (x.detail && x.detail.name ? ' · ' + x.detail.name : '') + (x.detail && x.detail.n ? ' · ' + x.detail.n : '');
    function draw() {
      const l = list.filter(x => (!st.who || x.by === st.who) && (!st.q || text(x).toLowerCase().includes(st.q) || String(x.target).toLowerCase().includes(st.q)));
      $('[data-list]', el).innerHTML = l.length ? `<div class="list">${l.slice(0, 500).map(x => `<div class="li"><span class="l-ic">${icon(/tree|block|import|auto|past/i.test(x.action) ? 'tree' : /user|role|perm/i.test(x.action) ? 'users' : /task/i.test(x.action) ? 'tasks' : /stock/i.test(x.action) ? 'box' : 'edit')}</span><span class="l-main"><b>${esc(text(x))}</b><small>${esc(App.userOf(x.by) ? App.userName(x.by) : DP.uname(x.byName) || '—')} · ${esc(fmt.dt(x.at))}</small></span></div>`).join('')}</div>` : empty('list', t('noAudit'));
    }
    load();
  }});

  // ---------- Login problems: when the SMS code could not be sent, why, and how to fix it ----------
  const LI_CATS = ['account', 'auth', 'service', 'number', 'blocked', 'rate', 'down', 'other'];
  const LOW = 5;   // US$: warn below this
  // Twilio balance, asked at most every 6 hours (each ask wakes a server function)
  App.smsHealth = async (force) => {
    if (DP.demo || !App.can('loginIssues')) return null;
    const c = DP.ls.get('dp.smsHealth');
    if (!force && c && Date.now() - c.at < 6 * 3600e3) return c.r;
    try { const r = await DP.callFn('smsHealth', {}); DP.ls.set('dp.smsHealth', {at: Date.now(), r}); return r; } catch (e) { return null; }
  };
  App.smsWarn = async (el, before) => {
    const r = await App.smsHealth(); if (!r || !el.isConnected) return;
    const low = r.ok ? r.balance < LOW : r.cat === 'account' || r.cat === 'auth';
    if (!low) return;
    const n = document.createElement('div'); n.className = 'notice bad';
    n.innerHTML = `${icon('alert')}<div><b>${esc(r.ok ? t('smsLow', {b: r.currency + ' ' + r.balance.toFixed(2)}) : t('lic_' + r.cat))}</b><small>${esc(t('smsLowHint'))}</small></div><button class="btn line" data-li>${esc(t('nav_loginIssues'))}</button>`;
    n.querySelector('[data-li]').onclick = () => App.go('loginIssues');
    el.insertBefore(n, before || el.firstChild);
  };
  App.page('loginIssues', {title: 'nav_loginIssues', icon: 'alert', perm: 'loginIssues', render(el) {
    el.innerHTML = DPUI.mtitle(t('nav_loginIssues')) + `<div class="pagehead"><p>${esc(t('liLead'))}</p></div><div class="stack">
      <div class="card"><div class="card-h"><h3>${icon('phone')}${esc(t('smsBalance'))}</h3><button class="btn ghost sm" data-re>${icon('refresh')}</button></div><div data-bal class="muted">${esc(t('loading'))}</div></div>
      <div data-list></div>
      <div class="card"><div class="card-h"><h3>${icon('info')}${esc(t('liCodes'))}</h3></div><div class="list">${LI_CATS.map(c => `<div class="li"><span class="l-main"><b>${esc(t('lic_' + c))}</b><small class="muted block">${esc(t('lif_' + c))}</small></span></div>`).join('')}</div>
        <p class="muted sm" style="margin-top:10px">${esc(t('liNote'))}</p></div></div>`;
    const bal = async force => {
      const b = $('[data-bal]', el);
      if (DP.demo) { b.textContent = t('liDemo'); return; }
      const r = await App.smsHealth(force);
      if (!r) { b.textContent = t('liNoBal'); return; }
      b.innerHTML = r.ok ? `<b class="num ${r.balance < LOW ? 'txt-bad' : ''}" style="font-size:24px">${esc(r.currency)} ${esc(r.balance.toFixed(2))}</b>${r.balance < LOW ? `<p class="txt-bad">${esc(t('smsLowHint'))}</p>` : ''}`
        : `<b class="txt-bad">${esc(t('lic_' + r.cat))}</b><small class="block">${esc(t('lif_' + r.cat))}</small>`;
    };
    bal(); $('[data-re]', el).onclick = () => bal(true);
    App.watch('loginIssues', {order: ['at', 'desc'], limit: 200}, l => {
      const since = Date.now() - 30 * 864e5, recent = l.filter(x => x.at >= since);
      $('[data-list]', el).innerHTML = !recent.length ? `<div class="card">${empty('check', t('liNone'))}</div>`
        : `<div class="card pad0"><div class="card-h pad"><h3>${icon('alert')}${esc(t('liRecent'))}</h3><span class="muted sm">${fmt.n(recent.length)}</span></div><div class="list">${recent.map(x => `<div class="li"><span class="l-ic">${icon('alert')}</span><span class="l-main"><b>${esc(t('lic_' + (LI_CATS.includes(x.cat) ? x.cat : 'other')))}</b><small class="muted block">${esc(fmt.ago(x.at))} · ${esc(x.phone || '')} · ${esc(x.ref || '')}${x.step === 'check' ? ' · ' + esc(t('liCheckStep')) : ''}</small><small class="block">${esc(t('lif_' + (LI_CATS.includes(x.cat) ? x.cat : 'other')))}</small></span></div>`).join('')}</div></div>`;
    });
  }});
  // ---------- my workers (workers app): name, garden, WhatsApp and call ----------
  App.page('team', {title: 'nav_team', icon: 'users', perm: 'contact', render(el) {
    el.innerHTML = DPUI.mtitle(t('nav_team')) + `<div class="pagehead"><p>${esc(t('teamLead'))}</p></div><div class="toolbar">${PC.searchBox(t('searchPerson'))}</div><div data-list></div>`;
    let q = '';
    $('[data-q]', el).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
    App.onData(draw); draw();
    function draw() {
      const list = App.users.filter(PC.canContact).filter(u => !q || (u.name || '').toLowerCase().includes(q) || (u.phone || '').includes(q.replace(/\D/g, '') || '§'))
        .sort((a, b) => DP.levelOf(a) - DP.levelOf(b) || (a.name || '').localeCompare(b.name || ''));
      $('[data-list]', el).innerHTML = list.length ? `<div class="card pad0"><div class="list team">${list.map(u => `<div class="li"><span class="l-ic">${av(u)}</span><span class="l-main"><b>${esc(DP.uname(u.name))}</b><small>${esc(L.roleLabel(u, App.settings))} · ${(u.sites || []).length ? esc(u.sites.map(App.siteName).join('、')) : esc(t('allSites'))}</small></span>${PC.contact(u)}</div>`).join('')}</div></div>`
        : `<div class="card">${empty('users', t(q ? 'nobodyHere' : 'noTeam'))}</div>`;
    }
  }});
})();
