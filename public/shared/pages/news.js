// Announcements (to everyone or some gardens; ready-made ones show in each reader's own language)
// and site photo posts from managers.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, empty, ask, av} = DPUI;
  const PRESETS = ['rainNoSpray', 'noWorkTomorrow', 'safetyGear', 'meetingTomorrow', 'harvestStart', 'heatRest'];
  const newsTitle = n => n.preset ? t('np_' + n.preset) : n.title || '';
  window.newsTitle = newsTitle;
  const mineNews = l => l.filter(n => !n.deleted && (!(n.sites || []).length || App.isMgmt() || (n.sites || []).some(s => App.mySites().includes(s)) || !(App.user.sites || []).length));
  window.mineNews = mineNews;
  PC.newsCard = n => `<div class="news ${n.pin ? 'pin' : ''}"><div class="n-ic">${icon(n.pin ? 'star' : 'megaphone')}</div><div class="grow"><b>${esc(newsTitle(n))}</b>${n.text ? `<p>${esc(n.text)}</p>` : ''}<small>${esc(DP.uname(n.byName) || App.userName(n.by))} · ${esc(fmt.ago(n.at))}${(n.sites || []).length ? ' · ' + esc(n.sites.map(App.siteName).join('、')) : ''}</small></div></div>`;

  App.page('news', {title: 'nav_news', icon: 'megaphone', render(el, p) {
    const canPost = App.isManager();
    const st = {tab: p.tab || 'news'};
    App.keepState(() => ({tab: st.tab}));
    let news = [], posts = [];
    el.innerHTML = DPUI.mtitle(t('nav_news')) + `<div class="pagehead"><p>${esc(t('newsLead'))}</p>${canPost ? `<div class="row"><button class="btn line" data-post>${icon('camera')}${esc(t('newPost'))}</button><button class="btn primary" data-new>${icon('megaphone')}${esc(t('newAnnouncement'))}</button></div>` : ''}</div>
      ${canPost ? `<div class="seg gapb" data-tabs><button data-t="news">${esc(t('announcements'))}</button><button data-t="posts">${esc(t('sitePhotos'))}</button></div>` : ''}<div data-body></div>`;
    const on = (q, f) => { const b = $(q, el); if (b) b.onclick = f; };
    on('[data-new]', () => newsSheet()); on('[data-post]', () => postSheet());
    on('[data-tabs]', e => { const b = e.target.closest('[data-t]'); if (b) { st.tab = b.dataset.t; draw(); } });
    App.watch('announcements', {order: ['at', 'desc'], limit: 60}, l => { news = mineNews(l).sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.at - a.at); draw(); });
    // the newest 60; just after an update the database may still be making the list it needs for that (a few minutes): then all, as before
    const gotPosts = l => { posts = l.filter(x => !x.deleted).sort((a, b) => b.at - a.at).slice(0, 60); draw(); };
    if (canPost) App.watch('posts', App.isMgmt() ? {order: ['at', 'desc'], limit: 60} : {where: [['site', 'in', App.siteIn()]], order: ['at', 'desc'], limit: 60}, gotPosts,
      e => { if (e && /failed-precondition/.test(e.code || '')) App.watch('posts', {where: [['site', 'in', App.siteIn()]]}, gotPosts); });
    function draw() {
      $$('[data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === st.tab));
      const body = $('[data-body]', el);
      if (st.tab === 'news') {
        body.innerHTML = news.length ? `<div class="stack">${news.map(n => `<div class="card news-c" data-n="${esc(n.id)}">${PC.newsCard(n)}${canPost && (App.isMgmt() || n.by === App.user.uid) ? `<div class="row end"><button class="btn sm ghost" data-pin="${esc(n.id)}">${icon('star')}${esc(n.pin ? t('unpin') : t('pin'))}</button><button class="btn sm ghost danger" data-deln="${esc(n.id)}">${icon('trash')}</button></div>` : ''}</div>`).join('')}</div>` : `<div class="card">${empty('megaphone', t('noNews'))}</div>`;
        $$('[data-pin]', body).forEach(b => b.onclick = () => { const n = news.find(x => x.id === b.dataset.pin); DPStore.set('announcements', n.id, {pin: !n.pin}); });
        $$('[data-deln]', body).forEach(b => b.onclick = async () => { if (await ask(t('deleteNewsAsk'), {danger: true, ok: t('delete')})) DPStore.set('announcements', b.dataset.deln, {deleted: true}); });
      } else {
        body.innerHTML = posts.length ? `<div class="feed">${posts.map(x => `<article class="card post"><div class="row">${av(App.userOf(x.by) || {name: x.byName || '?', id: x.by}, 'sm')}<div class="grow"><b>${esc(DP.uname(x.byName) || App.userName(x.by))}</b><small class="muted block">${esc(App.siteName(x.site))} · ${esc(fmt.ago(x.at))}</small></div>${App.isMgmt() || x.by === App.user.uid ? `<button class="iconbtn sm" data-delp="${esc(x.id)}">${icon('trash')}</button>` : ''}</div>${x.text ? `<p>${esc(x.text)}</p>` : ''}${PC.photos(x, {col: 'posts', id: x.id})}</article>`).join('')}</div>` : `<div class="card">${empty('image', t('noPosts'), t('noPostsHint'))}</div>`;
        posts.forEach(x => { const a = $(`[data-photos="posts|${x.id}"]`, body); if (a) PC.wirePhotos(a.closest('.post'), x, {col: 'posts', id: x.id}); });
        $$('[data-delp]', body).forEach(b => b.onclick = async () => { if (await ask(t('deletePostAsk'), {danger: true, ok: t('delete')})) DPStore.set('posts', b.dataset.delp, {deleted: true}); });
      }
    }
  }});
  function newsSheet() {
    let preset = '';
    const sel = new Set();
    const s = sheet({title: t('newAnnouncement'), wide: true, body: `
      <div class="field"><span>${esc(t('quickPick'))}</span><small>${esc(t('quickPickHint'))}</small><div class="chips wrap" data-pre>${PRESETS.map(k => `<button type="button" class="chip" data-k="${k}">${esc(t('np_' + k))}</button>`).join('')}</div></div>
      <label class="field"><span>${esc(t('title'))}</span><input name="title" maxlength="80"></label>
      <label class="field"><span>${esc(t('details'))}</span><textarea name="text" maxlength="600" placeholder="${esc(t('optional'))}"></textarea></label>
      <div class="field"><span>${esc(t('sendTo'))}</span><div class="chips wrap" data-sites><button type="button" class="chip on" data-s="">${esc(t('allSites'))}</button>${App.mySitesInOrder().map(id => `<button type="button" class="chip" data-s="${esc(id)}">${esc(App.siteName(id))}</button>`).join('')}</div></div>
      <label class="switch"><input type="checkbox" name="pin"><span></span>${esc(t('pinTop'))}</label>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${icon('send')}${esc(t('send'))}</button>`});
    const title = s.q('[name=title]');
    s.q('[data-pre]').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; preset = preset === b.dataset.k ? '' : b.dataset.k; $$('[data-k]', s.el).forEach(x => x.classList.toggle('on', x.dataset.k === preset)); title.value = preset ? t('np_' + preset) : ''; title.disabled = !!preset; };
    s.q('[data-sites]').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; if (!b.dataset.s) sel.clear(); else if (sel.has(b.dataset.s)) sel.delete(b.dataset.s); else sel.add(b.dataset.s); $$('[data-s]', s.el).forEach(x => x.classList.toggle('on', x.dataset.s ? sel.has(x.dataset.s) : !sel.size)); };
    s.q('[data-ok]').onclick = async () => {
      const tt = title.value.trim(); if (!preset && !tt) return DPUI.miss(title, t('enterTitle'));
      const sites = !sel.size && !App.isMgmt() ? App.mySites() : [...sel];
      const d = {title: preset ? '' : tt, preset: preset || null, text: s.q('[name=text]').value.trim(), sites, pin: s.q('[name=pin]').checked, by: App.user.uid, byName: App.user.name, at: Date.now()};
      const id = await DPStore.add('announcements', d);
      App.audit('announce', id, {name: d.title || d.preset}); s.close(); toast(t('sent'));
    };
  }
  function postSheet() {
    const pick = PC.photoPicker();
    const s = sheet({title: t('newPost'), body: `<label class="field"><span>${esc(t('site'))}</span>${App.siteSel(App.site())}</label>
      <div class="field"><span>${esc(t('photos'))}<em>*</em></span><div data-pickbox></div></div>
      <label class="field"><span>${esc(t('caption'))}</span><textarea name="text" placeholder="${esc(t('captionPh'))}"></textarea></label>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${icon('send')}${esc(t('post'))}</button>`});
    const box = s.q('[data-pickbox]'); const redraw = () => { box.innerHTML = pick.html(); pick.wire(box.firstElementChild, redraw); }; redraw();
    s.q('[data-ok]').onclick = async () => {
      if (!pick.files.length) return toast(t('addAPhoto'), true);
      const site = s.q('select[data-site]').value;
      const id = await DPStore.add('posts', {site, text: s.q('[name=text]').value.trim(), by: App.user.uid, byName: App.user.name, at: Date.now()});
      await pick.save('posts', id);
      s.close(); toast(t('posted'));
    };
  }
})();
