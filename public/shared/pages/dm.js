// Private talk between two people (Bryan 12-19): the list of my talks (msgs) and one talk (dm?id=<a>_<b>).
// Who may talk to whom (the same as firestore.rules → dmRoles): Super Admin with everyone; managers and management
// among themselves; managers with workers of any garden. Workers don't talk to workers or to management.
// Only the two people can read a talk; nobody else, Super Admin included.
(function () {
  const {$, $$, esc, t} = DP, {icon, fmt, av, empty, sheet} = DPUI, L = DPLogic, C = window.PC;
  const ROLES_OK = (a, b) => a === 'superadmin' || b === 'superadmin' ||
    (['manager', 'management'].includes(a) && ['manager', 'management'].includes(b)) ||
    (a === 'manager' && b === 'worker') || (a === 'worker' && b === 'manager');
  const me = () => App.user && App.user.uid;
  C.dmPair = (a, b) => [a, b].sort().join('_');
  C.canDm = u => !!(u && App.user && u.id !== me() && !u.deleted && u.active !== false && ROLES_OK(App.user.role, u.role));
  // the "message" button next to WhatsApp / call (a link, so it works inside rows that stop other taps)
  C.dmBtn = (u, {label = false} = {}) => C.canDm(u) ? `<a class="cb dm" href="#/dm?id=${esc(C.dmPair(me(), u.id))}" title="${esc(t('dmBtn'))}" aria-label="${esc(t('dmBtn'))} ${esc(DP.uname(u.name))}">${icon('chat')}${label ? `<span>${esc(t('dmBtn'))}</span>` : ''}</a>` : '';
  // the button inside a person's sheet: the sheet closes as the talk opens
  addEventListener('click', e => { const a = e.target.closest && e.target.closest('a.cb.dm'); const d = a && a.closest('dialog[open]'); if (d) setTimeout(() => { if (d.open) d.close(); }, 0); }, true);
  const otherOf = pair => String(pair || '').split('_').find(x => x !== me()) || '';
  const userOf = id => App.userOf(id) || {id, name: '', role: ''};
  const roleOf = u => u && u.role ? L.roleLabel(u, App.settings) : '';
  const when = at => { if (!at) return ''; return DP.today() === new Date(at - new Date(at).getTimezoneOffset() * 60e3).toISOString().slice(0, 10) ? fmt.time(at) : fmt.dt(at); };
  const lastText = d => {
    const l = d.last || {}; if (!l.by) return '';
    const txt = l.gone ? t('chatGone') : (l.by !== me() && l.tr && l.tr[DP.lang]) || l.text || (l.vc ? t('chatVoiceMsg') : l.vd ? t('chatVideoMsg') : l.ph ? t('chatPhotoMsg') : '');
    return (l.by === me() ? t('dmYou') + ': ' : '') + txt;
  };
  const unread = d => { const l = d.last || {}; return l.by && l.by !== me() && (l.at || 0) > (((d.seen || {})[me()] || {}).at || 0); };
  // ---------- choose someone to talk to ----------
  const ORDER = ['superadmin', 'management', 'manager', 'worker'];
  function pickSheet() {
    let q = '';
    const s = sheet({title: t('dmNew'), body: `<div class="stack"><div class="inwrap">${icon('search')}<input type="search" data-dq placeholder="${esc(t('searchPerson'))}"></div><div data-dl></div></div>`});
    const draw = () => {
      const all = App.users.filter(C.canDm).filter(u => !q || (u.name || '').toLowerCase().includes(q));
      const groups = ORDER.map(r => [r, all.filter(u => u.role === r).sort((a, b) => (a.name || '').localeCompare(b.name || ''))]).filter(([, l]) => l.length);
      s.q('[data-dl]').innerHTML = groups.length ? groups.map(([r, l]) => `<div class="field"><span>${esc(t('role_' + r))} (${l.length})</span><div class="list">${l.map(u =>
        `<button type="button" class="li tap" data-du="${esc(u.id)}"><span class="l-ic">${av(u)}</span><span class="l-main"><b>${esc(DP.uname(u.name))}</b><small>${esc(roleOf(u))}${(u.sites || []).length ? ' · ' + esc(u.sites.map(App.siteName).join(', ')) : ''}</small></span>${icon('chevR')}</button>`).join('')}</div></div>`).join('')
        : `<p class="muted">${esc(t(q ? 'nobodyHere' : 'dmNobody'))}</p>`;
    };
    draw();
    s.q('[data-dq]').oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
    s.q('[data-dl]').onclick = e => { const b = e.target.closest('[data-du]'); if (!b) return; s.close(); App.go('dm', {id: C.dmPair(me(), b.dataset.du)}); };
  }
  C.dmPick = pickSheet;
  // ---------- my talks ----------
  App.page('msgs', {title: 'nav_msgs', icon: 'chat', render(el) {
    el.innerHTML = DPUI.mtitle(t('nav_msgs')) + `<div class="pagehead"><p>${esc(t('dmLead'))}</p><button class="btn primary" data-new>${icon('plus')}${esc(t('dmNew'))}</button></div>
      <div class="toolbar">${C.searchBox(t('searchPerson'))}</div><div data-list></div>`;
    let q = '';
    $$('[data-new]', el).forEach(b => b.onclick = pickSheet);
    $('[data-q]', el).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
    const sub = () => draw();
    (App.dmSubs = App.dmSubs || []).push(sub);
    App.keep(() => { App.dmSubs = App.dmSubs.filter(f => f !== sub); });
    App.onData(draw);
    function draw() {
      const box = $('[data-list]', el); if (!box) return;
      const list = (App.dms || []).filter(d => d.last && d.last.by).map(d => ({d, u: userOf(otherOf(d.id))}))
        .filter(x => !q || (x.u.name || '').toLowerCase().includes(q)).sort((a, b) => (b.d.last.at || 0) - (a.d.last.at || 0));
      box.innerHTML = list.length ? `<div class="card pad0"><div class="list dml">${list.map(({d, u}) => `<a class="li tap${unread(d) ? ' unread' : ''}" href="#/dm?id=${esc(d.id)}"><span class="l-ic">${av(u)}</span>
          <span class="l-main"><span class="dml-t"><b>${esc(DP.uname(u.name) || App.userName(u.id))}</b><small>${esc(when(d.last.at))}</small></span><small class="dml-m">${esc(lastText(d))}</small></span>${unread(d) ? '<i class="dml-dot"></i>' : ''}</a>`).join('')}</div></div>`
        : `<div class="card">${empty('chat', t(q ? 'nobodyHere' : 'dmEmpty'), q ? '' : t('dmEmptySub'), q ? '' : `<button class="btn primary" data-new2>${icon('plus')}${esc(t('dmNew'))}</button>`)}</div>`;
      const n2 = $('[data-new2]', box); if (n2) n2.onclick = pickSheet;
    }
  }});
  // ---------- one talk ----------
  App.page('dm', {title: params => App.userName(otherOf(params.id)), nav: 'msgs', render(el, p) {
    const pair = String(p.id || ''), parts = pair.split('_');
    if (parts.length !== 2 || !parts.includes(me()) || C.dmPair(parts[0], parts[1]) !== pair) { App.go('msgs', {}, true); return; }
    const oid = otherOf(pair);
    const may = () => C.canDm(App.userOf(oid));
    // the talk's record, made by whoever opens it first (it says who the two are; the server keeps the newest line)
    if (may() && !(App.dms || []).some(d => d.id === pair)) DPStore.set('dms', pair, {members: [...parts]}).catch(() => {});
    const chat = C.chat(pair, null, {col: 'dmMsgs', seenCol: 'dms', key: 'dm', extra: {members: [...parts]}, where: [['members', 'array-contains', me()]],
      need: m => m.by === oid ? [] : [oid], title: '', cls: 'dmchat'});
    App.onData(draw);
    // new data (the talk list changes with every message): only the top line is drawn again, the talk stays as it is
    let wasOk = null;
    function draw() {
      const u = userOf(oid), ok = may();
      const top = `<div class="dmh"><button class="iconbtn sm" data-back aria-label="${esc(t('back'))}">${icon('chevL')}</button><span class="l-ic">${av(u)}</span>
          <span class="dmh-n"><b>${esc(DP.uname(u.name) || App.userName(oid))}</b><small>${esc(roleOf(u))}</small></span>${C.contact(App.userOf(oid), {noDm: true})}</div>`;
      const cur = $('.dmh', el);
      if (cur && ok === wasOk && el.querySelector('[data-chat]')) {
        const tp = document.createElement('template'); tp.innerHTML = top; const nh = tp.content.firstElementChild;
        if (nh.outerHTML !== cur.outerHTML) { cur.replaceWith(nh); $('[data-back]', el).onclick = () => App.back('msgs'); }
        return;
      }
      wasOk = ok;
      el.innerHTML = `${top}
        ${ok ? '' : `<p class="muted sm dm-ro">${icon('lock')} ${esc(t('dmReadOnly'))}</p>`}${chat.html()}`;
      el.classList.toggle('dm-noform', !ok);
      $('[data-back]', el).onclick = () => App.back('msgs');
      chat.mount(el);
    }
    App.keep(() => el.classList.remove('dm-noform'));
    // its notices in the bell count as read while the talk is open
    const readN = () => { if (document.visibilityState === 'visible') App.readNotifs(n => ['dm', 'chatReact'].includes(n.kind) && n.data && n.data.page === 'dm' && n.data.params && n.data.params.id === pair); };
    (App.nfSubs = App.nfSubs || []).push(readN); document.addEventListener('visibilitychange', readN);
    App.keep(() => { App.nfSubs = App.nfSubs.filter(f => f !== readN); document.removeEventListener('visibilitychange', readN); });
    setTimeout(readN, 300);
  }});
})();
