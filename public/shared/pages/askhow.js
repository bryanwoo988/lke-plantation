// 「问我」 teaches how to use the app (Bryan 01-01): "how do I make a new account?" gets one or two sentences, where it is, and one
// button that goes straight there; what has to be pressed gets a yellow ring. Nothing is pressed or saved for the person.
// The AI only picks a topic from HOW (functions/ask.js: HOW_TOPICS, the same names) and, when said, a person, a field, a permission or a
// tree. The sentences are built here from the app's own words, so they are right in every language and follow 用语与翻译.
// A new function in the app: one line here, its name in functions/ask.js; tools/check/ask-how.mjs opens every one of them.
(function () {
  const {$, $$, t} = DP, L = DPLogic, B = s => '**' + s + '**';
  const list = l => { try { return new Intl.ListFormat(DP.lang === 'zh-Hans' ? 'zh-Hans' : DP.lang === 'zh-Hant' ? 'zh-Hant' : DP.lang, {type: 'conjunction', style: 'long'}).format(l); } catch (e) { return l.join(', '); } };
  const role = () => App.user.role, sup = () => role() === 'superadmin', mgmt = () => DP.isMgmt(App.user);
  // sentences
  const at = p => t('how_at', {p}), opens = p => t('how_opens', {p}), tap = a => t('how_tap', {a: B(a)}), tapThen = (a, b) => t('how_tapThen', {a: B(a), b: B(b)}), fill = (l, b) => t('how_fill', {l: list(l), b: B(b)}), change = (a, b) => t('how_change', {a: B(a), b: B(b)}), ring = () => t('how_ring');
  const onoff = a => t('how_onoff', {a, on: B(t('po_on')), off: B(t('po_off')), b: B(t('save'))});
  // may this person open the page in this app? ('' = yes)
  const EXTRA = ['mynotifs', 'profile', 'version', 'msgs', 'newtask', 'tree', 'rain', 'home'];
  const page = id => { const p = App.pages[id]; return !!p && (!p.perm || App.can(p.perm)) && (!p.show || p.show(App.user)) && (App.cfg.nav.some(n => n.id === id) || EXTRA.includes(id) || (!!p.perm && mgmt())); };
  const ONLYMGMT = ['people', 'trees', 'locations', 'import', 'reviews', 'exports', 'settings', 'logins', 'audit', 'dash', 'tievs', 'weather'];
  const no = id => ['roles', 'loginIssues'].includes(id) ? 'super' : ONLYMGMT.includes(id) && !mgmt() ? 'mgmt' : 'on';
  const title = id => id === 'stock' ? t(App.usageMode && App.usageMode() ? 'nav_usage' : 'nav_stock') : t({mynotifs: 'myNotifs', profile: 'myProfile', newtask: 'newTask', report: 'reportProblem'}[id] || 'nav_' + id);
  // how to find it by hand next time: 更多 › 人员. On a computer everything is in the menu at the left
  const inMenu = id => (!App.cfg.nav.some(n => n.id === id) || innerWidth >= 1024 || (App.cfg.dockFor ? App.cfg.dockFor(App.user) : App.cfg.dock).includes(id) ? [] : [t('nav_more')]).concat(title(id));
  // ---------- who is meant ----------
  const plain = s => String(s || '').toLowerCase().replace(/[\s()（）\-_.]/g, '');
  function people(name) {
    const a = plain(name); if (!a) return []; if (['me', 'i', 'my', 'myself', '我', '自己'].includes(a)) return [App.user.uid];
    const l = App.users.filter(u => !u.deleted), is = f => l.filter(u => f(plain(u.name))), x = is(n => n === a); if (x.length) return x.map(u => u.id);
    const y = a.length > 1 ? is(n => n.includes(a) || (n.length > 2 && a.includes(n))) : []; if (y.length) return y.map(u => u.id);
    const w = String(name).toLowerCase().split(/\s+/).filter(s => s.length > 2); return w.length ? l.filter(u => w.some(s => String(u.name || '').toLowerCase().split(/\s+/).includes(s))).map(u => u.id) : [];
  }
  // the AI left out the name: the one person of the company whose name stands in the question
  function whoIn(topic, q) {
    if (!['person_edit', 'person_permission', 'feature_switch'].includes(topic)) return ''; const low = String(q).toLowerCase(), has = n => /[\u4e00-\u9fff]/.test(n) ? n.length > 1 && low.includes(n) : n.length > 2 && !['super', 'admin'].includes(n) && new RegExp('(^|[^a-z])' + n.replace(/[^a-z0-9]/g, '.') + '(?![a-z])').test(low);
    const l = App.users.filter(u => !u.deleted && u.name), all = l.filter(u => has(String(u.name).toLowerCase())); if (all.length === 1) return all[0].name;
    const w = [...new Set(l.flatMap(u => String(u.name).toLowerCase().split(/\s+/)))].filter(has); return w.length ? w.sort((x, y) => people(x).length - people(y).length)[0] : '';
  }
  const first = id => DP.uname((App.userOf(id) || {}).name || '');
  const mayEdit = u => u && u.id !== App.user.uid && L.canManage(App.user, u) && ({superadmin: ['management', 'manager', 'worker'], management: ['manager', 'worker'], manager: ['worker']}[role()] || []).includes(u.role);
  const openPerson = id => { App.go('people'); return later(() => $('.main [data-list] [data-u], .main [data-add]'), () => App.editPerson(App.users.find(u => u.id === id))); };
  const later = (ready, f) => new Promise(r => { let n = 0; const go = () => { if (ready() || ++n > 60) { f(); r(); } else setTimeout(go, 50); }; setTimeout(go, 60); });

  // ---------- the topics ----------
  // each gives: say (sentences), path, and go = {label, icon, page + params or run, sel (gets the ring), edit (the tag says 改这里)}; or no = 'mgmt' | 'super' | 'on' with what
  // P: most topics are one page and one button on it
  const P = (id, say, sel, o = {}) => () => { const ok = o.can ? o.can() : true; if (!page(id) || !ok) return {no: o.no || no(id), what: o.what ? o.what() : title(id)}; const sub = o.sub ? [].concat(o.sub()) : [];
    return {say: [].concat(say()), path: inMenu(id).concat(sub), go: {label: o.label ? o.label() : title(id), icon: o.icon || (App.pages[id].icon), page: id, params: o.params, sel, edit: o.edit}}; };
  const SET = (tab, say, sel, o = {}) => P('settings', () => [at(t('set_' + tab))].concat(say ? say() : []), sel, {params: {tab}, label: () => t('set_' + tab), sub: () => t('set_' + tab), icon: 'settings', ...o});
  const FIELD = {name: ['name', '[name=name]'], phone: ['phone', '.phone'], role: ['role', '[name=role]'], gardens: ['sites', 'dialog[open] .chips[data-sites]'], language: ['language', '[name=lang]'], active: ['activeAccount', '[name=active]'], delete: ['delete', '[data-del]']};
  const FEAT = {askMe: ['askMe', 'ask_swAsk'], askData: ['askMe', 'ask_swData'], askOrder: ['askMe', 'ask_swOrder'], rainLog: ['rainLog', 'nav_rain'], rainEdit: ['rainLog', 'rn_change'], rainDel: ['rainLog', 'delete'], soil: ['soil', 'sp_fill'], soilEdit: ['soil', 'rn_change'], soilDel: ['soil', 'delete'], treeTag: ['treeTag', 'set_treeTag']};
  const person = (a, f) => {   // f(u) makes the button for one person; nobody or nobody found: the list of people
    const ids = people(a.person); if (!ids.length) return null; const l = ids.map(id => App.users.find(u => u.id === id)).filter(Boolean);
    return l.length > 1 ? {say: [t('how_which')], many: l.slice(0, 5).map(u => f(u)).filter(x => x.go)} : l.length ? f(l[0]) : null;
  };
  const findPerson = say => ({say: [at(title('people')), t('how_findPerson')].concat(say), path: inMenu('people'), go: {label: title('people'), icon: 'users', page: 'people', sel: '.main [data-q]'}});
  const HOW = {
    notifications_on: () => {
      const S = window.DPPush && DPPush.supported() ? DPPush.state() : '', ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
      const r = {path: [t('myProfile'), t('myNotifs')], go: {label: t('myNotifs'), icon: 'bell', page: 'mynotifs', sel: '[data-push]'}};
      return {...r, say: S === 'granted' ? [t('how_notifOn')] : S === 'denied' ? [t('pushBlocked')] : S ? [at(t('myNotifs')), t('how_tapAllow', {a: B(t('turnOn'))})] : [t(ios && !alone ? 'pushNeedHome' : 'pushUnsupported')]};
    },
    notification_kinds: P('mynotifs', () => [at(t('myNotifs')), t('how_toggle')], '.nf-me .switch', {sub: () => [], icon: 'bell'}),
    quiet_hours: P('mynotifs', () => [at(t('myNotifs')), t('how_toggleOf', {a: B(t('quietHours'))})], '[data-qon]', {icon: 'bell'}),
    my_language: P('profile', () => [at(t('myProfile')), t('how_choose', {a: B(t('language'))})], '[data-lang]'),
    my_look: P('profile', () => [at(t('myProfile')), t('how_choose', {a: B(t('appearance'))})], '.fieldcol'),
    my_photo: P('profile', () => [at(t('myProfile')), ring()], '.pav'),
    my_name: () => mgmt() ? P('profile', () => [at(t('myProfile')), tap(t('editName'))], '[data-name]')() : {say: [t('nameByMgmt')]},
    log_out: P('profile', () => [at(t('myProfile')), tap(t('logout'))], '[data-out]'),
    app_update: P('version', () => [at(title('version')), tap(t('checkUpdate'))], '[data-check]'),

    person_add: () => !page('people') || !App.canAddPeople() ? {no: 'mgmt', what: t('addPerson')}
      : {say: [opens(t('addPerson')), fill([t('name'), t('phone'), t('role'), t('sites')], t('save'))], path: inMenu('people').concat(t('addPerson')), go: {label: t('addPerson'), icon: 'users', run: () => { App.go('people'); return later(() => $('.main [data-add]'), () => App.editPerson(null)); }}},
    person_edit: a => {
      if (!page('people')) return {no: 'mgmt', what: title('people')}; const F = FIELD[a.field] || null, last = F ? (a.field === 'delete' ? [tap(t('delete'))] : a.field === 'active' ? [t('how_toggleOf', {a: B(t('activeAccount'))}), tap(t('save'))] : [change(t(F[0]), t('save'))]) : [t('how_editSave', {b: B(t('save'))})];
      return person(a, u => !mayEdit(u) ? {say: [t(u.id === App.user.uid ? 'how_notSelf' : 'cantEditHigher')]} : {say: [t('how_atPerson', {n: first(u.id)})].concat(last), path: inMenu('people').concat(first(u.id)), go: {label: t('how_goPerson', {n: first(u.id)}), full: true, icon: 'user', run: () => openPerson(u.id), sel: F ? 'dialog[open] ' + F[1].replace('dialog[open] ', '') : '', edit: F && !['active', 'delete'].includes(a.field)}}) || findPerson(last);
    },
    person_permission: a => {
      const f = FEAT[a.permission]; if (f) return HOW.feature_switch(a);
      if (!page('people') || !mgmt()) return {no: 'mgmt', what: t('personPerms')}; const k = L.PERMS[a.permission] && a.permission !== 'roles' ? a.permission : '', say = k ? [onoff(t('perm_' + k))] : [t('how_onoffAny', {on: B(t('po_on')), off: B(t('po_off')), b: B(t('save'))})];
      return person(a, u => u.role === 'superadmin' ? {say: [t('superAlways')]} : !mayEdit(u) ? {say: [t(u.id === App.user.uid ? 'how_notSelf' : 'cantEditHigher')]} : u.role === 'worker' && k && k !== 'map' ? {say: [t('how_workerPerm')], path: inMenu('people').concat(first(u.id)), go: {label: t('how_goPerson', {n: first(u.id)}), full: true, icon: 'user', run: () => openPerson(u.id), sel: 'dialog[open] [name=role]', edit: true}}
        : {say: [t('how_atPerms', {n: first(u.id), p: t('personPerms')})].concat(say), path: inMenu('people').concat(first(u.id)), go: {label: t('how_goPerms', {n: first(u.id)}), full: true, icon: 'shield', run: () => openPerson(u.id), sel: 'dialog[open] [data-po' + (k ? '="' + k + '"' : '') + ']' + (k ? '' : ':not(div[data-po=""])')}}) || findPerson(say);
    },
    role_permissions: a => P('roles', () => [at(title('roles')), t('how_toggleRole')], L.PERMS[a.permission] && ['management', 'manager', 'worker'].includes(a.role) ? `[data-p="${a.permission}"][data-r="${a.role}"]` : '', {no: 'super'})(),
    role_new: P('roles', () => [at(title('roles')), tap(t('newCustomRole'))], '.main [data-add]', {no: 'super', label: () => t('nav_roles')}),
    feature_switch: a => {
      const [tab, w] = FEAT[a.permission] || FEAT.askMe; if (!sup()) return {no: 'superSwitch', what: t('set_' + tab)};
      const ids = people(a.person).filter(id => App.users.some(u => u.id === id)), id = ids.length === 1 ? ids[0] : '', s = id ? (tab === 'askMe' ? `[data-ak="${['askData', 'askOrder'].includes(a.permission) ? a.permission : 'askMe'}"][data-u="${id}"]` : tab === 'treeTag' ? `[data-ft="${id}"]` : `[data-pt="${a.permission}"][data-u="${id}"]`) : '.main [data-q]';
      return {say: [at(t('nav_settings') + ' › ' + t('set_' + tab)), id ? t('how_row', {n: first(id), a: B(t(w))}) : t('how_rowAny')], path: inMenu('settings').concat(t('set_' + tab)), go: {label: t('set_' + tab), icon: 'settings', page: 'settings', params: {tab}, sel: s}};
    },
    ask_limit: () => sup() ? SET('askMe', () => [t('how_plusMinus', {a: B(t('ask_max'))})], '.qa-lim .qa-st')() : {no: 'super', what: t('ask_max')},
    person_contact: () => page('people') ? {say: [at(title('people')), t('how_findPerson'), tapOr()], path: inMenu('people'), go: {label: title('people'), icon: 'users', page: 'people', sel: '.main [data-q]'}} : P('team', () => [at(title('team')), t('how_findPerson'), tapOr()], '.main [data-q]')(),
    message_send: P('msgs', () => [at(title('msgs')), tap(t('dmNew'))], '[data-new],[data-new2]'),
    video_keep: P('msgs', () => [t('how_keepVideo', {a: B(t('chatKeep'))})], ''),
    // 问我 itself: already on the screen, so no button
    ask_photo: () => ({say: [t(matchMedia('(pointer: coarse)').matches ? 'how_photo' : 'how_photoPc', {n: 5})]}),
    ask_order: () => !App.can('assign') ? {no: 'on', what: t('sendTask')} : App.feat('askOrder') ? {say: [t('how_photoOrder', {b: B(t('ask_pOpen')), s: B(t('sendTask')), r: B(t('backfillBtn'))})]} : {no: 'superSwitch', what: t('ask_swOrder')},
    ask_clear: () => ({say: [t('how_clear', {a: B(t('ask_clear'))})]}),
    ask_newline: () => ({say: [t(matchMedia('(hover: hover) and (pointer: fine)').matches ? 'how_newline' : 'how_newlineTouch')]}),

    task_add: P('newtask', () => [opens(t('newTask')), fill([t('x_types'), t('site'), t('date'), t('assignees')], t('sendTask'))], ''),
    task_rounds: P('newtask', () => [opens(t('newTask')), t('how_rounds', {b: B(t('matRounds'))})], '.mrounds'),
    task_backfill: P('newtask', () => [opens(t('newTask')), t('how_past', {b: B(t('backfillBtn'))})], ''),
    task_edit: P('tasks', () => [at(title('tasks')), t('how_findTask'), tap(t('editTask'))], '', {params: {view: 'list', tab: 'all'}}),
    task_cancel: P('tasks', () => [at(title('tasks')), t('how_findTask'), tap(t('cancelTask'))], '', {params: {view: 'list', tab: 'all'}}),
    task_copy: P('tasks', () => [at(title('tasks')), t('how_findTask'), tap(t('copyTask'))], '', {params: {view: 'list', tab: 'all'}}),
    task_check: P('tasks', () => [at(title('tasks')), t('how_findTask'), t('how_tapOr', {a: B(t('approve')), b: B(t('returnTask'))})], '[data-tab=submitted]', {params: {view: 'list', tab: 'submitted'}}),
    task_do: () => App.cfg.name === 'workers' ? P('home', () => [at(title('home')), t('how_findTask'), tapThen(t('start'), t('finish'))], '[data-work]')() : {no: 'workerApp', what: t('myWorkToday')},
    my_records: () => App.cfg.name === 'workers' ? P('mine', () => [at(title('mine')), t('how_month')], '[data-month]')() : {no: 'workerApp', what: title('mine')},
    problem_report: () => ({say: [opens(t('reportProblem')), fill([t('treeNo'), t('kind'), t('photos')], t('sendReport'))], path: App.cfg.nav.some(n => n.id === 'report') ? inMenu('report') : inMenu('problems').concat(t('reportProblem')), go: {label: t('reportProblem'), icon: 'bug', page: 'report'}}),
    problem_solve: P('problems', () => [at(title('problems')), t('how_findProblem'), tap(t('resolve'))], ''),

    tree_edit: a => { const c = treeId(a.tree); if (c && page('trees')) return {say: [t('how_atTree', {n: L.treeCode(c)}), tap(t('edit'))], path: inMenu('trees').concat(L.treeCode(c)), go: {label: L.treeCode(c), icon: 'tree', page: 'tree', params: {id: c}, sel: '.main [data-edit]'}};
      return P('trees', () => [at(title('trees')), t('how_findTree'), tap(t('edit'))], '.main [data-q]')(); },
    tree_add: P('trees', () => [at(title('trees')), tap(t('addTree'))], '.main [data-add]'),
    tree_import: P('import', () => [at(title('import')), ring()], '.main [data-drop]'),
    tree_update_many: P('trees', () => [at(title('trees')), tap(t('x_treeUpdate'))], '[data-tupd]'),
    tree_location: P('locations', () => [at(title('locations')), t('how_atTreeSide')], ''),
    garden_order: P('map', () => [at(title('map')), t('how_drag')], '[data-sitechips] [data-s]'),
    garden_add: SET('sites', () => [fill([t('siteCode'), t('siteName')], t('addSite'))], '[name=code]'),
    garden_edit: SET('sites', () => [t('how_autoSave')], '[data-sn]', {edit: true}),
    map_layers: P('map', () => [at(title('map')), ring()], '[data-laybtn]'),

    usage_add: P('stock', () => [at(title('stock')), tap(t('add'))], '.main [data-add]'),
    usage_items: P('stock', () => [at(title('stock')), tap(t('stockItems'))], '[data-items]'),
    soil_add: P('measure', () => [at(title('measure')), tap(t('addReading')), t('how_media', {n: 10})], '.main [data-add]'),
    soil_edit: P('measure', () => [at(title('measure')), t('how_findReading')], '.main tr[data-r]', {params: {mode: 'one'}, can: () => App.feat('soilEdit') || App.feat('soilDel'), no: 'on', what: () => `${title('measure')} › ${t('rn_change')}`}),
    soil_compare: P('measure', () => [at(title('measure')), t('how_compare', {a: B(t('ms_addSite')), b: B(t('ms_period'))})], '.main [data-msites] [data-slot]', {params: {mode: 'cmp'}}),
    soil_import: P('measure', () => [at(title('measure')), tap(t('x_measureImport'))], '[data-mimp]', {can: () => mgmt() && App.feat('soilEdit'), what: () => t('x_measureImport')}),
    rain_add: P('rain', () => [opens(t('nav_rain')), t('how_rain'), t('how_media', {n: 10})], '', {what: () => t('nav_rain'), can: () => App.feat('rainLog')}),
    rain_edit: () => P('rain', () => [at(t('rn_records')), t('how_findReading')], '.main [data-rl] [data-x]', {params: {site: App.mySites()[0]}, label: () => t('rn_records'), what: () => `${t('rn_records')} › ${t('rn_change')}`, can: () => App.feat('rainEdit') || App.feat('rainDel'), no: 'on'})(),   // the garden is looked up when asked: nobody is signed in yet when this file loads
    tree_tag: () => !App.feat('treeTag') ? {no: 'on', what: t('set_treeTag')} : !matchMedia('(pointer: coarse)').matches ? {say: [t('how_phoneOnly', {p: t('set_treeTag')})]}
      : (r => ({...r, say: [opens(t('reportProblem')), t('how_tagPhoto', {a: B(t('tagBtn'))})], go: {...r.go, sel: '.main .tagbtn'}}))(HOW.problem_report()),
    yield_import: P('yield', () => [at(title('yield')), tap(t('x_yieldImport'))], '[data-yimp]', {can: () => App.can('importTrees'), no: 'mgmt', what: () => t('x_yieldImport')}),
    export_data: P('exports', () => [at(title('exports')), t('how_pickExport')], ''),
    news_add: P('news', () => [at(title('news')), tap(t('newAnnouncement'))], '.main [data-new]', {can: () => App.isManager(), what: () => t('newAnnouncement')}),
    photo_post: P('news', () => [at(title('news')), tap(t('newPost'))], '.main [data-post]', {can: () => App.isManager(), what: () => t('newPost')}),
    dashboard_arrange: P('dash', () => [at(title('dash')), tap(t('customize'))], '.main [data-edit]', {can: () => App.cfg.name === 'management', no: 'mgmt'}),

    set_task_kinds: SET('types', () => [tap(t('addTaskType'))], '[data-addtype]'),
    set_varieties: SET('varieties', () => [ring()], '.main [data-body] input'),
    set_problem_kinds: SET('problems', () => [ring()], '.main [data-body] input'),
    set_soil_items: SET('measure', () => [tap(t('addMeasureItem'))], '[data-addm]'),
    set_units: SET('units', () => [ring()], '.main [data-body] .card'),
    set_words: SET('words', () => [t('how_findWord')], '.main [data-body] input'),
    set_notifications: SET('notif', null, ''),
    set_general: SET('general', () => [t('how_editSave', {b: B(t('save'))})], '.main [data-body] input'),
    open_page: a => PAGES.includes(a.page) ? P(a.page, () => [at(title(a.page))], '')() : null,
  };
  const tapOr = () => t('how_tapOr', {a: B('WhatsApp'), b: B(t('call'))});
  const treeId = s => { const m = String(s || '').toUpperCase().match(/^\s*([A-Z]{1,4})[\s-]*0*(\d{1,5}[A-Z]?)\s*$/); return m && App.mySites().includes(m[1]) ? m[1] + '-' + m[2] : ''; };
  const PAGES = ['dash', 'weather', 'measure', 'tasks', 'problems', 'reviews', 'map', 'trees', 'locations', 'stock', 'yield', 'tievs', 'rank', 'exports', 'news', 'people', 'roles', 'logins', 'loginIssues', 'audit', 'import', 'settings', 'msgs', 'mynotifs', 'profile', 'version', 'mine', 'rain', 'team', 'home'];

  // the answer for one topic, worked out again each time it is drawn: a permission may have changed since
  function make(a) {
    const f = a && Object.hasOwn(HOW, String(a.topic)) && HOW[a.topic], r = f ? f(a) : null; if (!r) return null;
    if (r.no) return {...r, say: [t(r.no === 'workerApp' ? 'how_workerApp' : 'ask_noPerm', {p: r.what})], note: r.no === 'workerApp' ? '' : t({mgmt: 'how_onlyMgmt', super: 'how_onlySuper', superSwitch: 'how_superSwitch', on: 'how_notOn'}[r.no], {p: r.what})};
    return r;
  }
  const text = r => (r.say || []).join(DP.lang.startsWith('zh') ? '' : ' ');

  // ---------- the yellow ring ----------
  let R = null;
  function unring() { if (!R) return; clearInterval(R.tm); removeEventListener('click', R.off, true); removeEventListener('hashchange', R.off); R.el.remove(); R.tag.remove(); R = null; }
  const seen = e => e && e.getClientRects().length && e.getBoundingClientRect().width > 0;
  const target = sel => { for (const e of $$(sel)) { const x = e.matches('input[type=checkbox],input[type=radio]') ? e.closest('.switch') || e.parentElement : e.matches('input') && e.closest('.search,.inwrap') || e; if (seen(x)) return x; } return null; };
  function ringOn(sel, edit) {
    unring(); if (!sel) return Promise.resolve(false);
    return new Promise(done => {
      let n = 0; const look = () => { const e = target(sel); if (!e) return ++n > 50 ? done(false) : setTimeout(look, 100);
        e.scrollIntoView({block: 'center', inline: 'center', behavior: 'instant'});
        const el = document.createElement('i'), tag = document.createElement('b'); el.className = 'qa-ring'; tag.className = 'qa-tag'; const sw = $(sel), nm = sw && sw.dataset.p && sw.dataset.r ? t('role_' + sw.dataset.r) + ' · ' + t('perm_' + sw.dataset.p) : '';   // on a phone the names of the table have scrolled out of sight
        tag.textContent = nm || t(edit ? 'how_here2' : 'how_here'); el.setAttribute('aria-hidden', 'true');
        R = {el, tag, gone: 0, at: Date.now()}; R.off = ev => { if (Date.now() - R.at > 400 || ev.type !== 'click') unring(); };
        const put = () => { const x = target(sel); if (!x) { if (++R.gone > 15) unring(); else { el.hidden = tag.hidden = true; } return; } R.gone = 0; if (Date.now() - R.at > 25000) return unring();
          const home = x.closest('dialog[open]') || document.body; if (el.parentNode !== home) home.append(el, tag); el.hidden = tag.hidden = false;
          const r = x.getBoundingClientRect(), rd = parseFloat(getComputedStyle(x).borderTopLeftRadius) || 10; el.style.cssText = `left:0;top:0;width:${r.width + 10}px;height:${r.height + 10}px;border-radius:${Math.min(rd + 5, r.height / 2 + 5)}px`;
          const z = el.getBoundingClientRect(); el.style.left = r.left - 5 - z.left + 'px'; el.style.top = r.top - 5 - z.top + 'px'; tag.style.left = tag.style.top = '0px'; tag.classList.remove('up');
          const w = tag.getBoundingClientRect(), up = r.bottom + 16 + w.height > innerHeight - 70, L0 = Math.max(8, Math.min(innerWidth - w.width - 8, r.left + Math.min(r.width, 320) / 2 - w.width / 2)); tag.classList.toggle('up', up);
          tag.style.left = L0 - w.left + 'px'; tag.style.top = (up ? r.top - 17 - w.height : r.bottom + 17) - w.top + 'px'; tag.style.setProperty('--x', Math.max(12, Math.min(w.width - 12, r.left + Math.min(r.width, 320) / 2 - L0)) + 'px'); };
        put(); R.tm = setInterval(put, 120); setTimeout(() => { if (R && R.el === el) { addEventListener('click', R.off, true); addEventListener('hashchange', R.off); } }, 300); done(e); };
      setTimeout(look, 120);
    });
  }
  // goes there. Nothing is pressed for the person
  async function go(g) {
    unring(); if (g.run) await g.run(); else App.go(g.page, {...(g.params || {})});
    const e = await ringOn(g.sel, g.edit); return e;
  }
  window.DPAskHow = {whoIn, make, text, go, unring, topics: Object.keys(HOW), PAGES, FIELD: Object.keys(FIELD), FEAT: Object.keys(FEAT), _: {people, ringOn}};
})();
