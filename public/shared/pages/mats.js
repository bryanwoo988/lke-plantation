// 用料 on a task: the fertiliser / sprays used (several items, each with an amount). Optional per template
// (任务模板 > 用料). It can be set when the task is made (the plan) and added or changed after the work.
// Once the task is done the 用料 is written to 用量记录 as stock-out records (so it counts in both store modes),
// one record per day per item for every day of the task. The amount is either one day's amount (每天的量,
// Bryan's boss writes it that way) or the total for the whole task (整段总量, split evenly over the days).
// The records are linked to the task and rewritten together whenever the 用料 changes, so nothing counts twice.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt} = DPUI;
  const L = DPLogic;
  const S = () => DPStore;
  const me = () => App.user.uid;
  const itemOf = id => App.stockItems.find(x => x.id === id);
  const unitOf = id => { const i = itemOf(id); return i && i.unit ? (window.unitName ? unitName(i.unit) : i.unit) : ''; };
  const EACH_KEY = 'dp.matsEach';
  const lastEach = () => DP.ls.get(EACH_KEY) === 'total' ? 'total' : 'day';

  // the last day counted: the day the work was done (if before the due date), else the due date
  const endOf = tk => { const due = L.dueOf(tk), done = tk.doneDate || ''; const e = done && done < due ? done : due; return e < tk.date ? tk.date : e; };
  const daysOf = (from, to) => { const out = []; for (let d = from; d <= to && out.length < L.MAX_DAYS; d = DP.addDays(d, 1)) out.push(d); return out; };
  const clean = mats => (mats || []).filter(m => m && m.item && Number(m.qty) > 0).map(m => ({item: m.item, qty: Number(m.qty)}));
  const r3 = n => Math.round(n * 1000) / 1000;
  const oneDay = tk => !!tk && !!tk.date && L.dueOf(tk) <= tk.date;   // planned for one day (not: finished on its first day)
  const eachOf = (tk, each) => each === 'total' && !oneDay(tk) ? 'total' : 'day';
  const roundsOf = tk => Math.max(1, Math.min(9, Math.round(Number(tk && tk.rounds) || 1)));   // 一天几轮; old orders = 1
  // the records for a task: per day, per item; a total is split evenly and the last day takes what rounding left
  function rowsOf(tk, mats, each) {
    each = eachOf(tk, each);
    const ds = daysOf(tk.date, endOf(tk)), n = ds.length;
    return ds.flatMap((d, i) => clean(mats).map(m => {
      if (each !== 'total') return {item: m.item, qty: r3(m.qty * roundsOf(tk)), date: d};   // 一轮的量 × 轮数; 整段总量 is not multiplied
      const per = Math.floor(m.qty / n * 1000) / 1000;   // rounded down, so the last day (which takes the rest) is never below the others
      return {item: m.item, qty: i === n - 1 ? r3(m.qty - per * (n - 1)) : per, date: d};
    })).filter(r => r.qty > 0);
  }
  // "每轮 2 升 × 2 轮 = 一天 4 升", "… × 6 天 = 24 升", or the old lines when there is one round
  function lineOf(q, u, days, each, rounds) {
    if (each === 'total') return days > 1 ? t('matLineTotal', {q: fmt.n(q, 3), d: days, s: fmt.n(r3(q / days), 3), u}) : t('matEach_total');
    if (rounds > 1) return days > 1 ? t('matLineRoundDays', {q: fmt.n(q, 3), r: rounds, d: days, s: fmt.n(r3(q * rounds * days), 3), u}) : t('matLineRound', {q: fmt.n(q, 3), r: rounds, s: fmt.n(r3(q * rounds), 3), u});
    return days > 1 ? t('matLineDay', {q: fmt.n(q, 3), d: days, s: fmt.n(r3(q * days), 3), u}) : '';
  }
  const isDone = tk => ['submitted', 'approved'].includes(tk.status);
  const text = (mats, each, rounds = 1, tk = null) => (tk && (each = eachOf(tk, each)), 0) || clean(mats).map(m => `${L.itemName(itemOf(m.item) || {name: '?'})} ${fmt.n(m.qty, 3)} ${unitOf(m.item)}`.trim()).join('、') + (clean(mats).length ? ` (${each !== 'total' && rounds > 1 ? t('matEach_round', {r: rounds}) : t(each === 'total' ? 'matEach_total' : 'matEach_day')})` : '');

  // take the task's old records out of 用量记录 (kept as deleted, like any removed record)
  async function unwrite(tk) {
    await Promise.all((tk.matMoves || []).map(id => S().set('stockMoves', id, {deleted: true}).catch(() => {})));
  }
  async function write(tk, mats, each) {
    await unwrite(tk);
    const note = App.typeName(tk.type), at = Date.now();
    return Promise.all(rowsOf(tk, mats, each).map(r => S().add('stockMoves', {item: r.item, dir: 'out', qty: r.qty, site: tk.site, block: tk.block || null, date: r.date, task: tk.id, note, src: 'task', by: me(), at, rv: 2})));
  }
  // save the 用料 on the task; when the task is done, 用量记录 follows. log = keep the change in the task's history
  async function save(tk, mats, each, {log = false, extra = {}, rounds} = {}) {
    const m = clean(mats), e = eachOf({...tk, ...extra}, each);
    if (rounds != null) { extra = {...extra, rounds: roundsOf({rounds})}; }
    remember(tk.type, m, e, roundsOf({...tk, ...extra}));
    const patch = {mats: m, matsEach: e, matsAt: S().serverNow(), ...extra};
    const done = isDone({...tk, ...extra});
    if (done) patch.matMoves = m.length ? await write({...tk, ...extra}, m, e) : (await unwrite(tk), []);
    // the single amount taken out when the task was approved (自动扣库存) is replaced by the 用料 records, so it doesn't count twice
    if (done && m.length && tk.stockMove) { await S().set('stockMoves', tk.stockMove, {deleted: true}).catch(() => {}); patch.stockMove = S().del(); }
    if (log) {
      const from = text(tk.mats, tk.matsEach, roundsOf(tk), tk), to = text(m, e, roundsOf({...tk, ...extra}), {...tk, ...extra});
      if (from !== to) patch.edits = {[DP.newId()]: {by: me(), byName: App.user.name, at: Date.now(), from: {mats: from || null}, to: {mats: to || '—'}}};
    }
    await S().set('tasks', tk.id, patch);
    return patch;
  }

  // recently used items (this phone) come first in the suggestions; the last 用料 per template can be copied
  const REC_KEY = 'dp.matsRecent', LAST_KEY = 'dp.matsLast', QTY_KEY = 'dp.matsQty';
  const lastQty = () => { try { return JSON.parse(DP.ls.get(QTY_KEY) || '{}'); } catch (e) { return {}; } };
  const recent = () => { try { return JSON.parse(DP.ls.get(REC_KEY) || '[]'); } catch (e) { return []; } };
  const lastOf = () => { try { return JSON.parse(DP.ls.get(LAST_KEY) || '{}'); } catch (e) { return {}; } };
  function remember(type, mats, each, rounds = 1) {
    const m = clean(mats); if (!m.length) return; rounds = roundsOf({rounds});
    DP.ls.set(REC_KEY, JSON.stringify([...new Set([...m.map(x => x.item), ...recent()])].slice(0, 40)));
    const l = lastOf(); l[type || '_'] = {mats: m, each, rounds}; l._any = {mats: m, each, rounds}; DP.ls.set(LAST_KEY, JSON.stringify(l));
    const lq = lastQty(); for (const x of m) lq[x.item] = {qty: x.qty, each, rounds}; DP.ls.set(QTY_KEY, JSON.stringify(lq));
  }
  // typed text → items: names that start with it, then contain it, then have its letters in order; each group A to Z.
  // Nothing typed → every item, A to Z (the list scrolls)
  const norm = x => String(x || '').toLowerCase().replace(/\s+/g, '');
  const byName = (a, b) => L.itemName(a.i).localeCompare(L.itemName(b.i), undefined, {numeric: true, sensitivity: 'base'});
  function suggest(q) {
    const names = (App.settings.names || {}).si || {};
    const all = App.stockItems.map(i => ({i, n: [L.itemName(i), i.name, i.alias, ...Object.values(names[i.id] || {})].filter(x => typeof x === 'string' && x.trim()).map(norm).join('|')}));
    q = norm(q);
    if (!q) return all.sort(byName).map(x => x.i);
    const sub = (n, q2) => { let k = 0; for (const c of n) if (c === q2[k]) k++; return k === q2.length; };
    return all.map(x => ({i: x.i, s: x.n.split('|').some(n => n.startsWith(q)) ? 0 : x.n.includes(q) ? 1 : sub(x.n, q) ? 2 : 9}))
      .filter(x => x.s < 9).sort((a, b) => a.s - b.s || byName(a, b)).slice(0, 40).map(x => x.i);
  }
  const kindFor = type => type === 'spray' ? 'pesticide' : type === 'fertilize' ? 'fertilizer' : 'other';
  // a new item typed here: name filled in, pick its kind and unit, saved to the store's item list
  function newItemSheet(name, type) {
    return new Promise(res => {
      const kinds = App.settings.stockKinds || ['fertilizer', 'pesticide', 'other'], units = App.settings.units || [];
      let kind = kinds.includes(kindFor(type)) ? kindFor(type) : kinds[0], unit = units[0] || '';
      const s = DPUI.sheet({title: t('addItem'), body: `<label class="field"><span>${esc(t('itemName'))}<em>*</em></span><input name="n" value="${esc(name)}" autocomplete="off"></label>
        <label class="field"><span>${esc(t('itemAlias'))}</span><input name="a" autocomplete="off" placeholder="${esc(t('itemAliasPh'))}"></label>
        <div class="field"><span>${esc(t('kind'))}</span><div class="chips wrap" data-k>${kinds.map(k => `<button type="button" class="chip ${k === kind ? 'on' : ''}" data-v="${esc(k)}">${esc(window.stockKindName ? stockKindName(k) : k)}</button>`).join('')}</div></div>
        <div class="field"><span>${esc(t('unit'))}</span><div class="chips wrap" data-u>${units.map(u => `<button type="button" class="chip ${u === unit ? 'on' : ''}" data-v="${esc(u)}">${esc(window.unitName ? unitName(u) : u)}</button>`).join('')}</div></div>`,
        foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-save>${esc(t('save'))}</button>`, onClose: () => res(null)});
      const pick = (sel, set) => s.q(sel).onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; set(b.dataset.v); $$('[data-v]', s.q(sel)).forEach(x => x.classList.toggle('on', x === b)); };
      pick('[data-k]', v => { kind = v; }); pick('[data-u]', v => { unit = v; });
      s.q('[data-save]').onclick = async e => {
        const n = s.q('[name=n]').value.trim(); if (!n) return DPUI.toast(t('enterName'), true);
        const same = App.stockItems.find(x => norm(x.name) === norm(n)); if (same) { res(same.id); return s.close(); }
        const btn = e.currentTarget; btn.disabled = true;
        try { const alias = s.q('[name=a]').value.trim(); const id = await S().add('stockItems', {name: n, kind, unit, low: null, recipe: '', ...(alias ? {alias} : {})}); App.audit('stockItemSave', id, {name: n});
          App.stockItems = [...App.stockItems, {id, name: n, kind, unit}]; res(id); s.close(); }
        catch (er) { btn.disabled = false; DPUI.toast(t('saveFail'), true); }
      };
    });
  }

  // the 用料 box: rows of item + amount (type a few letters and pick), the 每天的量 / 整段总量 switch, a line per item
  // that shows the sum, and 复制上次配方. ctx() gives {days, blocks} so the lines follow the dates and blocks on the form.
  function editor(box, init = {}, ctx = () => ({days: 1, blocks: 1})) {
    const st = {mats: (init.mats || []).map(m => ({...m})), each: init.each || lastEach(), rounds: roundsOf(init)}, r0 = roundsOf(init);
    const eff = () => { const d = ctx().days; return (init.planned1 != null ? !init.planned1 : d > 1) && st.each === 'total' ? 'total' : 'day'; };
    if (!st.mats.length) st.mats.push({item: '', qty: ''});
    const canAdd = App.can('stock');
    const nameOf = id => { const i = itemOf(id); return i ? L.itemName(i) : ''; };
    const last = () => { const l = lastOf(); return l[init.type || '_'] || l._any || null; };
    const draw = () => {
      const {days} = ctx(), lp = last();
      box.innerHTML = `<div class="field matsbox"><span>${esc(t('f_mats'))}${init.req ? '<em>*</em>' : ` <small class="muted">${esc(t('optional'))}</small>`}</span>
        ${App.stockItems.length || canAdd ? `${days > 1 ? `<div class="seg full" data-each><button type="button" data-e="day" class="${st.each === 'day' ? 'on' : ''}">${esc(t('matEach_day'))}</button><button type="button" data-e="total" class="${st.each === 'total' ? 'on' : ''}">${esc(t('matEach_total'))}</button></div>` : ''}
          <div class="mrounds"><span><b>${esc(t('matRounds'))}</b><small class="muted">${esc(t(eff() === 'total' ? 'matRoundsTotal' : st.rounds > 1 ? 'matRoundsHint' : 'matRoundsOne'))}</small></span>
            <span class="stepper"><button type="button" data-rd="-1" aria-label="-" ${st.rounds <= 1 ? 'disabled' : ''}>${icon('minus')}</button><b class="num">${st.rounds}</b><button type="button" data-rd="1" aria-label="+" ${st.rounds >= 9 ? 'disabled' : ''}>${icon('plus')}</button></span></div>
          <div class="stack sm mrows">${st.mats.map((m, i) => `<div class="mrow" data-i="${i}"><div class="row nowrap"><span class="mname"><input data-mn value="${esc(m.item ? nameOf(m.item) : m.text || '')}" placeholder="${esc(t('matNamePh'))}" autocomplete="off" aria-label="${esc(t('item'))}"><span class="msug" hidden></span></span>
            <span class="inwrap mqty"><input data-mq type="number" inputmode="decimal" step="any" min="0" value="${esc(m.qty ?? '')}" placeholder="${esc(t(eff() === 'total' ? 'matUseTotal' : st.rounds > 1 ? 'matUseRound' : 'matUseDay'))}" aria-label="${esc(t('quantity'))}"><b class="post">${esc(unitOf(m.item))}</b></span>
            <button type="button" class="iconbtn sm" data-mrm aria-label="${esc(t('delete'))}">${icon('x')}</button></div><small class="muted" data-mline></small></div>`).join('')}</div>
          <div class="row"><button type="button" class="btn sm line" data-madd>${icon('plus')}${esc(t('matsAdd'))}</button>${lp ? `<button type="button" class="btn sm soft" data-mcopy>${icon('copy')}${esc(t('matsCopy'))}</button>` : ''}</div>
          <small class="muted" data-mprev></small>`
        : `<div class="note">${icon('info')}<span>${esc(t('matNoItems'))}</span></div>`}</div>`;
      lines();
    };
    // "每天 2 升 × 6 天 = 12 升" or "共 12 升 ÷ 6 天 = 每天 2 升"; then how many records will be made
    const lines = () => {
      const {days, blocks} = ctx();
      $$('.mrow', box).forEach(r => {
        const m = st.mats[+r.dataset.i], q = Number(m.qty), u = unitOf(m.item), out = $('[data-mline]', r);
        const lq = m.item && !(q > 0) ? lastQty()[m.item] : null;
        out.innerHTML = lq ? `<button type="button" class="linkbtn" data-mlast="${esc(String(lq.qty))}" data-mlr="${esc(String(lq.each === 'total' ? 0 : lq.rounds || 1))}">${esc(t(lq.each === 'total' ? 'matLastTotal' : (lq.rounds || 1) > 1 ? 'matLastRound' : 'matLastDay', {q: fmt.n(lq.qty, 3), u, r: lq.rounds || 1}))}</button>`
          : esc(m.item && q > 0 ? lineOf(q, u, days, eff(), st.rounds) + (init.done && st.rounds !== r0 && eff() !== 'total' ? ' ' + t('matWas', {a: fmt.n(r3(q * r0 * days), 3), u}) : '') : '');
      });
      const k = clean(st.mats).length, pv = $('[data-mprev]', box);
      if (pv) pv.textContent = k ? t('matPrev', {d: days, k, n: days * k * Math.max(1, blocks)}) + (blocks > 1 ? ' ' + t('matPrevBlocks', {b: blocks}) : '') : '';
    };
    const setItem = (r, id) => { const m = st.mats[+r.dataset.i]; m.item = id; m.text = ''; $('[data-mn]', r).value = nameOf(id); $('.post', r).textContent = unitOf(id); hideSug(r); lines(); const q = $('[data-mq]', r); if (q && !q.value) q.focus(); };
    const hideSug = r => { const g = $('.msug', r); if (g) { g.hidden = true; g.innerHTML = ''; } };
    const showSug = r => {
      const inp = $('[data-mn]', r), q = inp.value.trim(), g = $('.msug', r), l = suggest(q);
      const exact = App.stockItems.some(i => norm(L.itemName(i)) === norm(q) || norm(i.name) === norm(q));
      g.innerHTML = l.map(i => `<button type="button" data-pick="${esc(i.id)}">${esc(L.itemName(i))}<small>${esc(unitOf(i.id))}</small></button>`).join('')
        + (q && !exact && canAdd ? `<button type="button" data-newi>${icon('plus')}${esc(t('matNewItem', {n: q}))}</button>` : '')
        + (q && !l.length && !canAdd ? `<span class="muted">${esc(t('matNoMatch'))}</span>` : '');
      g.hidden = !g.innerHTML;
    };
    box.addEventListener('input', e => {
      const r = e.target.closest('.mrow'); if (!r) return;
      const m = st.mats[+r.dataset.i];
      if (e.target.matches('[data-mq]')) { m.qty = e.target.value; lines(); }
      if (e.target.matches('[data-mn]')) {
        const v = e.target.value.trim(), hit = App.stockItems.find(i => norm(L.itemName(i)) === norm(v) || norm(i.name) === norm(v));
        m.item = hit ? hit.id : ''; m.text = hit ? '' : v; $('.post', r).textContent = unitOf(m.item); showSug(r); lines();
      }
    });
    // the list opens under the field and pushes the buttons down; on a phone the field moves to the top so the list
    // is not under the keyboard
    box.addEventListener('focusin', e => {
      const r = e.target.closest('.mrow'); if (!(r && e.target.matches('[data-mn]'))) return;
      showSug(r); const inp = e.target;
      if (window.matchMedia && matchMedia('(max-width:600px)').matches) setTimeout(() => { if (document.activeElement === inp && inp.scrollIntoView) inp.scrollIntoView({block: 'start', behavior: 'smooth'}); }, 320);
    });
    box.addEventListener('focusout', e => { const r = e.target.closest('.mrow'); if (r && e.target.matches('[data-mn]')) setTimeout(() => { if (!r.contains(document.activeElement)) hideSug(r); }, 180); });
    box.addEventListener('mousedown', e => { if (e.target.closest('.msug')) e.preventDefault(); });   // keep the box open while picking
    box.onclick = async e => {
      const pk = e.target.closest('[data-pick]'); if (pk) return setItem(pk.closest('.mrow'), pk.dataset.pick);
      const ml = e.target.closest('[data-mlast]'); if (ml) { const r = ml.closest('.mrow'), q = $('[data-mq]', r); q.value = ml.dataset.mlast; st.mats[+r.dataset.i].qty = ml.dataset.mlast; const lr = +ml.dataset.mlr; if (lr && lr !== st.rounds) { st.rounds = lr; draw(); } else lines(); return; }
      const ni = e.target.closest('[data-newi]');
      if (ni) { const r = ni.closest('.mrow'), id = await newItemSheet($('[data-mn]', r).value.trim(), init.type); if (id) { draw(); setItem($$('.mrow', box)[+r.dataset.i], id); } return; }
      const rd = e.target.closest('[data-rd]'); if (rd) { st.rounds = Math.max(1, Math.min(9, st.rounds + Number(rd.dataset.rd))); draw(); return; }
      const b = e.target.closest('[data-e]'); if (b) { st.each = b.dataset.e; DP.ls.set(EACH_KEY, st.each); draw(); return; }
      if (e.target.closest('[data-madd]')) { st.mats.push({item: '', qty: ''}); draw(); const s2 = $$('[data-mn]', box).pop(); if (s2) s2.focus(); return; }
      if (e.target.closest('[data-mcopy]')) { const lp = last(); if (!lp) return; st.mats = lp.mats.filter(m => itemOf(m.item)).map(m => ({...m})); if (!st.mats.length) st.mats.push({item: '', qty: ''}); st.each = lp.each === 'total' ? 'total' : 'day'; st.rounds = roundsOf(lp); draw(); DPUI.toast(t('matsCopied')); return; }
      const rm = e.target.closest('[data-mrm]'); if (rm) { st.mats.splice(+rm.closest('.mrow').dataset.i, 1); if (!st.mats.length) st.mats.push({item: '', qty: ''}); draw(); }
    };
    const halfMsg = () => { const m = st.mats.find(x => x.item && !(Number(x.qty) > 0)); if (m) return t('matNoQty', {n: nameOf(m.item)});
      return st.mats.some(x => !x.item && (Number(x.qty) > 0 || x.text)) ? t('matHalf') : ''; };
    draw();
    return {get: () => ({mats: clean(st.mats), each: eff(), rounds: st.rounds}), raw: () => ({mats: st.mats.map(m => ({...m})), each: st.each, rounds: st.rounds}), refresh: draw, update: lines,
      half: () => st.mats.some(m => (m.item && !(Number(m.qty) > 0)) || (!m.item && (Number(m.qty) > 0 || m.text))),
      // what a half-filled row still needs, naming the item where there is one ("D-shield still needs an amount")
      halfMsg,
      // on send: a red frame on every amount box still empty (or name box, for a row with no item), the page moves to the
      // first one and the message names the item; each frame goes once that box is filled in
      showHalf: () => {
        DPUI.toast(halfMsg(), true);
        let first = null;
        $$('.mrow', box).forEach(r => {
          const m = st.mats[+r.dataset.i], w = m.item && !(Number(m.qty) > 0) ? $('.mqty', r) : !m.item && (Number(m.qty) > 0 || m.text) ? $('.mname', r) : null;
          if (!w) return; w.classList.add('miss'); first = first || w;
          const inp = $('input', w), clear = () => { if (inp.value.trim() && (w.classList.contains('mqty') ? Number(inp.value) > 0 : true)) { w.classList.remove('miss'); inp.removeEventListener('input', clear); } };
          inp.addEventListener('input', clear);
        });
        if (first) { try { first.scrollIntoView({behavior: 'smooth', block: 'center'}); } catch (e) { first.scrollIntoView(); } setTimeout(() => { try { $('input', first).focus({preventScroll: true}); } catch (e) {} }, 380); }
      }};
  }

  // the 用料 card on a task page (management): what was used and whether it is in 用量记录 yet
  function card(tk, canEdit) {
    const ty = App.typeOf(tk.type), m = clean(tk.mats);
    if (L.mode(ty, 'mats') === 'off' && !m.length) return '';
    const days = daysOf(tk.date, endOf(tk)).length, total = eachOf(tk, tk.matsEach) === 'total';
    return `<div class="card"><div class="card-h"><h3>${esc(t('f_mats'))}</h3>${canEdit ? `<button class="btn sm soft" data-matedit>${icon('edit')}${esc(t(m.length ? 'edit' : 'matsAdd'))}</button>` : ''}</div>
      ${m.length ? `<div class="list">${m.map(x => { const i = itemOf(x.item) || {name: '?'}, u = unitOf(x.item);
        return `<div class="li"><span class="l-ic ${i.kind === 'pesticide' ? 'amber' : 'green'}">${icon(i.kind === 'pesticide' ? 'spray' : i.kind === 'fertilizer' ? 'leaf' : 'box')}</span><span class="l-main"><b>${esc(L.itemName(i))} · ${fmt.n(x.qty, 3)} ${esc(u)}</b>
          <small>${esc(lineOf(x.qty, u, days, total ? 'total' : 'day', roundsOf(tk)) || t('matEach_' + (total ? 'total' : 'day')))}</small></span></div>`; }).join('')}</div>
        <p class="muted sm">${esc(isDone(tk) ? t('matsWritten', {n: (tk.matMoves || []).length}) : t('matsLater'))}</p>`
      : `<p class="muted">${esc(t('matsNone'))}</p>`}</div>`;
  }
  function editSheet(tk) {
    const days = daysOf(tk.date, endOf(tk)).length;
    const s = DPUI.sheet({title: t('f_mats'), sub: App.typeName(tk.type), body: `<div data-med></div><p class="muted">${esc(t(isDone(tk) ? 'matsEditDone' : 'matsLater'))}</p>`,
      foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-save>${esc(t('save'))}</button>`});
    const ed = editor(s.q('[data-med]'), {type: tk.type, req: L.mode(App.typeOf(tk.type), 'mats') === 'required', mats: tk.mats, each: eachOf(tk, tk.matsEach || (days > 1 ? lastEach() : 'day')), rounds: tk.rounds, done: isDone(tk), planned1: oneDay(tk)}, () => ({days, blocks: 1}));
    s.q('[data-save]').onclick = async e => {
      if (ed.half()) return ed.showHalf();
      const btn = e.currentTarget; btn.disabled = true;
      try { const v = ed.get(); await save(tk, v.mats, v.each, {log: true, rounds: v.rounds}); App.audit('taskEdit', tk.id, {mats: text(v.mats, v.each, v.rounds)}); s.close(); DPUI.toast(t('saved')); }
      catch (er) { btn.disabled = false; DPUI.toast(t('saveFail'), true); }
    };
  }

  window.TaskMats = {eachOf, oneDay, editor, remember, save, write, unwrite, rowsOf, card, editSheet, clean, isDone, text, endOf, roundsOf, lineOf};
})();
