// Settings (general rules, gardens, varieties, task templates, problem kinds, measurement items, units),
// version page and my profile.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, toast, pill, empty, ask, av} = DPUI;
  const L = DPLogic;
  const saveS = (patch, what) => DPStore.set('settings', 'app', patch).then(() => { App.audit('settings', what || Object.keys(patch).join(',')); toast(t('saved')); });
  const TABS = [['general', 'settings'], ['sites', 'map'], ['types', 'tasks'], ['varieties', 'leaf'], ['problems', 'bug'], ['measure', 'gauge'], ['units', 'box']];
  const BUILTIN_KINDS = ['pest', 'disease', 'trunkCrack', 'waterlog', 'fruitDrop', 'other'];

  App.page('settings', {title: 'nav_settings', icon: 'settings', perm: 'settings', render(el, p) {
    let tab = p.tab || 'general';
    el.innerHTML = DPUI.mtitle(t('nav_settings')) + `<div class="settings"><nav class="snav">${TABS.map(([k, ic]) => `<button data-t="${k}">${icon(ic)}<span>${esc(t('set_' + k))}</span></button>`).join('')}</nav><div class="sbody" data-body></div></div>`;
    $('.snav', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; history.replaceState(null, '', '#/settings?tab=' + tab); draw(); } };
    App.onData(() => { if (!document.activeElement || !el.contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') draw(); });
    function draw() {
      $$('[data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === tab));
      const body = $('[data-body]', el); const S = App.settings;
      body.innerHTML = `<div class="sec-h"><h2>${esc(t('set_' + tab))}</h2><p class="muted">${esc(t('setd_' + tab))}</p></div>` + ({
        general: () => `<div class="card stack">
          <label class="fieldrow"><span><b>${esc(t('seasonGap'))}</b><br><small class="muted">${esc(t('seasonGapHint'))}</small></span><span class="inwrap sm"><input type="number" min="14" max="240" name="seasonGapDays" value="${esc(S.seasonGapDays)}"><b class="post">${esc(t('days'))}</b></span></label>
          <label class="fieldrow"><span><b>${esc(t('farMetres'))}</b><br><small class="muted">${esc(t('farMetresHint'))}</small></span><span class="inwrap sm"><input type="number" min="5" max="500" name="farMetres" value="${esc(S.farMetres)}"><b class="post">m</b></span></label>
          <label class="fieldrow"><span><b>${esc(t('autoDeduct'))}</b><br><small class="muted">${esc(t('autoDeductHint'))}</small></span><span class="switch"><input type="checkbox" name="autoDeduct" ${S.autoDeduct ? 'checked' : ''}><span></span></span></label>
          <label class="fieldrow"><span><b>${esc(t('managersAdd'))}</b><br><small class="muted">${esc(t('managersAddHint'))}</small></span><span class="switch"><input type="checkbox" name="managersCanAddWorkers" ${S.managersCanAddWorkers ? 'checked' : ''} ${App.user.role !== 'superadmin' ? 'disabled' : ''}><span></span></span></label>
          <div class="row end"><button class="btn primary" data-save>${esc(t('save'))}</button></div></div>`,
        sites: () => `<div class="card pad0"><div class="list">${App.sites.map((s, i) => `<div class="li"><span class="l-ic brand"><b>${esc(s.id)}</b></span><span class="l-main"><input class="cellin" data-sn="${esc(s.id)}" value="${esc(s.name)}"></span><span class="l-end"><button class="iconbtn sm" data-up="${i}" ${i ? '' : 'disabled'}>${icon('chevU')}</button><button class="iconbtn sm" data-down="${i}" ${i < App.sites.length - 1 ? '' : 'disabled'}>${icon('chevD')}</button><button class="iconbtn sm" data-dels="${esc(s.id)}">${icon('trash')}</button></span></div>`).join('') || empty('map', t('noSites'))}</div></div>
          <div class="card"><div class="card-h"><h3>${esc(t('addSite'))}</h3></div><div class="grid2"><label class="field"><span>${esc(t('siteCode'))}</span><input name="code" maxlength="4" placeholder="AX" style="text-transform:uppercase"><small>${esc(t('siteCodeHint'))}</small></label><label class="field"><span>${esc(t('siteName'))}</span><input name="name"></label></div><div class="row end"><button class="btn primary" data-adds>${icon('plus')}${esc(t('add'))}</button></div></div>`,
        types: () => `<div class="stack">${App.types.map(ty => typeCard(ty)).join('')}</div><button class="btn line block" data-addtype>${icon('plus')}${esc(t('addTaskType'))}</button>`,
        varieties: () => listEditor('varieties', S.varieties || [], x => x),
        problems: () => listEditor('problemKinds', S.problemKinds || [], k => BUILTIN_KINDS.includes(k) ? t('pk_' + k) : k),
        measure: () => `<div class="stack">${(S.measureItems || []).map((m, i) => `<div class="card mitem" data-mi="${i}"><div class="grid4"><label class="field"><span>${esc(t('itemName'))}</span><input data-f="name" value="${esc(m.name)}"></label><label class="field"><span>${esc(t('unit'))}</span><input data-f="unit" value="${esc(m.unit || '')}"></label><label class="field"><span>${esc(t('minNormal'))}</span><input data-f="min" type="number" step="any" value="${esc(m.min ?? '')}"></label><label class="field"><span>${esc(t('maxNormal'))}</span><input data-f="max" type="number" step="any" value="${esc(m.max ?? '')}"></label></div>
            <div class="row sp"><label class="switch"><input type="checkbox" data-f="onDash" ${m.onDash ? 'checked' : ''}><span></span>${esc(t('showOnDash'))}</label><button class="btn sm ghost danger" data-delm="${i}">${icon('trash')}${esc(t('delete'))}</button></div></div>`).join('')}
            <div class="row sp"><button class="btn line" data-addm>${icon('plus')}${esc(t('addMeasureItem'))}</button><button class="btn primary" data-savem>${esc(t('save'))}</button></div></div>`,
        units: () => {
          const sf = {...L.DEFAULT_SETTINGS.stockFields, ...(S.stockFields || {})}, seg = (k, m) => `<div class="seg sm" data-sfm="${esc(k)}">${['off', 'optional', 'required'].map(x => `<button data-m="${x}" class="${m === x ? 'on' : ''}">${esc(t('fm_' + x))}</button>`).join('')}</div>`;
          return `<div class="stack"><div><h3 class="sub-h">${esc(t('stockKinds'))}</h3>${listEditor('stockKinds', S.stockKinds || L.DEFAULT_SETTINGS.stockKinds, k => window.stockKindName ? stockKindName(k) : k)}</div>
          <div><h3 class="sub-h">${esc(t('set_unitsOnly'))}</h3>${listEditor('units', S.units || [], u => window.unitName ? unitName(u) : u)}</div>
          <div class="card"><div class="card-h"><h3>${esc(t('stockForm'))}</h3></div><p class="muted sm">${esc(t('stockFormHint'))}</p>
            <div class="fmodes"><div class="fm"><span>${esc(t('item'))} · ${esc(t('quantity'))} · ${esc(t('date'))}</span>${pill(t('fm_required'), 'green')}</div>
            ${['supplier', 'site', 'block', 'person', 'note'].map(f => `<div class="fm"><span>${esc(t(f === 'person' ? 'sf_person' : f === 'supplier' ? 'sf_supplier' : f))}</span>${seg(f, sf[f])}</div>`).join('')}
            ${(S.stockCustom || []).map((c, i) => `<div class="fm" data-sc="${i}"><span class="inwrap grow"><input data-scn value="${esc(c.name)}"></span>${seg('c' + i, c.mode || 'optional')}<button class="iconbtn sm" data-scdel="${i}" aria-label="${esc(t('delete'))}">${icon('trash')}</button></div>`).join('')}</div>
            <div class="row sp" style="margin-top:12px"><button class="btn line" data-scadd>${icon('plus')}${esc(t('addField'))}</button><button class="btn primary" data-sfsave>${esc(t('save'))}</button></div></div></div>`;
        },
      }[tab])();
      wire(body);
    }
    function listEditor(key, list, label) {
      return `<div class="card"><div class="chips edit" data-list="${key}">${list.map((v, i) => `<span class="chip on">${esc(label(v))}<button class="x" data-rm="${i}" aria-label="${esc(t('delete'))}">${icon('x')}</button></span>`).join('') || `<span class="muted">${esc(t('nothingYet'))}</span>`}</div>
        <form class="row" data-addf="${key}" style="margin-top:14px"><div class="inwrap grow"><input name="v" placeholder="${esc(t('addNew'))}"></div><button class="btn primary">${icon('plus')}${esc(t('add'))}</button></form></div>`;
    }
    function typeCard(ty) {
      const fields = L.fieldsOfKind(ty.kind);
      return `<div class="card tcard" data-ty="${esc(ty.id)}"><div class="card-h"><h3><span class="l-ic brand">${icon(ty.icon || 'tasks')}</span>${esc(L.typeName(ty))}</h3><span class="row">${pill(t(ty.kind === 'tree' ? 'perTree' : 'perBlock'), ty.kind === 'tree' ? 'green' : 'blue')}${!ty.builtin ? `<button class="iconbtn sm" data-delty="${esc(ty.id)}">${icon('trash')}</button>` : ''}</span></div>
        <div class="grid3"><label class="field"><span>${esc(t('typeName'))}</span><input data-tf="name" value="${esc(ty.name || '')}" placeholder="${esc(ty.builtin ? t('tt_' + ty.builtin) : '')}"></label>
          <label class="field"><span>${esc(t('points'))}</span><input data-tf="points" type="number" min="0" step="0.5" value="${esc((App.settings.points || {})[ty.id] ?? 1)}"></label>
          ${ty.id === 'prune' || ty.kpi ? `<label class="field"><span>${esc(t('kpiPerDay'))}</span><input data-tf="kpiTarget" type="number" min="0" value="${esc(ty.kpiTarget ?? '')}" placeholder="${esc(t('optional'))}"></label>` : ''}</div>
        <div class="fmodes">${fields.map(f => `<div class="fm"><span>${esc(t('f_' + f))}${f === 'eremark' ? ` <small class="muted">${esc(t('perTreeRow'))}</small>` : ''}</span><div class="seg sm" data-fm="${f}">${['off', 'optional', 'required'].map(m => `<button data-m="${m}" class="${L.mode(ty, f) === m ? 'on' : ''}">${esc(t('fm_' + m))}</button>`).join('')}</div></div>`).join('')}</div>
        <div class="row end"><button class="btn sm primary" data-savety="${esc(ty.id)}">${esc(t('save'))}</button></div></div>`;
    }
    function wire(body) {
      const S = App.settings, on = (q, f) => $$(q, body).forEach(b => b.onclick = e => f(b, e));
      on('[data-save]', () => saveS({seasonGapDays: +$('[name=seasonGapDays]', body).value || 60, farMetres: +$('[name=farMetres]', body).value || 30, autoDeduct: $('[name=autoDeduct]', body).checked, managersCanAddWorkers: $('[name=managersCanAddWorkers]', body).checked}));
      // gardens
      $$('[data-sn]', body).forEach(i => i.onchange = () => { const v = i.value.trim(); if (v) DPStore.set('sites', i.dataset.sn, {name: v}).then(() => { App.audit('siteEdit', i.dataset.sn, {name: v}); toast(t('saved')); }); });
      const reorder = (i, d) => { const l = App.sites.slice(); [l[i], l[i + d]] = [l[i + d], l[i]]; DPStore.setMany('sites', l.map((s, k) => ({id: s.id, data: {order: k}}))); };
      on('[data-up]', b => reorder(+b.dataset.up, -1)); on('[data-down]', b => reorder(+b.dataset.down, 1));
      on('[data-dels]', async b => { const id = b.dataset.dels, n = (await PC.trees(id)).length; if (n) return toast(t('siteHasTrees', {n}), true); if (await ask(t('deleteSiteAsk', {s: App.siteName(id)}), {danger: true, ok: t('delete')})) { await DPStore.set('sites', id, {deleted: true}); App.audit('siteDelete', id); } });
      on('[data-adds]', async () => { const code = $('[name=code]', body).value.trim().toUpperCase(), name = $('[name=name]', body).value.trim(); if (!/^[A-Z]{1,4}$/.test(code)) return toast(t('siteCodeBad'), true); if (!name) return toast(t('enterName'), true); const old = await DPStore.get('sites', code); if (old && !old.deleted) return toast(t('siteCodeUsed'), true); await DPStore.set('sites', code, {name, order: App.sites.length, deleted: false}); App.audit('siteAdd', code, {name}); toast(t('saved')); });
      // simple lists
      $$('[data-addf]', body).forEach(f => f.onsubmit = e => { e.preventDefault(); const k = f.dataset.addf, v = f.elements.v.value.trim(); if (!v) return; const l = S[k] || []; if (l.includes(v)) return toast(t('alreadyThere'), true); saveS({[k]: [...l, v]}, k); });
      on('[data-rm]', async b => { const k = b.closest('[data-list]').dataset.list, l = (S[k] || []).slice(); const v = l[+b.dataset.rm]; if (await ask(t('removeAsk', {v: k === 'problemKinds' && BUILTIN_KINDS.includes(v) ? t('pk_' + v) : k === 'stockKinds' && window.stockKindName ? stockKindName(v) : v}), {ok: t('delete'), danger: true})) { l.splice(+b.dataset.rm, 1); saveS({[k]: l}, k); } });
      // measurement items
      const readM = () => $$('[data-mi]', body).map(c => { const g = f => c.querySelector(`[data-f="${f}"]`); const old = (S.measureItems || [])[+c.dataset.mi] || {}; return {id: old.id || 'm' + DP.newId().slice(0, 6), name: g('name').value.trim(), unit: g('unit').value.trim(), min: g('min').value === '' ? null : +g('min').value, max: g('max').value === '' ? null : +g('max').value, onDash: g('onDash').checked}; });
      on('[data-addm]', () => saveS({measureItems: [...readM(), {id: 'm' + DP.newId().slice(0, 6), name: t('newItem'), unit: '', min: null, max: null, onDash: false}]}, 'measureItems'));
      on('[data-savem]', () => { const l = readM(); if (l.some(x => !x.name)) return toast(t('enterName'), true); saveS({measureItems: l}, 'measureItems'); });
      on('[data-delm]', async b => { if (await ask(t('deleteMeasureAsk'), {danger: true, ok: t('delete')})) { const l = readM(); l.splice(+b.dataset.delm, 1); saveS({measureItems: l}, 'measureItems'); } });
      // store form fields
      $$('[data-sfm]', body).forEach(sg => sg.onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; $$('[data-m]', sg).forEach(x => x.classList.toggle('on', x === b)); });
      const readSF = () => {
        const m = k => (($(`[data-sfm="${k}"] [data-m].on`, body) || {}).dataset || {}).m || 'off';
        const fields = Object.fromEntries(['supplier', 'site', 'block', 'person', 'note'].map(f => [f, m(f)]));
        const custom = $$('[data-sc]', body).map(r => { const i = +r.dataset.sc, old = (S.stockCustom || [])[i] || {}; return {id: old.id || 'c' + DP.newId().slice(0, 6), name: $('[data-scn]', r).value.trim(), mode: m('c' + i)}; });
        return {fields, custom};
      };
      on('[data-sfsave]', () => { const {fields, custom} = readSF(); if (custom.some(c => !c.name)) return toast(t('enterName'), true); saveS({stockFields: fields, stockCustom: custom}, 'stockFields'); });
      on('[data-scadd]', () => { const {fields, custom} = readSF(); saveS({stockFields: fields, stockCustom: [...custom.filter(c => c.name), {id: 'c' + DP.newId().slice(0, 6), name: t('newField'), mode: 'optional'}]}, 'stockFields'); });
      on('[data-scdel]', async b => { if (!await ask(t('removeAsk', {v: (S.stockCustom || [])[+b.dataset.scdel].name}), {danger: true, ok: t('delete')})) return; const {fields, custom} = readSF(); custom.splice(+b.dataset.scdel, 1); saveS({stockFields: fields, stockCustom: custom}, 'stockFields'); });
      // task types
      $$('[data-fm]', body).forEach(sg => sg.onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; $$('[data-m]', sg).forEach(x => x.classList.toggle('on', x === b)); });
      on('[data-savety]', b => saveType(b.closest('[data-ty]')));
      on('[data-delty]', async b => { if (!await ask(t('deleteTypeAsk'), {danger: true, ok: t('delete')})) return; const stored = (S.taskTypes || []).filter(x => x.id !== b.dataset.delty).concat({id: b.dataset.delty, deleted: true}); saveS({taskTypes: stored}, 'taskTypes'); });
      on('[data-addtype]', () => newType());
    }
    function saveType(card) {
      const id = card.dataset.ty, ty = App.typeOf(id), S = App.settings;
      const fields = Object.fromEntries($$('[data-fm]', card).map(sg => [sg.dataset.fm, ($('[data-m].on', sg) || {}).dataset.m || 'off']));
      const g = f => { const x = card.querySelector(`[data-tf="${f}"]`); return x ? x.value.trim() : ''; };
      const kt = g('kpiTarget');
      const entry = {...((S.taskTypes || []).find(x => x.id === id) || {id}), fields, name: g('name') || null, ...(kt !== '' ? {kpiTarget: +kt} : {kpiTarget: null})};
      if (!ty.builtin) Object.assign(entry, {kind: ty.kind, icon: ty.icon, order: ty.order});
      const pts = g('points');
      saveS({taskTypes: (S.taskTypes || []).filter(x => x.id !== id).concat(entry), points: {...(S.points || {}), [id]: pts === '' ? 1 : +pts}}, 'taskTypes');
    }
    function newType() {
      const icons = ['tasks', 'leaf', 'drop', 'spray', 'scissors', 'sprout', 'tree', 'fruit', 'bug', 'gauge', 'box', 'flag'];
      let ic = 'tasks';
      const s = sheet({title: t('addTaskType'), body: `<label class="field"><span>${esc(t('typeName'))}<em>*</em></span><input name="n" placeholder="${esc(t('typeNamePh'))}"></label>
        <div class="field"><span>${esc(t('recordedPer'))}</span><div class="seg" data-k><button data-v="tree" class="on">${esc(t('perTree'))}</button><button data-v="block">${esc(t('perBlock'))}</button></div><small>${esc(t('recordedPerHint'))}</small></div>
        <div class="field"><span>${esc(t('icon'))}</span><div class="chips" data-ic>${icons.map(i => `<button type="button" class="chip ico ${i === ic ? 'on' : ''}" data-i="${i}">${icon(i)}</button>`).join('')}</div></div>`,
        foot: `<button class="btn ghost" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('add'))}</button>`});
      let kind = 'tree';
      s.q('[data-k]').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; kind = b.dataset.v; $$('[data-v]', s.el).forEach(x => x.classList.toggle('on', x === b)); };
      s.q('[data-ic]').onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; ic = b.dataset.i; $$('[data-i]', s.el).forEach(x => x.classList.toggle('on', x === b)); };
      s.q('[data-ok]').onclick = () => {
        const name = s.q('[name=n]').value.trim(); if (!name) return toast(t('enterName'), true);
        const fields = Object.fromEntries(L.fieldsOfKind(kind).map(f => [f, f === 'remark' || f === 'photo' ? 'optional' : 'off']));
        const ty = {id: 'c' + DP.newId().slice(0, 8), name, kind, icon: ic, order: 20 + App.types.length, fields};
        saveS({taskTypes: [...(App.settings.taskTypes || []), ty]}, 'taskTypes'); s.close();
      };
    }
    draw();
  }});

  // ---------- version ----------
  App.page('version', {title: 'nav_version', icon: 'info', render(el) {
    el.innerHTML = DPUI.mtitle(t('nav_version')) + `<div class="card hero-card"><div class="h-ic">${DPUI.LOGO}</div><div class="grow"><h1>${esc(t(App.cfg.sub))}</h1><p>${esc(t('versionN', {v: window.APP_VERSION}))}${DP.demo ? ' · ' + esc(t('demoMode')) : ''}</p></div><button class="btn line" data-check>${icon('refresh')}${esc(t('checkUpdate'))}</button></div>
      <div class="sec-h"><h3>${esc(t('changelog'))}</h3></div>${App.changelogHtml(window.CHANGELOG || [])}`;
    $('[data-check]', el).onclick = async () => {
      if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return toast(t('upToDate'));
      const r = await navigator.serviceWorker.getRegistration(); if (!r) return toast(t('upToDate'));
      toast(t('checking')); await r.update().catch(() => {});
      setTimeout(() => toast(r.installing || r.waiting ? t('updating') : t('upToDate')), 1500);
    };
  }});

  // ---------- my profile ----------
  App.page('profile', {title: 'myProfile', icon: 'user', render(el) {
    const draw = () => {
      const u = App.user;
      el.innerHTML = DPUI.mtitle(t('myProfile')) + `<div class="card profile"><label class="pav">${av(u, 'xl')}<span class="pcam">${icon('camera')}</span><input type="file" accept="image/*" hidden></label>
        <div class="grow"><h2>${esc(u.name)}</h2><p class="muted">${esc(L.roleLabel(u, App.settings))} · ${esc(DP.showPhone(u.phone))}</p>${(u.sites || []).length ? `<div class="chips">${u.sites.map(s => `<span class="chip">${esc(App.siteName(s))}</span>`).join('')}</div>` : ''}</div></div>
        <div class="card stack">
          <label class="fieldrow"><span><b>${esc(t('language'))}</b></span><select data-lang>${DP.LANGS.filter(l => App.cfg.langs.includes(l.id)).map(l => `<option value="${l.id}"${l.id === DP.lang ? ' selected' : ''}>${esc(DP.langBoth(l.id))}</option>`).join('')}</select></label>
          <div class="fieldcol"><b>${esc(t('appearance'))}</b>${DPUI.themePicker()}</div>
          ${window.DPPush && DPPush.supported() ? `<label class="fieldrow"><span><b>${esc(t('phoneNotifs'))}</b><small>${esc(t(DPPush.state() === 'granted' ? 'pushOn' : DPPush.state() === 'denied' ? 'pushBlocked' : 'pushOffHint'))}</small></span>${DPPush.state() === 'granted' ? `<span class="pill green">${icon('check')}${esc(t('on'))}</span>` : DPPush.state() === 'denied' ? '' : `<button class="btn sm primary" data-push>${icon('bell')}${esc(t('turnOn'))}</button>`}</label>` : ''}
          ${u.photo ? `<div class="row end"><button class="btn sm ghost" data-rmphoto>${esc(t('removePhoto'))}</button></div>` : ''}
          ${App.isMgmt() ? `<label class="fieldrow"><span><b>${esc(t('name'))}</b><small>${esc(u.name)}</small></span><button class="btn sm line" data-name>${icon('edit')}${esc(t('editName'))}</button></label>` : `<p class="muted sm">${esc(t('nameByMgmt'))}</p>`}</div>
        <button class="btn line danger block" data-out>${icon('logout')}${esc(t('logout'))}</button>`;
      $('[data-lang]', el).onchange = e => DP.setLang(e.target.value);
      DPUI.bindThemePicker(el, draw);
      $('.pav input', el).onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        try { const blob = await DPPhotos.shrink(f, 320, 0.75); const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); await DPStore.set('users', u.uid, {photo: url}); toast(t('saved')); }
        catch (err) { toast(t('photoFail'), true); }
      };
      const pb = $('[data-push]', el); if (pb) pb.onclick = async () => { pb.disabled = true; try { await DPPush.enable(); } catch (e) { toast(t('netErr'), true); } draw(); };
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
