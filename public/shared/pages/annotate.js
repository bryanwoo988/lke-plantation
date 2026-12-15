// Photo marking (标注), like Durimage: circle, box, arrow, pen and text drawn over a photo, numbered, in a few colours.
// Marks are kept as shapes (so they can be changed later) and the photo also gets a copy with the marks drawn in,
// which is what everyone sees, downloads and shares. The original photo is never changed.
// A mark: {t: 'pen'|'ellipse'|'rect'|'arrow'|'text', col, w: 1|2|3, p: [[u, v], …] (0..1 of the photo), s: text}
// Saved with p as one flat list [u, v, u, v, …], because Firestore refuses a list inside a list.
(function () {
  const {esc, t} = DP, {icon, toast} = DPUI, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const COLS = ['#e53935', '#fb8c00', '#c0a000', '#1e88e5', '#d81b60', '#8e24aa', '#757575'];
  const TOOLS = [['ellipse', 'ellipse'], ['rect', 'square'], ['arrow', 'arrow'], ['pen', 'pen'], ['text', 'text']];
  const MARK_W = {1: 0.004, 2: 0.008, 3: 0.014};      // line width, part of the photo width
  const TEXT_H = {1: 0.034, 2: 0.048, 3: 0.068};      // text height, part of the photo width
  const r4 = x => Math.round(x * 10000) / 10000;
  const pairs = p => !Array.isArray(p) ? [] : Array.isArray(p[0]) ? p : p.reduce((a, x, i) => (i % 2 ? a[a.length - 1].push(x) : a.push([x]), a), []);
  const unpack = marks => (Array.isArray(marks) ? marks : []).map(m => m && {...m, p: pairs(m.p)});
  const pack = marks => marks.map(m => ({...m, p: m.p.flat()}));
  const clean = marks => (marks || []).filter(m => m && m.p && m.p.length && (m.t !== 'text' || String(m.s || '').trim()))
    .map(m => ({t: m.t, col: m.col, w: m.w, p: m.p.map(q => [r4(q[0]), r4(q[1])]), ...(m.t === 'text' ? {s: String(m.s).slice(0, 120)} : {})}));

  // draws marks into an <svg> the size of the photo on screen (cw × ch)
  function render(svg, marks, cw, ch, opts = {}) {
    svg.setAttribute('viewBox', `0 0 ${cw} ${ch}`); marks = unpack(marks);
    const sw = m => Math.max(1.5, (MARK_W[m.w] || MARK_W[2]) * cw);
    const P = q => `${(q[0] * cw).toFixed(1)},${(q[1] * ch).toFixed(1)}`;
    const out = [];
    (marks || []).forEach((m, i) => {
      if (!m || !m.p || !m.p.length) return;
      const col = esc(m.col || COLS[0]), w = sw(m), a = m.p[0], b = m.p[m.p.length - 1];
      const x1 = Math.min(a[0], b[0]) * cw, y1 = Math.min(a[1], b[1]) * ch, x2 = Math.max(a[0], b[0]) * cw, y2 = Math.max(a[1], b[1]) * ch;
      const base = `fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
      if (m.t === 'pen') out.push(`<polyline points="${m.p.map(P).join(' ')}" ${base}/>`);
      else if (m.t === 'ellipse') out.push(`<ellipse cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" rx="${(x2 - x1) / 2}" ry="${(y2 - y1) / 2}" ${base}/>`);
      else if (m.t === 'rect') out.push(`<rect x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" ${base}/>`);
      else if (m.t === 'arrow') {
        const ax = a[0] * cw, ay = a[1] * ch, bx = b[0] * cw, by = b[1] * ch, ang = Math.atan2(by - ay, bx - ax), hl = Math.max(10, w * 4);
        out.push(`<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" ${base}/><polyline points="${bx - hl * Math.cos(ang - 0.5)},${by - hl * Math.sin(ang - 0.5)} ${bx},${by} ${bx - hl * Math.cos(ang + 0.5)},${by - hl * Math.sin(ang + 0.5)}" ${base}/>`);
      } else if (m.t === 'text') {
        // coloured words with a white edge, so they read on any photo
        const fs = Math.max(12, (TEXT_H[m.w] || TEXT_H[2]) * cw);
        out.push(`<text x="${a[0] * cw}" y="${a[1] * ch}" fill="${col}" stroke="#fff" stroke-width="${fs * 0.16}" paint-order="stroke" stroke-linejoin="round" font-size="${fs}" font-weight="800" dominant-baseline="middle" font-family="sans-serif">${esc(m.s || '')}</text>`);
      }
      if (!opts.noLabels && m.t !== 'text') {   // number at the start of the mark (matches the list)
        const r = Math.max(9, cw * 0.022), lx = m.t === 'pen' || m.t === 'arrow' ? a[0] * cw : x1, ly = m.t === 'pen' || m.t === 'arrow' ? a[1] * ch : y1;
        out.push(`<circle cx="${lx}" cy="${ly}" r="${r}" fill="${col}" stroke="#fff" stroke-width="${r * 0.18}"/><text x="${lx}" y="${ly}" fill="#fff" font-size="${r * 1.15}" font-weight="800" text-anchor="middle" dominant-baseline="central" font-family="sans-serif">${i + 1}</text>`);
      }
    });
    svg.innerHTML = out.join('');
  }

  // a picture that a canvas may read: blob/data urls as they are, web urls fetched first (so the canvas isn't blocked)
  async function loadImg(src) {
    let url = src, own = false;
    if (/^https?:/.test(src)) { const r = await fetch(src, {mode: 'cors'}); if (!r.ok) throw new Error('http ' + r.status); url = URL.createObjectURL(await r.blob()); own = true; }
    try { return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('img')); im.src = url; }); }
    finally { if (own) setTimeout(() => URL.revokeObjectURL(url), 30e3); }
  }
  // photo + marks in one JPEG (longest side 1600 px)
  async function flatten(src, marks, maxEdge = 1600) {
    const img = await loadImg(src);
    const k = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
    const cw = Math.round(img.naturalWidth * k), ch = Math.round(img.naturalHeight * k);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); svg.setAttribute('width', cw); svg.setAttribute('height', ch);
    render(svg, marks, cw, ch);
    const over = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('svg')); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.outerHTML); });
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, cw, ch); g.drawImage(over, 0, 0, cw, ch);
    return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('jpeg')), 'image/jpeg', 0.85));
  }

  // pinch to zoom and drag to move (two fingers always; one finger only in Move mode)
  function zoomer(stage, layer, opts = {}) {
    const z = {s: 1, x: 0, y: 0, ox: 0, oy: 0, cw: 0, ch: 0, nat: [1, 1], pts: new Map(), pinch: null, pan: null};
    z.fit = (nw, nh) => {
      if (nw && nh) z.nat = [nw, nh];
      const W = stage.clientWidth || 360, H = stage.clientHeight || 480, r = z.nat[0] / z.nat[1];
      z.cw = Math.min(W, H * r); z.ch = z.cw / r; z.ox = (W - z.cw) / 2; z.oy = (H - z.ch) / 2;
      Object.assign(layer.style, {left: z.ox + 'px', top: z.oy + 'px', width: z.cw + 'px', height: z.ch + 'px'});
      z.apply(); if (opts.onFit) opts.onFit();
    };
    z.apply = () => {
      const W = stage.clientWidth || 360, H = stage.clientHeight || 480;
      z.s = Math.min(8, Math.max(1, z.s));
      const lim = (pos, size, off, view) => size * z.s <= view ? (view - size * z.s) / 2 - off : Math.min(-off, Math.max(view - size * z.s - off, pos));
      z.x = lim(z.x, z.cw, z.ox, W); z.y = lim(z.y, z.ch, z.oy, H);
      layer.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
    };
    z.zoomAt = (px, py, ns) => { const u = (px - z.ox - z.x) / z.s, v = (py - z.oy - z.y) / z.s; z.s = Math.min(8, Math.max(1, ns)); z.x = px - z.ox - u * z.s; z.y = py - z.oy - v * z.s; z.apply(); };
    z.rel = e => { const r = stage.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
    z.toPhoto = e => { const p = z.rel(e); return [(p.x - z.ox - z.x) / z.s / (z.cw || 1), (p.y - z.oy - z.y) / z.s / (z.ch || 1)]; };
    stage.addEventListener('pointerdown', e => {
      z.pts.set(e.pointerId, z.rel(e));
      if (z.pts.size === 2) { const [a, b] = [...z.pts.values()]; z.pinch = {d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: z.s, m: {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, x: z.x, y: z.y}; z.pan = null; if (opts.onPinch) opts.onPinch(); }
      else if (z.pts.size === 1 && opts.canPan()) { const p = z.rel(e); z.pan = {sx: p.x, sy: p.y, x: z.x, y: z.y}; }
    });
    stage.addEventListener('pointermove', e => {
      if (!z.pts.has(e.pointerId)) return;
      z.pts.set(e.pointerId, z.rel(e));
      if (z.pinch && z.pts.size >= 2) {
        const [a, b] = [...z.pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
        const ns = Math.min(8, Math.max(1, z.pinch.s * d / z.pinch.d)), u = (z.pinch.m.x - z.ox - z.pinch.x) / z.pinch.s, v = (z.pinch.m.y - z.oy - z.pinch.y) / z.pinch.s;
        z.s = ns; z.x = m.x - z.ox - u * ns; z.y = m.y - z.oy - v * ns; z.apply();
      } else if (z.pan) { const p = z.rel(e); z.x = z.pan.x + p.x - z.pan.sx; z.y = z.pan.y + p.y - z.pan.sy; z.apply(); }
    });
    const up = e => { if (!z.pts.has(e.pointerId)) return; z.pts.delete(e.pointerId); if (z.pts.size < 2) z.pinch = null; if (!z.pts.size) z.pan = null; };
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', e => { e.preventDefault(); const p = z.rel(e); z.zoomAt(p.x, p.y, z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, {passive: false});
    return z;
  }

  // a line of text for the text tool (a small box over the editor)
  const askText = (host, init = '') => new Promise(res => {
    const box = document.createElement('div'); box.className = 'mk-ask';
    box.innerHTML = `<form><b>${esc(t('mkTextAsk'))}</b><input maxlength="120" autocomplete="off" value="${esc(init)}" placeholder="${esc(t('mkTextPh'))}">
      <div class="row"><button type="button" class="btn ghost" data-no>${esc(t('cancel'))}</button><button class="btn primary">${esc(t('ok'))}</button></div></form>`;
    host.appendChild(box);
    const inp = $('input', box), done = v => { box.remove(); res(v); };
    $('form', box).onsubmit = e => { e.preventDefault(); done(inp.value.trim()); };
    $('[data-no]', box).onclick = () => done('');
    setTimeout(() => inp.focus(), 30);
  });

  // Opens the editor over everything. Resolves with {marks, blob} (blob null when all marks were taken off), or null if cancelled.
  function open(src, marks0 = [], {title = ''} = {}) {
    return new Promise(resolve => {
      const me = {marks: unpack(JSON.parse(JSON.stringify(marks0 || []))), hist: [], fut: [], tool: 'ellipse', w: 2, col: DP.ls.get('dp.mkcol') || COLS[0], mode: 'draw', cur: null, pid: null};
      const start = JSON.stringify(clean(me.marks));
      const d = document.createElement('dialog'); d.className = 'mk';
      d.innerHTML = `<div class="mk-top"><button class="mk-b" data-cancel>${esc(t('cancel'))}</button>
          <div class="seg mk-mode" data-mode><button data-m="draw">${icon('pen')}<span>${esc(t('mkDraw'))}</span></button><button data-m="move">${icon('move')}<span>${esc(t('mkMove'))}</span></button></div>
          <button class="mk-b mk-done" data-done>${esc(t('done'))}</button></div>
        <div class="mk-stage" data-stage><div class="mk-layer" data-layer><img alt="" draggable="false"><svg class="mk-svg"></svg></div><div class="mk-load"><div class="spin"></div></div></div>
        <div class="mk-bar">
          <div class="mk-row">
            <div class="mk-g" data-tools>${TOOLS.map(([k, ic]) => `<button data-t="${k}" aria-label="${esc(t('mk_' + k))}" title="${esc(t('mk_' + k))}">${icon(ic)}</button>`).join('')}</div>
            <div class="mk-g" data-ws>${[1, 2, 3].map(w => `<button data-w="${w}" aria-label="${w}"><i style="height:${w * 2 + 1}px"></i></button>`).join('')}</div>
          </div>
          <div class="mk-row">
            <div class="mk-cols" data-cols>${COLS.map(c => `<button data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div>
            <div class="mk-g" data-acts><button data-undo aria-label="${esc(t('undo'))}">${icon('undo')}</button><button data-redo aria-label="${esc(t('mkRedo'))}">${icon('redo')}</button><button data-clear aria-label="${esc(t('mkClear'))}">${icon('trash')}</button></div>
          </div>
          <div class="mk-list" data-list></div>
        </div>`;
      document.body.appendChild(d); d.showModal();
      const stage = $('[data-stage]', d), layer = $('[data-layer]', d), img = $('img', layer), svg = $('svg', layer);
      const z = zoomer(stage, layer, {canPan: () => me.mode === 'move', onFit: () => draw(), onPinch: () => { if (me.cur) { me.cur = null; draw(); } }});
      const name = m => m.t === 'text' ? '“' + m.s + '”' : t('mk_' + m.t);
      function draw() {
        render(svg, [...me.marks, me.cur].filter(Boolean), z.cw, z.ch);
        $('[data-list]', d).innerHTML = me.marks.length ? me.marks.map((m, i) => `<span class="mk-item"><b style="background:${esc(m.col)}">${m.t === 'text' ? icon('text') : i + 1}</b>${esc(name(m))}<button data-del="${i}" aria-label="${esc(t('delete'))}">${icon('x')}</button></span>`).join('')
          : `<span class="muted sm">${esc(t('mkHint'))}</span>`;
        $('[data-undo]', d).disabled = !me.hist.length; $('[data-redo]', d).disabled = !me.fut.length; $('[data-clear]', d).disabled = !me.marks.length;
        $$('[data-t]', d).forEach(b => b.classList.toggle('on', b.dataset.t === me.tool && me.mode === 'draw'));
        $$('[data-w]', d).forEach(b => b.classList.toggle('on', +b.dataset.w === me.w));
        $$('[data-c]', d).forEach(b => b.classList.toggle('on', b.dataset.c === me.col));
        $$('[data-m]', d).forEach(b => b.classList.toggle('on', b.dataset.m === me.mode));
        stage.classList.toggle('moving', me.mode === 'move');
      }
      const snap = () => { me.hist.push(JSON.stringify(me.marks)); me.fut = []; if (me.hist.length > 60) me.hist.shift(); };
      const c01 = q => [Math.min(1, Math.max(0, q[0])), Math.min(1, Math.max(0, q[1]))];
      stage.addEventListener('pointerdown', async e => {
        if (me.mode !== 'draw' || me.cur || z.pts.size > 1 || e.target.closest('.mk-ask')) return;
        if (me.tool === 'text') {
          const q = c01(z.toPhoto(e)), s = await askText(d);
          if (s) { snap(); me.marks.push({t: 'text', col: me.col, w: me.w, p: [q], s}); draw(); }
          return;
        }
        try { stage.setPointerCapture(e.pointerId); } catch (x) {}
        me.pid = e.pointerId; me.cur = {t: me.tool, col: me.col, w: me.w, p: [c01(z.toPhoto(e))]}; draw();
      });
      stage.addEventListener('pointermove', e => {
        if (!me.cur || e.pointerId !== me.pid) return;
        const q = c01(z.toPhoto(e));
        if (me.cur.t === 'pen') { const l = me.cur.p[me.cur.p.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.003) me.cur.p.push(q); }
        else me.cur.p = [me.cur.p[0], q];
        draw();
      });
      const upd = e => {
        if (!me.cur || e.pointerId !== me.pid) return;
        const m = me.cur; me.cur = null;
        const a = m.p[0], b = m.p[m.p.length - 1], size = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if ((m.t === 'pen' && m.p.length >= 2) || (m.t !== 'pen' && size > 0.015)) {
          if (m.t === 'pen' && m.p.length > 300) { const k = Math.ceil(m.p.length / 300); m.p = m.p.filter((_, i) => i % k === 0 || i === m.p.length - 1); }
          snap(); me.marks.push(m);
        }
        draw();
      };
      stage.addEventListener('pointerup', upd); stage.addEventListener('pointercancel', upd);
      $('[data-mode]', d).onclick = e => { const b = e.target.closest('[data-m]'); if (b) { me.mode = b.dataset.m; draw(); } };
      $('[data-tools]', d).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { me.tool = b.dataset.t; me.mode = 'draw'; draw(); } };
      $('[data-ws]', d).onclick = e => { const b = e.target.closest('[data-w]'); if (b) { me.w = +b.dataset.w; draw(); } };
      $('[data-cols]', d).onclick = e => { const b = e.target.closest('[data-c]'); if (b) { me.col = b.dataset.c; DP.ls.set('dp.mkcol', me.col); if (me.mode !== 'draw') me.mode = 'draw'; draw(); } };
      $('[data-undo]', d).onclick = () => { if (!me.hist.length) return; me.fut.push(JSON.stringify(me.marks)); me.marks = JSON.parse(me.hist.pop()); draw(); };
      $('[data-redo]', d).onclick = () => { if (!me.fut.length) return; me.hist.push(JSON.stringify(me.marks)); me.marks = JSON.parse(me.fut.pop()); draw(); };
      $('[data-clear]', d).onclick = async () => { if (me.marks.length && await DPUI.ask(t('mkClearAsk'), {danger: true, ok: t('mkClear')})) { snap(); me.marks = []; draw(); } };
      $('[data-list]', d).onclick = async e => {
        const b = e.target.closest('[data-del]'); if (b) { snap(); me.marks.splice(+b.dataset.del, 1); draw(); return; }
        // tap a text in the list to change its words
        const it = e.target.closest('.mk-item'); if (!it) return;
        const i = $$('.mk-item', d).indexOf(it), m = me.marks[i]; if (!m || m.t !== 'text') return;
        const s = await askText(d, m.s); if (s && s !== m.s) { snap(); m.s = s; draw(); }
      };
      let closing = false;
      const finish = v => { if (closing) return; closing = true; removeEventListener('resize', onResize); if (d.open) d.close(); d.remove(); resolve(v); };
      d.addEventListener('cancel', e => { e.preventDefault(); $('[data-cancel]', d).click(); });
      $('[data-cancel]', d).onclick = async () => { if (JSON.stringify(clean(me.marks)) !== start && !await DPUI.ask(t('mkDiscardAsk'), {ok: t('mkDiscard'), danger: true})) return; finish(null); };
      $('[data-done]', d).onclick = async () => {
        const marks = clean(me.marks);
        if (JSON.stringify(marks) === start) return finish(null);
        const btn = $('[data-done]', d); btn.disabled = true; btn.innerHTML = '<span class="spin sm"></span>';
        try { finish({marks: pack(marks), blob: marks.length ? await flatten(src, marks) : null}); }
        catch (e) { console.warn('mark save', e); btn.disabled = false; btn.textContent = t('done'); toast(t('mkFail'), true); }
      };
      const onResize = () => { if (d.isConnected) z.fit(); }; addEventListener('resize', onResize);
      img.onload = () => { $('.mk-load', d).remove(); z.fit(img.naturalWidth, img.naturalHeight); };
      img.onerror = () => { const l = $('.mk-load', d); if (l) l.innerHTML = `<p>${esc(t('mkNoPhoto'))}</p>`; };
      img.src = src;
      draw();
    });
  }

  // Marks a saved photo (record col/id, photo entry p): opens the editor on the original and saves the marked copy.
  async function editSaved(col, id, p) {
    if (!p) return false;
    const src = await DPPhotos.origSrc(p.id, p);
    if (!src) { toast(t('mkNoPhoto'), true); return false; }
    const r = await open(src, p.marks || []);
    if (!r) return false;
    try { await DPPhotos.annotate(col, id, p.id, r.blob, r.marks); toast(t(r.marks.length ? 'mkSaved' : 'mkRemoved')); return true; }
    catch (e) { console.warn('mark', e); toast(t('mkFail'), true); return false; }
  }

  window.DPMark = {open, render, flatten, editSaved, pack, unpack, COLS};
})();
