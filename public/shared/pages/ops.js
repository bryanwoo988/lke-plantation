// Store (fertiliser, sprays and other stock per garden) and field measurements (soil pH, EC… per block).
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, pill, empty, ask} = DPUI;
  const L = DPLogic;
  const unitName = u => ['bag', 'kg', 'L', 'bottle', 'pack', 'g', 'ml'].includes(u) ? t('u_' + u) : u;
  window.unitName = unitName;

  // ---------- store ----------
  App.page('stock', {title: 'nav_stock', icon: 'box', perm: 'stock', render(el, p) {
    const st = {tab: p.tab || 'bal', month: PC.monthOf(), site: ''};
    let moves = [];
    el.innerHTML = DPUI.mtitle(t('nav_stock')) + `<div class="pagehead"><p>${esc(t('stockLead'))}</p><div class="row"><button class="btn line" data-items>${icon('settings')}${esc(t('stockItems'))}</button><button class="btn soft" data-out>${icon('minus')}${esc(t('stockOut'))}</button><button class="btn primary" data-in>${icon('plus')}${esc(t('stockIn'))}</button></div></div>
      <div class="toolbar"><div class="seg" data-tabs><button data-t="bal">${esc(t('balance'))}</button><button data-t="moves">${esc(t('movements'))}</button></div><span data-mo></span>${App.siteSel('', {all: true})}</div><div data-body></div>`;
    $('[data-tabs]', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { st.tab = b.dataset.t; draw(); } };
    $('select[data-site]', el).onchange = e => { st.site = e.target.value; draw(); };
    $('[data-in]', el).onclick = () => moveSheet('in', st.site); $('[data-out]', el).onclick = () => moveSheet('out', st.site);
    $('[data-items]', el).onclick = () => itemsSheet();
    App.watch('stockMoves', {}, l => { moves = l.filter(x => !x.deleted); draw(); });
    App.onData(draw);
    function draw() {
      $$('[data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === st.tab));
      $('[data-mo]', el).innerHTML = st.tab === 'moves' ? PC.monthSel(st.month) : '';
      const mo = $('[data-month]', el); if (mo) mo.onchange = e => { st.month = e.target.value; draw(); };
      const items = App.stockItems;
      if (!items.length) { $('[data-body]', el).innerHTML = `<div class="card">${empty('box', t('noStockItems'), t('noStockItemsHint'), `<button class="btn primary" data-additem>${icon('plus')}${esc(t('addItem'))}</button>`)}</div>`; $('[data-additem]', el).onclick = () => itemSheet(null); return; }
      if (st.tab === 'bal') {
        const sites = st.site ? [st.site] : App.mySites();
        const bal = Object.fromEntries(sites.map(s => [s, L.stockBalance(moves, items, s)]));
        const total = L.stockBalance(moves.filter(m => sites.includes(m.site)), items);
        $('[data-body]', el).innerHTML = `<div class="card pad0"><div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('item'))}</th>${sites.length > 1 ? sites.map(s => `<th class="r">${esc(App.siteName(s))}</th>`).join('') : ''}<th class="r">${esc(sites.length > 1 ? t('total') : t('balance'))}</th></tr></thead>
          <tbody>${items.map(i => { const low = i.low != null && i.low !== '' && total[i.id] <= +i.low; return `<tr class="tap" data-item="${esc(i.id)}"><td><b>${esc(i.name)}</b><small class="muted block">${esc(t('k_' + (i.kind || 'other')))} · ${esc(unitName(i.unit || ''))}${i.low ? ' · ' + esc(t('lowAt', {n: i.low, u: unitName(i.unit || '')})) : ''}</small></td>${sites.length > 1 ? sites.map(s => `<td class="r num ${bal[s][i.id] < 0 ? 'bad' : ''}">${fmt.n(bal[s][i.id] || 0)}</td>`).join('') : ''}<td class="r num"><b class="${low ? 'bad' : ''}">${fmt.n(total[i.id] || 0)}</b>${low ? ` ${pill(t('lowStock'), 'red')}` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>
          <p class="muted sm">${esc(App.settings.autoDeduct ? t('autoDeductOn') : t('autoDeductOff'))}</p>`;
        $$('[data-item]', el).forEach(r => r.onclick = () => itemSheet(items.find(x => x.id === r.dataset.item)));
      } else {
        const [a, b] = PC.monthRange(st.month);
        const l = moves.filter(m => m.date >= a && m.date <= b && (!st.site || m.site === st.site)).sort((x, y) => (y.date || '').localeCompare(x.date || '') || y.at - x.at);
        $('[data-body]', el).innerHTML = l.length ? `<div class="card pad0"><div class="list">${l.map(m => { const i = items.find(x => x.id === m.item) || {name: '?'}; return `<div class="li"><span class="l-ic ${m.dir === 'in' ? 'green' : 'amber'}">${icon(m.dir === 'in' ? 'download' : 'upload')}</span>
          <span class="l-main"><b>${esc(i.name)} · ${m.dir === 'in' ? '+' : '−'}${fmt.n(m.qty)} ${esc(unitName(i.unit || ''))}</b><small>${esc(App.siteName(m.site))} · ${esc(fmt.date(m.date))} · ${esc(App.userName(m.by))}${m.task ? ' · ' + esc(t('fromTask')) : ''}${m.note ? ' · ' + esc(m.note) : ''}</small></span>
          <span class="l-end">${m.task ? `<a class="btn sm ghost ico" href="#/task?id=${esc(m.task)}">${icon('tasks')}</a>` : ''}<button class="btn sm ghost ico" data-delm="${esc(m.id)}">${icon('trash')}</button></span></div>`; }).join('')}</div></div>` : `<div class="card">${empty('box', t('noMoves'))}</div>`;
        $$('[data-delm]', el).forEach(b => b.onclick = async () => { if (await ask(t('deleteMoveAsk'), {danger: true, ok: t('delete')})) { await DPStore.set('stockMoves', b.dataset.delm, {deleted: true}); App.audit('stockMoveDelete', b.dataset.delm); } });
      }
    }
  }});
  function moveSheet(dir, site) {
    if (!App.stockItems.length) return itemSheet(null);
    const s = sheet({title: t(dir === 'in' ? 'stockIn' : 'stockOut'), body: `<div class="grid2">
      <label class="field"><span>${esc(t('item'))}</span><select name="item">${App.stockItems.map(i => `<option value="${esc(i.id)}">${esc(i.name)} (${esc(unitName(i.unit || ''))})</option>`).join('')}</select></label>
      <label class="field"><span>${esc(t('quantity'))}<em>*</em></span><input name="qty" type="number" min="0" step="any" inputmode="decimal"></label>
      <label class="field"><span>${esc(t('site'))}</span>${App.siteSel(site || App.site())}</label>
      <label class="field"><span>${esc(t('date'))}</span><input name="date" type="date" value="${DP.today()}"></label></div>
      <label class="field"><span>${esc(t('note'))}</span><input name="note" placeholder="${esc(t(dir === 'in' ? 'stockInNotePh' : 'stockOutNotePh'))}"></label>`, foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
    s.q('[data-ok]').onclick = async () => {
      const qty = +s.q('[name=qty]').value; if (!(qty > 0)) return toast(t('enterQty'), true);
      const d = {item: s.q('[name=item]').value, dir, qty, site: s.q('select[data-site]').value, date: s.q('[name=date]').value || DP.today(), note: s.q('[name=note]').value.trim(), by: App.user.uid, at: Date.now()};
      await DPStore.add('stockMoves', d); App.audit('stock' + (dir === 'in' ? 'In' : 'Out'), d.item, {qty, site: d.site}); s.close(); toast(t('saved'));
    };
  }
  function itemsSheet() {
    const s = sheet({title: t('stockItems'), wide: true, body: `<div class="list">${App.stockItems.map(i => `<button class="li tap" data-i="${esc(i.id)}"><span class="l-ic brand">${icon(i.kind === 'pesticide' ? 'spray' : i.kind === 'fertilizer' ? 'leaf' : 'box')}</span><span class="l-main"><b>${esc(i.name)}</b><small>${esc(t('k_' + (i.kind || 'other')))} · ${esc(unitName(i.unit || ''))}${i.recipe ? ' · ' + esc(t('hasRecipe')) : ''}</small></span>${icon('chevR')}</button>`).join('') || empty('box', t('noStockItems'))}</div>`,
      foot: `<button class="btn ghost" data-x>${esc(t('close'))}</button><button class="btn primary" data-add>${icon('plus')}${esc(t('addItem'))}</button>`});
    s.q('[data-add]').onclick = () => { s.close(); itemSheet(null); };
    $$('[data-i]', s.el).forEach(b => b.onclick = () => { s.close(); itemSheet(App.stockItems.find(x => x.id === b.dataset.i)); });
  }
  function itemSheet(i) {
    const units = App.settings.units || [];
    const s = sheet({title: i ? i.name : t('addItem'), body: `<div class="grid2">
      <label class="field"><span>${esc(t('itemName'))}<em>*</em></span><input name="name" value="${esc(i ? i.name : '')}" placeholder="${esc(t('itemNamePh'))}"></label>
      <label class="field"><span>${esc(t('kind'))}</span><select name="kind">${['fertilizer', 'pesticide', 'other'].map(k => `<option value="${k}"${(i ? i.kind : 'fertilizer') === k ? ' selected' : ''}>${esc(t('k_' + k))}</option>`).join('')}</select></label>
      <label class="field"><span>${esc(t('unit'))}</span><select name="unit">${[...new Set([...units, ...(i && i.unit ? [i.unit] : [])])].map(u => `<option value="${esc(u)}"${i && i.unit === u ? ' selected' : ''}>${esc(unitName(u))}</option>`).join('')}</select></label>
      <label class="field"><span>${esc(t('lowAlert'))}</span><input name="low" type="number" min="0" step="any" value="${esc(i && i.low != null ? i.low : '')}" placeholder="${esc(t('optional'))}"></label></div>
      <label class="field"><span>${esc(t('recipe'))}</span><textarea name="recipe" placeholder="${esc(t('recipePh'))}">${esc(i ? i.recipe || '' : '')}</textarea><small>${esc(t('recipeHint'))}</small></label>`,
      foot: `${i ? `<button class="btn ghost danger" data-del>${icon('trash')}</button>` : ''}<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
    s.q('[data-ok]').onclick = async () => {
      const name = s.q('[name=name]').value.trim(); if (!name) return toast(t('enterName'), true);
      const lowV = s.q('[name=low]').value;
      const d = {name, kind: s.q('[name=kind]').value, unit: s.q('[name=unit]').value, low: lowV === '' ? null : +lowV, recipe: s.q('[name=recipe]').value.trim()};
      const id = i ? i.id : await DPStore.add('stockItems', d); if (i) await DPStore.set('stockItems', i.id, d);
      App.audit('stockItemSave', id, {name}); s.close(); toast(t('saved'));
    };
    const d = s.q('[data-del]'); if (d) d.onclick = async () => { if (await ask(t('deleteItemAsk', {n: i.name}), {danger: true, ok: t('delete')})) { await DPStore.set('stockItems', i.id, {deleted: true}); App.audit('stockItemDelete', i.id, {name: i.name}); s.close(); } };
  }

  // ---------- measurements ----------
  App.page('measure', {title: 'nav_measure', icon: 'gauge', perm: 'measure', render(el, p) {
    const st = {site: p.site || App.site(), block: p.block || '', item: ''};
    let list = [], un = null;
    el.innerHTML = DPUI.mtitle(t('nav_measure')) + `<div class="pagehead"><p>${esc(t('measureLead'))}</p><button class="btn primary" data-add>${icon('plus')}${esc(t('addReading'))}</button></div>
      <div class="toolbar">${App.siteSel(st.site)}<select data-block></select></div><div data-body></div>`;
    $('[data-add]', el).onclick = () => readingSheet(null, st.site, st.block);
    PC.wireSite(el, s => { st.site = s; st.block = ''; load(); });
    $('[data-block]', el).onchange = e => { st.block = e.target.value; draw(); };
    function load() { if (un) un(); un = App.watch('measurements', {where: [['site', '==', st.site]], order: ['date', 'desc'], limit: 400}, l => { list = l.filter(x => !x.deleted); draw(); }); }
    App.onData(draw);
    function draw() {
      const items = App.settings.measureItems || [], blocks = App.blocksOf(st.site);
      $('[data-block]', el).innerHTML = `<option value="">${esc(t('allBlocks'))}</option>${blocks.map(b => `<option value="${esc(b.id)}"${b.id === st.block ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}`;
      if (!items.length) { $('[data-body]', el).innerHTML = `<div class="card">${empty('gauge', t('noMeasureItems'), t('noMeasureItemsHint'), App.can('settings') ? `<a class="btn primary" href="#/settings?tab=measure">${esc(t('nav_settings'))}</a>` : '')}</div>`; return; }
      const bad = PC.badBlocks(list);
      const rows = list.filter(r => !st.block || r.block === st.block);
      const bs = st.block ? blocks.filter(b => b.id === st.block) : blocks;
      const out = (it, v) => v != null && v !== '' && ((it.min != null && it.min !== '' && +v < +it.min) || (it.max != null && it.max !== '' && +v > +it.max));
      $('[data-body]', el).innerHTML = `${Object.keys(bad).length ? `<div class="warnrow">${icon('alert')}<span>${esc(t('blocksOutOfRange', {b: Object.keys(bad).map(App.blockName).join('、')}))}</span></div>` : ''}
        <div class="mgrid">${items.map(it => { const series = bs.map(b => ({name: b.name, pts: list.filter(r => r.block === b.id && r.values && r.values[it.id] != null && r.values[it.id] !== '').map(r => ({x: Date.parse(r.date), y: +r.values[it.id]}))})).filter(x => x.pts.length);
          return `<div class="card"><div class="card-h"><h3>${esc(it.name)}${it.unit ? ` <small class="muted">${esc(it.unit)}</small>` : ''}</h3>${it.min != null || it.max != null ? `<span class="pill sm">${esc(t('normalRange'))} ${it.min ?? '…'}–${it.max ?? '…'}</span>` : ''}</div>${series.length ? PC.lineChart(series, {band: {min: it.min, max: it.max}, h: 190, unit: it.unit || ''}) : `<p class="muted">${esc(t('noData'))}</p>`}</div>`; }).join('')}</div>
        <div class="card pad0"><div class="card-h pad"><h3>${icon('list')}${esc(t('readings'))}</h3></div>${rows.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>${esc(t('date'))}</th><th>${esc(t('block'))}</th>${items.map(i => `<th class="r">${esc(i.name)}</th>`).join('')}<th>${esc(t('by'))}</th></tr></thead><tbody>${rows.slice(0, 200).map(r => `<tr class="tap" data-r="${esc(r.id)}"><td class="num">${esc(fmt.date(r.date))}</td><td>${esc(App.blockName(r.block) || '—')}</td>${items.map(i => { const v = (r.values || {})[i.id]; return `<td class="r num ${out(i, v) ? 'bad' : ''}">${v == null || v === '' ? '—' : esc(v)}</td>`; }).join('')}<td>${esc(App.userName(r.by))}</td></tr>`).join('')}</tbody></table></div>` : empty('gauge', t('noReadings', {s: App.siteName(st.site)}))}</div>`;
      $$('[data-r]', el).forEach(r => r.onclick = () => readingSheet(list.find(x => x.id === r.dataset.r), st.site));
    }
    load();
  }});
  function readingSheet(r, site, block) {
    const items = App.settings.measureItems || [];
    const s = sheet({title: r ? t('editReading') : t('addReading'), sub: App.siteName(site), body: `<div class="grid2">
      <label class="field"><span>${esc(t('block'))}<em>*</em></span><select name="block">${App.blocksOf(site).map(b => `<option value="${esc(b.id)}"${b.id === (r ? r.block : block) ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
      <label class="field"><span>${esc(t('date'))}</span><input type="date" name="date" value="${esc(r ? r.date : DP.today())}" max="${DP.today()}"></label>
      ${items.map(i => `<label class="field"><span>${esc(i.name)}${i.unit ? ` (${esc(i.unit)})` : ''}</span><input type="number" step="any" inputmode="decimal" name="v_${esc(i.id)}" value="${esc(r && r.values && r.values[i.id] != null ? r.values[i.id] : '')}" placeholder="${i.min != null || i.max != null ? esc(`${i.min ?? '…'}–${i.max ?? '…'}`) : ''}"></label>`).join('')}</div>
      <label class="field"><span>${esc(t('note'))}</span><input name="note" value="${esc(r ? r.note || '' : '')}"></label>`,
      foot: `${r ? `<button class="btn ghost danger" data-del>${icon('trash')}</button>` : ''}<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('save'))}</button>`});
    if (!App.blocksOf(site).length) { s.q('[data-ok]').disabled = true; s.q('.grid2').insertAdjacentHTML('beforebegin', `<div class="warnrow">${icon('alert')}<span>${esc(t('needBlocksFirst'))}</span></div>`); }
    s.q('[data-ok]').onclick = async () => {
      const values = {}; let any = false;
      items.forEach(i => { const v = s.q(`[name="v_${i.id}"]`).value; if (v !== '') { values[i.id] = +v; any = true; } });
      if (!any) return toast(t('enterAField'), true);
      const d = {site, block: s.q('[name=block]').value, date: s.q('[name=date]').value || DP.today(), values, note: s.q('[name=note]').value.trim()};
      if (r) await DPStore.set('measurements', r.id, {...d, values}); else await DPStore.add('measurements', {...d, by: App.user.uid, at: Date.now()});
      const bad = items.filter(i => values[i.id] != null && ((i.min != null && i.min !== '' && values[i.id] < +i.min) || (i.max != null && i.max !== '' && values[i.id] > +i.max)));
      if (bad.length) App.notify(App.mgmtIds(), 'measureOut', {b: App.blockName(d.block), s: App.siteName(site), i: bad.map(i => i.name).join('、'), page: 'measure', params: {site, block: d.block}});
      App.audit('measure', d.block, {date: d.date}); s.close(); toast(bad.length ? t('savedOutOfRange') : t('saved'), !!bad.length);
    };
    const d = s.q('[data-del]'); if (d) d.onclick = async () => { if (await ask(t('deleteReadingAsk'), {danger: true, ok: t('delete')})) { await DPStore.set('measurements', r.id, {deleted: true}); s.close(); } };
  }
  App.readingSheet = readingSheet;
})();
