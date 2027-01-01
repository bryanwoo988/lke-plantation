// Doing a task (worker app): start / finish with GPS for block tasks, tree rows for tree tasks, photos, send for checking.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, toast, empty, sheet} = DPUI;
  const L = DPLogic;
  // the garden a worker says they are in now, per task of several gardens (first garden until they pick)
  const WSITE = {};
  const nowSite = tk => { const all = L.taskSites(tk); return all.includes(WSITE[tk.id]) ? WSITE[tk.id] : all[0] || tk.site; };

  App.page('work', {title: 'doTask', icon: 'tasks', nav: 'home', render(el, p) {
    let tk, tickT = null, busy = false, chatJump = !!p.chat;
    const chat = PC.chat(p.id, () => tk);   // talk under this task (opened from a message notice: the page goes to it)
    const keepForm = {};
    let keepMats = null;
    let rowFile = null, rowUrl = '';   // the photo taken for the tree being recorded (kept while the screen redraws)
    const dropRowFile = () => { if (rowUrl) try { URL.revokeObjectURL(rowUrl); } catch (e) {} rowFile = null; rowUrl = ''; };
    App.keep(dropRowFile);
    App.keep(() => clearInterval(tickT));
    App.keep(DPStore.watchDoc('tasks', p.id, d => { tk = d; if (!busy) draw(); TaskOps.checkAgg(d); }));
    PC.trees(App.site()); // warm the tree list for this garden

    let fillTree = () => {};   // puts a tree in the form as it is now (the page may have been drawn again while the camera was open)
    let showAll = false, showPlan = false;   // the newest 50 rows first (a phone redraws them after every tree)
    function draw() {
      clearInterval(tickT);
      if (tk === undefined) { el.innerHTML = '<div class="loading"><div class="spin"></div></div>'; return; }
      if (!tk) { el.innerHTML = `<div class="card">${empty('tasks', t('taskGone'))}</div>`; return; }
      L.taskSites(tk).forEach(x => PC.trees(x)); // warm the tree list of every garden of this work
      const ty = App.typeOf(tk.type), mineOpen = TaskOps.openSession(tk), entries = L.entryList(tk);
      // a worker who moved away from this task (Bryan 12-18) only looks at it now; their work goes on in the new one
      const me = App.user.uid, movedMe = !(tk.assignees || []).includes(me) && (tk.moves || []).some(m => m.by === me);
      const editable = ['todo', 'doing', 'returned'].includes(tk.status) && !movedMe;
      const canMove = editable && (tk.assignees || []).includes(me);
      const v = tk.values || {};
      const stockItem = App.stockItems.find(i => i.id === (tk.plan || {}).product);
      const showRecipe = stockItem && (App.isManager() || tk.showRecipe);
      saveForm();
      el.innerHTML = `<div class="workpage">
        <div class="pagehead"><button class="btn ghost sm" data-back>${icon('chevL')}${esc(t('back'))}</button><span class="grow"></span>${PC.timePill(tk, true)}${PC.statusPill(tk.status, true)}</div>
        <div class="hero-card big">
          <span class="h-ic">${icon(ty.icon || 'tasks')}</span>
          <div class="grow"><h2>${esc(L.typeName(ty))}</h2><p>${esc(App.taskSiteNames(tk))}${tk.block ? ' · ' + esc(App.blockName(tk.block)) : tk.kind === 'block' ? ' · ' + esc(t('wholeSite')) : ''} · ${esc(PC.daysText(tk))}</p></div>
        </div>
        ${tk.status === 'returned' && tk.review ? `<div class="note red">${icon('undo')}<span>${esc(t('returnedBecause', {who: DP.uname(tk.review.byName) || '', r: '\u0000'})).replace('\u0000', () => PC.trHtml('rv:' + tk.id + ':' + (tk.returnedCount || 0), tk.review.reason || '', PC.reasonTr(tk.review), {inline: true}))}</span></div>` : ''}
        ${movedMe ? (() => { const m = (tk.moves || []).filter(x => x.by === me).pop(); return `<div class="note info movenote">${icon('move')}<span>${esc(t('youMoved', {s: App.siteName(m.site)}))}</span><a class="btn sm primary" href="#/work?id=${esc(m.to)}">${esc(t('openMoved'))}</a></div>`; })() : PC.moveNotes(tk, App.can('assign') ? 'task' : 'work')}
        ${(() => { const r = (tk.reminds || []).filter(x => (x.to || []).includes(me)).pop(); return r && editable ? `<div class="note amber">${icon('bell')}<span>${esc(t('remindFrom', {who: DP.uname(r.name) || App.userName(r.by), t: fmt.dt(r.at), msg: '\u0000'})).replace('\u0000', () => PC.trHtml('rm:' + tk.id + ':' + r.at, r.text || '', PC.remindTr(r), {inline: true}))}</span></div>` : ''; })()}
        ${editable && ['superadmin', 'management', 'manager'].includes(App.user.role) && App.can('assign') && (tk.assignees || []).some(x => x !== me) ? `<button class="btn line block remindbtn" data-remind>${icon('bell')}${esc(t('remindBtn'))}</button>` : ''}
        ${tk.status === 'submitted' ? `<div class="note info">${icon('hourglass')}<span>${esc(t('hWaiting'))}</span></div>` : ''}
        ${tk.status === 'approved' ? `<div class="note green">${icon('check')}<span>${esc(t('approvedBy', {who: DP.uname((tk.review || {}).byName) || '', at: fmt.dt((tk.review || {}).at)}))}</span></div>` : ''}
        ${tk.note || (tk.plan || {}).amount ? `<div class="card instr"><div class="card-h"><h3>${icon('info')} ${esc(t('instructions'))}</h3></div>
          ${PC.noteHtml(tk, {cls: 'big-text'})}${(tk.plan || {}).amount ? `<p><b>${esc(t('planAmount'))}:</b> ${esc(tk.plan.amount)}</p>` : ''}</div>` : ''}
        ${showRecipe ? `<div class="card"><div class="card-h"><h3>${icon('box')} ${esc(stockItem.name)}</h3></div><p class="pre">${esc(stockItem.recipe || t('noRecipe'))}</p></div>` : ''}
        ${ty.kind === 'block' ? blockPart(tk, ty, mineOpen, editable) : treePart(tk, ty, entries, editable)}
        ${L.mode(ty, 'photo') !== 'off' && ty.kind !== 'tree' ? `<div class="card"><div class="card-h"><h3>${icon('camera')} ${esc(t('photos'))}${L.mode(ty, 'photo') === 'required' ? ' <em class="req">*</em>' : ''}</h3></div>${PC.photos(tk, {add: editable, del: editable, col: 'tasks', id: tk.id})}</div>` : ''}
        ${ty.kind === 'tree' && PC.photoList(tk).some(x => !x.entry) ? `<div class="card"><div class="card-h"><h3>${icon('camera')} ${esc(t('otherPhotos'))}</h3></div>${PC.photos(tk, {del: editable, col: 'tasks', id: tk.id, only: 'loose'})}</div>` : ''}
        ${chat.html()}
        ${canMove ? `<button class="btn lg block movebtn" data-move>${icon('move')}${esc(t('moveBtn'))}</button>` : ''}
        ${editable ? (canFinish(tk, ty) ? finishPart(tk, ty, v) : `<div class="note info">${icon(ty.kind === 'tree' ? 'tree' : 'play')}<span>${esc(t(ty.kind === 'tree' ? 'hMgrTree' : 'hMgrBlock'))}</span></div>`) : ''}</div>`;
      wire(ty, editable);
      restoreForm();
      chat.mount(el); if (chatJump) { chatJump = false; setTimeout(() => chat.focus(), 300); }
      if (mineOpen) { const tick = () => { const x = $('[data-elapsed]', el); if (x) x.textContent = dur(Date.now() - mineOpen.startAt); }; tick(); tickT = setInterval(tick, 1000); }
    }
    // hours:minutes:seconds, so the worker sees it running
    const dur = ms => { const x = Math.max(0, Math.floor(ms / 1000)), p = n => String(n).padStart(2, '0'); return `${Math.floor(x / 3600)}:${p(Math.floor(x / 60) % 60)}:${p(x % 60)}`; };

    function blockPart(tk, ty, open, editable) {
      const ss = L.sessionList(tk);
      // which day each start-and-finish was on: a day line above the first one of each day, whenever the work ran on
      // more than one day or on a day that is not today (Bryan 12-20: times alone did not say which day)
      const dayOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
      const showDays = ss.some(x => dayOf(x.startAt) !== DP.today());
      const dayHead = (l, i) => showDays && (i === 0 || dayOf(l[i - 1].startAt) !== dayOf(l[i].startAt)) ? `<div class="tl-day">${icon('cal')}${esc(PC.dayLabel(dayOf(l[i].startAt)))}</div>` : '';
      return `<div class="card">
        ${editable ? (open ? `<div class="bigact running"><div><small>${esc(t('workingSince', {t: fmt.time(open.startAt)}))}</small><b data-elapsed>0:00:00</b></div>
            ${L.mode(ty, 'percent') !== 'off' ? `<div class="field"><span>${esc(t('howMuchDone'))}</span><div class="seg full" data-pct2>${[25, 50, 75, 100].map(n => `<button type="button" data-v="${n}">${n}%</button>`).join('')}</div></div>` : ''}
            <button class="btn danger lg block" data-finish>${icon('flag')}${esc(t('finish'))}</button></div>`
          : `<button class="btn primary lg block bigbtn" data-start>${icon('play')}<span>${esc(t(ss.length ? 'startAgain' : 'start'))}<small>${icon('pin')}${esc(t('hGps'))}</small></span></button>`) : ''}
        ${ss.length ? `<div class="timeline" style="margin-top:14px">${ss.map((s, i) => `${dayHead(ss, i)}<div class="tl"><span class="tl-ic">${icon(s.endAt ? 'check' : 'clock')}</span><div class="tl-b"><b>${esc(fmt.time(s.startAt))} – ${s.endAt ? esc(dayOf(s.endAt) === dayOf(s.startAt) ? fmt.time(s.endAt) : fmt.dt(s.endAt)) : '…'}</b>
          ${PC.sessWho(s)}<small>${[s.percent != null ? s.percent + '%' : '', L.isOutside(tk, s.startBlock) ? esc(t('notInBlock')) : '', !s.startGps ? esc(t('noGps')) + (s.startGpsErr && s.startGpsErr !== 'nogps' ? ' (' + esc(t('gpsWhy_' + s.startGpsErr)) + ')' : '') : ''].filter(Boolean).join(' · ')}</small></div>${PC.sessPin(tk, s)}</div>`).join('')}</div>` : ''}
      </div>`;
    }
    // the trees the manager planned, as a checklist: done ones ticked, the next one marked; a tap puts its number in the form
    // (it does not save: the worker still checks and presses save, so a wrong tap makes no record — Bryan 12-19, way A)
    const PLAN_SHOW = 30;
    function planPart(tk, entries, editable) {
      const plan = tk.planTrees || []; if (!plan.length) return '';
      const done = new Set(entries.map(e => e.tree)), n = plan.filter(id => done.has(id)).length, next = editable && plan.find(id => !done.has(id));
      const list = showPlan || plan.length <= PLAN_SHOW + 6 ? plan : plan.slice(0, PLAN_SHOW);
      const Tag = editable ? 'button type="button"' : 'span', End = editable ? 'button' : 'span';
      return `<div class="card plan"><div class="card-h"><h3>${icon('tree')} ${esc(t('treesToDo'))}</h3><span class="pill ${n === plan.length ? 'green' : 'brand'}">${n}/${plan.length}</span></div>
        <div class="ptrees">${list.map(id => { const d = done.has(id), nx = id === next;
          return `<${Tag} class="ptree${d ? ' done' : ''}${nx ? ' next' : ''}"${editable ? ` data-ptree="${esc(id)}"` : ''}${d ? ` aria-label="${esc(L.treeCode(id) + ' · ' + t('done'))}"` : ''}>${d ? icon('check') : ''}<b>${esc(L.treeCode(id))}</b>${nx ? `<small>${esc(t('nextTree'))}</small>` : ''}</${End}>`; }).join('')}</div>
        ${list.length < plan.length ? `<button type="button" class="btn sm line" data-planall>${esc(t('showAll'))} (${plan.length})</button>` : ''}</div>`;
    }
    // the last trees this person wrote down in this work, newest first (to go back to one quickly)
    const recentTrees = entries => { const out = []; for (const e of entries.slice().reverse()) { if (e.by === App.user.uid && e.tree && !out.includes(e.tree)) out.push(e.tree); if (out.length >= 5) break; } return out; };
    function treePart(tk, ty, entries, editable) {
      const f = k => L.mode(ty, k);
      const canDel = App.can('assign') || App.can('review');   // Bryan: workers don't delete tree records, only managers (the database says the same)
      const mine = entries, myN = entries.filter(e => e.by === App.user.uid).length, others = entries.some(e => e.by !== App.user.uid);   // everyone on the task sees every tree row; only your own can be deleted
      const total = mine.reduce((a, e) => a + (Number(e.count) || 0), 0);
      return `${planPart(tk, entries, editable)}${editable ? `<form class="card stack entryform" novalidate>
          <div class="card-h"><h3>${icon('tree')} ${esc(t('addTreeRow'))}</h3></div>
          ${L.taskSites(tk).length > 1 ? `<div class="field"><span>${esc(t('workSiteNow'))}</span><div class="chips wrap" data-wsite>${App.orderSites(L.taskSites(tk)).map(x => `<button type="button" class="chip ${x === nowSite(tk) ? 'on' : ''}" data-ws="${esc(x)}">${esc(App.siteName(x))}</button>`).join('')}</div></div>` : ''}
          <label class="field"><span>${esc(t('treeNo'))}<em>*</em></span>${PC.treeInput('tree', nowSite(tk))}</label>
          ${(() => { const r = recentTrees(entries); return r.length ? `<div class="field recent"><span>${esc(t('recentTrees'))}</span><div class="tchips">${r.map(id => `<button type="button" class="tchip" data-rtree="${esc(id)}">${esc(L.treeCode(id))}</button>`).join('')}</div></div>` : ''; })()}
          ${f('count') !== 'off' ? `<label class="field"><span>${esc(t(tk.type === 'tie' ? 'f_countTie' : tk.type === 'harvest' ? 'f_countHarvest' : 'f_count'))}${f('count') === 'required' ? '<em>*</em>' : ''}</span><div class="stepper"><button type="button" data-st="-1">${icon('minus')}</button><input name="count" type="number" inputmode="numeric" min="0" step="1"><button type="button" data-st="1">${icon('plus')}</button></div></label>` : ''}
          ${f('girth') !== 'off' ? `<label class="field"><span>${esc(t('f_girth'))} (cm)${f('girth') === 'required' ? '<em>*</em>' : ''}</span><input name="girth" type="number" inputmode="decimal" step="0.1" min="0"></label>` : ''}
          ${f('variety') !== 'off' ? `<label class="field"><span>${esc(t('f_variety'))}${f('variety') === 'required' ? '<em>*</em>' : ''}</span><select name="variety"><option value=""></option>${App.settings.varieties.map(v => `<option value="${esc(v)}">${esc(L.varName(v))}</option>`).join('')}</select><small data-varnote></small></label>` : ''}
          ${f('gps') !== 'off' ? `<div class="field"><span>${esc(t('f_gps'))}${f('gps') === 'required' ? '<em>*</em>' : ''}</span><button type="button" class="btn line block" data-gps>${icon('crosshair')}${esc(t('recordTreeGps'))}</button><small data-gpsout></small></div>` : ''}
          ${f('eremark') !== 'off' ? `<label class="field"><span>${esc(t('f_eremark'))}${f('eremark') === 'required' ? '<em>*</em>' : ''}</span><input name="eremark"></label>` : ''}
          ${f('photo') !== 'off' ? `<div class="field" data-rphoto><span>${esc(t('treePhoto'))}${f('photo') === 'required' ? '<em>*</em>' : ''}</span>
            ${rowUrl ? `<div class="rphoto"><img src="${esc(rowUrl)}" alt=""><button type="button" class="btn line sm" data-rpx>${icon('x')}${esc(t('treePhotoAgain'))}</button></div>`
              : `<label class="btn line lg block rpbtn">${icon('camera')}<span>${esc(t('treePhotoTake'))}</span><input type="file" accept="image/*" capture="environment" hidden data-rpin></label>`}</div>` : ''}
          <button class="btn primary lg block" data-rowsave>${icon('send')}${esc(t('treeSubmit'))}</button>
          <p class="hint mid">${icon('tree')}<span>${esc(t('hTreeSave'))}</span></p>
        </form>` : ''}
        ${(() => { const fl = TaskOps.failedRows(tk.id); return fl.length ? `<div class="card"><div class="note red">${icon('cloudOff')}<span>${esc(t('hNotSent'))}</span></div>
          <div class="list">${fl.map(x => `<div class="li"><span class="l-ic red">${icon('tree')}</span><span class="l-main"><b>${esc(L.treeCode(x.row.tree))}</b><small>${esc(fmt.time(x.at))}${x.code ? ' · ' + esc(t('errCode', {c: x.code})) : ''}</small></span>
            <button class="btn sm primary" data-rretry="${esc(x.eid)}">${esc(t('sendAgain'))}</button><button class="btn ghost sm ico" data-rdrop="${esc(x.eid)}" aria-label="${esc(t('delete'))}">${icon('trash')}</button></div>`).join('')}</div></div>` : ''; })()}
        <div class="card pad0"><div class="card-h"><h3>${esc(t('rowsDone'))}</h3><span class="pill">${mine.length}</span>${others && myN ? `<span class="pill">${esc(t('myTreesN', {n: myN}))}</span>` : ''}${mine.some(e => e.date === DP.today()) ? `<span class="pill green">${esc(t('treesToday', {n: mine.filter(e => e.date === DP.today()).length}))}</span>` : ''}${f('count') !== 'off' ? `<span class="pill brand">${esc(t('totalFruits', {n: fmt.n(total)}))}</span>` : ''}</div>
          ${mine.length ? `<div class="list">${mine.slice().reverse().slice(0, showAll ? undefined : 50).map(e => `<div class="li"><span class="l-ic ${(e.checks || []).length ? 'amber' : 'green'}">${icon('tree')}</span><span class="l-main"><b>${esc(L.treeCode(e.tree))}${e.count != null ? ` · ${esc(t('nFruits', {n: e.count}))}` : ''}${e.girth != null ? ` · ${esc(String(e.girth))} cm` : ''}</b>${e._pend ? ` <span class="pill amber sm">${esc(t('rowWaiting'))}</span>` : ''}
            <small>${esc(fmt.dt(e.at))}${e.variety ? ' · ' + esc(L.varName(e.variety)) : ''}${e.gps ? ' · ' + esc(t('gpsSaved')) : ''}${(e.checks || []).length ? ' · ' + esc(t('sentForReview')) : ''}${e.by !== App.user.uid ? ' · ' + esc(App.userName(e.by)) : ''}</small></span>
            ${PC.rowPhoto(tk, e.id)}${editable && canDel ? `<button class="btn ghost sm ico" data-rm="${e.id}" aria-label="${esc(t('delete'))}">${icon('trash')}</button>` : ''}</div>`).join('')}</div>${!showAll && mine.length > 50 ? `<div class="row hist-more" style="padding:0 14px 12px"><span class="muted sm">${esc(t('histShown', {n: 50, m: fmt.n(mine.length)}))}</span><button class="btn sm line" data-showall>${esc(t('showAll'))}</button></div>` : ''}` : `<div class="empty sm"><p>${esc(t('noRowsYet'))}</p></div>`}
        </div>`;
    }
    // a per-tree task is finished by a manager (after looking at the trees and photos) unless the task lets the worker finish it
    function canFinish(tk, ty) { return L.workerCanFinish(tk, ty) || App.isManager(); }
    function finishPart(tk, ty, v) {
      const fs = (L.TASK_FIELDS[ty.kind] || []).filter(f => !['photo', 'percent'].includes(f) && L.mode(ty, f) !== 'off');
      const tree = ty.kind === 'tree' && !tk.movedFrom;
      return `<form class="card stack submitform" novalidate><div class="card-h"><h3>${icon(tree ? 'check' : 'send')} ${esc(t(tree ? 'allTreesDone' : 'sendForCheck'))}</h3></div>${tree ? `<p class="hint">${icon('flag')}<span>${esc(t('hAllDone'))}</span></p>` : ''}
        ${TaskInputs(ty, fs, L.customOf(ty).filter(c => c.mode !== 'off'), {...v, product: v.product ?? (tk.plan || {}).product ?? ''}, f => L.mode(ty, f) === 'required')}
        ${L.mode(ty, 'mats') !== 'off' ? '<div data-wmats></div>' : ''}
        <p class="hint">${icon('eye')}<span>${esc(t('hSubmit'))}</span></p>
        <button class="btn primary lg block" data-submit>${icon(tree ? 'check' : 'send')}${esc(t(tree ? 'finishTask' : 'submit'))}</button></form>`;
    }
    // keep what was typed when the screen redraws
    function saveForm() { $$('.submitform [name], .entryform [name]', el).forEach(x => { keepForm[x.name] = x.value; }); }
    function restoreForm() { $$('.submitform [name], .entryform [name]', el).forEach(x => { if (keepForm[x.name] != null && x.type !== 'hidden') x.value = keepForm[x.name]; }); }

    // "I was sent somewhere else": pick the site (block if wanted) and the work; GPS is read when pressing (Bryan 12-18)
    function moveSheet(tk) {
      const cur = nowSite(tk), types = App.types.filter(x => !x.hidden);
      const blocks = sid => `<option value="">${esc(t('wholeSite'))}</option>` + App.blocksOf(sid).map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
      const s = sheet({title: t('moveTitle'), body: `<div class="stack">
          <p class="muted">${esc(t('moveNote'))}</p>
          <div class="field"><span>${esc(t('moveSite'))}<em>*</em></span><div class="chips wrap" data-msite>${App.orderSites(App.sites.map(s => s.id)).map(id => App.sites.find(s => s.id === id)).map(x => `<button type="button" class="chip ${x.id === cur ? 'on' : ''}" data-s="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div></div>
          <label class="field"><span>${esc(t('moveBlock'))}</span><select name="mblock">${blocks(cur)}</select></label>
          <label class="field"><span>${esc(t('moveType'))}<em>*</em></span><select name="mtype">${types.map(x => `<option value="${esc(x.id)}" ${x.id === tk.type ? 'selected' : ''}>${esc(L.typeName(x))}</option>`).join('')}</select></label></div>`,
        foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-mgo>${icon('move')}${esc(t('moveGo'))}</button>`});
      let site = cur;
      s.q('[data-msite]').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; site = b.dataset.s;
        s.el.querySelectorAll('[data-msite] [data-s]').forEach(x => x.classList.toggle('on', x === b)); s.q('[name=mblock]').innerHTML = blocks(site); };
      s.q('[data-mgo]').onclick = async e => {
        const block = s.q('[name=mblock]').value || null, type = s.q('[name=mtype]').value, ty = App.typeOf(type);
        if (L.taskSites(tk).length === 1 && site === tk.site && block === (tk.block || null) && type === tk.type) return toast(t('moveSame'), true);
        const b = e.currentTarget; b.disabled = true; b.lastChild.textContent = t('readingGps');
        const {g, err} = await TaskOps.gpsTry();
        const where = g ? L.blockAt(g, App.blocksOf(site)) : null, endWhere = g ? L.blockAt(g, App.blocksOfTask(tk)) : null;
        try {
          const r = await DP.callFn('moveWork', {task: tk.id, site, block, type, kind: ty.kind === 'tree' ? 'tree' : 'block', gps: g, gpsErr: err || null, where, endWhere});
          s.close(); toast(t('moveDone', {s: App.siteName(site)})); App.go('work', {id: r.id});
        } catch (er) {
          b.disabled = false; b.lastChild.textContent = t('moveGo');
          toast(t(er && er.code === 'net' ? 'moveNet' : er && er.code === 'same-place' ? 'moveSame' : 'moveFail'), true);
        }
      };
    }

    function wire(ty, editable) {
      const on = (s, f) => { const b = $(s, el); if (b) b.onclick = f; };
      on('[data-showall]', () => { showAll = true; draw(); });
      on('[data-planall]', () => { showPlan = true; draw(); });
      on('[data-back]', () => App.back('home'));
      on('[data-remind]', () => PC.remindSheet(tk));   // a manager on the task too: remind the others from here
      on('[data-move]', () => moveSheet(tk));
      PC.wirePhotos(el, tk, {col: 'tasks', id: tk.id});
      PC.wireSessPins(el, tk);
      on('[data-start]', async e => {
        busy = true; e.currentTarget.disabled = true; e.currentTarget.querySelector('span').firstChild.textContent = t('readingGps');
        const r = await TaskOps.start(tk); busy = false; draw();
        if (!r.gps && r.err === 'denied') DPUI.ask(t('gpsDeniedHelp'), {ok: t('ok'), title: t('noGps')});
        else toast(!r.gps ? t('startedNoGps') : L.isOutside(tk, r.where) ? t('startedOutside') : t('started'), !r.gps || L.isOutside(tk, r.where));
      });
      let pct = null;
      $$('[data-pct2] [data-v]', el).forEach(b => b.onclick = () => { pct = b.dataset.v; $$('[data-pct2] button', el).forEach(x => x.classList.toggle('on', x === b)); });
      on('[data-finish]', async e => {
        const s = TaskOps.openSession(tk); if (!s) return;
        busy = true; e.currentTarget.disabled = true; e.currentTarget.lastChild.textContent = t('readingGps');
        const r = await TaskOps.finish(tk, s.id, {percent: pct}); busy = false; draw();
        if (!r.gps && r.err === 'denied') DPUI.ask(t('gpsDeniedHelp'), {ok: t('ok'), title: t('noGps')});
        else toast(!r.gps ? t('finishedNoGps') : t('finished'), !r.gps);
      });
      PC.wireRowPhotos(el, tk, {title: eid => { const e = L.entryList(tk).find(x => x.id === eid); return e ? L.treeCode(e.tree) : ''; }});
      const rpin = $('[data-rpin]', el);
      if (rpin) rpin.onchange = () => { const fl = rpin.files && rpin.files[0]; rpin.value = ''; if (!fl) return; dropRowFile(); rowFile = fl; try { rowUrl = URL.createObjectURL(fl); } catch (e) { rowUrl = ''; } saveForm(); draw(); };
      on('[data-rpx]', () => { dropRowFile(); saveForm(); draw(); const i = $('[data-rpin]', el); if (i) i.click(); });
      // a tree the database refused: send it again (same id, so its photo still belongs to it) or drop it
      $$('[data-rretry]', el).forEach(b => b.onclick = async () => {
        const x = TaskOps.failedRows(tk.id).find(r => r.eid === b.dataset.rretry); if (!x) return;
        b.disabled = true; const tr = await PC.findTree(x.row.tree, String(x.row.tree).split('-')[0]).catch(() => null);
        try { await TaskOps.addEntry(tk, x.row, tr, x.eid); toast(t('rowSaved', {id: L.treeCode(x.row.tree)})); } catch (er) { toast(t('saveFail'), true); }
        draw();
      });
      $$('[data-rdrop]', el).forEach(b => b.onclick = async () => { if (await DPUI.ask(t('deleteRowAsk'), {danger: true, ok: t('delete')})) { TaskOps.dropFailed(b.dataset.rdrop); draw(); } });
      $$('[data-rm]', el).forEach(b => b.onclick = async () => { if (await DPUI.ask(t('deleteRowAsk'), {danger: true, ok: t('delete')})) TaskOps.removeEntry(tk, b.dataset.rm); });
      const ef = $('.entryform', el);
      if (ef) {
        let tree = null, gps = null;
        // work in several gardens: the garden picked here turns a bare tree number into that garden's tree
        $$('[data-ws]', ef).forEach(b => b.onclick = () => { WSITE[tk.id] = b.dataset.ws; $$('[data-ws]', ef).forEach(x => x.classList.toggle('on', x === b));
          ti.site(); });
        const ti = PC.wireTreeInput(ef, 'tree', () => nowSite(tk), tr => {
          tree = tr;
          const vn = $('[data-varnote]', ef); if (vn) vn.textContent = tr && tr.variety ? t('profileVariety', {v: L.varName(tr.variety)}) : '';
          if (tr && ef.elements.variety && !ef.elements.variety.value && tr.variety) ef.elements.variety.value = App.settings.varieties.includes(tr.variety) ? tr.variety : '';
        }, {sites: () => L.taskSites(tk), onTag: id => fillTree(id)});
        const pickTree = id => {
          const s = L.siteOfTree(id);
          if (L.taskSites(tk).includes(s) && s !== nowSite(tk)) { WSITE[tk.id] = s; $$('[data-ws]', ef).forEach(x => x.classList.toggle('on', x.dataset.ws === s)); }
          ti.put(id); keepForm.tree = ef.elements.tree.value;
          ef.scrollIntoView({behavior: 'smooth', block: 'start'});
        };
        fillTree = pickTree;
        $$('[data-ptree]', el).forEach(b => b.onclick = () => pickTree(b.dataset.ptree));
        $$('[data-rtree]', ef).forEach(b => b.onclick = () => pickTree(b.dataset.rtree));
        $$('[data-st]', ef).forEach(b => b.onclick = () => { const i = ef.elements.count; i.value = Math.max(0, (Number(i.value) || 0) + Number(b.dataset.st)); });
        on('[data-gps]', async e => {
          const b = e.currentTarget, out = $('[data-gpsout]', ef); b.disabled = true; out.textContent = t('readingGps');
          try { gps = await DP.readGps(15000); out.innerHTML = `<span class="good">${icon('check')} ${esc(t('gpsGot', {m: Math.round(gps.acc)}))}</span>`; }
          catch (er) { gps = null; out.innerHTML = `<span class="bad">${esc(t('gpsFail'))}</span>`; }
          b.disabled = false;
        });
        ef.onsubmit = async e => {
          e.preventDefault();
          await ti.check(); tree = ti.get();
          if (!tree) return DPUI.miss(ef.elements.tree || $('[name=tree]', ef), t('treeFirst'));
          const f = k => L.mode(ty, k), row = {tree: tree.id};
          for (const k of ['count', 'girth', 'variety', 'eremark']) if (ef.elements[k]) row[k] = ef.elements[k].value;
          for (const k of ['count', 'girth', 'variety', 'eremark']) if (f(k) === 'required' && (row[k] == null || row[k] === '')) return DPUI.miss(ef.elements[k], t('needField', {f: t('f_' + k)}));
          if (f('gps') === 'required' && !gps) return toast(t('needField', {f: t('f_gps')}), true);
          if (f('photo') === 'required' && !rowFile) return DPUI.miss($('[data-rphoto]', ef), t('needTreePhoto'));
          if (gps) row.gps = gps;
          const dup = L.entryList(tk).find(x => x.tree === tree.id && x.date === DP.today() && x.by === App.user.uid);
          if (dup && !(await DPUI.ask(t('dupTreeAsk', {id: L.treeCode(tree.id)}), {ok: t('saveAnyway')}))) return;
          const btn = $('[data-rowsave]', ef); btn.disabled = true;
          busy = true;
          const checks = L.entryChecks(row.gps ? {...row, gps: TaskOps.slim(row.gps)} : row, tree, App.settings);
          let eid;
          try { eid = await TaskOps.addEntry(tk, row, tree); }
          catch (er) { busy = false; btn.disabled = false; return toast(t('saveFail'), true); }
          // this tree's photo goes with this tree's record (it uploads in the background, also offline)
          // (not waited for: the next tree can be filled in while the picture is made smaller and saved)
          if (rowFile) { const fl = rowFile; dropRowFile(); DPPhotos.add('tasks', tk.id, fl, {entry: eid, tree: tree.id}).catch(() => toast(t('photoFail'), true)); }
          busy = false;
          // empty the row form for the next tree (draw() keeps what is on screen, so clear the boxes first)
          for (const k of ['tree', 'count', 'girth', 'eremark', 'variety']) { delete keepForm[k]; if (ef.elements[k]) ef.elements[k].value = ''; }
          gps = null;
          toast(checks.length ? t('rowSavedReview') : t('rowSaved', {id: L.treeCode(tree.id)}), !!checks.length);
          draw(); const ni = $('.entryform [name=tree]', el); if (ni) ni.focus();
        };
      }
      const sf = $('.submitform', el);
      let med = null;
      if (sf) {
        wirePct(sf);
        // 用料: starts from what the task asked for; kept while the screen redraws
        const mb = $('[data-wmats]', sf), days = DPLogic.multiDay(tk) ? Math.round((Date.parse(TaskMats.endOf({...tk, doneDate: DP.today()}) + 'T12:00:00') - Date.parse(tk.date + 'T12:00:00')) / 864e5) + 1 : 1;
        if (mb) { med = TaskMats.editor(mb, keepMats || {type: tk.type, req: L.mode(ty, 'mats') === 'required', mats: tk.mats, each: tk.matsEach, rounds: tk.rounds, planned1: TaskMats.oneDay(tk)}, () => ({days, blocks: 1})); }
        const keepM = () => setTimeout(() => { if (med) keepMats = {type: tk.type, req: L.mode(ty, 'mats') === 'required', ...med.raw()}; }, 0);
        ['input', 'change', 'click'].forEach(ev => sf.addEventListener(ev, keepM));
        sf.onsubmit = async e => {
          e.preventDefault();
          const vals = {}; $$('[name]', sf).forEach(x => { vals[x.name] = x.type === 'number' && x.value !== '' ? Number(x.value) : x.value; });
          const pctLast = L.sessionList(tk).filter(s => s.percent != null).pop();
          if (pctLast) vals.percent = pctLast.percent;
          if (med && med.half()) return med.showHalf();
          const miss = TaskOps.missing(tk, vals, med ? med.get().mats : undefined);
          // also take the page to the first required field still empty, so nobody has to scroll up to find it
          if (miss.length) { const first = $$('.field', sf).find(x => x.querySelector('em') && [...x.querySelectorAll('input,select,textarea')].some(i => i.type !== 'checkbox' && !String(i.value).trim()));
            const lab = first && first.querySelector('span'), name = lab ? lab.textContent.replace('*', '').trim() : '';
            if (first) DPUI.miss(first, t('needField', {f: name}));
            else if (med && L.mode(ty, 'mats') === 'required' && !med.get().mats.length) DPUI.miss($('.matsbox', sf), t('needField', {f: t('f_mats')})); }
          if (miss.length) return sheet({title: t('notYet'), body: `<ul class="misslist">${miss.map(m => `<li>${icon('alert')}${esc(m)}</li>`).join('')}</ul>`, foot: `<button class="btn primary" data-x>${esc(t('ok'))}</button>`});
          if (!(await DPUI.ask(t('submitAsk'), {ok: t('submit')}))) return;
          busy = true; $('[data-submit]', sf).disabled = true;
          await TaskOps.submit(tk, vals, med ? med.get() : undefined); busy = false;
          toast(t('submitted')); App.go(App.cfg.home(App.user));
        };
      }
    }
  }});
})();
