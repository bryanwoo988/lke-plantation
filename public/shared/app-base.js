// The frame both apps run in: start-up, login, shared data (sites, blocks, people, task types, settings),
// page router, menus, notifications, version pop-up. Each app lists its pages in window.APP_CFG.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, toast, sheet, menu, fmt, av} = DPUI;
  const L = DPLogic;

  const App = window.App = {
    cfg: window.APP_CFG, pages: {}, user: null, settings: {...L.DEFAULT_SETTINGS}, sites: [], blocks: [], users: [], types: L.DEFAULT_TYPES,
    stockItems: [], cur: {id: null, params: {}},
  };
  App.page = (id, def) => { App.pages[id] = {id, ...def}; };
  // private talks with someone new in them (their last message is newer than what I saw)
  App.dmUnread = () => (App.dms || []).filter(d => { const l = d.last, me = App.user && App.user.uid; return l && l.by && l.by !== me && (l.at || 0) > (((d.seen || {})[me] || {}).at || 0); }).length;

  // Typing on a phone (Bryan 12-21, iPhone chat): the bottom bar was lifted onto the keyboard and squeezed the page.
  // While a typing box has the focus it is hidden; it comes back a moment after, so a tap on 发送 lands before the page moves.
  (() => {
    const typing = el => el && el.matches && el.matches('textarea, [contenteditable=""], [contenteditable="true"], input:not([type]), input[type=text], input[type=search], input[type=tel], input[type=number], input[type=email], input[type=url], input[type=password]') && !el.readOnly && !el.disabled;
    let tm = null, look = null, off = 0;
    const show = () => { clearTimeout(tm); clearInterval(look); look = null; document.body.classList.remove('typing'); };
    // iPhone says nothing when a box with the focus is taken off the page (signed in after typing the code, the page changed
    // while typing): the bar then stayed away (Bryan 12-24). So while it is hidden, the app looks for itself too.
    const watch = () => { off = 0; if (!look) look = setInterval(() => { if (typing(document.activeElement)) off = 0; else if (++off > 1) show(); }, 300); };
    document.addEventListener('focusin', e => { if (typing(e.target)) { clearTimeout(tm); document.body.classList.add('typing'); watch(); } }, true);
    document.addEventListener('focusout', () => { clearTimeout(tm); tm = setTimeout(() => { if (!typing(document.activeElement)) show(); }, 350); }, true);
  })();
  // iPhone home-screen app (Bryan 01-01, screen recording): after the app had been open a while, the bottom bar and the top
  // bar slid up with the page, and pulling down refreshed while the page looked scrolled; closing the app cured it. That is
  // what the phone does when the part you see (visualViewport) moves inside a taller page frame: fixed and sticky bars stay
  // on the frame. So whenever the part you see is not where the frame is, the two bars are moved onto the part you see.
  // Nothing changes while they agree, which is the normal case, or while typing (the bar is hidden then).
  (() => {
    const vv = window.visualViewport; if (!vv) return;
    const fix = () => {
      const dk = document.querySelector('.dock'), tp = document.querySelector('.main > .top');
      const off = Math.round(vv.offsetTop), dBot = Math.round(vv.offsetTop + vv.height - innerHeight);
      const bad = vv.scale <= 1.01 && !document.body.classList.contains('typing') && (off > 3 || dBot < -3);
      document.body.classList.toggle('vvfix', bad);
      if (dk) dk.style.transform = bad && dBot ? `translateY(${dBot}px)` : '';
      if (tp) tp.style.transform = bad && off > 0 ? `translateY(${off}px)` : '';
    };
    const ask = () => fix();   // cheap (a few reads), and it must not wait for a frame that a phone in the background never draws
    App.vvFix = ask;
    vv.addEventListener('scroll', ask); vv.addEventListener('resize', ask);
    addEventListener('scroll', ask, {passive: true}); addEventListener('resize', ask); addEventListener('pageshow', ask); addEventListener('orientationchange', ask);
    document.addEventListener('visibilitychange', ask); document.addEventListener('focusout', () => setTimeout(ask, 400), true);
  })();
  // A dropdown that is open while new data arrives: the page drew its part again, the <select> was replaced and the
  // phone's picker closed by itself (and a menu lost its button). So while a dropdown or a menu is open, what the
  // database sends waits; it is passed on as soon as a choice is made or the dropdown is closed (at most 20 s).
  const Calm = (() => {
    let picked = null, since = 0;
    const opened = e => { if (e.target && e.target.closest && e.target.closest('select')) { picked = null; since = Date.now(); } };
    document.addEventListener('pointerdown', opened, true);
    document.addEventListener('focusin', opened, true);
    document.addEventListener('change', e => { if (e.target && e.target.tagName === 'SELECT') picked = e.target; }, true);
    const busy = () => {
      const a = document.activeElement;
      if (a && a.tagName === 'SELECT' && a !== picked && Date.now() - since < 20000) return true;
      const m = document.querySelector('.menu');
      if (m) { if (!m._calmAt) m._calmAt = Date.now(); return Date.now() - m._calmAt < 20000; }
      return false;
    };
    const held = new Map(); let tm = null;
    const flush = () => {
      if (busy()) return;
      clearInterval(tm); tm = null;
      const l = [...held.values()]; held.clear();
      l.forEach(f => { try { f(); } catch (e) { console.error(e); } });
    };
    const wrap = cb => { const key = {}; const f = (...a) => { if (!busy() && !held.size) return cb(...a); held.delete(key); held.set(key, () => cb(...a)); if (!tm) tm = setInterval(flush, 150); }; f.key = key; return f; };
    const drop = f => held.delete(f.key);
    return {wrap, drop, busy};
  })();
  App.calmBusy = Calm.busy;
  for (const k of ['watch', 'watchDoc']) {
    const orig = DPStore[k];
    DPStore[k] = function (...a) {
      const i = k === 'watch' ? 1 : 2, f = Calm.wrap(a[i]); a[i] = f;
      const un = orig.apply(this, a);
      return () => { Calm.drop(f); return un(); };
    };
  }
  // a page's name: a word key, or a function when the name depends on a setting (仓库 / 用量记录)
  App.pageTitle = p => typeof p.title === 'function' ? p.title({}) : t(p.title);
  App.usageMode = () => (App.settings.stockMode || 'usage') !== 'stock';

  // ---------- data helpers ----------
  App.siteName = code => { const s = App.sites.find(x => x.id === code); return s ? s.name : code || ''; };
  App.siteLabel = code => { const s = App.sites.find(x => x.id === code); return s ? `${s.name} · ${s.id}` : code || ''; };
  App.blockName = id => { const b = App.blocks.find(x => x.id === id); return b ? b.name : ''; };
  // every garden of a task (a task can cover several): names, blocks and managers of all of them
  App.taskSiteNames = tk => DPLogic.taskSites(tk).map(s => App.siteName(s)).join('、');
  App.blocksOfTask = tk => DPLogic.taskSites(tk).flatMap(s => App.blocksOf(s));
  App.blocksOf = site => App.blocks.filter(b => b.site === site).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, {numeric: true}));
  App.userOf = uid => App.users.find(u => u.id === uid) || (App.user && App.user.uid === uid ? App.user : null);
  App.userName = uid => { const u = App.userOf(uid); return u ? DP.uname(u.name) : '—'; };
  App.typeOf = id => App.types.find(x => x.id === id) || {id, name: id, kind: 'block', fields: {}};
  App.typeName = id => L.typeName(App.typeOf(id));
  App.can = perm => perm === 'measure' ? !!(App.feat && App.feat('soil')) : L.can(App.user, perm, App.settings);   // 土壤 goes by its own list (App.FEATS), not the roles table
  // ---------- features opened person by person (Bryan 12-31) ----------
  // Each feature has its own list, in its own record: access/{id} = {on: {uid: true | false}}. Settings shows one tab per
  // feature, to the Super Admin only, and only the Super Admin can change a list (firestore.rules says the same: access/, feat()).
  // Nobody has a feature until the Super Admin switches it on for them; the Super Admin has it from the start.
  // parts: several lists shown together on the first one's tab (each its own record), e.g. fill in, change, delete.
  // A new feature: one line here, the words set_<id>, setd_<id> (and <id>Note with note: true), then App.feat('<id>') where it is used.
  App.FEATS = [
    // 问我: questions to the system (pages/ask.js, functions/ask.js) and 拿资料: the Excel from it. Two switches per person on one tab.
    // 帮我开单 (askOrder, Bryan 01-01): 新工作 filled in from a photo; the third switch, at first on for the Super Admin only, and only for people with 派工作.
    // Not in the list: Management has the first two from the start, managers and workers don't (Bryan 12-31). access/askMe.max = questions a day
    {id: 'askMe', icon: 'askme', tab: 'ask'},
    // 填雨量: read the garden's rain gauge and fill it in (pages/rain.js). Changing and deleting a reading are lists of their own (Bryan 12-31);
    // access/rainEdit.own = false: nobody may change their own reading in the first 10 minutes
    {id: 'rainLog', icon: 'raingauge', parts: ['rainLog', 'rainEdit', 'rainDel'], own: 'rainEdit'},
    {id: 'treeTag', icon: 'camera', note: true},   // photograph a tree's number tag to fill in the tree number
    // 土壤 (Bryan 01-01): see the page and fill in; changing and deleting are lists of their own, like 填雨量. Off = no soil icon,
    // page, card, map colour, notice or answer anywhere (firestore.rules: measurements). access/soilEdit.own = the 10 minutes
    {id: 'soil', icon: 'soil', parts: ['soil', 'soilEdit', 'soilDel'], own: 'soilEdit'},
  ];
  App.access = {};
  const FEAT_MGMT = new Set(['askMe', 'askData']);   // on from the start for Management too (the server says the same: functions/ask.js)
  App.feat = (id, u = App.user) => { if (!u) return false; const v = ((App.access[id] || {}).on || {})[u.uid || u.id], own = typeof v === 'boolean' ? v : u.role === 'superadmin' || (FEAT_MGMT.has(id) && u.role === 'management');
    return id === 'askData' ? own && App.feat('askMe', u) : id === 'askOrder' ? own && App.feat('askMe', u) && L.can(u, 'assign', App.settings) : own; };
  App.setFeat = (id, uid, on) => DPStore.set('access', id, {on: {[uid]: !!on}});
  App.setFeats = (id, map) => DPStore.set('access', id, {on: map});   // several people at once: {uid: true | false}
  App.isMgmt = () => DP.isMgmt(App.user);
  App.isManager = () => DP.isManager(App.user);
  // gardens this person works with (management: all)
  // for a 'site in [...]' query: Firestore refuses an empty list, and takes at most 30
  App.siteIn = () => { const l = App.mySites().slice(0, 30); return l.length ? l : ['~none']; };
  App.mySites = () => {
    const all = App.sites.map(s => s.id);
    if (App.isMgmt()) return all;
    const own = App.user.sites || [];
    if (!own.length) return all; // an empty list means all gardens (also gardens added later)
    const mine = own.filter(x => all.includes(x));
    return mine.length ? mine : (App.isManager() ? all : []);
  };
  App.workersOf = site => App.users.filter(u => u.active !== false && (!site || !(u.sites || []).length || (u.sites || []).includes(site)));
  // site picked at the top of many pages (kept between visits)
  App.site = () => { const s = DP.ls.get('dp.site'); const mine = App.mySites(); return mine.includes(s) ? s : App.orderSites(mine)[0] || ''; };
  App.setSite = s => DP.ls.set('dp.site', s);
  // every garden picker shows the person's own order (Bryan 01-01: the order dragged on the map page, everywhere)
  App.siteSel = (cur, {all = false} = {}) => !App.mySites().length ? '<select data-site class="sitesel" style="display:none"></select>' : `<select data-site class="sitesel">${all ? `<option value="">${esc(t('allSites'))}</option>` : ''}${App.orderSites(App.mySites()).map(id => `<option value="${esc(id)}"${id === cur ? ' selected' : ''}>${esc(App.siteLabel(id))}</option>`).join('')}</select>`;
  // each person's own garden order (the map's garden row): kept on this phone and in their prefs, so all their devices match;
  // gardens not in it (e.g. added later) come after, in the usual order
  const ORDER_KEY = () => 'dp.siteOrder.' + ((App.user && App.user.uid) || '');
  App.mySiteOrder = () => { try { const l = JSON.parse(DP.ls.get(ORDER_KEY()) || 'null'); return Array.isArray(l) ? l.filter(x => typeof x === 'string') : []; } catch (e) { return []; } };
  App.mySitesInOrder = () => App.orderSites(App.mySites());
  App.orderSites = ids => { const o = App.mySiteOrder(), pos = id => { const i = o.indexOf(id); return i < 0 ? o.length : i; }; return ids.map((id, k) => [id, k]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map(x => x[0]); };
  App.keepSiteOrder = l => { if (!Array.isArray(l)) return false; const v = JSON.stringify(l.filter(x => typeof x === 'string')); if (v === (DP.ls.get(ORDER_KEY()) || '[]')) return false; DP.ls.set(ORDER_KEY(), v); return true; };
  App.saveSiteOrder = keys => {
    const l = [...keys, ...App.mySiteOrder().filter(x => !keys.includes(x))];   // gardens this person can't see keep their place after
    App.keepSiteOrder(l);
    return App.user ? DPStore.set('prefs', App.user.uid, {siteOrder: l}).catch(() => {}) : Promise.resolve();
  };
  App.siteChips = (cur, {all = false, counts = {}, mine = false} = {}) => `<div class="chips" data-sitechips${mine ? ` title="${esc(t('siteDragHint'))}"` : ''}>${all ? `<button class="chip ${!cur ? 'on' : ''}" data-s="">${esc(t('allSites'))}</button>` : ''}${App.orderSites(App.mySites()).map(id => `<button class="chip ${id === cur ? 'on' : ''}" data-s="${esc(id)}">${esc(App.siteName(id))}${counts[id] != null ? `<small>${fmt.n(counts[id])}</small>` : ''}</button>`).join('')}</div>`;

  App.audit = (action, target, detail = {}) => DPStore.add('audit', {action, target: target || '', detail, by: App.user.uid, byName: App.user.name, at: Date.now()}).catch(() => {});
  // notices are made by the server when something happens (functions/notify.js); the app only shows them (the bell)
  App.mgmtIds = () => App.users.filter(u => DP.isMgmt(u) && u.active !== false).map(u => u.id);
  App.managersOfTask = tk => [...new Set(DPLogic.taskSites(tk).flatMap(s => App.managersOf(s)))];
  App.managersOf = site => App.users.filter(u => u.role === 'manager' && u.active !== false && (!(u.sites || []).length || (u.sites || []).includes(site))).map(u => u.id);

  // ---------- page life: watches end when the page changes ----------
  let pageSubs = [], dataSubs = [];
  App.watch = (c, q, cb, onErr) => { const un = DPStore.watch(c, cb, q, onErr); pageSubs.push(un); return un; };
  // runs cb now (once the page is on screen) and again whenever people / sites / settings / store change
  App.onData = cb => { dataSubs.push(cb); setTimeout(() => { if (dataSubs.includes(cb)) try { cb(); } catch (e) { console.error(e); } }, 0); };
  const endPage = () => { pageSubs.forEach(f => { try { f(); } catch (e) {} }); pageSubs = []; dataSubs = []; keepFn = null; $$('.batchbar').forEach(x => x.remove()); };
  App.keep = fn => pageSubs.push(fn);
  // a page can say which of its choices (tab, filters) to keep when everything is redrawn in a new language
  let keepFn = null;
  App.keepState = fn => { keepFn = fn; };

  // ---------- routing (#/page?x=1) ----------
  const parse = () => {
    const h = location.hash.replace(/^#\/?/, ''), [id, qs] = h.split('?');
    return {id: id || App.cfg.home(App.user), params: Object.fromEntries(new URLSearchParams(qs || ''))};
  };
  App.go = (id, params = {}, replace = false) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
    const h = '#/' + id + (qs ? '?' + qs : '');
    if (location.hash === h) return render();
    replace ? history.replaceState(history.state, '', h) : (location.hash = h);
    if (replace) render();
  };
  // write choices into this page's address without drawing it again (Back to this page then finds them, e.g. the problem that was open)
  App.markHere = extra => {
    if (!App.cur) return;
    const params = {...App.cur.params, ...extra}; Object.keys(params).forEach(k => { if (params[k] == null || params[k] === '') delete params[k]; });
    const qs = new URLSearchParams(params).toString();
    history.replaceState(history.state, '', '#/' + App.cur.id + (qs ? '?' + qs : '')); App.cur.params = params;
  };
  App.back = fallback => { if (history.length > 1) history.back(); else App.go(fallback || App.cfg.home(App.user)); };
  let shell = null;
  // every history entry gets a number, so a leave that is called off can step back to the page it left (Back button or link alike)
  let histAt = history.state && history.state.i != null ? history.state.i : 0, asking = false, undoing = false;
  // where each history entry was scrolled to, so Back returns to the same place (the page fills in as its data comes, so it is tried for a moment)
  const scrollOf = {}; let restoring = 0;
  function restoreScroll(y) {
    const my = ++restoring, until = Date.now() + 2500;
    const stop = () => { restoring++; ['touchstart', 'wheel', 'keydown', 'mousedown'].forEach(k => removeEventListener(k, stop, true)); };
    ['touchstart', 'wheel', 'keydown', 'mousedown'].forEach(k => addEventListener(k, stop, {capture: true, passive: true}));
    const step = () => {
      if (my !== restoring) return;
      scrollTo(0, y);
      if (Math.abs(scrollY - y) <= 2 && Date.now() > until - 1800 || Date.now() > until) return stop();
      setTimeout(step, 80);
    };
    requestAnimationFrame(step);
  }
  // phone: a page's title, its explanation and its buttons take one row instead of three or four (1.4.66).
  // The page's own buttons are moved, not copied, so every handler keeps working; with three or more
  // plain buttons they go behind a "more" button (they stay in place, unseen, so a menu they open still opens under it).
  const phoneMq = matchMedia('(max-width:599px)');
  let plusRef = null;
  const plusSvg = () => { if (!plusRef) { const d = document.createElement('div'); d.innerHTML = DPUI.icon('plus'); plusRef = d.firstElementChild.outerHTML; } return plusRef; };
  function phoneHead(el) {
    if (!phoneMq.matches) return;
    const mt = el.querySelector(':scope > .mtitle'), ph = el.querySelector(':scope > .pagehead:not(.tp-head):not([data-ph])');
    if (!mt || !ph || mt.nextElementSibling !== ph || ph.querySelector('[data-back]')) return;
    ph.dataset.ph = '1';
    const lead = ph.querySelector(':scope > p');
    const btns = [...ph.querySelectorAll('button.btn')];
    const prim = btns.filter(b => b.matches('.primary')), sec = btns.filter(b => !b.matches('.primary'));
    const top = document.createElement('div'); top.className = 'ph-top';
    const head = document.createElement('div'); head.className = 'ph-t';
    mt.replaceWith(top); head.appendChild(mt); top.appendChild(head);
    const acts = document.createElement('div'); acts.className = 'ph-acts'; top.appendChild(acts);
    const label = b => (b.textContent || '').trim();
    if (lead && lead.textContent.trim()) {
      const ib = document.createElement('button'); ib.type = 'button'; ib.className = 'ph-i'; ib.innerHTML = DPUI.icon('info');
      ib.title = ib.ariaLabel = lead.textContent.trim(); ib.setAttribute('aria-expanded', 'false');
      const lp = document.createElement('p'); lp.className = 'ph-lead'; lp.hidden = true; lp.textContent = lead.textContent;
      ib.onclick = () => { lp.hidden = !lp.hidden; ib.setAttribute('aria-expanded', String(!lp.hidden)); ib.classList.toggle('on', !lp.hidden); };
      head.appendChild(ib); top.after(lp);
    }
    if (sec.length >= 3) {
      const wrap = document.createElement('span'); wrap.className = 'ph-more';
      const mb = document.createElement('button'); mb.type = 'button'; mb.className = 'btn line sm ph-ic'; mb.innerHTML = DPUI.icon('more'); mb.title = mb.ariaLabel = t('nav_more');
      const src = document.createElement('span'); src.className = 'ph-src'; src.setAttribute('aria-hidden', 'true');
      sec.forEach(b => { b.tabIndex = -1; src.appendChild(b); });
      wrap.append(mb, src); acts.appendChild(wrap);
      mb.onclick = () => DPUI.menu(mb, sec.map((b, i) => ({id: String(i), html: `<button data-id="${i}">${b.querySelector('svg') ? b.querySelector('svg').outerHTML : ''}<span style="flex:1">${esc(label(b))}</span></button>`})), id => sec[+id].click());
    } else sec.forEach(b => { b.classList.add('sm', 'ph-ic'); if (!b.title) b.title = label(b); if (!b.ariaLabel) b.ariaLabel = label(b); acts.appendChild(b); });
    prim.forEach(b => { b.classList.add('sm'); acts.appendChild(b); });
    // too long for one row (English, Malay): first the short "Add" on a + button, then the main button shows only its icon;
    // a title that still does not fit goes onto two lines, next to the buttons
    const h1 = mt.querySelector('h1');
    if (h1) {
      h1.style.whiteSpace = 'nowrap';
      const rg = document.createRange(); rg.selectNodeContents(h1);
      const over = () => rg.getBoundingClientRect().width > h1.getBoundingClientRect().width + 0.05;
      if (over()) prim.forEach(b => { const ic = b.querySelector('svg'); if (ic && ic.outerHTML === plusSvg()) { b.ariaLabel = b.title = label(b); b.innerHTML = ic.outerHTML + esc(t('add')); } });
      if (over()) prim.forEach(b => { if (!b.ariaLabel) b.ariaLabel = b.title = label(b); b.classList.add('ph-ic'); });
      if (over()) h1.classList.add('ph-sm');
      h1.style.whiteSpace = '';
    }
    if (!ph.querySelector('button, select, input, a')) ph.remove(); else ph.classList.add('ph-rest');
  }
  function allowed(p) { return p && (!p.perm || App.can(p.perm)) && (!p.show || p.show(App.user)); }
  function render(keep) {
    if (!shell) return;
    endPage();
    let {id, params} = parse();
    if (keep && typeof keep === 'object') params = {...params, ...Object.fromEntries(Object.entries(keep).filter(([, v]) => v != null && v !== ''))};
    let p = App.pages[id];
    if (!allowed(p)) { id = App.cfg.home(App.user); p = App.pages[id]; params = {}; }
    if (App.onLeave && (!App.cur || App.cur.id !== id)) try { App.onLeave(); } catch (e) { console.error(e); }
    App.leaveGuard = null; App.onLeave = null;
    if (App.cur) scrollOf[histAt] = scrollY;   // the page being left
    const back = !!(history.state && history.state.i != null);
    if (back) histAt = history.state.i; else { histAt += 1; history.replaceState({i: histAt}, ''); delete scrollOf[histAt]; }
    const was = !keep && back && App.cur && App.cur.id !== id ? scrollOf[histAt] : null;   // Back / Forward to another page
    App.cur = {id, params};
    if (!keep) { restoring++; window.scrollTo(0, 0); }
    const title = typeof p.title === 'function' ? p.title(params) : t(p.title);
    shell.active(p.nav || id, title, p.sub ? p.sub(params) : '');
    shell.full(!!p.full);
    const el = shell.content; el.innerHTML = '';
    try { p.render(el, params); } catch (e) { console.error(e); el.innerHTML = DPUI.empty('alert', t('errPage'), String(e.message || e)); }
    try { phoneHead(el); } catch (e) { console.error(e); }
    if (App.drawSync) try { App.drawSync(); } catch (e) {}   // the upload line is filled right away, not at the next 2-second tick
    if (was > 0) restoreScroll(was);
  }
  App.refresh = () => render();
  // a phone app left open overnight comes back without reloading: on a new day the page is drawn again,
  // so "today", "later" and the counts use the new date (not while something is being typed or a sheet is open)
  let shownDay = DP.today();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || DP.today() === shownDay) return;
    shownDay = DP.today();
    const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (!typing && !document.querySelector('.sh-b')) render({});   // {} keeps the place on the page
  });
  // a page with unsaved changes sets App.leaveGuard = () => question; leaving then asks first (and the browser asks when the tab is closed)
  addEventListener('hashchange', async () => {   // never pass the event on: render(keep) takes an object of choices to keep
    if (undoing) { undoing = false; return; }   // the step back after a called-off leave: the page is still on screen
    if (asking) return;
    const q = App.leaveGuard && App.leaveGuard();
    if (q) {
      const at = history.state && history.state.i != null ? history.state.i : null;
      asking = true; const ok = await DPUI.ask(q, {ok: t('orderDrop')}); asking = false;
      if (!ok) { const d = at == null ? -1 : histAt - at; if (d) { undoing = true; history.go(d); } return; }
    }
    render();
  });
  addEventListener('beforeunload', e => { if (App.leaveGuard && App.leaveGuard()) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- the "more" page for phones ----------
  App.page('more', {title: 'nav_more', icon: 'grid', render(el) {
    // a few small groups, so a phone shows everything on about one screen; groups with nothing allowed are left out
    const GROUPS = [['nav_trees', ['map', 'trees', 'locations', 'import']], ['g_work', ['mine', 'tasks', 'templates', 'problems', 'reviews', 'report', 'team']],
      ['g_reports', ['weather', 'measure', 'yield', 'tievs', 'rank', 'exports']], ['g_manage', ['stock', 'news', 'people', 'roles', 'logins', 'loginIssues', 'audit', 'words', 'settings']]];
    const items = App.cfg.nav.filter(n => !App.cfg.dock.includes(n.id)).map(n => App.pages[n.id]).filter(allowed);
    const inGroup = new Set(GROUPS.flatMap(g => g[1]));
    const groups = GROUPS.map(([k, ids]) => [k, ids.map(id => items.find(p => p.id === id)).filter(Boolean)]);
    const rest = items.filter(p => !inGroup.has(p.id)); if (rest.length) groups[3][1].push(...rest);
    const tile = p => `<button class="tile" data-nav="${p.id}"><span class="t-ic">${icon(p.icon)}</span><span class="t-l">${esc(App.pageTitle(p))}</span><b class="badge" data-badge="${p.id}"></b></button>`;
    el.innerHTML = DPUI.mtitle(t('nav_more')) + groups.filter(g => g[1].length).map(([k, l]) => `<section class="moreg"><h4>${esc(t(k))}</h4><div class="tiles">${l.map(tile).join('')}</div></section>`).join('');
    Object.entries(badges).forEach(([k, n]) => shell.badge(k, n));
  }});

  // ---------- badges (things waiting) ----------
  const badges = {};
  App.badge = (id, n) => { badges[id] = n; if (shell) shell.badge(id, n); if (id !== 'more' && shell) shell.badge('more', Object.entries(badges).filter(([k]) => k !== 'more' && k !== 'bell' && k !== 'msgs' && !App.cfg.dock.includes(k)).reduce((a, [, v]) => a + (v || 0), 0)); };

  // ---------- profile menu ----------
  function meMenu(anchor) {
    const u = App.user;
    const m = menu(anchor, [
      {html: `<div class="m-h">${av(u)}<div><b>${esc(DP.uname(u.name))}</b><small>${esc(L.roleLabel(u, App.settings))} · ${esc(DP.showPhone(u.phone))}</small></div></div>`}, {sep: true},
      {id: 'profile', icon: 'user', label: t('myProfile')},
      {id: 'lang', icon: 'globe', label: t('language') + ' · ' + DP.langBoth(DP.lang)},
      {id: 'theme', icon: document.documentElement.dataset.theme === 'dark' ? 'moon' : 'sun', label: t('appearance') + ' · ' + t('look_' + DP.lookOf(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))},
      {id: 'version', icon: 'info', label: t('nav_version') + ' · v' + window.APP_VERSION}, {sep: true},
      {id: 'out', icon: 'logout', label: t('logout'), danger: true},
    ], async id => {
      if (id === 'profile') App.go('profile');
      if (id === 'version') App.go('version');
      if (id === 'theme') DPUI.themeSheet();
      if (id === 'lang') setTimeout(() => DPUI.langMenu(anchor, App.cfg.langs), 60);
      if (id === 'out' && await DPUI.ask(t('logoutAsk'), {ok: t('logout'), danger: true})) DP.login.out();
    });
    return m;
  }

  // ---------- notifications ----------
  let notifs = [];
  // what changed in a task, from the items the server keeps with the notice (an older notice shows its dates)
  const chgDay = v => String(v || '').split('~').map(x => { try { return DP.intl('DateTimeFormat', {month: 'short', day: 'numeric'}).format(new Date(x + 'T12:00:00')); } catch (e) { return x; } }).join(' – ');
  const changeText = d => !Array.isArray(d.chg) || !d.chg.length ? d.date || '' : d.chg.map(({k, v}) => t('chg_' + k, {v: ['dates', 'ext', 'short'].includes(k) ? chgDay(v) : v})).join(t('chg_sep'));
  const notifText = n => { const d = {...(n.data || {})};
    if (d.typeId) d.type = App.typeName(d.typeId);
    if (d.kindId) d.kind = window.problemKindName ? problemKindName(d.kindId) : d.kindId;
    if (n.kind === 'announce' && !d.title && d.preset) d.title = t('np_' + d.preset);
    if (n.kind === 'taskChanged') d.what = changeText(d);
    if (n.kind === 'rainNew') { d.mm = fmt.n(d.mm, 1); d.tm = DP.ymd(new Date(d.rat)) === DP.ymd(new Date(n.at || d.rat)) ? fmt.time(d.rat) : fmt.dt(d.rat); d.more = (d.ph ? t('nf_rainPh', {n: fmt.n(d.ph)}) : '') + (d.vd ? t('nf_rainVd') : ''); }
    if ((n.kind === 'taskMsg' || n.kind === 'chatReact' || n.kind === 'dm') && !d.msg) d.msg = d.voice ? t('chatVoiceMsg') : d.video ? t('chatVideoMsg') : d.photo ? t('chatPhotoMsg') : '';
    return t('nf_' + n.kind, {...d, who: App.userOf(n.from) ? App.userName(n.from) : DP.uname(n.fromName) || ''}); };
  const NF_ICON = {taskNew: 'tasks', taskChanged: 'edit', workMoved: 'move', remind: 'bell', taskMsg: 'chat', chatReact: 'chat', dm: 'chat', taskCancelled: 'x', taskRemoved: 'x', taskSubmitted: 'send', taskApproved: 'check', taskReturned: 'undo', todayWork: 'cal', taskOverdue: 'clock', reviewWaiting: 'review',
    problemNew: 'bug', problemDone: 'check', postNew: 'image', review: 'review', reviewDone: 'check', announce: 'megaphone', lowStock: 'box', measureOut: 'soil', rainNew: 'raingauge', loginFail: 'alert', smsLow: 'alert'};
  // ---------- the notice list (Bryan 12-18: sorted by kind, like a real app) ----------
  // tabs: all · unread · talk · the settings groups; grouped by day; one colour per kind of notice
  const NF_CHAT = ['taskMsg', 'chatReact', 'dm'];
  const nfCat = n => { if (NF_CHAT.includes(n.kind)) return 'chat'; const k = window.DPNotif && DPNotif.kindOf ? DPNotif.kindOf(n.kind) : null; return (k && k.group) || 'work'; };
  // a date written as 2026-12-18 in a notice reads as "18 Dec" in the person's language
  const isoNice = s => String(s).replace(/\b\d{4}-\d{2}-\d{2}(?:~\d{4}-\d{2}-\d{2})?\b/g, x => chgDay(x));   // chgDay also joins a range with –
  const nfText = n => isoNice(notifText(n));
  let nfOpen = null;
  function bellMenu() {
    if (nfOpen) return nfOpen.close();
    let tab = 'all';
    const s = DPUI.sheet({title: t('notifications'), body: '<div data-nfb></div>', onClose: () => { nfOpen = null; }});
    s.el.classList.add('nfsheet'); s.el.tabIndex = -1; s.el.focus();   // no ring on the close button when it opens
    const dayKey = ms => { const d = new Date(ms); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); };
    const dayName = ms => { const now = Date.now(); if (dayKey(ms) === dayKey(now)) return t('today'); if (dayKey(ms) === dayKey(now - 86400000)) return t('yesterday'); return fmt.day(ms); };
    const when = ms => { const s2 = (Date.now() - ms) / 1000; if (s2 < 3600) return fmt.ago(ms); return DP.intl('DateTimeFormat', {hour: '2-digit', minute: '2-digit'}).format(new Date(ms)); };
    function draw() {
      const box = s.q('[data-nfb]'); if (!box) return;
      const unread = notifs.filter(n => !n.read).length;
      const cats = ['chat', ...((window.DPNotif && DPNotif.GROUPS) || ['work', 'check', 'field', 'news', 'system'])].filter(c => notifs.some(n => nfCat(n) === c));
      const count = c => notifs.filter(n => !n.read && nfCat(n) === c).length;
      if (tab !== 'all' && tab !== 'unread' && !cats.includes(tab)) tab = 'all';
      const tabs = [['all', t('nfAll'), 0], ['unread', t('nfUnread'), unread], ...cats.map(c => [c, t('ng_' + c), count(c)])];
      const list = notifs.filter(n => tab === 'all' ? true : tab === 'unread' ? !n.read : nfCat(n) === tab);
      let last = '', rows = '';
      for (const n of list) {
        const dk = dayKey(n.at || 0); if (dk !== last) { last = dk; rows += `<div class="nf-day">${esc(dayName(n.at || 0))}</div>`; }
        const c = nfCat(n);
        rows += `<button type="button" class="nfi${n.read ? '' : ' new'}" data-nf="${esc(n.id)}"><span class="nfi-ic nc-${c}">${icon(NF_ICON[n.kind] || 'bell')}</span>
          <span class="nfi-b"><span class="nfi-t">${esc(nfText(n))}</span><small>${esc(t('ng_' + c))} · ${esc(when(n.at || 0))}</small></span>${n.read ? '' : '<i class="nfi-dot"></i>'}</button>`;
      }
      const old = box.querySelector('.nf-tabs'), keepX = old ? old.scrollLeft : 0;   // a redraw must not move the tab row
      box.innerHTML = `<div class="nf-tabw"><div class="nf-tabs chips">${tabs.map(([id, lb, k]) => `<button type="button" class="chip${tab === id ? ' on' : ''}" data-nft="${id}">${esc(lb)}${k ? ` <b>${k}</b>` : ''}</button>`).join('')}</div></div>
        ${unread ? `<div class="nf-top"><button type="button" class="btn ghost sm" data-nfall>${icon('check2')}${esc(t('markAllRead'))}</button></div>` : ''}
        <div class="nf-list">${rows || `<div class="empty sm"><div class="e-ic">${icon('bell')}</div><p>${esc(t(tab === 'unread' ? 'nfNoUnread' : 'noNotifs'))}</p></div>`}</div>`;
      const row = box.querySelector('.nf-tabs'), wrap = row.parentNode;
      const fades = () => { wrap.classList.toggle('l', row.scrollLeft > 4); wrap.classList.toggle('r', row.scrollLeft + row.clientWidth < row.scrollWidth - 4); };
      row.scrollLeft = keepX;
      { const on = row.querySelector('.chip.on'); if (on) { const a = on.offsetLeft - row.offsetLeft, pad = 28;   // just enough to show the chosen tab whole, no jump otherwise
        if (a - pad < row.scrollLeft) row.scrollLeft = Math.max(0, a - pad); else if (a + on.offsetWidth + pad > row.scrollLeft + row.clientWidth) row.scrollLeft = a + on.offsetWidth + pad - row.clientWidth; } }
      fades(); row.addEventListener('scroll', fades, {passive: true});
      box.querySelectorAll('[data-nft]').forEach(b => b.onclick = () => { tab = b.dataset.nft; draw(); const l = s.q('.sh-b'); if (l) l.scrollTop = 0; });
      const all = box.querySelector('[data-nfall]'); if (all) all.onclick = () => notifs.filter(n => !n.read).forEach(n => DPStore.set('notifs', n.id, {read: true}));
      box.querySelectorAll('[data-nf]').forEach(b => b.onclick = () => {
        const n = notifs.find(x => x.id === b.dataset.nf); if (!n) return;
        if (!n.read) DPStore.set('notifs', n.id, {read: true});
        s.close();
        if (n.data && n.data.page) App.go(n.data.page, n.data.params || {});
      });
    }
    nfOpen = {close: s.close, draw};
    draw();
  }
  App.notifText = nfText;
  // notices about something now on the screen (a private talk being read) count as read
  App.readNotifs = pred => notifs.filter(n => !n.read && pred(n)).forEach(n => DPStore.set('notifs', n.id, {read: true}));

  const vcmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b || '0').split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  // ---------- version pop-up (management app shows what's new) ----------
  // the list of versions is a big file used only here and on the version page, so it is fetched when one of them
  // needs it instead of at every start (it is in the offline store, so this works without signal too)
  let clog = null;
  App.loadChangelog = () => clog || (clog = (window.CHANGELOG ? Promise.resolve() : DP.loadScript(DP.BASE + 'changelog.js')).then(() => { window.CHANGELOG = window.CHANGELOG || []; }));
  async function whatsNew() {
    const seen = DP.ls.get('dp.seenVersion.' + App.cfg.name);
    DP.ls.set('dp.seenVersion.' + App.cfg.name, window.APP_VERSION);
    if (!App.cfg.changelogPopup || !seen || seen === window.APP_VERSION) return;
    await App.loadChangelog();
    const news = (window.CHANGELOG || []).filter(c => vcmp(c.v, seen) > 0 || c.v === window.APP_VERSION).slice(0, 3);
    if (!news.length) return;
    sheet({title: t('whatsNew'), sub: 'v' + window.APP_VERSION + (curRel() ? ' · ' + curRel() : ''), body: App.changelogHtml(news), foot: `<button class="btn primary" data-x>${esc(t('ok'))}</button>`});
  }
  const curRel = () => { const c = (window.CHANGELOG || []).find(x => x.v === window.APP_VERSION); return c ? fmt.release(c) : ''; };
  App.releaseText = curRel;
  App.changelogHtml = list => '<div class="stack">' + list.map(c => `<div class="card flat"><div class="card-h"><h3>v${esc(c.v)}</h3><span class="muted">${esc(fmt.release(c))}</span></div><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">${(c.items[DP.lang] || c.items['zh-Hans'] || c.items.en || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('') + '</div>';

  // ---------- start-up ----------
  const root = document.getElementById('root');
  let started = false, loginUi = null, unsubs = [];
  function stopData() { unsubs.forEach(f => f()); unsubs = []; }
  // Phone numbers are kept in contacts/{id}, apart from users/ (see firestore.rules): Management and anyone with
  // the People permission read them all; someone with "Contact workers" reads only the workers of their own sites,
  // one by one. They are put back on App.users as .phone, so pages use them as before.
  let rawUsers = [], phones = {}, phoneAll = null, phoneOne = {};
  const mergePhones = () => { App.users = rawUsers.map(u => phones[u.id] ? {...u, phone: phones[u.id]} : u); };
  const phoneOff = () => { if (phoneAll) { phoneAll(); phoneAll = null; } Object.values(phoneOne).forEach(f => f()); phoneOne = {}; phones = {}; };
  const phoneChanged = () => { mergePhones(); dataSubs.forEach(f => { try { f(); } catch (e) { console.error(e); } }); };
  function watchPhones() {
    if (!App.user) return;
    const me = App.user, mine = me.sites || [];
    if (DP.isMgmt(me) || App.can('people')) {
      if (!phoneAll) { Object.values(phoneOne).forEach(f => f()); phoneOne = {}; phoneAll = DPStore.watch('contacts', l => { phones = {}; l.forEach(x => { if (x.phone) phones[x.id] = x.phone; }); phoneChanged(); }); }
      return;
    }
    if (phoneAll) { phoneAll(); phoneAll = null; phones = {}; }
    const may = App.can('contact') || (me.role === 'manager' && App.settings && App.settings.managersCanAddWorkers);
    const want = new Set(may ? rawUsers.filter(u => u.id !== me.uid && u.role === 'worker' && !u.deleted && (!mine.length || !(u.sites || []).length || u.sites.some(x => mine.includes(x)))).map(u => u.id) : []);
    for (const id of Object.keys(phoneOne)) if (!want.has(id)) { phoneOne[id](); delete phoneOne[id]; if (phones[id]) { delete phones[id]; phoneChanged(); } }
    for (const id of want) if (!phoneOne[id]) phoneOne[id] = DPStore.watchDoc('contacts', id, x => { const p = x && x.phone || ''; if ((phones[id] || '') === p) return; if (p) phones[id] = p; else delete phones[id]; phoneChanged(); });
  }
  App.phonesAgain = watchPhones;
  // 填雨量 photos and videos: the storage rules go by a mark on the sign-in that the server writes from the list (functions/rainclaims.js).
  // When the list and the mark differ (just switched on or off, or the mark is not there yet), ask the server, then take a fresh sign-in.
  let rainBusy = false, rainTried = '';
  async function rainMark() {
    if (DP.demo || rainBusy || !App.user || !App.feat || !DP.auth || !DP.auth.currentUser || navigator.onLine === false) return;
    const want = App.feat('rainLog') || App.feat('rainEdit'), soil = App.feat('soil') || App.feat('soilEdit'), key = (DP.auth.currentUser.uid || '') + want + soil;
    try {
      const r = await DP.auth.currentUser.getIdTokenResult();
      if (((r.claims.rain === true) === want && (r.claims.soil === true) === soil) || rainTried === key) return;
      rainBusy = true; rainTried = key;
      await DP.callFn('rainClaim', {});
      await DP.auth.currentUser.getIdToken(true);
    } catch (e) { console.warn('rainClaim', e && e.message); rainTried = ''; }
    finally { rainBusy = false; }
  }
  addEventListener('online', () => rainMark());
  function startData(done) {
    stopData();
    let need = 3; const ok = () => { if (--need === 0) done(); };
    let once = {};
    const first = k => { if (!once[k]) { once[k] = 1; ok(); } };
    const emit = () => { dataSubs.forEach(f => { try { f(); } catch (e) { console.error(e); } }); };
    App.emit = emit;
    unsubs.push(DPStore.watch('settings', l => {
      const s = l.find(x => x.id === 'app') || {};
      { const ym = l.find(x => x.id === 'yieldMonths'); App.yieldReady = !!ym && ym.v >= 2; App.seasonDaysReady = DP.demo || (!!ym && ym.v >= 3); }   // v 3: seasonDays kept too
      App.stockReady = !!l.find(x => x.id === 'stockBal' && x.v === 1);   // stock on hand per item is kept (functions/stock.js)   // tying and harvest per tree and month are kept (functions/yield.js)
      const namesBefore = JSON.stringify((App.settings || {}).names || {}), modeBefore = (App.settings || {}).stockMode;
      App.settings = {...L.DEFAULT_SETTINGS, ...s};
      App.types = L.mergeTypes(s.taskTypes || []);
      // company word changes (用语与翻译) and per-language names: draw the whole page again so menus and titles change too
      const wordsChanged = DP.setWords(s.words), namesChanged = namesBefore !== JSON.stringify(s.names || {});
      if (once.s && modeBefore !== App.settings.stockMode) setTimeout(() => App.rebuild(), 0);   // 仓库 ⇄ 用量记录: the menu name changes too
      else if (once.s && (wordsChanged || namesChanged)) setTimeout(render, 0);
      if (rawUsers.length) watchPhones();
      first('s'); emit();
    }));
    App.access = {};
    // the garden order from the account (dragged on the map page on any device), so every picker has it without opening the map
    unsubs.push(DPStore.watchDoc('prefs', App.user.uid, d => { if (d && App.keepSiteOrder(d.siteOrder)) dispatchEvent(new Event('dp-siteorder')); }, () => {}));
    unsubs.push(DPStore.watch('access', l => { const soilWas = App.feat('soil'); App.access = Object.fromEntries(l.map(x => [x.id, x])); emit(); dispatchEvent(new Event('dp-access')); rainMark();
      if (shell && App.feat('soil') !== soilWas) App.rebuild(); }, null, () => {}));
    unsubs.push(DPStore.watch('sites', l => {
      const had = (App.sites || []).length, seen = !!once.sites;
      App.sites = l.filter(x => !x.deleted).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.id.localeCompare(b.id)); first('sites'); emit();
      // the first sites just arrived (e.g. after the tree import): draw the open page again so its site picker shows
      if (seen && !had && App.sites.length && App.cur && App.cur.id !== 'import') setTimeout(render, 0);
    }));
    unsubs.push(DPStore.watch('blocks', l => { App.blocks = l.filter(x => !x.deleted); first('b'); emit(); }));
    if (DP.isManager(App.user)) { need++; unsubs.push(DPStore.watch('users', l => { rawUsers = l; mergePhones(); watchPhones(); first('u'); emit(); })); }
    else {   // workers see each other's names and photos on shared work (no phone numbers: those stay in contacts)
      App.users = [{id: App.user.uid, ...App.user}];
      unsubs.push(DPStore.watch('users', l => { rawUsers = l.filter(u => !u.deleted).map(u => ({id: u.id, name: u.name, photo: u.photo, role: u.role, active: u.active})); if (!rawUsers.some(u => u.id === App.user.uid)) rawUsers.push({id: App.user.uid, ...App.user}); App.users = rawUsers; emit(); }));
    }
    unsubs.push(() => { phoneOff(); rawUsers = []; });
    unsubs.push(DPStore.watch('stockItems', l => { App.stockItems = l.filter(x => !x.deleted).sort((a, b) => String(a.name).localeCompare(b.name)); emit(); }));
    unsubs.push(DPStore.watch('notifs', l => {
      notifs = l.sort((a, b) => (b.at || 0) - (a.at || 0));
      App.badge('bell', notifs.filter(n => !n.read).length);
      if (nfOpen) nfOpen.draw();
      (App.nfSubs || []).forEach(f => { try { f(); } catch (e) { console.error(e); } });
    }, {where: [['to', '==', App.user.uid]], order: ['at', 'desc'], limit: 40}));
    // private talks (Bryan 12-19): the list of my talks, kept live for the unread number on the message button
    App.dms = [];
    unsubs.push(DPStore.watch('dms', l => { App.dms = l; App.badge('msgs', App.dmUnread()); (App.dmSubs || []).forEach(f => { try { f(); } catch (e) { console.error(e); } }); }, {where: [['members', 'array-contains', App.user.uid]]}, () => {}));
  }
  function buildShell() {
    const nav = App.cfg.nav.map(n => ({...n, ...App.pages[n.id]})).filter(allowed).map(p => ({id: p.id, icon: p.icon, label: App.pageTitle(p), short: p.short ? t(p.short) : null, group: p.group ? t(p.group) : ''}));
    const dock0 = App.cfg.dockFor ? App.cfg.dockFor(App.user) : App.cfg.dock;
    const dock = [...new Set(dock0.map(id => id === 'more' || !App.pages[id] || allowed(App.pages[id]) ? id : 'more'))];   // e.g. no 地图 for this person
    App.cfg.dock = dock;
    shell = DPUI.shell(root, {sub: t(App.cfg.sub), nav: [...nav, {id: 'more', icon: 'grid', label: t('nav_more'), hideSide: true}],
      dock, fab: App.cfg.fab ? {...App.cfg.fab(App.user), label: t('add')} : null, langs: App.cfg.langs, user: App.user, alias: App.cfg.alias || {},
      onNav: id => { if (App.cur && App.cur.id === id && !Object.keys(App.cur.params || {}).length) { window.scrollTo({top: 0, behavior: 'smooth'}); return; } App.go(id); }, onMe: meMenu, onBell: bellMenu, onMsgs: () => App.go('msgs'), onRefresh: () => App.refreshAll(), onSync: () => App.syncSheet()});
    shell.updateBar(DP.sw.ready);
    if (sessionStorage.getItem('dp.refreshed')) { sessionStorage.removeItem('dp.refreshed'); setTimeout(() => toast(t('refreshedV', {v: window.APP_VERSION})), 700); }
    Object.entries(badges).forEach(([k, n]) => shell.badge(k, n));
    const sync = () => { shell.sync(DPStore.pending() + (DPPhotos.pending || 0)); App.drawSync(); };
    DPStore.onPending = sync; DPPhotos.onPending = sync;
    // a save that did not go through always says so (before, it only went to the console)
    // a task read without rows that had no summary of them yet: saved once by someone who may change it (store.js)
    const aggSaved = new Set();
    DPStore.onAggFix = l => {
      if (!(App.can('assign') || App.can('review'))) return;
      const items = l.filter(x => !aggSaved.has(x.tk.id)).map(x => { aggSaved.add(x.tk.id); return {id: x.tk.id, data: {agg: x.agg}}; });
      if (items.length) DPStore.setMany('tasks', items).catch(e => console.warn('agg save', e));
    };
    DPStore.onError = e => { const c = String((e && e.code) || (e && e.message) || '').split(':')[0].replace(/^firestore\//, '').slice(0, 30);
      toast(t(c === 'permission-denied' ? 'saveNoPerm' : 'saveFailed') + (c ? ' ' + t('errCode', {c}) : ''), true); };
    addEventListener('online', sync); addEventListener('offline', sync); sync();
    dispatchEvent(new Event('dp-shell'));   // the top bar is new: 「问我」 puts its button back (pages/ask.js)
  }
  // a new language redraws everything in place: same page, same tab (kept in the address) and the same place on the page.
  // Lists can arrive a moment later, so the place is set again a few times until the page is long enough (unless the person scrolls).
  App.rebuild = () => {
    const y = scrollY, h = location.hash; let kept = null; try { kept = keepFn && keepFn(); } catch (e) {} buildShell(); render(kept || true);
    if (!y) return;
    let moved = false; const stop = () => { moved = true; };
    addEventListener('touchstart', stop, {once: true, passive: true}); addEventListener('wheel', stop, {once: true, passive: true});
    const put = () => { if (!moved && location.hash === h && Math.abs(scrollY - y) > 2) scrollTo(0, y); };
    put(); requestAnimationFrame(put); [120, 350, 700, 1200].forEach(ms => setTimeout(put, ms));
  };
  // ---------- upload status: one line near the top of the home page, a sheet with the details ----------
  // what is waiting on this phone (changes + photos), whether it is uploading now, how far, and any problem
  App.syncState = () => {
    const ph = DPPhotos.status ? DPPhotos.status() : {pending: DPPhotos.pending || 0, total: 0, done: 0, busy: false, error: '', items: []};
    const writes = DPStore.pending(), n = writes + ph.pending, online = navigator.onLine;
    const state = !n ? (online ? 'done' : 'offnone') : !online ? 'offline' : ph.error && !ph.busy ? 'failed' : 'busy';
    const mine = DPStore.tracked ? Math.min(writes, DPStore.tracked()) : writes;
    return {n, writes, mine, ph, online, state};
  };
  App.syncLine = () => `<div class="syncline" data-syncline role="status" aria-live="polite"></div>`;
  App.drawSync = () => {
    const els = document.querySelectorAll('[data-syncline]'); if (!els.length) return;
    const s = App.syncState(), ph = s.ph, pct = ph.total ? Math.round(ph.done / ph.total * 100) : 0;
    const main = {done: t('syncNone'), offnone: t('syncNone'), offline: t('syncWaitNet', {n: s.n}), failed: t('syncFailed', {n: s.n}), busy: s.mine || ph.pending ? t('syncUploading', {n: s.mine + ph.pending}) : t('syncChecking')}[s.state];
    const sub = s.state === 'done' ? t('syncAllUp') : s.state === 'offnone' ? t('offline') : s.state === 'offline' ? t('syncSavedHere')
      : s.state === 'failed' ? t('syncWillRetry') : t('syncKeepOpen');
    const ic = {done: 'check', offnone: 'cloudOff', offline: 'cloudOff', failed: 'alert', busy: 'upload'}[s.state];
    const bar = ph.total && s.state !== 'done' ? `<div class="sl-bar"><i style="width:${Math.max(4, pct)}%"></i></div><small class="sl-n">${esc(t('syncPhotos', {d: ph.done, t: ph.total}))}</small>` : '';
    const html = `<button type="button" class="sl-in" data-syncopen><span class="sl-ic">${icon(ic)}</span><span class="sl-t"><b>${esc(main)}</b><small>${esc(sub)}</small>${bar}</span>${s.n ? icon('chevR') : ''}</button>`;
    els.forEach(el => { el.className = 'syncline ' + s.state; if (el.innerHTML !== html) el.innerHTML = html; el.onclick = e => { if (e.target.closest('[data-syncopen]')) App.syncSheet(); }; });
  };
  App.syncSheet = () => {
    const kinds = {reports: 'report', problems: 'report', tasks: 'task', trees: 'tree'};
    const s0 = App.syncState();
    const body = () => { const s = App.syncState();
      const rows = s.ph.items.map(x => `<div class="li"><span class="l-ic ${s.state === 'failed' ? 'red' : 'blue'}">${icon('camera')}</span><span class="l-main"><b>${esc(t('syncPhotoOf', {k: kinds[x.col] ? t(kinds[x.col]) : t('syncRecord')}))}</b><small>${esc(fmt.ago(x.at))}</small></span></div>`).join('');
      return `<div data-syncline class="syncline"></div>
        ${s.writes ? (s.mine ? `<div class="li"><span class="l-ic blue">${icon('file')}</span><span class="l-main"><b>${esc(t('syncWrites', {n: s.mine}))}</b><small>${esc(t('syncWritesSub'))}</small></span></div>` : `<div class="li"><span class="l-ic blue">${icon('refresh')}</span><span class="l-main"><b>${esc(t('syncChecking'))}</b><small>${esc(t('syncCheckingSub'))}</small></span></div>`) : ''}
        ${rows ? `<div class="list">${rows}</div>` : ''}
        ${s.ph.error && s.ph.pending ? `<p class="muted sm">${esc(t('syncLastErr', {e: s.ph.error}))}</p>` : ''}
        <p class="muted sm">${esc(t('syncHow'))}</p>`; };
    const sh = sheet({title: t('syncTitle'), body: body(), foot: `<button class="btn ghost" data-x>${esc(t('close'))}</button><button class="btn primary" data-retry ${s0.n ? '' : 'disabled'}>${icon('refresh')}${esc(t('syncRetry'))}</button>`});
    App.drawSync();
    const redraw = () => { if (!sh.el.isConnected) return; const b = sh.q('.sh-b'); if (b) { b.innerHTML = body(); App.drawSync(); } const r = sh.q('[data-retry]'); if (r) r.disabled = !App.syncState().n; };
    const tm = setInterval(redraw, 1500);
    sh.el.addEventListener('close', () => clearInterval(tm));
    sh.q('[data-retry]').onclick = async () => {
      if (!navigator.onLine) return toast(t('syncNoNet'), 'warn');
      if (DP.db) { try { await Promise.race([DP.db.disableNetwork().then(() => DP.db.enableNetwork()), wait(3000)]); } catch (e) {} }
      DPPhotos.upload && DPPhotos.upload(); toast(t('syncRetrying')); setTimeout(redraw, 600);
    };
  };
  setInterval(() => { if (document.querySelector('[data-syncline]')) App.drawSync(); }, 2000);


  // ---------- refresh: the header button, the "new version" bar and pulling the page down ----------
  // a new version: switch to it and reload. No new version: reload for the newest data, but never while something is saving
  // (then only the page is drawn again, and work waiting on this phone stays safe).
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let refreshing = false;
  const busyNow = () => !!(document.querySelector('dialog[open]') || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) || document.querySelector('.dash.editing'));
  const hardReload = () => { sessionStorage.setItem('dp.refreshed', '1'); location.reload(); };
  // The phone's own copy of the database can stop answering while the app keeps running (lists opened after that
  // never fill: the dashboard then showed its default layout and no 用量). Closing and opening the app fixed it, so the
  // app now does that by itself, at most once a minute and never while something is still waiting to upload.
  // What went wrong is sent to the server log (code and message only), so the real cause can be read later.
  let logged = 0, reopenAt = 0;
  const logErr = (what, e, extra) => {
    if (DP.demo || logged >= 5 || !App.user) return; logged++;
    DP.callFn('clientLog', {what, code: String((e && e.code) || ''), msg: String((e && e.message) || e || '').slice(0, 300), page: App.cur && App.cur.id || '', v: window.APP_VERSION, ua: navigator.userAgent.slice(0, 160), ...(extra || {})}).catch(() => {});
  };
  App.logErr = logErr;
  // Changes waiting to upload while the phone says it is online, and none has gone up for 45 seconds: the link to the
  // database is stuck (Bryan 12-16 19:56: 23 changes waited until he switched airplane mode on and off). The app then
  // closes and opens the link itself, like 「再试一次」, at most once a minute. Nothing waiting on the phone is dropped.
  let pendLast = 0, pendSince = 0, kickAt = 0;
  if (!DP.demo) setInterval(async () => {
    const n = DPStore.pending ? DPStore.pending() : 0, now = Date.now();
    if (!n || !navigator.onLine || !DP.db || document.visibilityState !== 'visible') { pendSince = 0; pendLast = n; return; }
    if (!pendSince || n < pendLast) pendSince = now;
    pendLast = n;
    if (now - pendSince < 45000 || now - kickAt < 60000) return;
    kickAt = now; pendSince = now;
    logErr('stuck', {code: 'stuck', message: 'writes waiting ' + n});
    try { await Promise.race([DP.db.disableNetwork().then(() => DP.db.enableNetwork()), wait(4000)]); } catch (e) {}
    DPPhotos.upload && DPPhotos.upload();
  }, 15000);
  // The link to the server can be dead while the phone still says it is online and nothing is waiting to upload
  // (Bryan 12-16: opening the app again showed 用量记录 and the work list empty until the app was closed and opened).
  // iOS freezes the app in the background and the open connection dies quietly; lists opened after that get no answer.
  // So the link is opened again each time the app comes back after 15 seconds or more away, and whenever a list has
  // had no first answer for 8 seconds (DPStore.onSlow). At most once in 20 seconds; nothing waiting on the phone is dropped.
  let linkAt = 0, awayAt = 0;
  const relink = async (why, c) => {
    if (DP.demo || !DP.db || !App.user || navigator.onLine === false || Date.now() - linkAt < 20000) return;
    linkAt = Date.now();
    if (why) logErr(why, {code: why, message: 'no first answer in 8s'}, {c: c || ''});
    try { await Promise.race([DP.db.disableNetwork().then(() => DP.db.enableNetwork()), wait(4000)]); } catch (e) {}
    DPPhotos.upload && DPPhotos.upload();
  };
  App.relink = relink;
  // this phone could not keep its own copy of the database (every opening then starts empty and waits for the server): reported once
  if (!DP.demo) setTimeout(() => { if (window.DP_NOCACHE) logErr('nocache', {code: window.DP_NOCACHE, message: 'on-phone copy not available'}); }, 12000);
  DPStore.onSlow = c => relink('slow', c);
  if (!DP.demo) document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { awayAt = Date.now(); return; }
    if (awayAt && Date.now() - awayAt >= 15000) relink();
    awayAt = 0;
  });
  // The phone's own copy of the database can also stop answering with no error at all (Bryan 12-16 20:38, after a voice
  // call in another app: lists went empty, one item kept "uploading", closing and opening the app fixed it). Every 20
  // seconds while the app is on screen, and each time it comes back, the app asks that copy for one small thing. No
  // answer within 8 seconds means it is stuck: the app opens itself again (like closing and opening it), unless a change
  // made in this run is still waiting or something is being typed; then it says so and waits for the person.
  let probing = false, hungShown = 0;
  const probe = async () => {
    if (DP.demo || probing || !DP.db || !App.user || document.visibilityState !== 'visible') return;
    probing = true;
    let answered = false;
    const ask = DP.db.collection('prefs').doc(App.user.uid).get({source: 'cache'}).then(() => {}, () => {}).then(() => { answered = true; });
    await Promise.race([ask, wait(8000)]);
    probing = false;
    if (answered || document.visibilityState !== 'visible') return;
    App.dbBroken = true;
    logErr('hung', {code: 'hung', message: 'local database did not answer in 8s'}, {writes: DPStore.tracked ? DPStore.tracked() : -1});
    const last = +sessionStorage.getItem('dp.dbReopen') || 0;
    const mine = DPStore.tracked ? DPStore.tracked() : 0;
    if (mine || (DPPhotos.pending || 0) || window.DP_BUSY || busyNow() || Date.now() - last < 60000) {
      if (Date.now() - hungShown > 60000) { hungShown = Date.now(); toast(t('dbReopenAsk'), 'warn'); }
      return;
    }
    sessionStorage.setItem('dp.dbReopen', String(Date.now())); toast(t('dbReconnect'), 'warn'); setTimeout(hardReload, 900);
  };
  if (!DP.demo) {
    setInterval(probe, 20000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(probe, 1500); });
  }
  // a read that failed with nobody waiting for it: logged; when it says the phone's database itself broke, the app reopens too
  window.addEventListener('unhandledrejection', ev => { const r = ev && ev.reason; if (!r || r.name !== 'FirebaseError') return;
    if (/indexeddb|terminated|internal assertion/i.test(String(r.message || ''))) DPStore.onWatchErr(r, 'read'); else logErr('read', r); });
  DPStore.onWatchErr = (e, c) => {
    const code = (e && e.code) || '';
    // a rule said no, or the database is still making a list a query needs (just after an update): opening again would not help
    if (!App.user || code === 'permission-denied' || code === 'unauthenticated' || code === 'failed-precondition') return;
    App.dbBroken = true;
    logErr('watch', e, {c});
    if (reopenAt) return; reopenAt = Date.now();
    setTimeout(() => {
      const last = +sessionStorage.getItem('dp.dbReopen') || 0;
      if (DPStore.pending() || (DPPhotos.pending || 0) || window.DP_BUSY || Date.now() - last < 60000) { reopenAt = 0; return toast(t('dbReopenAsk'), 'warn'); }
      sessionStorage.setItem('dp.dbReopen', String(Date.now())); toast(t('dbReconnect'), 'warn'); setTimeout(hardReload, 900);
    }, 700);
  };
  App.refreshAll = async () => {
    if (refreshing) return;
    if (window.DP_BUSY) return toast(t('refreshBusy'));
    refreshing = true; if (shell) shell.spinning(true); pull.spin(true);
    const sw = DP.sw;
    try {
      if (navigator.onLine && sw.reg) {
        sw.wanted = true;
        if (!sw.ready) await Promise.race([sw.reg.update().catch(() => {}), wait(6000)]);
        if (sw.ready) return hardReload();
        if (sw.reg.installing || sw.reg.waiting) {
          await Promise.race([new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r, {once: true})), wait(12000)]);
          return hardReload();
        }
      }
      // a copy that the normal update missed: the server's own version decides (updates itself in a moment)
      if (navigator.onLine && !DP.demo && (await sw.checkLive()) === 'new') { await wait(4500); return; }
      // no new version: stay on the page (no reload, so no blank screen), reconnect for the newest data and draw the page again
      const up = DPStore.pending() + (DPPhotos.pending || 0);
      if (!navigator.onLine || up) { await wait(400); render(); toast(!navigator.onLine ? t('refreshOffline') : t('refreshUploading', {n: up}), 'warn'); return; }
      if (App.dbBroken) return hardReload();
      const t0 = Date.now();
      if (DP.db) { try { await Promise.race([DP.db.disableNetwork().then(() => DP.db.enableNetwork()), wait(4000)]); } catch (e) {} }
      DPPhotos.upload && DPPhotos.upload();
      await wait(Math.max(0, 700 - (Date.now() - t0)));
      const y = scrollY; render(); if (y) requestAnimationFrame(() => scrollTo(0, 0));
      toast(t('refreshedV', {v: window.APP_VERSION}));
    } finally { sw.wanted = false; refreshing = false; if (shell) shell.spinning(false); pull.spin(false); }
  };
  DP.sw.onReady(() => { if (shell) shell.updateBar(true); });

  // pull down at the top of a page: only on the page itself, not on the map, a dialog, a scrolled list or while arranging the dashboard
  const pull = (() => {
    const el = document.createElement('div'); el.className = 'ptr'; el.innerHTML = `<span>${icon('refresh')}</span>`;
    let y0 = null, x0 = 0, on = false, d = 0, held = false;
    const MAX = 96, GO = 64;
    const scrolledUp = t => { for (let e = t; e && e !== document.body; e = e.parentElement) { if (e.scrollTop > 0 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) return true; } return false; };
    const blocked = t => !started || !shell || refreshing || window.DP_BUSY || document.querySelector('dialog[open]') || document.querySelector('.dash.editing') || document.body.classList.contains('wdragging')
      || !(t instanceof Element) || !t.closest('.main') || t.closest('.leaflet-container,textarea,[data-nopull],.content.full') || scrolledUp(t);
    const draw = () => { el.style.setProperty('--p', d.toFixed(1)); el.classList.toggle('go', d >= GO); };
    const hide = () => { on = false; d = 0; el.classList.remove('show', 'go'); el.style.removeProperty('--p'); };
    addEventListener('touchstart', e => { y0 = null; if (held || e.touches.length !== 1 || scrollY > 0 || (window.visualViewport && visualViewport.offsetTop > 3) || blocked(e.target)) return; y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; }, {passive: true});
    addEventListener('touchmove', e => {
      if (y0 == null) return;
      const p = e.touches[0], dy = p.clientY - y0, dx = p.clientX - x0;
      if (!on) {
        if (scrollY > 0 || dy < -6 || Math.abs(dx) > 12 && Math.abs(dx) > dy) { y0 = null; return; }
        if (dy < 10) return;
        on = true; if (!el.isConnected) document.body.appendChild(el); el.classList.add('show');
      }
      d = Math.min(MAX, Math.max(0, dy - 10) * 0.55); draw();
    }, {passive: true});
    const end = () => { if (y0 == null) return; y0 = null; if (!on) return; if (d >= GO) { held = true; d = GO; draw(); App.refreshAll(); } else hide(); };
    addEventListener('touchend', end, {passive: true}); addEventListener('touchcancel', () => { y0 = null; if (!held) hide(); }, {passive: true});
    return {spin(v) { if (v) { if (held) el.classList.add('spin'); } else { el.classList.remove('spin'); held = false; hide(); } }};
  })();

  DP.onLang(() => { if (started) App.rebuild(); else if (loginUi) loginUi.redraw(); });

  // the start screen's circle; if the start still waits after 15 seconds (a network that answers nothing), one line says so
  let bootTimer = 0;
  const bootSpin = () => {
    clearTimeout(bootTimer);
    root.innerHTML = '<div class="boot"><div class="bootin"><div class="spin"></div><p class="bootslow" hidden></p></div></div>';
    bootTimer = setTimeout(() => { const el = root.querySelector('.bootslow'); if (el) { el.textContent = t('bootSlow'); el.hidden = false; } }, 15000);
  };
  // start once the words are loaded and every page file has run
  const domReady = new Promise(r => document.readyState === 'loading' ? addEventListener('DOMContentLoaded', r) : r());
  Promise.all([DP.ready, domReady]).then(() => {
    bootSpin();
    DP.onUser(u => {
      const was = App.user && App.user.uid, before = App.user;
      App.user = u;
      if (!u) { started = false; shell = null; stopData(); endPage(); loginUi = DPUI.loginScreen(root, App.cfg.login()); DP.splashDone(); return; }
      if (loginUi) DP.loginLook(false);
      loginUi = null;
      if (App.cfg.allow && !App.cfg.allow(u)) {
        started = false; shell = null;
        root.innerHTML = `<div class="center"><div class="card" style="max-width:420px">${DPUI.empty('lock', t('wrongAppTitle'), t('wrongApp'), `<div class="row center"><a class="btn primary" href="../workers/">${esc(t('openWorkerApp'))}</a><button class="btn ghost" id="lo">${esc(t('logout'))}</button></div>`)}</div></div>`;
        $('#lo').onclick = () => DP.login.out(); DP.splashDone();
        return;
      }
      // what decides the lists, menus and pickers a person gets: when Super Admin changes it while the app is open
      // (or the phone first opens with an older copy of the profile), start again so it takes effect at once
      const setup = x => JSON.stringify([x.role || '', x.roleId || '', x.sites || [], x.permOver || {}, x.rolePerms || {}]);
      const again = started && was === u.uid && before && setup(before) !== setup(u);
      if (started && was === u.uid && !again) { // profile changed (name, photo) — keep page
        if (rawUsers.length) watchPhones();
        if (shell) { const me = $('[data-me]'); if (me) me.innerHTML = av(u) + `<span class="nm">${esc(DP.uname(u.name))}<small>${esc(L.roleLabel(u, App.settings))}</small></span>`; }
        return;
      }
      started = true;
      bootSpin();
      const go = async () => {
        if (DP.demo && window.DPDemo) await DPDemo.seedIfEmpty(u);
        startData(() => {
          buildShell(); render(); DP.splashDone(); App.vvFix && App.vvFix();
          // the counts on the menu (my work, work to check, open problems) follow the data on every page, not only on the
          // first page; started once the person's sites are known (stopped with the rest of the data at logout)
          if (App.cfg.name === 'workers' && App.badgeWatch) unsubs.push(...App.badgeWatch());
          if (again) return;
          whatsNew();
          DP.logLogin(u, App.cfg.name);
          App.cfg.onStart && App.cfg.onStart();
          window.DPPush && DPPush.init();
        });
      };
      go();
    });
  });
})();
