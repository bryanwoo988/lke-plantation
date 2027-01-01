// Store (fertiliser, sprays and other stock per garden) and field measurements (soil pH, EC… per block).
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, pill, empty, ask} = DPUI;
  const L = DPLogic;
  const unitName = u => ['bag', 'kg', 'L', 'bottle', 'pack', 'g', 'ml'].includes(u) ? t('u_' + u) : u ? DPLogic.nameIn('unit', u, u) : u;
  window.unitName = unitName;
  const STOCK_BUILTIN = ['fertilizer', 'pesticide', 'other'];
  const stockKindName = k => !k ? t('k_other') : STOCK_BUILTIN.includes(k) ? t('k_' + k) : DPLogic.nameIn('sk', k, k);
  window.stockKindName = stockKindName;
  // store form: which optional fields show (off / optional / required), set in Settings > Store
  const SF = ['supplier', 'site', 'block', 'person', 'note'];
  const sfMode = f => ({...DPLogic.DEFAULT_SETTINGS.stockFields, ...(App.settings.stockFields || {})})[f] || 'off';
  window.stockFieldMode = sfMode;

  // ---------- store ----------
  let allMoves = [];
  // history reaches back to the oldest record, so backfilled past entries can be found
  const monthsBack = () => { const ds = allMoves.map(m => m.date).filter(Boolean).sort(); if (!ds.length) return 18; const [y, m] = ds[0].split('-').map(Number), n = new Date(); return Math.max(18, (n.getFullYear() - y) * 12 + n.getMonth() + 1 - m + 1); };
  App.page('stock', {title: () => t(App.usageMode() ? 'nav_usage' : 'nav_stock'), icon: 'box', perm: 'stock', render(el, p) {
    if (App.usageMode()) return usagePage(el, p);
    const st = {tab: p.tab || 'bal', month: PC.monthOf(), site: ''};
    App.keepState(() => ({tab: st.tab}));
    let moves = [];
    el.innerHTML = DPUI.mtitle(t('nav_stock')) + `<div class="pagehead"><p>${esc(t('stockLead'))}</p><div class="row">${App.isMgmt() ? `<button class="btn line" data-simp>${icon('upload')}${esc(t('importExcel'))}</button>` : ''}${PC.xbtn()}<button class="btn line" data-items>${icon('settings')}${esc(t('stockItems'))}</button><button class="btn soft" data-out>${icon('minus')}${esc(t('stockOut'))}</button><button class="btn primary" data-in>${icon('plus')}${esc(t('stockIn'))}</button></div></div>
      <div class="toolbar"><div class="seg" data-tabs><button data-t="bal">${esc(t('balance'))}</button><button data-t="moves">${esc(t('movements'))}</button></div><span data-mo></span>${App.siteSel('', {all: true})}</div><div data-body></div>`;
    $('[data-tabs]', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { st.tab = b.dataset.t; draw(); } };
    $('select[data-site]', el).onchange = e => { st.site = e.target.value; draw(); };
    $('[data-in]', el).onclick = () => moveSheet('in', st.site); $('[data-out]', el).onclick = () => moveSheet('out', st.site);
    $('[data-items]', el).onclick = () => itemsSheet();
    PC.wireX(el, () => PX.stock()); const si = $('[data-simp]', el); if (si) si.onclick = () => PX.stockImport();
    // stock on hand from the balances the server keeps, and only the month of records shown (they pile up over the years).
    // Until the server has worked the balances out once (it is asked here by management), every record, as before.
    let bals = null, unM = null, wMonth = '';
    const ready = App.stockReady;
    if (ready) {
      App.watch('stockBal', {}, l => { bals = l; draw(); });
      DPStore.list('stockMoves', {order: ['date', 'asc'], limit: 1}).then(l => { allMoves = l; draw(); }).catch(() => {});
    } else {
      App.watch('stockMoves', {}, l => { moves = allMoves = l.filter(x => !x.deleted); draw(); });
      if (App.isMgmt() && !PC._stockAsked) { PC._stockAsked = true; DP.callFn('rebuildStock', {}).catch(e => console.warn('rebuildStock', e)); }
    }
    const watchMonth = () => { if (!ready || wMonth === st.month) return; wMonth = st.month; if (unM) unM(); moves = []; const [a, b] = PC.monthRange(st.month);
      unM = App.watch('stockMoves', {where: [['date', '>=', a], ['date', '<=', b]]}, l => { moves = l.filter(x => !x.deleted); draw(); }); };
    App.onData(draw);
    function draw() {
      $$('[data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === st.tab));
      $('[data-mo]', el).innerHTML = st.tab === 'moves' ? PC.monthSel(st.month, monthsBack()) : '';
      const mo = $('[data-month]', el); if (mo) mo.onchange = e => { st.month = e.target.value; draw(); };
      // a narrow phone: "Dec 2026" instead of "December 2026", so the year is not cut off
      if (mo && innerWidth < 600) { const sh = DP.intl('DateTimeFormat', {month: 'short', year: 'numeric'}); [...mo.options].forEach(o => { if (/^\d{4}-\d{2}$/.test(o.value)) o.textContent = sh.format(new Date(o.value + '-15T12:00:00')); }); }
      const items = App.stockItems;
      if (!items.length) { $('[data-body]', el).innerHTML = `<div class="card">${empty('box', t('noStockItems'), t('noStockItemsHint'), `<button class="btn primary" data-additem>${icon('plus')}${esc(t('addItem'))}</button>`)}</div>`; $('[data-additem]', el).onclick = () => itemSheet(null); return; }
      if (st.tab === 'bal') {
        const sites = st.site ? [st.site] : App.mySites();
        if (ready && !bals) { $('[data-body]', el).innerHTML = '<div class="loading"><div class="spin"></div></div>'; return; }
        const bal = Object.fromEntries(sites.map(s => [s, ready ? L.stockBalFrom(bals, items, s) : L.stockBalance(moves, items, s)]));
        const total = ready ? (st.site ? bal[st.site] : L.stockBalFrom(bals, items, '', sites)) : L.stockBalance(moves.filter(m => sites.includes(m.site) || (!st.site && !m.site)), items);
        $('[data-body]', el).innerHTML = `<div class="card pad0"><div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('item'))}</th>${sites.length > 1 ? sites.map(s => `<th class="r">${esc(App.siteName(s))}</th>`).join('') : ''}<th class="r">${esc(sites.length > 1 ? t('total') : t('balance'))}</th></tr></thead>
          <tbody>${items.map(i => { const low = i.low != null && i.low !== '' && total[i.id] <= +i.low; return `<tr class="tap" data-item="${esc(i.id)}"><td><b>${esc(i.name)}</b><small class="muted block">${esc(stockKindName(i.kind))} · ${esc(unitName(i.unit || ''))}${i.low ? ' · ' + esc(t('lowAt', {n: i.low, u: unitName(i.unit || '')})) : ''}</small></td>${sites.length > 1 ? sites.map(s => `<td class="r num ${bal[s][i.id] < 0 ? 'bad' : ''}">${fmt.n(bal[s][i.id] || 0, 3)}</td>`).join('') : ''}<td class="r num"><b class="${low ? 'bad' : ''}">${fmt.n(total[i.id] || 0, 3)}</b>${low ? ` ${pill(t('lowStock'), 'red')}` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>
          <p class="muted sm">${esc(App.settings.autoDeduct ? t('autoDeductOn') : t('autoDeductOff'))}</p>`;
        $$('[data-item]', el).forEach(r => r.onclick = () => itemSheet(items.find(x => x.id === r.dataset.item)));
      } else {
        watchMonth();
        const [a, b] = PC.monthRange(st.month);
        const l = moves.filter(m => m.date >= a && m.date <= b && (!st.site || m.site === st.site)).sort((x, y) => (y.date || '').localeCompare(x.date || '') || y.at - x.at);
        $('[data-body]', el).innerHTML = l.length ? `<div class="card pad0"><div class="list">${l.map(m => { const i = items.find(x => x.id === m.item) || {name: '?'}; return `<div class="li tap" data-mv="${esc(m.id)}"><span class="l-ic ${m.dir === 'in' ? 'green' : 'amber'}">${icon(m.dir === 'in' ? 'download' : 'upload')}</span>
          <span class="l-main"><b>${esc(i.name)} · ${m.dir === 'in' ? '+' : '−'}${fmt.n(m.qty, 3)} ${esc(unitName(i.unit || ''))}</b><small>${esc(moveLine(m))}</small></span>
          <span class="l-end">${m.task ? `<a class="btn sm ghost ico" href="#/task?id=${esc(m.task)}">${icon('tasks')}</a>` : ''}<button class="btn sm ghost ico" data-delm="${esc(m.id)}">${icon('trash')}</button></span></div>`; }).join('')}</div></div>` : `<div class="card">${empty('box', t('noMoves'))}</div>`;
        $$('[data-mv]', el).forEach(r => r.onclick = e => { if (e.target.closest('a,button')) return; const m = moves.find(x => x.id === r.dataset.mv); if (m) moveSheet(m.dir, m.site, m); });
        $$('[data-delm]', el).forEach(b => b.onclick = async () => { if (await ask(t('deleteMoveAsk'), {danger: true, ok: t('delete')})) { await DPStore.set('stockMoves', b.dataset.delm, {deleted: true}); App.audit('stockMoveDelete', b.dataset.delm); } });
      }
    }
  }});
  // ---------- 用量记录: what was used each day, how much, in which garden (Settings > Store > mode) ----------
  const kindsList = () => App.settings.stockKinds || STOCK_BUILTIN;
  const itemOf = id => App.stockItems.find(x => x.id === id);
  const kindIcon = k => k === 'pesticide' ? 'spray' : k === 'fertilizer' ? 'leaf' : 'box';
  // usage entries = stock-out records (records made in the stock-in/out mode count too; stock-in records are left out)
  const usesOf = moves => moves.filter(m => !m.deleted && m.dir === 'out');
  window.usageOf = usesOf;
  function usagePage(el, p) {
    const st = {tab: p.tab === 'sum' ? 'sum' : 'list', month: p.month || PC.monthOf(), site: p.site || '', kind: p.kind || '', item: p.item || ''};
    App.keepState(() => ({tab: st.tab, month: st.month, site: st.site, kind: st.kind, item: st.item}));
    let uses = [];
    // phone (like the tasks page): title, export, items and 新增用量 on one line; list / totals as icons, the month and one 筛选 button
    // on the next; garden and kind sit behind 筛选 and show as chips with ×. The computer keeps the full bar.
    const ico = (attr, ic, label) => `<button class="btn line sm ico tp-x" ${attr} title="${esc(label)}" aria-label="${esc(label)}">${icon(ic)}${esc(label)}</button>`;
    el.innerHTML = `<div class="tp-top">${DPUI.mtitle(t('nav_usage'))}<div class="row tp-acts">${App.isMgmt() ? ico('data-xp', 'download', t('x_export')) : ''}${ico('data-items', 'settings', t('stockItems'))}<button class="btn primary sm tp-new" data-add aria-label="${esc(t('usageAdd'))}">${icon('plus')}${esc(t('add'))}</button></div></div>
      <div class="pagehead tp-head"><p>${esc(t('usageLead'))}</p><div class="row">${PC.xbtn()}<button class="btn line" data-items>${icon('settings')}${esc(t('stockItems'))}</button><button class="btn primary" data-add>${icon('plus')}${esc(t('usageAdd'))}</button></div></div>
      <div class="toolbar usebar"><div class="seg" data-tabs><button data-t="list" title="${esc(t('usageList'))}" aria-label="${esc(t('usageList'))}">${icon('list')}<span class="tp-lb">${esc(t('usageList'))}</span></button><button data-t="sum" title="${esc(t('usageSum'))}" aria-label="${esc(t('usageSum'))}">${icon('chart')}<span class="tp-lb">${esc(t('usageSum'))}</span></button></div><span class="usemo" data-mo></span><span class="usesite">${App.siteSel(st.site, {all: true})}</span>
        <button class="pickbtn tp-filt" data-filt aria-haspopup="dialog">${icon('filter')}<span>${esc(t('tFilter'))}</span><b data-fn hidden></b></button></div>
      <div class="chips tp-fchips" data-fchips hidden></div>
      <div class="chips usekinds" data-kinds></div><div data-body></div>`;
    $('[data-tabs]', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { st.tab = b.dataset.t; draw(); } };
    const ss = $('.usesite select[data-site]', el); ss.value = st.site; ss.onchange = e => { st.site = e.target.value; draw(); };
    $$('[data-add]', el).forEach(b => b.onclick = () => moveSheet('out', st.site));
    $$('[data-items]', el).forEach(b => b.onclick = () => itemsSheet());
    $('[data-kinds]', el).onclick = e => { const b = e.target.closest('[data-k]'); if (b) { st.kind = b.dataset.k; draw(); } };
    $$('[data-xp]', el).forEach(b => b.onclick = () => PX.usage());
    $('[data-fchips]', el).onclick = e => { const b = e.target.closest('[data-fx]'); if (!b) return; st[b.dataset.fx] = ''; if (b.dataset.fx === 'site') ss.value = ''; draw(); };
    $('[data-filt]', el).onclick = () => {
      const ks = kindsList();
      const f = sheet({title: t('tFilter'), body: `<div class="stack">${App.mySites().length > 1 ? `<label class="field"><span>${esc(t('site'))}</span>${App.siteSel(st.site, {all: true})}</label>` : ''}
        ${ks.length > 1 ? `<div class="field"><span>${esc(t('kind'))}</span><div class="chips wrap" data-fk>${['', ...ks].map(k => `<button type="button" class="chip ${st.kind === k ? 'on' : ''}" data-k="${esc(k)}">${esc(k ? stockKindName(k) : t('all'))}</button>`).join('')}</div></div>` : ''}</div>`,
        foot: `<button class="btn ghost" data-fclr>${esc(t('clear'))}</button><button class="btn primary" data-x>${esc(t('done'))}</button>`});
      const fs = f.q('select[data-site]'); if (fs) { fs.value = st.site; fs.onchange = e => { st.site = e.target.value; ss.value = st.site; draw(); }; }
      const fk = f.q('[data-fk]'); if (fk) fk.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; st.kind = b.dataset.k; $$('[data-k]', fk).forEach(x => x.classList.toggle('on', x === b)); draw(); };
      f.q('[data-fclr]').onclick = () => { st.site = ''; st.kind = ''; ss.value = ''; draw(); f.close(); };
    };
    // only the month shown is read (usage records pile up over the years); the oldest record sets how far back the month list goes
    let unM = null, wMonth = '';
    const watchMonth = () => { if (wMonth === st.month) return; wMonth = st.month; if (unM) unM(); const [a, b] = PC.monthRange(st.month);
      unM = App.watch('stockMoves', {where: [['date', '>=', a], ['date', '<=', b]]}, l => { uses = usesOf(l); draw(); }); };
    DPStore.list('stockMoves', {order: ['date', 'asc'], limit: 1}).then(l => { allMoves = l; draw(); }).catch(() => {});
    App.onData(draw);
    function draw() {
      $$('[data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === st.tab));
      $('[data-mo]', el).innerHTML = PC.monthSel(st.month, monthsBack());
      const mo = $('[data-month]', el); if (mo) mo.onchange = e => { st.month = e.target.value; draw(); };
      // a narrow phone: "Dec 2026" instead of "December 2026", so the year is not cut off
      if (mo && innerWidth < 600) { const sh = DP.intl('DateTimeFormat', {month: 'short', year: 'numeric'}); [...mo.options].forEach(o => { if (/^\d{4}-\d{2}$/.test(o.value)) o.textContent = sh.format(new Date(o.value + '-15T12:00:00')); }); }
      watchMonth();
      const ks = kindsList();
      // the chosen garden / kind as chips (phone); the 筛选 button shows how many are on
      const on = [st.site && ['site', App.siteName(st.site)], st.kind && ['kind', stockKindName(st.kind)]].filter(Boolean), fc = $('[data-fchips]', el);
      fc.hidden = !on.length; fc.innerHTML = on.map(([k, lb]) => `<button type="button" class="chip on sm" data-fx="${k}">${esc(lb)}${icon('x')}</button>`).join('');
      const fn = $('[data-fn]', el); fn.hidden = !on.length; fn.textContent = on.length; $('[data-filt]', el).classList.toggle('has', !!on.length);
      $('[data-kinds]', el).innerHTML = ks.length > 1 ? ['', ...ks].map(k => `<button class="chip ${st.kind === k ? 'on' : ''}" data-k="${esc(k)}">${esc(k ? stockKindName(k) : t('all'))}</button>`).join('') : '';
      const [a, b] = PC.monthRange(st.month);
      const it = st.item && itemOf(st.item);
      const l = uses.filter(m => m.date >= a && m.date <= b && (!st.site || m.site === st.site) && (!st.kind || ((itemOf(m.item) || {}).kind || 'other') === st.kind) && (!it || m.item === it.id))
        .sort((x, y) => (y.date || '').localeCompare(x.date || '') || (y.at || 0) - (x.at || 0));
      // Bryan 12-18: a small button flips newest / oldest first (kept on this phone, like the task list)
      const newest = DP.ls.get('dp.usort') !== 'old';
      if (!newest) l.reverse();
      const body = $('[data-body]', el);
      const itemBar = it ? `<div class="row usefilter"><span class="chip on">${esc(L.itemName(it))}<button class="x" data-noitem aria-label="${esc(t('clear'))}">${icon('x')}</button></span></div>` : '';
      if (!l.length) body.innerHTML = itemBar + `<div class="card">${empty('box', t('usageNone'), t('usageNoneHint'), `<button class="btn primary" data-add2>${icon('plus')}${esc(t('usageAdd'))}</button>`)}</div>`;
      else if (st.tab === 'list') {
        let day = '';
        body.innerHTML = itemBar + `<div class="row between uselead"><p class="muted sm">${esc(t('usageCount', {n: l.length}))}</p><button class="btn sm ghost tsort" data-usort title="${esc(t('sortFlip'))}" aria-label="${esc(t('sortFlip'))}">${icon(newest ? 'sortD' : 'sortU')}<span>${esc(t(newest ? 'sortNewFirst' : 'sortOldFirst'))}</span></button></div><div class="card pad0"><div class="list">${l.map(m => { const i = itemOf(m.item) || {name: '?'}; const h = m.date !== day ? `<div class="li-h">${esc(fmt.date(m.date))}</div>` : ''; day = m.date;
          return h + `<div class="li tap" data-mv="${esc(m.id)}"><span class="l-ic ${i.kind === 'pesticide' ? 'amber' : 'green'}">${icon(kindIcon(i.kind))}</span>
          <span class="l-main"><b>${esc(L.itemName(i))} · ${fmt.n(m.qty, 3)} ${esc(unitName(i.unit || ''))}</b><small>${esc(useLine(m))}</small></span>
          <span class="l-end">${m.task ? `<a class="btn sm ghost ico" href="#/task?id=${esc(m.task)}">${icon('tasks')}</a>` : ''}<button class="btn sm ghost ico" data-cp="${esc(m.id)}" aria-label="${esc(t('copyRecord'))}" title="${esc(t('copyRecord'))}">${icon('copy')}</button></span></div>`; }).join('')}</div></div>`;
        $('[data-usort]', body).onclick = () => { DP.ls.set('dp.usort', newest ? 'old' : 'new'); draw(); };
        $$('[data-mv]', body).forEach(r => r.onclick = e => { if (e.target.closest('a,button')) return; const m = uses.find(x => x.id === r.dataset.mv); if (m) moveSheet('out', m.site, m); });
        $$('[data-cp]', body).forEach(b => b.onclick = () => { const m = uses.find(x => x.id === b.dataset.cp); if (m) moveSheet('out', m.site, null, m); });
      } else {
        // totals of the month: one row per item; columns = gardens (all gardens) or blocks (one garden)
        const byCol = st.site ? 'block' : 'site';
        const cols = [...new Set(l.map(m => m[byCol] || ''))].sort((x, y) => byCol === 'site' ? App.mySites().indexOf(x) - App.mySites().indexOf(y) : String(App.blockName(x)).localeCompare(String(App.blockName(y))));
        const colName = c => !c ? t(byCol === 'site' ? 'noSite' : 'noBlock') : byCol === 'site' ? App.siteName(c) : App.blockName(c);
        const items = [...new Set(l.map(m => m.item))].map(id => itemOf(id) || {id, name: '?'}).sort((x, y) => ks.indexOf(x.kind) - ks.indexOf(y.kind) || L.itemName(x).localeCompare(L.itemName(y)));
        const sum = (id, c) => l.filter(m => m.item === id && (c === undefined || (m[byCol] || '') === c)).reduce((s2, m) => s2 + (+m.qty || 0), 0);
        body.innerHTML = itemBar + `<div class="card pad0"><div class="tblwrap"><table class="tbl usetbl"><thead><tr><th>${esc(t('item'))}</th>${cols.length > 1 ? cols.map(c => `<th class="r">${esc(colName(c))}</th>`).join('') : ''}<th class="r">${esc(t('total'))}</th></tr></thead>
          <tbody>${items.map(i => `<tr class="tap" data-it="${esc(i.id)}"><td><b>${esc(L.itemName(i))}</b><small class="muted block">${esc(stockKindName(i.kind))} · ${esc(unitName(i.unit || ''))}</small></td>${cols.length > 1 ? cols.map(c => { const v = sum(i.id, c); return `<td class="r num">${v ? fmt.n(v, 3) : '<span class="muted">–</span>'}</td>`; }).join('') : ''}<td class="r num"><b>${fmt.n(sum(i.id), 3)}</b> <small class="muted">${esc(unitName(i.unit || ''))}</small></td></tr>`).join('')}</tbody></table></div></div>
          <p class="muted sm">${esc(t(byCol === 'site' ? 'usageSumSites' : 'usageSumBlocks'))}</p>`;
        $$('[data-it]', body).forEach(r => r.onclick = () => { st.item = r.dataset.it; st.tab = 'list'; draw(); });
      }
      const a2 = $('[data-add2]', body); if (a2) a2.onclick = () => moveSheet('out', st.site);
      const ni = $('[data-noitem]', body); if (ni) ni.onclick = () => { st.item = ''; draw(); };
    }
  }
  function useLine(m) {
    const ex = (App.settings.stockCustom || []).filter(c => m.extra && m.extra[c.id]).map(c => `${c.name}: ${m.extra[c.id]}`);
    return [m.site ? App.siteName(m.site) : '', m.block ? App.blockName(m.block) : '', m.person ? App.userName(m.person) : '', ...ex, m.note || '', m.task ? t('fromTask') : '',
      App.userName(m.by), m.edits && m.edits.length ? t('editedBy', {n: App.userName(m.edits[m.edits.length - 1].by)}) : ''].filter(Boolean).join(' · ');
  }
  function moveLine(m) {
    const ex = (App.settings.stockCustom || []).filter(c => m.extra && m.extra[c.id]).map(c => `${c.name}: ${m.extra[c.id]}`);
    return [fmt.date(m.date), m.site ? App.siteName(m.site) : '', m.block ? App.blockName(m.block) : '', m.supplier || '', m.person ? App.userName(m.person) : '', ...ex, m.note || '',
      m.task ? t('fromTask') : '', m.src === 'import' ? t('importExcel') : '', App.userName(m.by), m.edits && m.edits.length ? t('editedBy', {n: App.userName(m.edits[m.edits.length - 1].by)}) : ''].filter(Boolean).join(' · ');
  }
  window.stockMoveLine = moveLine;
  // in / out form. Only item, quantity and date are always asked; the rest follows Settings > Store.
  // m = an existing record to edit (past records can be added and corrected later).
  // src = a record to copy: the new record starts with its item, amount, garden, block and notes, dated the next day (today at the latest)
  // supplier names typed before: with the server's balances only a month of records is loaded, so the last 4 months
  // are read once, the first time a stock-in form opens
  let supMoves = null;
  const supsLoad = () => { if (supMoves || !App.stockReady) return; supMoves = []; DPStore.list('stockMoves', {where: [['date', '>=', DP.addDays(DP.today(), -120)]]}).then(l => {
    supMoves = l; const dl = document.getElementById('dp-sups'); if (dl) { const have = new Set([...dl.options].map(o => o.value)); [...new Set(l.filter(x => x.supplier && !x.deleted).map(x => x.supplier))].filter(x => !have.has(x)).slice(0, 30).forEach(x => { const o = document.createElement('option'); o.value = x; dl.appendChild(o); }); } }).catch(() => {}); };
  function moveSheet(dir, site, m, src) {
    if (dir === 'in') supsLoad();
    // usage mode: the garden is always asked and the block can be picked; nobody has to build the item list first (a new item can be typed right here)
    const use = App.usageMode() && dir === 'out';
    const md = f => use && (f === 'site' || f === 'block') ? (sfMode(f) === 'required' ? 'required' : 'optional') : sfMode(f), show = f => md(f) !== 'off', req = f => md(f) === 'required';
    const lab = (k, f) => `<span>${esc(t(k))}${req(f) ? '<em>*</em>' : ''}</span>`;
    const ph = f => req(f) ? '' : ` placeholder="${esc(t('optional'))}"`;
    const custom = (App.settings.stockCustom || []).filter(c => c.mode !== 'off');
    const sups = [...new Set([...allMoves, ...(supMoves || [])].filter(x => x.supplier && !x.deleted).sort((a, b) => (b.at || 0) - (a.at || 0)).map(x => x.supplier))].slice(0, 30);
    const v = m || src || {};
    const day0 = m ? m.date : src && src.date ? [DP.addDays(src.date, 1), DP.today()].sort()[0] : DP.today();
    const multi = !m && dir === 'out';   // a new usage record can cover several days: one record per day
    const st0 = v.site != null ? v.site : (site || App.site());
    const people = App.users.filter(u => u.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const units = App.settings.units || [], kinds = App.settings.stockKinds || STOCK_BUILTIN;
    const s = sheet({title: use ? t(m ? 'usageEdit' : 'usageAdd') : t(m ? 'editRecord' : dir === 'in' ? 'stockIn' : 'stockOut') + (m ? ' · ' + t(dir === 'in' ? 'stockIn' : 'stockOut') : ''), body: `
      <label class="field"><span>${esc(t('item'))}<em>*</em></span><select name="item">${App.stockItems.map(i => `<option value="${esc(i.id)}"${v.item === i.id ? ' selected' : ''}>${esc(L.itemName(i))} (${esc(unitName(i.unit || ''))})</option>`).join('')}<option value="__new"${App.stockItems.length ? '' : ' selected'}>＋ ${esc(t('newItemOpt'))}</option></select></label>
      <div class="newitem" data-newitem hidden><div class="grid3"><label class="field"><span>${esc(t('itemName'))}<em>*</em></span><input name="nname" placeholder="${esc(t('itemNamePh'))}" autocomplete="off"></label>
        <label class="field"><span>${esc(t('kind'))}</span><select name="nkind">${kinds.map(k => `<option value="${esc(k)}">${esc(stockKindName(k))}</option>`).join('')}</select></label>
        <label class="field"><span>${esc(t('unit'))}</span><select name="nunit">${units.map(u => `<option value="${esc(u)}">${esc(unitName(u))}</option>`).join('')}</select></label></div><small class="muted">${esc(t('newItemHint'))}</small></div>
      <div class="grid2">
      <label class="field"><span>${esc(t('quantity'))}<em>*</em> <small data-u></small></span><input name="qty" type="number" min="0" step="any" inputmode="decimal" value="${esc(v.qty ?? '')}"></label>
      <label class="field"><span>${esc(t('date'))}<em>*</em></span><input name="date" type="date" value="${esc(day0)}" max="${DP.today()}"><small>${esc(t('backfillHint'))}</small></label>
      ${multi ? `<label class="field"><span>${esc(t('dateTo'))}</span><input name="date2" type="date" max="${DP.today()}"><small>${esc(t('dateToHint'))}</small></label>` : ''}
      ${show('site') ? `<label class="field">${lab('site', 'site')}<select name="site"><option value="">—</option>${App.mySitesInOrder().map(x => `<option value="${esc(x)}"${x === st0 ? ' selected' : ''}>${esc(App.siteName(x))}</option>`).join('')}</select></label>` : ''}
      ${show('block') ? `<label class="field">${lab('block', 'block')}<select name="block"></select></label>` : ''}
      ${show('supplier') && dir === 'in' ? `<label class="field">${lab('supplier', 'supplier')}<input name="supplier" list="dp-sups" autocomplete="off" value="${esc(v.supplier || '')}"${ph('supplier')}><datalist id="dp-sups">${sups.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>` : ''}
      ${show('person') ? `<label class="field">${lab(dir === 'in' ? 'receivedBy' : 'takenBy', 'person')}<select name="person"><option value="">—</option>${people.map(u => `<option value="${esc(u.id)}"${v.person === u.id ? ' selected' : ''}>${esc(u.name || DP.showPhone(u.phone || ''))}</option>`).join('')}</select></label>` : ''}
      ${custom.map(c => `<label class="field"><span>${esc(c.name)}${c.mode === 'required' ? '<em>*</em>' : ''}</span><input data-cx="${esc(c.id)}" value="${esc((v.extra || {})[c.id] || '')}"${c.mode === 'required' ? '' : ` placeholder="${esc(t('optional'))}"`}></label>`).join('')}</div>
      ${multi ? '<p class="sm dayline" data-days hidden></p>' : ''}
      ${show('note') ? `<label class="field">${lab('note', 'note')}<input name="note" value="${esc(v.note || '')}" placeholder="${esc(req('note') ? t(dir === 'in' ? 'stockInNotePh' : 'stockOutNotePh') : t('optional'))}"></label>` : ''}
      ${m && m.edits && m.edits.length ? `<p class="muted sm">${esc(m.edits.slice(-3).map(e => t('editedBy', {n: App.userName(e.by)}) + ' ' + fmt.date(DP.ymd(new Date(e.at)))).join(' · '))}</p>` : ''}`,
      foot: `${m ? `<button class="btn ghost danger" data-del>${icon('trash')}</button><button class="btn ghost" data-cp>${icon('copy')}${esc(t('copyRecord'))}</button>` : ''}<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
    const unit = () => { const sel = s.q('[name=item]').value, nu = sel === '__new'; s.q('[data-newitem]').hidden = !nu;
      const u = nu ? s.q('[name=nunit]').value : (App.stockItems.find(x => x.id === sel) || {}).unit; s.q('[data-u]').textContent = u ? '(' + unitName(u) + ')' : ''; };
    s.q('[name=nunit]').onchange = unit;
    s.q('[name=item]').onchange = unit; unit();
    const bSel = s.q('[name=block]'), sSel = s.q('[name=site]');
    const fillBlocks = () => { if (!bSel) return; const st = sSel ? sSel.value : st0; bSel.innerHTML = `<option value="">—</option>` + App.blocksOf(st).map(b => `<option value="${esc(b.id)}"${v.block === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join(''); };
    if (sSel) sSel.onchange = fillBlocks; fillBlocks();
    const val = n => { const e = s.q(`[name=${n}]`); return e ? e.value.trim() : ''; };
    // the days this record covers: [from] alone, or every day from..to (at most 62); a string = what is wrong
    const dayList = () => {
      const a = s.q('[name=date]').value, b0 = multi ? s.q('[name=date2]').value : '', b = b0 > DP.today() ? DP.today() : b0;
      if (!a || !b || b === a) return a ? [a] : [];
      if (b < a) return t('dateToBefore');
      const l = []; for (let d = a; d <= b && l.length <= 62; d = DP.addDays(d, 1)) l.push(d);
      return l.length > 62 ? t('dateToMax', {n: 62}) : l;
    };
    const showDays = () => { const el = s.q('[data-days]'); if (!el) return; const l = dayList(); const many = typeof l !== 'string' && l.length > 1;
      el.hidden = !(typeof l === 'string' || many); el.classList.toggle('bad', typeof l === 'string');
      if (typeof l === 'string') { el.textContent = l; return; }
      if (!many) return;
      const q = +s.q('[name=qty]').value || 0, sel = s.q('[name=item]').value, u = unitName((sel === '__new' ? s.q('[name=nunit]').value : (App.stockItems.find(x => x.id === sel) || {}).unit) || '');
      el.textContent = t('usageDaysLine', {n: l.length, q: fmt.n(q, 3), u, total: fmt.n(Math.round(q * l.length * 1000) / 1000, 3)}); };
    if (multi) { ['date', 'date2', 'qty', 'item', 'nunit'].forEach(n => { const e = s.q(`[name=${n}]`); if (e) e.addEventListener('input', showDays), e.addEventListener('change', showDays); }); showDays(); }
    const cp = s.q('[data-cp]'); if (cp) cp.onclick = () => { s.close(); moveSheet(dir, m.site, null, m); };
    s.q('[data-ok]').onclick = async () => {
      const qty = +s.q('[name=qty]').value; if (!(qty > 0)) return DPUI.miss(s.q('[name=qty]'), t('enterQty'));
      const date = s.q('[name=date]').value; if (!date) return DPUI.miss(s.q('[name=date]'), t('enterDate'));
      const days = dayList(); if (typeof days === 'string') return DPUI.miss(s.q('[name=date2]'), days);
      let item = s.q('[name=item]').value, newItem = null;
      if (item === '__new') {
        const name = s.q('[name=nname]').value.trim(); if (!name) return DPUI.miss(s.q('[name=nname]'), t('enterName'));
        const same = App.stockItems.find(x => String(x.name).trim().toLowerCase() === name.toLowerCase());
        if (same) item = same.id;
        else newItem = {name, kind: s.q('[name=nkind]').value, unit: s.q('[name=nunit]').value, low: null, recipe: ''};   // made only once the form is complete
      }
      const d = {item, dir, qty, date: date > DP.today() ? DP.today() : date};
      for (const f of SF) { if (f === 'supplier' && dir !== 'in') continue; if (!show(f)) continue; const x = val(f); if (req(f) && !x) return DPUI.miss(s.q(`[name=${f}]`), t('fillRequired', {f: t(f === 'person' ? (dir === 'in' ? 'receivedBy' : 'takenBy') : f)}), true); d[f] = x; }
      if (!show('site') && !m) d.site = site || App.site();
      const extra = {...(v.extra || {})};
      for (const c of custom) { const x = s.q(`[data-cx="${c.id}"]`).value.trim(); if (c.mode === 'required' && !x) return DPUI.miss(s.q(`[data-cx="${c.id}"]`), t('fillRequired', {f: c.name})); if (x) extra[c.id] = x; else if (m && (m.extra || {})[c.id] != null) extra[c.id] = DPStore.del(); else delete extra[c.id]; }
      if (Object.keys(extra).length || v.extra) d.extra = extra;
      if (newItem) { d.item = await DPStore.add('stockItems', newItem); App.audit('stockItemSave', d.item, {name: newItem.name}); }
      if (m) {
        d.edits = [...(m.edits || []), {by: App.user.uid, at: Date.now()}].slice(-10);
        await DPStore.set('stockMoves', m.id, d); App.audit('stockMoveEdit', m.id, {qty, item: d.item});
      } else {
        Object.assign(d, {by: App.user.uid, at: Date.now()});
        if (days.length > 1) {
          for (const dt of days) await DPStore.add('stockMoves', {...d, date: dt});
          App.audit('stockOut', d.item, {qty, site: d.site || '', days: days.length});
          s.close(); return toast(t('usageSavedN', {n: days.length}));
        }
        await DPStore.add('stockMoves', d); App.audit('stock' + (dir === 'in' ? 'In' : 'Out'), d.item, {qty, site: d.site || ''});
      }
      s.close(); toast(t('saved'));
    };
    const del = s.q('[data-del]'); if (del) del.onclick = async () => { if (await ask(t('deleteMoveAsk'), {danger: true, ok: t('delete')})) { await DPStore.set('stockMoves', m.id, {deleted: true}); App.audit('stockMoveDelete', m.id); s.close(); } };
  }
  function itemsSheet() {
    const s = sheet({title: t('stockItems'), wide: true, body: `<div class="list">${App.stockItems.map(i => `<button class="li tap" data-i="${esc(i.id)}"><span class="l-ic brand">${icon(i.kind === 'pesticide' ? 'spray' : i.kind === 'fertilizer' ? 'leaf' : 'box')}</span><span class="l-main"><b>${esc(L.itemName(i))}</b><small>${esc(stockKindName(i.kind))} · ${esc(unitName(i.unit || ''))}${i.recipe ? ' · ' + esc(t('hasRecipe')) : ''}</small></span>${icon('chevR')}</button>`).join('') || empty('box', t('noStockItems'))}</div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('close'))}</button><button class="btn primary" data-add>${icon('plus')}${esc(t('addItem'))}</button>`});
    s.q('[data-add]').onclick = () => { s.close(); itemSheet(null); };
    $$('[data-i]', s.el).forEach(b => b.onclick = () => { s.close(); itemSheet(App.stockItems.find(x => x.id === b.dataset.i)); });
  }
  function itemSheet(i) {
    const units = App.settings.units || [];
    const s = sheet({title: i ? L.itemName(i) : t('addItem'), body: `<div class="grid2">
      <div class="field phf"><span>${esc(t('itemName'))}<em>*</em></span><div class="row nowrap"><input name="name" value="${esc(i ? i.name : '')}" placeholder="${esc(t('itemNamePh'))}">${i && App.namesOf ? `<button type="button" class="iconbtn" data-names title="${esc(t('namesPerLang'))}" aria-label="${esc(t('namesPerLang'))}">${icon('globe')}</button>` : ''}</div></div>
      <label class="field"><span>${esc(t('kind'))}</span><select name="kind">${[...new Set([...(App.settings.stockKinds || STOCK_BUILTIN), ...(i && i.kind ? [i.kind] : [])])].map(k => `<option value="${esc(k)}"${(i ? i.kind : (App.settings.stockKinds || STOCK_BUILTIN)[0]) === k ? ' selected' : ''}>${esc(stockKindName(k))}</option>`).join('')}</select></label>
      <label class="field"><span>${esc(t('unit'))}</span><select name="unit">${[...new Set([...units, ...(i && i.unit ? [i.unit] : [])])].map(u => `<option value="${esc(u)}"${i && i.unit === u ? ' selected' : ''}>${esc(unitName(u))}</option>`).join('')}</select></label>
      ${App.usageMode() ? '' : `<label class="field"><span>${esc(t('lowAlert'))}</span><input name="low" type="number" min="0" step="any" value="${esc(i && i.low != null ? i.low : '')}" placeholder="${esc(t('optional'))}"></label>`}</div>
      <label class="field"><span>${esc(t('itemAlias'))}</span><input name="alias" value="${esc(i ? i.alias || '' : '')}" placeholder="${esc(t('itemAliasPh'))}" autocomplete="off"></label>
      <label class="field"><span>${esc(t('recipe'))}</span><textarea name="recipe" placeholder="${esc(t('recipePh'))}">${esc(i ? i.recipe || '' : '')}</textarea><small>${esc(t('recipeHint'))}</small></label>`,
      foot: `${i ? `<button class="btn ghost danger" data-del>${icon('trash')}</button>` : ''}<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
    s.q('[data-ok]').onclick = async () => {
      const name = s.q('[name=name]').value.trim(); if (!name) return DPUI.miss(s.q('[name=name]'), t('enterName'));
      const lowEl = s.q('[name=low]'), lowV = lowEl ? lowEl.value : (i && i.low != null ? String(i.low) : '');
      const d = {name, kind: s.q('[name=kind]').value, unit: s.q('[name=unit]').value, low: lowV === '' ? null : +lowV, recipe: s.q('[name=recipe]').value.trim(), alias: s.q('[name=alias]').value.trim()};
      const id = i ? i.id : await DPStore.add('stockItems', d); if (i) await DPStore.set('stockItems', i.id, d);
      App.audit('stockItemSave', id, {name}); s.close(); toast(t('saved'));
    };
    const nm = s.q('[data-names]'); if (nm) nm.onclick = () => App.namesOf('si', i);
    const d = s.q('[data-del]'); if (d) d.onclick = async () => { if (await ask(t('deleteItemAsk', {n: i.name}), {danger: true, ok: t('delete')})) { await DPStore.set('stockItems', i.id, {deleted: true}); App.audit('stockItemDelete', i.id, {name: i.name}); s.close(); } };
  }

  // ---------- measurements ----------
  App.page('measure', {title: 'nav_measure', icon: 'soil', perm: 'measure', render(el, p) {
    // 比较园地 (Bryan 01-01): all gardens, or the ones picked, side by side; 一个园地 is the page as it was, with its blocks
    const many = App.mySites().length > 1;
    if (many && (p.mode === 'cmp' || (!p.site && p.mode !== 'one'))) return compareView(el, p);
    const st = {site: p.site || App.site(), block: p.block || '', item: ''};
    let list = [], un = null;
    el.innerHTML = DPUI.mtitle(t('nav_measure')) + `<div class="pagehead"><p>${esc(t('measureLead'))}</p><div class="row">${App.isMgmt() && App.feat('soilEdit') ? `<button class="btn line" data-mimp>${icon('upload')}${esc(t('x_measureImport'))}</button>` : ''}${PC.xbtn()}<button class="btn primary" data-add>${icon('plus')}${esc(t('addReading'))}</button></div></div>
      ${many ? modeSeg('one') : ''}<div class="toolbar">${App.siteSel(st.site)}<select data-block></select></div><div data-body></div>`;
    wireMode(el, () => ({site: st.site}));
    $('[data-add]', el).onclick = () => readingSheet(null, st.site, st.block);
    PC.wireX(el, () => PX.measure({site: st.site}));
    { const mi = $('[data-mimp]', el); if (mi) mi.onclick = () => PX.measureImport({site: st.site}); }
    PC.wireSite(el, s => { st.site = s; st.block = ''; load(); });
    $('[data-block]', el).onchange = e => { st.block = e.target.value; draw(); };
    function load() { if (un) un(); un = App.watch('measurements', {where: [['site', '==', st.site]], order: ['date', 'desc'], limit: 400}, l => { list = l.filter(x => !x.deleted); draw(); }); }
    App.onData(draw);
    function draw() {
      const items = App.settings.measureItems || [], blocks = App.blocksOf(st.site);
      $('[data-block]', el).innerHTML = `<option value="">${esc(t('allBlocks'))}</option>${blocks.map(b => `<option value="${esc(b.id)}"${b.id === st.block ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}`;
      if (!items.length) { $('[data-body]', el).innerHTML = `<div class="card">${empty('soil', t('noMeasureItems'), t('noMeasureItemsHint'), App.can('settings') ? `<a class="btn primary" href="#/settings?tab=measure">${esc(t('nav_settings'))}</a>` : '')}</div>`; return; }
      const bad = PC.badBlocks(list);
      const rows = list.filter(r => !st.block || r.block === st.block);
      const bs = st.block ? blocks.filter(b => b.id === st.block) : blocks;
      const out = (it, v) => v != null && v !== '' && ((it.min != null && it.min !== '' && +v < +it.min) || (it.max != null && it.max !== '' && +v > +it.max));
      $('[data-body]', el).innerHTML = `${Object.keys(bad).length ? `<div class="warnrow">${icon('alert')}<span>${esc(t('blocksOutOfRange', {b: Object.keys(bad).map(App.blockName).join('、')}))}</span></div>` : ''}
        <div class="mgrid gapb">${items.map(it => { const series = bs.map(b => ({name: b.name, pts: list.filter(r => r.block === b.id && r.values && r.values[it.id] != null && r.values[it.id] !== '').map(r => ({x: Date.parse(r.date), y: +r.values[it.id]}))})).filter(x => x.pts.length);
          return `<div class="card mcard">${series.length ? PC.lineChart(series, {band: {min: it.min, max: it.max}, unit: it.unit || '', title: DPLogic.measName(it), place: `${App.siteName(st.site)} · ${series.length === 1 ? series[0].name : ''}`.replace(/ · $/, ''), key: 'm_' + it.id}) : `<div class="tc-t"><b>${esc(DPLogic.measName(it))}</b></div><p class="muted">${esc(t('noData'))}</p>`}</div>`; }).join('')}</div>
        <div class="card pad0"><div class="card-h pad"><h3>${icon('list')}${esc(t('readings'))}</h3></div>${rows.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('date'))}</th><th>${esc(t('block'))}</th>${items.map(i => `<th class="r">${esc(DPLogic.measName(i))}</th>`).join('')}<th>${esc(t('by'))}</th></tr></thead><tbody>${rows.slice(0, 200).map(r => `<tr class="tap" data-r="${esc(r.id)}"><td class="num">${esc(fmt.date(r.date))}${Object.keys(r.photos || {}).length || r.video ? ` <span class="ms-media" title="${esc(t('rn_media'))}">${icon(r.video ? 'video' : 'camera')}</span>` : ''}</td><td>${esc(App.blockName(r.block) || '—')}</td>${items.map(i => { const v = (r.values || {})[i.id]; return `<td class="r num ${out(i, v) ? 'bad' : ''}">${v == null || v === '' ? '—' : esc(v)}</td>`; }).join('')}<td>${esc(App.userName(r.by))}</td></tr>`).join('')}</tbody></table></div>` : empty('gauge', t('noReadings', {s: App.siteName(st.site)}))}</div>`;
      $$('[data-r]', el).forEach(r => r.onclick = () => readingSheet(list.find(x => x.id === r.dataset.r), st.site));
    }
    load();
  }});
  const modeSeg = on => `<div class="seg ms-mode" data-mmode><button type="button" data-m="cmp" class="${on === 'cmp' ? 'on' : ''}">${icon('bars')}${esc(t('ms_cmp'))}</button><button type="button" data-m="one" class="${on === 'one' ? 'on' : ''}">${icon('soil')}${esc(t('ms_one'))}</button></div>`;
  const wireMode = (el, ctx) => { const m = $('[data-mmode]', el); if (m) m.onclick = e => { const b = e.target.closest('[data-m]'); if (b) App.go('measure', {mode: b.dataset.m, ...(b.dataset.m === 'one' ? ctx() : {})}); }; };
  const MKEY = 'dp.soilCmp';
  function compareView(el, p) {
    const saved = (() => { try { return JSON.parse(DP.ls.get(MKEY) || '{}'); } catch (e) { return {}; } })();
    const mine = App.mySitesInOrder();
    const st = {adding: false, pick: [...new Set((saved.pick || []).filter(s => mine.includes(s)))], item: saved.item || '', view: saved.view === 'line' ? 'line' : 'bar', from: saved.from || '', to: saved.to || ''};
    let list = [], un = null;
    const keep = () => DP.ls.set(MKEY, JSON.stringify({pick: [...st.pick], item: st.item, view: st.view, from: st.from, to: st.to}));
    el.innerHTML = DPUI.mtitle(t('nav_measure')) + `<div class="pagehead"><p>${esc(t('measureLead'))}</p><div class="row">${App.isMgmt() && App.feat('soilEdit') ? `<button class="btn line" data-mimp>${icon('upload')}${esc(t('x_measureImport'))}</button>` : ''}${PC.xbtn()}<button class="btn primary" data-add>${icon('plus')}${esc(t('addReading'))}</button></div></div>
      ${modeSeg('cmp')}<div class="ms-sites" data-msites></div><div class="ms-period" data-mper></div><div data-body></div>`;
    wireMode(el, () => ({site: [...st.pick][0] || mine[0]}));
    $('[data-add]', el).onclick = () => readingSheet(null, [...st.pick][0] || App.site(), '');
    // Excel / CSV of what is on the screen (Bryan 01-01): the gardens chosen (all while it says 全部园地) and the period chosen;
    // the same export as everywhere else, opened with these filled in
    PC.wireX(el, () => PX.measure({sites: st.pick.length ? sites() : null, from: st.from, to: st.to, fixed: true}));
    // the period (Bryan 01-01): from which day to which day; the bars, the lines and the export follow it. Opens on all time.
    const perText = () => st.from && st.to ? t('ms_periodFT', {a: fmt.date(st.from), b: fmt.date(st.to)}) : st.from ? t('ms_since', {a: fmt.date(st.from)}) : st.to ? t('ms_until', {b: fmt.date(st.to)}) : t('ms_allTime');
    const per = () => { $('[data-mper]', el).innerHTML = `<button type="button" class="ms-perbtn${st.from || st.to ? ' on' : ''}" data-perbtn>${icon('cal')}<span><small>${esc(t('ms_period'))}</small><b>${esc(perText())}</b></span>${icon('chevD')}</button>${st.from || st.to ? `<button type="button" class="linkbtn sm" data-perclr>${esc(t('ms_allTime'))}</button>` : ''}`; };
    $('[data-mper]', el).onclick = e => {
      if (e.target.closest('[data-perclr]')) { st.from = st.to = ''; keep(); per(); draw(); return; }
      if (!e.target.closest('[data-perbtn]')) return;
      const s = sheet({title: t('ms_period'), body: '<div data-rg></div>', foot: `<button type="button" class="btn ghost" data-x>${esc(t('cancel'))}</button><button type="button" class="btn primary" data-ok>${esc(t('ok'))}</button>`});
      const rg = PX.ui.range(s.q('[data-rg]'), st.from || st.to ? 'none' : 'all', {from: st.from, to: st.to});
      s.q('[data-ok]').onclick = () => { const v = rg.get(); st.from = v.from; st.to = v.to; keep(); per(); draw(); s.close(); };
    };
    { const mi = $('[data-mimp]', el); if (mi) mi.onclick = () => PX.measureImport({site: [...st.pick][0] || App.site()}); }
    // 比较园地 (Bryan 01-01 call): not every garden as a chip; choose one garden from a list, then 「加一个园地」 for the next one.
    // The first list also offers 全部园地 (nothing chosen = all gardens); a garden already chosen is not offered again; × takes one out.
    const chips = () => {
      const slots = [...(st.pick.length ? st.pick : ['']), ...(st.adding ? [''] : [])];
      $('[data-msites]', el).innerHTML = slots.map((s, i) => `<span class="ms-slot${s || i ? ' picked' : ''}"><button type="button" class="ms-pick${s || !i ? '' : ' empty'}" data-slot="${i}" aria-haspopup="true"><span>${esc(s ? App.siteName(s) : i ? t('ms_pickSite') : t('allSites'))}</span>${icon('chevD')}</button>${s || i ? `<button type="button" class="iconbtn sm ms-rm" data-rm="${i}" aria-label="${esc(t('ms_removeSite'))}" title="${esc(t('ms_removeSite'))}">${icon('x')}</button>` : ''}</span>`).join('')
        + (st.pick.length && !st.adding && st.pick.length < mine.length ? `<button type="button" class="btn soft ms-addsite" data-addsite>${icon('plus')}${esc(t('ms_addSite'))}</button>` : '');
    };
    const choose = (i, v) => {
      if (i === st.pick.length) { if (v) st.pick.push(v); st.adding = false; } else if (!v && i === 0) { st.pick = []; st.adding = false; } else if (v) st.pick[i] = v;
      keep(); chips(); draw(); };
    $('[data-msites]', el).onclick = e => {
      if (e.target.closest('[data-addsite]')) { st.adding = true; chips(); const l = $$('[data-slot]', el).pop(); if (l) l.click(); return; }
      const sb = e.target.closest('[data-slot]');
      if (sb) { const i = +sb.dataset.slot, cur = st.pick[i] || '';
        const m = DPUI.menu(sb, [...(i === 0 ? [{id: '', label: t('allSites'), on: !cur}] : []), ...mine.filter(s => s === cur || !st.pick.includes(s)).map(s => ({id: s, label: App.siteName(s), on: s === cur}))], v => choose(i, v));
        // the list starts at the button's left edge (not over the side menu)
        if (m) { const r = sb.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px'; }
        return; }
      const r = e.target.closest('[data-rm]'); if (!r) return; const i = +r.dataset.rm;
      if (i >= st.pick.length) st.adding = false; else st.pick.splice(i, 1);
      keep(); chips(); draw(); };
    const sites = () => st.pick.length ? st.pick.filter(s => mine.includes(s)) : mine;
    function load() { if (un) un(); const where = mine.length <= 30 ? [['site', 'in', mine]] : []; un = App.watch('measurements', {where, order: ['date', 'desc'], limit: 3000}, l => { list = l.filter(x => !x.deleted); draw(); }); }
    App.onData(() => { chips(); draw(); });
    const inP = r => (!st.from || String(r.date) >= st.from) && (!st.to || String(r.date) <= st.to), inPer = () => list.filter(inP);
    const has = (r, id) => r.values && r.values[id] != null && r.values[id] !== '' && isFinite(+r.values[id]);
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length, r2 = v => Math.round(v * 100) / 100;
    const outOf = (it, v) => (it.min != null && it.min !== '' && v < +it.min) || (it.max != null && it.max !== '' && v > +it.max);
    // a garden's one figure: each block's latest reading of the item, averaged; the date is the newest of those readings
    const latest = (s, it) => { const by = new Map(); for (const r of inPer()) if (r.site === s && has(r, it.id) && !by.has(r.block)) by.set(r.block, r); const rs = [...by.values()];
      return rs.length ? {v: r2(avg(rs.map(r => +r.values[it.id]))), d: rs.map(r => r.date).sort().pop(), n: rs.length, m: Math.max(rs.length, App.blocksOf(s).length)} : null; };
    // a garden's line: the average of its readings in each month
    const monthly = (s, it) => { const g = new Map(), pl = inPer(); for (const r of pl) if (r.site === s && has(r, it.id)) { const k = String(r.date).slice(0, 7); (g.get(k) || g.set(k, []).get(k)).push(+r.values[it.id]); }
      return [...g.entries()].map(([k, v]) => ({x: Date.parse(pl.filter(r => r.site === s && has(r, it.id) && String(r.date).startsWith(k)).map(r => r.date).sort().pop() + 'T12:00:00'), y: r2(avg(v))})).sort((a, b) => a.x - b.x); };
    function draw() {
      const items = App.settings.measureItems || [], body = $('[data-body]', el);
      if (!items.length) { body.innerHTML = `<div class="card">${empty('soil', t('noMeasureItems'), t('noMeasureItemsHint'), App.can('settings') ? `<a class="btn primary" href="#/settings?tab=measure">${esc(t('nav_settings'))}</a>` : '')}</div>`; return; }
      const it = items.find(i => i.id === st.item) || items[0], unit = it.unit || '', band = {min: it.min, max: it.max}, hasBand = [it.min, it.max].some(v => v != null && v !== '');
      const tools = `<div class="ms-tools">${items.length > 1 ? (items.length > 3 ? `<div class="chips wrap ms-items" data-mitem>${items.map(i => `<button type="button" data-it="${esc(i.id)}" class="chip ${i.id === it.id ? 'on' : ''}">${esc(DPLogic.measName(i))}</button>`).join('')}</div>` : `<div class="seg" data-mitem>${items.map(i => `<button type="button" data-it="${esc(i.id)}" class="${i.id === it.id ? 'on' : ''}">${esc(DPLogic.measName(i))}</button>`).join('')}</div>`) : `<b>${esc(DPLogic.measName(it))}</b>`}
        <div class="seg" data-mview><button type="button" data-v="bar" class="${st.view === 'bar' ? 'on' : ''}">${icon('bars')}${esc(t('y_bar'))}</button><button type="button" data-v="line" class="${st.view === 'line' ? 'on' : ''}">${icon('trend')}${esc(t('y_line'))}</button></div></div>`;
      const ss = sites(); let chart = '';
      if (st.view === 'bar') {
        const rows = ss.map(s => ({s, x: latest(s, it)})), vals = rows.filter(r => r.x).map(r => r.x.v);
        // the scale starts near the lowest figure, not at 0, so that gardens that differ a little (pH 5.6 and 6.2) look different
        const lim = [...vals, ...(hasBand ? [it.min, it.max].filter(v => v != null && v !== '').map(Number) : [])], lo0 = lim.length ? Math.min(...lim) : 0, hi0 = lim.length ? Math.max(...lim) : 1;
        const span = (hi0 - lo0) || Math.abs(hi0) || 1, lo = Math.max(0, lo0 - span * 0.6), top = hi0 + span * 0.25, pc = v => Math.max(0, Math.min(100, (v - lo) / (top - lo) * 100));
        const bandCss = hasBand ? `left:${pc(it.min !== '' && it.min != null ? +it.min : lo).toFixed(1)}%;width:${(pc(it.max !== '' && it.max != null ? +it.max : top) - pc(it.min !== '' && it.min != null ? +it.min : lo)).toFixed(1)}%` : '';
        // say what the shaded band is and where the bars start, since they don't start at 0
        const scale = `<div class="muted sm ms-scale">${hasBand ? `<span><i class="mb-kb"></i>${esc(t('ms_bandIs', {r: `${it.min ?? '…'}–${it.max ?? '…'}${unit ? ' ' + unit : ''}`}))}</span>` : ''}${hasBand ? `<span><i class="mb-ko"></i>${esc(t('tc_out'))}</span>` : ''}${lo > 0 ? `<span>${esc(t('ms_barFrom', {v: fmt.n(r2(lo), 2)}))}</span>` : ''}</div>`;
        chart = scale + `<div class="mbars">${rows.map(({s, x}) => `<button type="button" class="mb-row" data-gs="${esc(s)}" title="${esc(x ? `${App.siteName(s)} · ${x.v}${unit ? ' ' + unit : ''} · ${fmt.date(x.d)}` : App.siteName(s))}"><span class="mb-n">${esc(App.siteName(s))}</span>
          <span class="mb-track">${hasBand ? `<i class="mb-band" style="${bandCss}"></i>` : ''}${x ? `<i class="mb-bar ${hasBand && outOf(it, x.v) ? 'out' : ''}" style="width:${pc(x.v).toFixed(1)}%"></i>` : ''}</span>
          <span class="mb-v">${x ? `<b class="num">${esc(String(x.v))}${unit ? ` <small>${esc(unit)}</small>` : ''}</b><small>${esc(t('ms_blocksAvg', {d: fmt.date(x.d), n: x.n, m: x.m}))}</small>` : `<small class="muted">${esc(t(st.from || st.to ? 'ms_noRecPer' : 'ms_noRec'))}</small>`}</span></button>`).join('')}</div>`;
      } else {
        const series = ss.map(s => ({name: App.siteName(s), s, pts: monthly(s, it)}));
        const withPts = series.filter(x => x.pts.length), none = series.filter(x => !x.pts.length);
        chart = !withPts.length ? `<div class="yz-empty muted">${esc(t(st.from || st.to ? 'ms_noRecPer' : 'ms_noRec'))}</div>` : withPts.length <= 4
          ? PC.lineChart(withPts, {band, unit, title: DPLogic.measName(it), key: 'msc_' + it.id, range: 'all', ranges: ['all'], headLabel: t('ms_monthAvgTag')}) + `<div class="ms-links"><span class="muted sm">${esc(t('ms_seeBlocks'))}</span>${withPts.map(x => `<button type="button" class="chip" data-gs="${esc(x.s)}">${esc(x.name)}</button>`).join('')}</div>`
          : `<div class="mgrid ms-small">${withPts.map(x => `<div class="ms-one"><button type="button" class="linkbtn" data-gs="${esc(x.s)}">${esc(x.name)}</button>${PC.lineChart([x], {band, unit, key: 'msc_' + it.id, h: 96, noBandTitle: true, range: 'all', ranges: ['all'], headLabel: t('ms_monthAvgTag')})}</div>`).join('')}</div>`;
        if (none.length) chart += `<p class="muted sm">${esc(t(st.from || st.to ? 'ms_noRecPer' : 'ms_noRec'))}: ${esc(none.map(x => x.name).join('、'))}</p>`;
      }
      body.innerHTML = `<div class="card ms-cmp">${tools}<p class="muted sm ms-how">${esc(t(st.view === 'bar' ? 'ms_barLead' : 'ms_lineLead'))}</p>${chart}</div>`;
      { const mi = $('[data-mitem]', body); if (mi) mi.onclick = e => { const b = e.target.closest('[data-it]'); if (b) { st.item = b.dataset.it; keep(); draw(); } }; }
      $('[data-mview]', body).onclick = e => { const b = e.target.closest('[data-v]'); if (b) { st.view = b.dataset.v; keep(); draw(); } };
      $$('[data-gs]', body).forEach(b => b.onclick = () => App.go('measure', {mode: 'one', site: b.dataset.gs}));
    }
    chips(); per(); load();
  }
  function readingSheet(r, site, block) {
    const items = App.settings.measureItems || [];
    // a reading already there: changed by people on 更改土壤记录, or by whoever filled it in during the first 10 minutes (the server checks the same)
    const srvMs = r && r.srv ? (r.srv.toMillis ? r.srv.toMillis() : +new Date(r.srv)) : 0;
    const canChange = !r || App.feat('soilEdit') || (r.by === App.user.uid && srvMs && Date.now() - srvMs < 10 * 6e4 && (App.access.soilEdit || {}).own !== false);
    const s = sheet({title: r ? t('editReading') : t('addReading'), sub: App.siteName(site), body: `<div class="grid2">
      <label class="field"><span>${esc(t('block'))}<em>*</em></span><select name="block">${App.blocksOf(site).map(b => `<option value="${esc(b.id)}"${b.id === (r ? r.block : block) ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
      <label class="field"><span>${esc(t('date'))}</span><input type="date" name="date" value="${esc(r ? r.date : DP.today())}" max="${DP.today()}"></label>
      ${items.map(i => `<label class="field"><span>${esc(DPLogic.measName(i))}${i.unit ? ` (${esc(i.unit)})` : ''}</span><input type="number" step="any" inputmode="decimal" name="v_${esc(i.id)}" value="${esc(r && r.values && r.values[i.id] != null ? r.values[i.id] : '')}" placeholder="${i.min != null || i.max != null ? esc(`${i.min ?? '…'}–${i.max ?? '…'}`) : ''}"></label>`).join('')}</div>
      <label class="field"><span>${esc(t('note'))}</span><input name="note" value="${esc(r ? r.note || '' : '')}"></label></div>
      ${r ? `${PC.photos(r, {add: canChange, del: canChange, col: 'measurements', id: r.id})}${DPRainLog.videoHtml(r)}` : '<div data-med></div>'}`,
      foot: `${r && App.feat('soilDel') ? `<button class="btn ghost danger" data-del aria-label="${esc(t('delete'))}">${icon('trash')}</button>` : ''}<button class="btn ghost" data-x>${esc(t(canChange ? 'cancel' : 'close'))}</button>${canChange ? `<button class="btn primary" data-ok>${esc(t('save'))}</button>` : ''}`});
    if (r) PC.wirePhotos(s.el, r, {col: 'measurements', id: r.id});
    const pick = r ? null : DPRainLog.mediaPick(() => paintMed(), {col: 'measurements', sec: 10});
    const paintMed = () => { const b = s.q('[data-med]'); if (b && pick) { b.innerHTML = pick.html(); pick.wire(b); } }; paintMed();
    if (!canChange) { $$('.grid2 input,.grid2 select', s.el).forEach(x => { x.disabled = true; }); s.q('.grid2').insertAdjacentHTML('beforebegin', `<div class="note">${icon('lock')}<span>${esc(t('sp_noChange'))}</span></div>`); }
    if (!App.blocksOf(site).length && s.q('[data-ok]')) { s.q('[data-ok]').disabled = true; s.q('.grid2').insertAdjacentHTML('beforebegin', `<div class="warnrow">${icon('alert')}<span>${esc(t('needBlocksFirst'))}</span></div>`); }
    if (s.q('[data-ok]')) s.q('[data-ok]').onclick = async () => {
      const values = {}; let any = false;
      items.forEach(i => { const v = s.q(`[name="v_${i.id}"]`).value; if (v !== '') { values[i.id] = +v; any = true; } });
      if (!any) return toast(t('enterAField'), true);
      const d = {site, block: s.q('[name=block]').value, date: s.q('[name=date]').value || DP.today(), values, note: s.q('[name=note]').value.trim()};
      // a reading that was cleared is removed (a merge would keep the old number)
      if (r) { for (const k of Object.keys(r.values || {})) if (!(k in values)) values[k] = DPStore.del(); await DPStore.set('measurements', r.id, {...d, values}); } else { if (pick && pick.waiting) await pick.waiting; const id = DP.newId(); await pick.save(id, files => DPStore.set('measurements', id, {...d, by: App.user.uid, at: Date.now(), srv: DPStore.serverNow(), ...files})); }
      const bad = items.filter(i => values[i.id] != null && ((i.min != null && i.min !== '' && values[i.id] < +i.min) || (i.max != null && i.max !== '' && values[i.id] > +i.max)));
      App.audit('measure', d.block, {date: d.date}); s.close(); toast(bad.length ? t('savedOutOfRange') : t('saved'), !!bad.length);
    };
    const d = s.q('[data-del]'); if (d) d.onclick = async () => { if (await ask(t('deleteReadingAsk'), {danger: true, ok: t('delete')})) { await DPStore.set('measurements', r.id, {deleted: true, deletedAt: Date.now(), deletedBy: App.user.uid}); s.close(); } };
  }
  App.readingSheet = readingSheet;
})();
