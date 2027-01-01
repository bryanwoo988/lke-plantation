// (The workers app loads this file only for the figures 「问我」 needs, pages/ask.js; it has no weather page.)
// 天气 (Bryan 12-31), management app: one garden at a time (or all side by side). Every figure says what it is:
//   真的 = read off the garden's rain gauge (rains) · 预估 = past weather from Open-Meteo, ERA5 (weatherYears) · 推测 = the next days, Best Match (weather/{site}.fc)
// The page never calls Open-Meteo itself: the server fetches (functions/weather.js) and the page reads our own database.
// What the figures add up to is worked out in rainmath.js; filling in the gauge is in rain.js.
(function () {
  const {$, $$, esc, t} = DP;
  const {icon, fmt, sheet, empty} = DPUI;
  const M = DPRain, RL = () => window.DPRainLog, n1 = v => fmt.n(v, 1), n0 = v => fmt.n(Math.round(v)), today = () => DP.today();
  const mm = v => `${n1(v)} ${t('rn_mm')}`, mm0 = v => `${n0(v)} ${t('rn_mm')}`, dd = n => t('w_nDays', {n: fmt.n(n)}), deg = v => v == null ? '' : `${n1(v)}°`;
  const opt = () => ({mm: +App.settings.rainDayMm > 0 ? +App.settings.rainDayMm : 1, estMm: +App.settings.rainDayEst > 0 ? +App.settings.rainDayEst : 1});
  const KIND = {real: ['w_real', 'raingauge'], est: ['w_est', 'calc'], fc: ['w_fc', 'cal']};
  const k = (kind, txt = '', sm = true) => `<span class="w-k ${kind} ${sm ? 'sm' : ''}">${icon(KIND[kind][1])}${esc(txt || t(KIND[kind][0]))}</span>`;
  const phone = () => innerWidth < 700;
  const dShort = d => DP.intl('DateTimeFormat', {month: 'short', day: 'numeric'}).format(new Date(d + 'T12:00:00'));
  const mShort = m => DP.intl('DateTimeFormat', {month: 'short'}).format(new Date(m + '-15T12:00:00'));
  const note = pairs => `<div class="w-src">${icon('info')}<div>${pairs.filter(Boolean).map(([a, b]) => `<p><b>${esc(a)}</b> ${esc(b)}</p>`).join('')}</div></div>`;

  // ---------- figures ----------
  const kept = new Map();   // a garden's past weather, read once and kept for 20 minutes
  async function estOf(site) {
    const c = kept.get(site); if (c && Date.now() - c.at < 12e5) return c.p;
    const p = DPStore.list('weatherYears', {where: [['site', '==', site]]}).then(l => M.estMap(l)); kept.set(site, {at: Date.now(), p});
    p.catch(() => kept.delete(site)); return p;
  }
  // From a garden's first reading on, a day nobody filled in had no rain (Bryan 12-31), so a stretch needs to know: is there a reading before it?
  const readQ = (site, from, to) => ({where: [['sd', '>=', `${site}_${from}`], ['sd', '<=', `${site}_${to}`]]});
  // the first (dir asc) or last (desc) reading of a garden that is not deleted, before a day if one is given
  async function oneRead(site, dir, before) {
    let a = site + '_', b = before ? `${site}_${before}` : site + '_9';
    for (let i = 0; i < 20; i++) {
      const l = await DPStore.list('rains', {where: [['sd', dir === 'asc' && i ? '>' : '>=', a], ['sd', '<', b]], order: ['sd', dir], limit: 12}), x = l.find(y => !y.deleted);
      if (x || l.length < 12) return x || null;
      if (dir === 'asc') a = l[l.length - 1].sd; else b = l[l.length - 1].sd;
    }
    return null;
  }
  const hadBefore = async (site, from) => !!(await oneRead(site, 'desc', from));
  const lastOver = to => to >= today() ? DP.addDays(today(), -1) : to;   // today is not over yet

  // ---------- pictures ----------
  const sky = code => {
    const cloud = (x, y, s, f) => `<path transform="translate(${x} ${y}) scale(${s})" fill="${f}" d="M10 26a8 8 0 1 1 1.6-15.84A10 10 0 0 1 30.8 13 6.6 6.6 0 0 1 30 26z"/>`;
    const drops = n => Array.from({length: n}, (_, i) => `<path d="M${13 + i * 6.5} 30l-2.2 5.5" stroke="#2a7cff" stroke-width="2.8" stroke-linecap="round"/>`).join('');
    const sun = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffc21a"/>` + Array.from({length: 8}, (_, i) => { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); return `<path d="M${x + c * (r + 2.5)} ${y + s * (r + 2.5)}L${x + c * (r + 5.5)} ${y + s * (r + 5.5)}" stroke="#ffc21a" stroke-width="2.2" stroke-linecap="round"/>`; }).join('');
    const kind = M.sky(code);
    const b = {sun: sun(20, 20, 8.5), part: sun(26, 13, 6.5) + cloud(1, 8, .95, '#b9c6d3'), cloud: cloud(1, 5, 1.05, '#a9b7c5'), rain: cloud(1, 1, 1.05, '#8fa1b3') + drops(3), storm: cloud(1, 1, 1.05, '#6d7f93') + '<path d="M21 25l-5 7h4l-2 6 7-8.5h-4.2l2.6-4.5z" fill="#ffb300"/><path d="M11 30l-2 5M31 30l-2 5" stroke="#2a7cff" stroke-width="2.8" stroke-linecap="round"/>'}[kind];
    return `<svg class="wx" viewBox="0 0 40 40" role="img" aria-label="${esc(t('w_sky_' + kind))}">${b}</svg>`;
  };
  const niceMax = v => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1)))); const s = [.25, .5, 1, 2, 2.5, 5, 10].map(x => x * p).find(x => x * 5 >= v) || 2 * p; return [Math.max(s, .5) * Math.ceil(v / Math.max(s, .5)) || 5, Math.max(s, .5)]; };
  // the frame all charts share: grid, labels, a place to tap for each column
  function frame({n, max, min = 0, step, h, labels, unit = '', left}) {
    const ph = phone(), W = ph ? 340 : 1040, H = h || (ph ? 236 : 290), fs = ph ? 10.5 : 12, Lf = left || (ph ? (max > 999 ? 42 : 34) : 48), R = 6, T = 24, B = 30, cw = (W - Lf - R) / n, ch = H - T - B;
    const y = v => T + ch - (v - min) / (max - min) * ch, x = i => Lf + cw * (i + .5);
    let g = ''; for (let v = min; v <= max + 1e-6; v += step) g += `<line x1="${Lf}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl" ${v > min ? 'stroke-dasharray="3 4"' : ''}/><text x="${Lf - 7}" y="${y(v) + 4}" text-anchor="end" font-size="${fs}" class="gt">${esc(fmt.n(v, 1))}${unit}</text>`;
    const half = l => [...l].reduce((a, c) => a + (c > '\u2e80' ? 1 : .58), 0) * fs / 2;   // half the width of a label, so the last one is never cut
    const lab = labels.map((l, i) => l ? `<text x="${Math.min(W - 1 - half(l), Math.max(Lf + 2, x(i)))}" y="${H - 9}" text-anchor="middle" font-size="${fs}" class="lb">${esc(l)}</text>` : '').join('');
    return {ph, W, H, T, ch, cw, x, y, fs, L: Lf, R,
      svg: (inner, keys, tips) => `<svg class="w-ch" viewBox="0 0 ${W} ${H}" width="100%" role="img">${g}${inner}${lab}${keys ? keys.map((key, i) => `<rect class="hit" data-key="${esc(key)}" x="${Lf + cw * i}" y="${T - 10}" width="${cw}" height="${ch + 10}"><title>${esc(tips[i])}</title></rect>`).join('') : ''}</svg>`};
  }
  // which labels fit under the chart
  function labelsOf(parts, by) {
    const n = parts.length, ph = phone();
    if (by === 'year') return parts.map(p => n > (ph ? 8 : 30) && (n - 1 - parts.indexOf(p)) % 2 ? '' : p.key);
    if (by === 'month') { const st = Math.ceil(n / (ph ? 12 : 24)), one = parts[0].key.slice(0, 4) === parts[n - 1].key.slice(0, 4); return parts.map((p, i) => (n - 1 - i) % st ? '' : (ph && n > 8 ? String(+p.key.slice(5)) : mShort(p.key)) + (!one && (p.key.endsWith('-01') && !ph) ? ' ' + p.key.slice(0, 4) : '')); }
    const st = Math.max(1, Math.ceil(n / (ph ? 5 : 31))), few = n <= 31 && !ph; return parts.map((p, i) => (n - 1 - i) % st ? '' : few && p.key.slice(8) !== '01' && i ? String(+p.key.slice(8)) : dShort(p.key));
  }
  const tip = (p, by) => [by === 'day' ? fmt.day(p.key) : by === 'month' ? PC.monthName(p.key) : p.key, p.filled ? `${t('w_real')} ${mm(p.realMm)}` : '', p.blank ? by === 'day' ? t('w_blank') : t('w_blankN', {n: fmt.n(p.blank)}) : '', p.estDays ? `${t('w_est')} ${mm(p.estMm)}` : ''].filter(Boolean).join(' · ');
  const halo = 'stroke="var(--surface)" stroke-width="4" paint-order="stroke"';
  function lineOf(F, pts, cls, w) {   // pts: [i, v, temporary]; a gap in the days is a gap in the line; the newest days (temporary) are dashed
    let out = '', run = [];
    const flush = () => { if (run.length > 1) out += `<polyline class="${cls}${run.dash ? ' ds' : ''}" stroke-width="${w}" points="${run.map(p => `${F.x(p[0])},${F.y(p[1])}`).join(' ')}"/>`; run = []; };
    pts.forEach((p, i) => { const q = pts[i - 1]; if (!q || p[0] - q[0] !== 1) { flush(); run = [p]; run.dash = !!p[2]; return; } if (!!p[2] !== !!run.dash) { const last = run[run.length - 1]; flush(); run = [last]; run.dash = !!p[2]; } run.push(p); }); flush();
    return out;
  }
  const dots = (F, pts, cls, r) => pts.length > 62 ? '' : pts.map(p => `<circle class="${cls}" cx="${F.x(p[0])}" cy="${F.y(p[1])}" r="${r}"/>`).join('');
  function rainChart(parts, by, S) {
    const n = parts.length, o = opt();
    if (by === 'year') return stack(parts, by, [[p => p.realMm, 'real'], [p => p.fillMm, 'est']].filter(x => x[1] === 'real' ? S.real : S.est), p => p.mm, 0);
    const avg = by === 'month' && S.est ? parts.map(p => p.days >= 28 ? M.before(p.from, p.to, S.estMap) : null) : [], hasAvg = avg.some(Boolean);
    const top = Math.max(1, ...parts.map(p => Math.max(S.real ? p.realMm : 0, S.est ? p.estMm : 0)), ...avg.map(a => a ? a.mm : 0)), [max, step] = niceMax(top * 1.06), F = frame({n, max, step, labels: labelsOf(parts, by)}), bw = Math.max(1.5, F.cw * (by === 'day' ? .6 : .56)), rx = Math.min(bw / 3, F.ph ? 3 : 7);
    let bars = '', words = '';
    if (S.real) parts.forEach((p, i) => {
      if (!p.filled) { if (p.blank) bars += `<rect class="bl" x="${F.x(i) - bw / 2 + .7}" y="${F.y(0) - 4.6}" width="${Math.max(1.5, bw - 1.4)}" height="4" rx="2"/>`; return; }   // nobody filled in: an empty box on the line, never the green of a real 0
      const v = p.realMm, y = Math.min(F.y(v), F.y(0) - 2.5), up = Math.min(y, S.est && p.estDays ? F.y(p.estMm) : y);
      bars += `<rect class="rl" x="${F.x(i) - bw / 2}" y="${y}" width="${bw}" height="${F.y(0) - y}" rx="${rx}"/>`;
      if (by === 'day' ? v >= top * .75 && n <= 45 : n <= 14) words += by === 'day' ? `<text x="${Math.min(F.x(i), F.W - 15)}" y="${y - 6}" text-anchor="middle" font-size="${F.ph ? 11 : 12.5}" class="tr" ${halo}>${n1(v)}</text>` : `<text x="${F.x(i)}" y="${up - (F.ph ? 7 : 11)}" text-anchor="middle" font-size="${F.ph ? 11 : 13}" class="tr" ${halo}>${n0(v)}</text>`; });
    const pts = S.est ? parts.map((p, i) => p.estDays ? [i, p.estMm, by === 'day' && p.tmp > 0] : null).filter(Boolean) : [];
    if (by === 'month' && n <= 14) pts.forEach(([i, v]) => { if (!(S.real && parts[i].filled)) words += `<text x="${F.x(i)}" y="${F.y(Math.max(v, avg[i] ? avg[i].mm : 0)) - (F.ph ? 8 : 12)}" text-anchor="middle" font-size="${F.ph ? 10.5 : 12.5}" class="te" ${halo}>${n0(v)}</text>`; });
    const w = F.ph ? 1.8 : 2.4, line = lineOf(F, pts, 'hal', w + 2.6) + (hasAvg ? lineOf(F, avg.map((a, i) => a ? [i, a.mm] : null).filter(Boolean), 'av', w - .3) : '') + lineOf(F, pts, 'es', w) + dots(F, pts, 'eo', F.ph ? 2.3 : 3.6);
    const newest = by === 'day' && S.est ? parts.findIndex(p => p.tmp) : -1, shade = newest >= 0 ? `<rect class="tmp" x="${F.L + F.cw * newest}" y="${F.T}" width="${F.cw * (n - newest)}" height="${F.ch}"/>` : '';
    return F.svg(shade + bars + line + words, parts.map(p => p.key), parts.map(p => tip(p, by)))
      + `<div class="w-leg">${S.real ? `<span><i class="lg-b"></i>${esc(t('w_lgReal'))}</span>${parts.some(p => p.blank && !p.filled) ? `<span><i class="lg-e"></i>${esc(t('w_blank'))}</span>` : ''}` : ''}${S.est ? `<span><i class="lg-l"></i>${esc(t('w_lgEst'))}</span>${newest >= 0 ? `<span><i class="lg-l ds"></i>${esc(t('w_lgTmp'))}</span>` : ''}${hasAvg ? `<span><i class="lg-l av"></i>${esc(t('w_lgAvg'))}</span>` : ''}` : ''}</div>`;
  }
  // columns made of pieces, from the bottom: [[value, class]]; cap = full height (the days of the month)
  function stack(parts, by, pieces, total, dec, cap, small) {
    const n = parts.length, top = Math.max(1, ...parts.map(p => cap ? cap(p) : total(p) || 0)), [max, step] = cap && by === 'month' ? [35, 5] : niceMax(top * 1.05), F = frame({n, max, step, labels: labelsOf(parts, by)}), bw = Math.max(2, F.cw * .6), rx = Math.min(bw / 4, F.ph ? 3 : 6);
    const cols = parts.map((p, i) => {
      let a = 0, h = '';
      for (const [f, c] of pieces) { const v = f(p); if (!v) continue; const y0 = F.y(a), y1 = F.y(a + v); a += v; h += `<rect class="s-${c}" x="${F.x(i) - bw / 2 + 1}" y="${y1 + 1}" width="${Math.max(1, bw - 2)}" height="${Math.max(1, y0 - y1 - 1)}" rx="${rx}"/>`; if (!F.ph && small && y0 - y1 > 20 && bw > 26 && !['dry', 'blank', 'none'].includes(c)) h += `<text class="i-${c}" x="${F.x(i)}" y="${(y0 + y1) / 2 + 4.5}" text-anchor="middle" font-size="12.5">${fmt.n(v)}</text>`; }
      const v = total(p); if (v != null && n <= (F.ph ? 12 : 24)) { const at = pieces.filter(x => !['dry', 'blank', 'none'].includes(x[1])).reduce((s, [f]) => s + (f(p) || 0), 0); h += `<text x="${F.x(i)}" y="${F.y(at) - (F.ph ? 5 : 8)}" text-anchor="middle" font-size="${F.ph ? (v > 999 ? 9 : 11.5) : 14.5}" class="tt" ${halo}>${fmt.n(v, dec)}</text>`; }
      return h;
    }).join('');
    return F.svg(`<defs><pattern id="w-hx" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="var(--surface)"/><path d="M0 0v7" stroke="var(--line-2)" stroke-width="3"/></pattern></defs>` + cols, parts.map(p => p.key), parts.map(p => tip(p, by)));
  }
  function wetChart(parts, by, S) {
    const est = S.est, both = est && S.real;
    const P = [...(S.real ? [[p => p.wetR, 'real']] : []), ...(est ? [[p => p.wetE, 'est']] : []), [p => p.dryR + p.dryE, 'dry'], ...(S.real ? [[p => p.blank, 'blank']] : []), [p => p.none, 'none']];
    const some = parts.some(p => p.none), blank = S.real && parts.some(p => p.blank);
    return stack(parts, by, P, p => p.wet || p.dry ? p.wet : null, 0, p => p.days, both) + `<div class="w-leg">${S.real ? `<span><i class="lg-s real"></i>${esc(t('w_lgWetR'))}</span>` : ''}${est ? `<span><i class="lg-s est"></i>${esc(t(S.real ? 'w_lgWetE' : 'w_lgWetE1'))}</span>` : ''}<span><i class="lg-s dry"></i>${esc(t('w_lgDry'))}</span>${blank ? `<span><i class="lg-s blank"></i>${esc(t('w_blank'))}</span>` : ''}${some ? `<span><i class="lg-s none"></i>${esc(t(est ? 'w_lgNone' : 'w_lgNotFilled'))}</span>` : ''}</div>`;
  }
  function tempChart(parts, by) {
    const l = parts.map((p, i) => p.estDays ? [i, p.hi, p.lo, by === 'day' && p.tmp > 0] : null).filter(Boolean); if (!l.length) return `<p class="muted">${esc(t('w_noEst'))}</p>`;
    const lo = Math.floor((Math.min(...l.map(x => x[2])) - .5) / 5) * 5, hi = Math.ceil((Math.max(...l.map(x => x[1])) + .5) / 5) * 5, F = frame({n: parts.length, min: lo, max: hi, step: 5, unit: '°', h: phone() ? 190 : 220, labels: labelsOf(parts, by)}), w = F.ph ? 1.8 : 2.4, A = l.map(x => [x[0], x[1], x[3]]), Z = l.map(x => [x[0], x[2], x[3]]), r = F.ph ? 2 : 3.2;
    return F.svg(lineOf(F, A, 'thi', w) + lineOf(F, Z, 'tlo', w) + dots(F, A, 'tho', r) + dots(F, Z, 'tlo2', r), parts.map(p => p.key), parts.map(p => `${by === 'day' ? fmt.day(p.key) : by === 'month' ? PC.monthName(p.key) : p.key} · ${deg(p.lo)}–${deg(p.hi)}`))
      + `<div class="w-leg"><span><i class="lg-l hi"></i>${esc(t(by === 'day' ? 'w_hiDay' : 'w_hiAvg'))}</span><span><i class="lg-l lo"></i>${esc(t(by === 'day' ? 'w_loDay' : 'w_loAvg'))}</span></div>`;
  }

  // ---------- the page ----------
  const QUICK = [['30', 'w_q30'], ['month', 'w_qMonth'], ['year', 'x_thisYear'], ['last', 'x_lastYear'], ['ten', 'w_q10'], ['all', 'tc_all']];
  const quickRange = (q, first) => { const d = today(), y = +d.slice(0, 4); return {30: [DP.addDays(d, -29), d], month: [d.slice(0, 8) + '01', d], year: [`${y}-01-01`, d], last: [`${y - 1}-01-01`, `${y - 1}-12-31`], ten: [`${y - 9}-01-01`, d], all: [first || `${y - 9}-01-01`, d]}[q]; };
  const autoBy = (a, b) => { const n = M.gap(a, b) + 1; return n <= 62 ? 'day' : n <= 1100 ? 'month' : 'year'; };
  const VK = () => 'dp.weather.' + App.user.uid;
  if (APP_CFG.name !== 'workers') App.page('weather', {title: 'nav_weather', icon: 'rain', render(el, p) {
    if (p.view === 'src') return sources(el);
    const saved = (() => { try { return JSON.parse(DP.ls.get(VK()) || '{}') || {}; } catch (e) { return {}; } })();
    const okD = d => /^\d{4}-\d\d-\d\d$/.test(d || '') ? d : '';
    const st = {site: p.site === '*' ? '*' : App.mySites().includes(p.site) ? p.site : App.site(), q: okD(p.from) && okD(p.to) ? '' : p.q || saved.q || '30', from: okD(p.from), to: okD(p.to), by: ['day', 'month', 'year'].includes(p.by) ? p.by : '', real: saved.real !== false, est: saved.est !== false, rows: 31};
    if (!st.real && !st.est) st.real = st.est = true;
    // opened from a rain notice: that garden, with that day open
    let openDay = okD(p.day), dayLive = null;
    if (openDay) { App.markHere({day: ''}); st.by = ''; if (openDay >= DP.addDays(today(), -29)) st.q = '30'; else { st.q = ''; [st.from, st.to] = PC.monthRange(openDay.slice(0, 7)); } }
    let W = {}, est = null, estErr = false, near = [], had = false, rd = null, un = null, key = '', allYears = null, firstDay = '';
    el.innerHTML = DPUI.mtitle(t('nav_weather')) + `<div class="w-page"><div data-top></div><div data-loc></div><div data-kinds></div><div data-fc></div><div data-past></div></div>`;
    const sec = n => $(`[data-${n}]`, el), alive = () => el.isConnected && !!sec('past');
    const setRange = () => { if (st.q) [st.from, st.to] = quickRange(st.q, firstDay); if (st.to > today()) st.to = today(); if (st.from > st.to) [st.from, st.to] = [st.to, st.from]; };
    const mark = () => { App.markHere({site: st.site === App.site() ? '' : st.site, q: st.q === '30' ? '' : st.q, from: st.q ? '' : st.from, to: st.q ? '' : st.to, by: st.by}); DP.ls.set(VK(), JSON.stringify({q: st.q || '30', real: st.real, est: st.est})); };
    const all = () => st.site === '*';
    // today's gauge of every garden (the garden list shows it)
    App.watch('rains', {where: [['d', '==', today()]]}, l => { near = l.filter(x => !x.deleted); drawLoc(); });
    App.watch('weather', null, l => { W = Object.fromEntries(l.map(x => [x.id, x])); W._ = true; if (alive()) { drawFc(); if (rd) drawPast(); } }, () => { W._ = true; drawFc(); });
    let feat = null; App.onData(() => { const f = RL() && RL().on(); if (f !== feat) { feat = f; drawTop(); } });

    function drawTop() {
      sec('top').innerHTML = `<div class="w-top"><div class="acts"><button class="btn line" data-src>${icon('info')}${esc(t('w_srcBtn'))}</button>${feat ? `<button class="btn primary" data-fill>${icon('raingauge')}${esc(t('nav_rain'))}</button>` : ''}</div></div>`;
      $('[data-src]', el).onclick = () => App.go('weather', {view: 'src'});
      const f = $('[data-fill]', el); if (f) f.onclick = () => RL().open({});
    }
    const mmToday = id => { const l = near.filter(x => x.site === id); return l.length ? M.r1(l.reduce((a, x) => a + x.mm, 0)) : null; };
    function pickSite(id) { st.site = id; if (id !== '*') App.setSite(id); st.rows = 31; mark(); drawLoc(); drawFc(); load(); }
    function drawLoc() {
      const b = sec('loc'); if (!b) return;
      const name = all() ? t('w_allSites') : App.siteName(st.site), sub = all() ? t('w_allSub', {n: App.mySites().length}) : t('w_locSub', {s: name}), ic = icon(all() ? 'grid' : 'pin');
      if (phone()) b.innerHTML = `<button class="w-loc ph" data-pick><span class="ic">${ic}</span><span class="tx"><small>${esc(t('w_nowSite'))}</small><b>${esc(name)}</b></span><span class="chg">${esc(t('rn_otherSite'))}${icon('chevD')}</span></button><div class="w-locs"><span>${esc(sub)}</span>${all() || !App.can('map') ? '' : `<button data-map>${icon('map')}${esc(t('w_onMap'))}</button>`}</div>`;
      else { const keep = $('.chips', b) ? $('.chips', b).scrollLeft : 0;
        b.innerHTML = `<div class="card w-loc"><div class="hd"><span class="ic">${ic}</span><span class="tx"><small>${esc(t('w_nowSite'))}</small><b>${esc(name)}</b></span><span class="sb">${esc(sub)}</span>${all() || !App.can('map') ? '' : `<button class="btn line" data-map>${icon('map')}${esc(t('w_onMap'))}</button>`}</div><div class="chips wrap"><button class="chip ${all() ? 'on' : ''}" data-s="*">${esc(t('w_allSites'))}</button>${App.orderSites(App.mySites()).map(id => `<button class="chip ${id === st.site ? 'on' : ''}" data-s="${esc(id)}">${esc(App.siteName(id))}</button>`).join('')}</div></div>`; if (keep) $('.chips', b).scrollLeft = keep; }
      $$('[data-s]', b).forEach(x => x.onclick = () => pickSite(x.dataset.s));
      const mp = $('[data-map]', b); if (mp) mp.onclick = () => App.go('map', {site: st.site});
      const pk = $('[data-pick]', b); if (pk) pk.onclick = () => {
        const s = sheet({title: t('w_pickTitle'), sub: t('w_pickSub'), body: `<div class="list w-pick"><button class="li tap ${all() ? 'on' : ''}" data-s="*"><span class="l-ic ${all() ? 'sel' : 'brand'}">${icon(all() ? 'check' : 'grid')}</span><span class="l-main"><b>${esc(t('w_allSites'))}</b></span></button>${App.orderSites(App.mySites()).map(id => { const v = mmToday(id), on = id === st.site; return `<button class="li tap ${on ? 'on' : ''}" data-s="${esc(id)}"><span class="l-ic ${on ? 'sel' : ''}">${icon(on ? 'check' : 'pin')}</span><span class="l-main"><b>${esc(App.siteName(id))}</b></span>${v == null ? `<span class="pill amber">${esc(t('rn_notYet'))}</span>` : `<span class="w-real num">${esc(mm(v))}</span>`}</button>`; }).join('')}</div>`});
        $$('[data-s]', s.el).forEach(x => x.onclick = () => { s.close(); pickSite(x.dataset.s); });
      };
    }
    sec('kinds').innerHTML = bar() + `<div class="card w-kinds">${[['real', 'w_k1', 'w_k1d'], ['est', 'w_k2', 'w_k2d'], ['fc', 'w_k3', 'w_k3d']].map(([a, h, d]) => `<div>${k(a, '', false)}<b class="h">${esc(t(h))}</b><p>${esc(t(d))}</p></div>`).join('')}</div>`;

    // --- the next 7 days ---
    const fcDoc = () => all() ? Object.values(W).filter(x => x && x.fc)[0] : W[st.site];
    function drawFc() {
      const b = sec('fc'); if (!b) return; const w = fcDoc(), fc = w && w.fc, d0 = today();
      const head = x => `<div class="card w-card"><div class="card-h"><h3>${esc(all() ? t('w_next') : t('w_nextOf', {s: App.siteName(st.site)}))}</h3>${k('fc', t('w_fcTag'), false)}<span class="sp"></span>${x}</div>`;
      const days = fc ? fc.days.filter(x => x.d >= d0) : [];
      if (!days.length) { b.innerHTML = head('') + (W._ ? empty('cloud', t(w && w.noPlace ? 'w_noPlace' : w && w.err ? 'w_cantGet' : 'w_notYet'), t(w && w.noPlace ? 'w_noPlaceHint' : 'w_notYetHint')) : '<div class="loading"><div class="spin"></div></div>') + '</div>'; return; }
      const old = Date.now() - fc.at > 9 * 36e5, now = new Date(), pk = M.peak(fc, {d: d0, h: now.getHours()}), hr = h => DP.intl('DateTimeFormat', {hour: 'numeric'}).format(new Date(2026, 0, 1, h % 24));
      const say = !pk ? '' : pk.low ? t('w_peakLow', {p: pk.p}) : t('w_peak', {a: hr(pk.from), b: hr(pk.to), p: pk.p});
      const nm = (x, i) => x.d === d0 ? t('today') : DP.intl('DateTimeFormat', {weekday: phone() ? 'short' : 'long'}).format(new Date(x.d + 'T12:00:00')), pc = v => v == null ? '—' : v + '%', tm = x => x.lo == null ? '—' : `${Math.round(x.lo)}–${Math.round(x.hi)}°`, rn = x => x.mm == null ? '—' : mm(x.mm);
      const body = phone() ? `<div class="w-dl"><div class="r hd"><span></span><span></span><span>${esc(t('w_chance'))}</span><span>${esc(t('rn_rain'))}</span><span>${esc(t('w_temp'))}</span></div>${days.map((x, i) => `<div class="r"><span class="d">${esc(nm(x, i))}<small>${esc(dShort(x.d))}</small></span>${sky(x.c)}<span class="pr num">${pc(x.p)}</span><span class="mm num">${esc(rn(x))}</span><span class="mm num tt2">${tm(x)}</span></div>`).join('')}</div>`
        : `<div class="w-days">${days.map((x, i) => `<div class="w-day ${x.d === d0 ? 'today' : ''}"><span class="d">${esc(nm(x, i))}</span><span class="dd">${esc(dShort(x.d))}</span>${sky(x.c)}<span class="cl">${esc(t('w_chance'))}</span><span class="pr num">${pc(x.p)}</span><span class="ln"><span>${esc(t('rn_rain'))}</span><b class="num">${esc(rn(x))}</b></span><span class="ln"><span>${esc(t('w_temp'))}</span><b class="num">${tm(x)}</b></span></div>`).join('')}</div>`;
      const pts = Object.values(W).filter(x => x && typeof x.lat === 'number'), far = Math.max(0, ...pts.flatMap(a => pts.map(c => DPTrees.metres(a, c)))) / 1000;
      b.innerHTML = head(`<small class="muted">${esc(t('w_updated', {t: fmt.dt(fc.at)}))}</small>`) + (old ? `<div class="r-warn">${icon('alert')}<span>${esc(t('w_old', {t: fmt.dt(fc.at)}))}</span></div>` : '')
        + (say ? `<div class="w-now">${icon('rain')}<span>${esc(say)}</span></div>` : '') + body + note([[t('w_from'), t('w_fcSrc')], pts.length > 1 && far < 15 ? [t('w_whySame'), t('w_whySameA', {n: pts.length, km: Math.max(1, Math.ceil(far))})] : null]) + '</div>';
    }

    // --- the past ---
    async function load() {
      setRange(); const my = key = [st.site, st.from, st.to].join('|'); if (un) { un(); un = null; } rd = null; drawPast();
      try {
        if (all()) {
          const y1 = +st.from.slice(0, 4), y2 = +st.to.slice(0, 4), ys = Array.from({length: y2 - y1 + 1}, (_, i) => y1 + i).slice(-30);
          const l = await DPStore.list('weatherYears', {where: [['y', 'in', ys]]}); if (key !== my) return;
          const by = {}; l.forEach(x => (by[x.site] = by[x.site] || []).push(x)); allYears = Object.fromEntries(Object.entries(by).map(([s, x]) => [s, M.estMap(x)]));
          had = Object.fromEntries(await Promise.all(App.mySites().map(async id => [id, await hadBefore(id, st.from).catch(() => false)]))); if (key !== my) return;
          un = App.watch('rains', {where: [['d', '>=', st.from], ['d', '<=', st.to]]}, r => { rd = r; drawPast(); }, () => { rd = []; drawPast(); }); return;
        }
        const site = st.site, [e, b4, f1] = await Promise.all([estOf(site).catch(x => { estErr = true; return new Map(); }), hadBefore(site, st.from).catch(() => false), firstOf(site)]);
        if (key !== my) return; est = e; had = b4;
        if (firstDay !== f1) { firstDay = f1; if (st.q === 'all' && st.from !== quickRange('all', f1)[0]) return load(); }
        un = App.watch('rains', readQ(site, st.from, st.to), r => { rd = r; drawPast(); }, () => { rd = []; drawPast(); });
      } catch (x) { console.warn(x); if (key === my) { rd = []; est = est || new Map(); allYears = allYears || {}; estErr = true; drawPast(); } }
    }
    const firstOf = async site => { const e = await estOf(site).catch(() => new Map()); const a = e.keys().next().value || ''; const r = await oneRead(site, 'asc').catch(() => null); return r && (!a || r.d < a) ? r.d : a; };
    function filters(by) {
      const ck = (id, on, txt) => `<button type="button" class="w-ck ${id} ${on ? 'on' : ''}" data-ck="${id}" aria-pressed="${on}"><span class="bx">${on ? icon('check') : ''}</span>${esc(t(txt))}</button>`, long = M.gap(st.from, st.to) > 366;
      return `<div class="w-fl"><span class="lb">${esc(t('w_time'))}</span><div class="w-rg"><input type="date" data-from value="${st.from}" max="${today()}" aria-label="${esc(t('x_from'))}"><span>${esc(t('w_to'))}</span><input type="date" data-to value="${st.to}" max="${today()}" aria-label="${esc(t('x_to'))}"></div><div class="chips">${QUICK.map(([q, l]) => `<button type="button" class="chip ${st.q === q ? 'on' : ''}" data-q="${q}">${esc(t(l))}</button>`).join('')}</div></div>
        <div class="w-fl"><span class="lb">${esc(t('w_see'))}</span><div class="w-cks">${ck('real', st.real, 'w_ckReal')}${ck('est', st.est, 'w_ckEst')}</div><span class="ht">${esc(t('w_ckHint'))}</span></div>
        ${by ? `<div class="w-fl"><span class="lb">${esc(t('w_show'))}</span><div class="seg" data-by>${[['day', 'w_byDay'], ['month', 'w_byMonth'], ['year', 'w_byYear']].map(([v, l]) => `<button type="button" data-v="${v}" class="${v === by ? 'on' : ''}" ${v === 'day' && long ? 'disabled' : ''}>${esc(t(l))}</button>`).join('')}</div></div>` : ''}`;
    }
    function wireFilters(b) {
      const on = $('[data-q].on', b), row = on && on.parentElement; if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - 40;   // the chosen one is in view on a phone
      $$('[data-q]', b).forEach(x => x.onclick = () => { st.q = x.dataset.q; st.by = ''; st.rows = 31; setRange(); mark(); load(); });
      const f = $('[data-from]', b), to = $('[data-to]', b), ch = () => { if (!okD(f.value) || !okD(to.value)) return; st.q = ''; st.from = f.value < '1940-01-01' ? '1940-01-01' : f.value; st.to = to.value; st.by = ''; st.rows = 31; setRange(); mark(); load(); }; f.onchange = to.onchange = ch;
      $$('[data-ck]', b).forEach(x => x.onclick = () => { const id = x.dataset.ck, other = id === 'real' ? 'est' : 'real'; st[id] = !st[id]; if (!st[id] && !st[other]) st[other] = true; mark(); drawPast(); });   // one of the two always stays on
      const s = $('[data-by]', b); if (s) s.onclick = e => { const x = e.target.closest('[data-v]'); if (x && !x.disabled) { st.by = x.dataset.v; st.rows = 31; mark(); drawPast(); } };
      const xp = $('[data-xp]', b); if (xp) xp.onclick = () => PX.weather({site: all() ? '' : st.site, from: st.from, to: st.to, real: st.real, est: st.est, by: st.by || autoBy(st.from, st.to)});
    }
    const kpi = (l, v, u, tag) => `<div class="w-kpi"><small>${esc(l)}</small><b class="num">${v}${u ? `<em>${esc(u)}</em>` : ''}</b><span class="tg">${tag}</span></div>`;
    const headOf = title => `<div class="card-h"><h3>${esc(title)}</h3><span class="sp"></span><button class="btn line sm" data-xp>${icon('download')}${esc(t('w_export'))}</button></div>`;
    function drawPast() {
      const b = sec('past'); if (!b) return;
      if (document.activeElement && b.contains(document.activeElement) && document.activeElement.matches('input[type=date]') && rd) document.activeElement.blur();
      const by = st.by && !(st.by === 'day' && M.gap(st.from, st.to) > 366) ? st.by : autoBy(st.from, st.to), title = all() ? t('w_eachSite') : t('w_pastOf', {s: App.siteName(st.site)});
      if (!rd) { b.innerHTML = `<div class="card w-card">${headOf(title)}${filters(all() ? '' : by)}<div class="loading"><div class="spin"></div></div></div>`; return wireFilters(b); }
      if (all()) return drawAll(b, title);
      const o = opt(), rm = M.realMap(rd, {from: st.from, to: lastOver(st.to), before: had}), S = {real: st.real, est: st.est, realMap: rm, estMap: est}, OO = {...o, real: st.real, est: st.est};
      const end = st.to === today() && !(st.real && rm.has(st.to)) ? DP.addDays(st.to, -1) : st.to, from = st.from > end ? end : st.from;   // today counts once the gauge was read
      const s = M.sum(from, end, rm, est, OO), P = M.parts(from, end, by, rm, est, OO);
      b.innerHTML = `<div class="card w-card">${headOf(title)}${filters(by)}${warn(s)}
        <div class="w-kpis">${kpis(s, P, by, rm, from, end)}</div>
        <div class="w-sub"><h4>${esc(t(by === 'year' ? 'w_rainYear' : 'rn_rain'))}</h4>${st.real ? k('real') : ''}${st.est ? k('est') : ''}</div>${rainChart(P, by, S)}${by === 'year' && st.real && st.est ? `<div class="w-leg"><span><i class="lg-s real"></i>${esc(t('w_lgReal'))}</span><span><i class="lg-s est"></i>${esc(t('w_lgFill'))}</span></div>` : ''}
        ${by === 'day' ? '' : `<div class="w-sub mt"><h4>${esc(t(by === 'month' ? 'w_wetMonth' : 'w_wetYear'))}</h4>${st.real ? k('real') : ''}${st.est ? k('est') : ''}</div><div class="w-yr"><b>${esc(dd(s.wet))}</b><div>${wetText(s)}</div></div>${wetChart(P, by, S)}`}
        <div class="w-sub mt"><h4>${esc(t('w_temp'))}</h4>${st.est ? k('est') : ''}</div>${st.est ? tempChart(P, by) : `<div class="w-none">${icon('eyeOff')}<span><b>${esc(t('w_noTempT'))}</b><small>${esc(t('w_noTemp'))}</small></span><button class="btn soft sm" data-ck="est">${esc(t('w_alsoEst'))}</button></div>`}
        ${note([st.real ? [t('w_nBar'), t('w_nBarA')] : null, st.est ? [t('w_nLine'), t('w_nLineA')] : null, st.real && st.est ? [t('w_nTotal'), t('w_nTotalA')] : null, st.real ? [t('w_nBlank'), t('w_nBlankA')] : null, [t('w_nWet'), t('w_nWetA', {v: mm(o.mm)}) + (st.est && o.estMm !== o.mm ? ' ' + t('w_nWetE', {v: mm(o.estMm)}) : '')], st.est ? [t('w_nMany'), t('w_nManyA')] : null])}</div>${table(P, by, s, rm)}`;
      wireFilters(b);
      $$('[data-key]', b).forEach(x => x.onclick = () => { const v = x.dataset.key; if (by === 'day') return daySheet(v, rm); st.q = ''; st.by = by === 'month' ? 'day' : 'month'; st.rows = 31; [st.from, st.to] = by === 'month' ? PC.monthRange(v) : [`${v}-01-01`, `${v}-12-31`]; setRange(); mark(); load(); sec('past').scrollIntoView({behavior: 'smooth', block: 'start'}); });
      const m = $('[data-more]', b); if (m) m.onclick = () => { st.rows += 62; drawPast(); };
      if (openDay) { const d = openDay; openDay = ''; daySheet(d, rm); } else if (dayLive) dayLive(rm);
    }
    const warn = s => { const l = []; if (st.est && estErr) l.push(t('w_estErr')); else if (st.est && est && !est.size) l.push(t('w_notYet') + ' ' + t('w_notYetHint')); else if (st.est && s.days > s.estDays + 1 && (!st.real || s.none)) l.push(t('w_gaps', {n: fmt.n(s.days - s.estDays)})); if (st.real && !s.filled) l.push(t(s.blank ? 'w_allBlank' : 'w_noGauge')); return l.map(x => `<div class="r-warn soft">${icon('info')}<span>${esc(x)}</span></div>`).join(''); };
    const wetText = s => st.real && st.est ? `${esc(t('w_wetOf', {n: fmt.n(s.dry)}))}${s.blank ? ' ' + esc(t('w_wetBlank', {n: fmt.n(s.blank)})) : ''}${s.none ? ' ' + esc(t('w_wetNone', {n: fmt.n(s.none)})) : ''}<br>${s.sure ? k('real', t('w_measured', {n: fmt.n(s.wetR)})) : ''} ${s.wetE || s.dryE ? k('est', t('w_estRest', {n: fmt.n(s.wetE)})) : ''}`
      : st.real ? `${esc(t('w_wetReal'))} ${esc(t('w_wetFilled', {n: fmt.n(s.filled)}))}${s.blank ? ' ' + esc(t('w_wetBlank', {n: fmt.n(s.blank)})) : ''}${s.none ? ' ' + esc(t('w_wetBefore', {n: fmt.n(s.none)})) : ''}` : esc(t('w_wetOf', {n: fmt.n(s.dry)})) + ' ' + k('est');
    function kpis(s, P, by, rm, from, end) {
      const both = st.real && st.est, U = t('rn_mm'), D = t('days'), mix = (a, b2) => (a ? k('real', a) : '') + (b2 ? k('est', b2) : ''), L = [], nm = p => by === 'year' ? p.key : by === 'month' ? (P[0].key.slice(0, 4) === P[P.length - 1].key.slice(0, 4) ? mShort(p.key) : PC.monthName(p.key)) : fmt.day(p.key);
      const has = s.sure || s.estDays; if (!has) return kpi(t('w_kRain'), '—', '', st.real ? k('real', t('w_filledN', {n: 0})) : k('est'));
      L.push(kpi(t('w_kRain'), n0(s.mm), U, both ? mix(s.sure ? mm0(s.realMm) : '', s.fillMm || !s.sure ? mm0(s.fillMm) : '') : st.real ? k('real', t('w_filledN', {n: s.filled})) : k('est')));
      L.push(kpi(t(st.real && !st.est ? 'w_kWetReal' : 'w_kWet'), fmt.n(s.wet), D, both ? mix(s.sure ? dd(s.wetR) : '', s.wetE || !s.sure ? dd(s.wetE) : '') : st.real ? k('real', t('w_filledN', {n: s.filled})) : k('est')));
      if (by === 'day') { if (s.topDay) L.push(kpi(t('w_kTopDay'), n1(s.topMm), U, k(s.topSrc, fmt.day(s.topDay)))); }
      else {
        const good = P.filter(p => p.wet + p.dry), a = good.slice().sort((x, y) => y.wet - x.wet)[0], c = good.slice().sort((x, y) => y.mm - x.mm)[0], src = (p, v, w) => both ? mix(v ? v : '', w ? w : '') : st.real ? k('real', v) : k('est', w);
        if (by === 'year') { const full = P.filter(p => p.days >= 365 && p.none < 10); if (full.length > 1) L.splice(0, 2, kpi(t('w_kAvgWet'), n0(full.reduce((x, p) => x + p.wet, 0) / full.length), D, mix(st.real && full.some(p => p.sure) ? t('w_real') : '', st.est ? t('w_est') : '')), kpi(t('w_kAvgRain'), n0(full.reduce((x, p) => x + p.mm, 0) / full.length), U, mix(st.real && full.some(p => p.sure) ? t('w_real') : '', st.est ? t('w_est') : ''))); }
        if (a && good.length > 1) L.push(kpi(t(by === 'year' ? 'w_kWetY' : 'w_kWetM'), esc(nm(a)), '', src(a, a.wetR ? dd(a.wetR) : '', a.wetE ? dd(a.wetE) : '')));
        if (c && good.length > 1) L.push(kpi(t(by === 'year' ? 'w_kRainY' : 'w_kRainM'), esc(nm(c)), '', src(c, c.realMm ? mm0(c.realMm) : '', c.fillMm ? mm0(c.fillMm) : '')));
      }
      if (st.est) {
        let e2 = end; if (!est.has(e2)) e2 = M.addD(e2, -1);   // today has a reading but no estimate yet
        const av = M.gap(from, e2) >= 27 ? M.before(from, e2, est) : null; if (av && av.mm > 0 && s.estDays === M.gap(from, e2) + 1) { const v = Math.round((s.estMm - av.mm) / av.mm * 100); L.push(kpi(t(v < 0 ? 'w_kLess' : 'w_kMore'), Math.abs(v), '%', k('est', t('w_kAvgTag')))); }
        if (st.real && by === 'day') { let a = 0, b2 = 0, n = 0; for (let d = from; d <= end; d = M.addD(d, 1)) { const g = rm.get(d), e = est.get(d); if (g && e && e.k === 'e') { n++; a += g.mm; b2 += e.r; } } if (n >= 7 && a > 0) { const v = Math.round((b2 - a) / a * 100); L.push(kpi(t(v < 0 ? 'w_kEraLess' : 'w_kEraMore'), Math.abs(v), '%', k('est', t('w_onDays', {n})))); } }
        if (s.hi != null) L.push(kpi(t('w_kTemp'), `${n1(s.hi)} / ${n1(s.lo)}`, '°', k('est')));
      }
      return L.join('');
    }
    function table(P, by, s, rm) {
      const ph = phone(), R = st.real, E = st.est, no = `<span class="no">${esc(t('w_notRead'))}</span>`, na = '<span class="no">—</span>', th = (l, r = 1) => `<th${r ? ' class="r"' : ''}>${esc(l)}</th>`, rows = P.slice().reverse(), show = rows.slice(0, by === 'day' ? st.rows : 400);
      let head, body;
      if (by === 'day') {
        head = th(t('date'), 0) + (R ? th(t('w_tReal')) : '') + (E ? th(t('w_tEst')) + (ph ? th(t('w_temp')) : th(t('w_tHi')) + th(t('w_tLo')) + th(t('w_tModel'), 0)) : '') + (R && !ph ? th(t('rn_who'), 0) + th(t('photos')) : '');
        const open = R && st.to === today() && !rm.has(today()) ? [{key: today()}] : [];   // today, not filled in yet: shown, not counted
        body = open.concat(show).map(p => { const g = R ? rm.get(p.key) : null, e = E ? est.get(p.key) : null, last = g && g.list[g.list.length - 1], pics = g ? g.list.flatMap(x => PC.photoList(x)) : [];
          const rv = !g ? p.key === today() ? `<span class="no">${esc(t('rn_notYet'))}</span>` : no : g.none ? `<span class="bk">${esc(mm(0))}<br><small>${esc(t('w_blank'))}</small></span>` : esc(mm(g.mm));
          return `<tr class="tap" data-key="${p.key}"><td><b>${esc(p.key === today() ? t('today') : ph ? dShort(p.key) : fmt.day(p.key))}</b></td>${R ? `<td class="r num w-real">${rv}</td>` : ''}${E ? `<td class="r num w-est">${e ? esc(mm(e.r)) + (ph && e.k === 'b' ? `<br><small>${esc(t('w_tmp'))}</small>` : '') : na}</td>` + (ph ? `<td class="r num w-est">${e ? `${deg(e.hi)}<br>${deg(e.lo)}` : na}</td>` : `<td class="r num w-est">${e ? deg(e.hi) : na}</td><td class="r num w-est">${e ? deg(e.lo) : na}</td><td>${e ? e.k === 'b' ? `<span class="muted">${esc(t('w_tmpBM'))}</span>` : 'ERA5' : ''}</td>`) : ''}${R && !ph ? `<td>${last ? `${esc(RL().nameOf(last))} <small>${esc(fmt.time(last.at))}</small>` : ''}</td><td class="r">${pics.length ? `<span class="w-ph">${icon('camera')}${pics.length}</span>` : ''}</td>` : ''}</tr>`; }).join('');
      } else {
        const fl = p => !p.sure ? '' : `<span class="muted">${esc(t('w_filledN', {n: p.filled}))}</span>`, both = R && E;
        const row = (p, name, tot) => `<tr ${tot ? 'class="tot"' : `class="tap" data-key="${p.key}"`}><td><b>${esc(name)}</b></td>${both || (E && !R) ? `<td class="r num ${E && !R ? 'w-est' : ''}"><b>${p.wet + p.dry ? esc(dd(p.wet)) : na}</b></td>` : ''}${R ? `<td class="r num w-real">${p.sure ? esc(dd(p.wetR)) + (ph && both ? `<br><small>${esc(t('w_filledN', {n: p.filled}))}</small>` : '') : no}</td>${ph && both ? '' : `<td class="r">${fl(p)}</td>`}` : ''}${both ? `<td class="r num w-est">${p.estDays ? esc(dd(p.estWet)) : na}</td>` : ''}${ph ? `<td class="r num"><b>${p.sure || p.estDays ? n0(p.mm) : na}</b></td>` : (R ? `<td class="r num w-real">${p.sure ? esc(mm0(p.realMm)) : no}</td>` : '') + (E ? `<td class="r num w-est">${p.estDays ? esc(mm0(p.estMm)) : na}</td><td class="r num w-est">${p.hi == null ? na : deg(p.hi)}</td><td class="r num w-est">${p.lo == null ? na : deg(p.lo)}</td>` : '')}</tr>`;
        head = th(t(by === 'month' ? 'w_month' : 'w_year'), 0) + (both || (E && !R) ? th(t('w_kWet')) : '') + (R ? th(t('w_tWetReal')) + (ph && both ? '' : th(t(ph ? 'w_tFilledS' : 'w_tFilled'))) : '') + (both ? th(t('w_tWetEst')) : '') + (ph ? th(t('w_tMm')) : (R ? th(t('w_tReal')) : '') + (E ? th(t('w_tEst')) + th(t('w_hiAvg')) + th(t('w_loAvg')) : ''));
        body = show.map(p => row(p, by === 'month' ? PC.monthName(p.key) : p.key)).join('') + (P.length > 1 ? row(s, t('w_total'), true) : '');
      }
      return `<div class="card pad0 w-tbl"><div class="card-h"><h3>${esc(t({day: 'w_eachDay', month: 'w_eachMonth', year: 'w_eachYear'}[by]))}</h3><small class="muted">${esc(t({day: 'w_tapDay', month: 'w_tapMonth', year: 'w_tapYear'}[by]))}</small></div><div class="tblwrap"><table class="tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${rows.length > show.length ? `<div class="tblfoot"><button class="btn line block" data-more>${esc(t('w_more', {n: rows.length - show.length}))}</button></div>` : ''}</div>`;
    }
    function daySheet(d, rm) {
      const site = st.site, e = est.get(d); let g, own, gone;
      const body = () => { g = rm.get(d); own = g ? g.list : []; gone = RL().hasDel() ? rd.filter(x => x.deleted && x.d === d) : []; return `<div class="w-sub">${k('real', '', false)}<h4>${esc(t('rn_gauge'))}</h4></div>
        ${own.length ? own.map(RL().dayHtml).join('') : `<p class="sub">${esc(d === today() ? t('w_todayBlank') : g ? t('w_blankDay') : t('w_noneThatDay') + (RL().on() ? ' ' + t('w_addEarlier') : ''))}</p>`}
        ${gone.map(RL().goneHtml).join('')}
        ${RL().on() && !own.length ? `<button class="btn soft block" data-add>${icon('raingauge')}${esc(t(d === today() ? 'nav_rain' : 'w_addDay'))}</button>` : ''}
        <div class="w-sub mt">${k('est', '', false)}<h4>${esc(t('w_kindEst'))}</h4></div>
        ${e ? PC.kv([[t('rn_rain'), esc(mm(e.r))], [t('w_tHi'), deg(e.hi)], [t('w_tLo'), deg(e.lo)], [t('w_from'), esc(e.k === 'b' ? t('w_srcTmp') : t('w_srcEra'))]]) : `<p class="sub">${esc(t(d === today() ? 'w_todayLater' : 'w_noEst'))}</p>`}`; };
      let was = body();
      const s = sheet({title: fmt.day(d), sub: App.siteName(site), body: was, onClose: () => { dayLive = null; }}); s.el.classList.add('r-day'); s.el.tabIndex = -1; s.el.focus();   // no ring on the close button
      const wire = () => { RL().wireDay(s.el, own, () => s.close()); const a = s.q('[data-add]'); if (a) a.onclick = () => { s.close(); RL().open({site, d}); }; };
      wire();
      dayLive = m => { rm = m; const h = body(); if (h === was || !s.el.isConnected) return; was = h; s.q('.sh-b').innerHTML = h; wire(); };   // a photo that arrives, or a change, shows by itself
    }
    function drawAll(b, title) {
      const o = opt(), by = {}; rd.forEach(x => (by[x.site] = by[x.site] || []).push(x));
      const L = App.mySitesInOrder().map(id => { const rm = M.realMap(by[id], {from: st.from, to: lastOver(st.to), before: had[id]}), e = (allYears || {})[id] || new Map(); return {id, s: M.sum(st.from, st.to === today() && !rm.has(today()) ? lastOver(st.to) : st.to, rm, e, o)}; }).sort((a, c) => (c.s.realMm - a.s.realMm) || (c.s.filled - a.s.filled));
      const max = Math.max(1, ...L.map(x => Math.max(st.real ? x.s.realMm : 0, st.est ? x.s.estMm : 0))) * 1.04, es = L.filter(x => x.s.estDays).map(x => x.s.estMm), same = es.length && Math.max(...es) - Math.min(...es) < 1;
      b.innerHTML = `<div class="card w-card">${headOf(title)}${filters('')}${st.est && estErr ? `<div class="r-warn soft">${icon('info')}<span>${esc(t('w_estErr'))}</span></div>` : ''}
        <div class="w-all">${L.map(({id, s}) => { const v = mmToday(id); return `<button class="ar" data-s="${esc(id)}"><span class="n">${esc(App.siteName(id))}</span><span class="tr">${st.real ? `<i style="width:${s.realMm / max * 100}%"></i>` : ''}${st.est && s.estDays ? `<u style="left:${s.estMm / max * 100}%"></u>` : ''}</span><span class="vs">${st.real ? `<b class="num w-real">${s.sure ? esc(mm0(s.realMm)) : esc(t('w_notRead'))}</b>` : ''}${st.est ? `<b class="num w-est">${s.estDays ? esc(mm0(s.estMm)) : '—'}</b>` : ''}</span><span class="td">${st.real ? (s.sure ? `<span class="muted">${esc(t('w_filledOf', {a: s.filled, b: s.days}))}</span>` : '') + (v == null ? `<span class="pill sm amber">${esc(t('rn_notYet'))}</span>` : `<span class="muted num">${esc(t('rn_todayMm', {v: mm(v)}))}</span>`) : ''}</span></button>`; }).join('')}</div>
        <div class="w-leg">${st.real ? `<span><i class="lg-b"></i>${esc(t('w_lgOwn'))}</span>` : ''}${st.est ? `<span><i class="lg-v"></i>${esc(same ? t('w_lgSame', {v: mm0(es[0])}) : t('w_lgEst'))}</span>` : ''}</div>
        ${note([st.real ? [t('w_nBar'), t('w_nAllA')] : null, st.real ? [t('w_nBlank'), t('w_nBlankA')] : null, st.est ? [t('w_nLine'), t('w_nLineA')] : null])}</div>`;
      wireFilters(b); $$('.ar[data-s]', b).forEach(x => x.onclick = () => { pickSite(x.dataset.s); scrollTo({top: 0, behavior: 'smooth'}); });
    }
    let wide = phone(); const rs = PC.debounce(() => { if (!alive()) return; if (wide !== phone()) { wide = phone(); drawLoc(); drawFc(); drawPast(); } }, 200); addEventListener('resize', rs); App.keep(() => removeEventListener('resize', rs));
    App.keepState(() => ({site: st.site, q: st.q, from: st.q ? '' : st.from, to: st.q ? '' : st.to, by: st.by}));
    feat = !!(RL() && RL().on()); drawTop(); drawLoc(); drawFc(); load();
  }});
  const bar = () => `<div class="w-om"><span class="ic">${icon('cloud')}</span><span><b>${esc(t('w_om')).replace('Open-Meteo', '<span style="white-space:nowrap">Open-Meteo</span>')}</b><small>${esc(t('w_omSub'))}</small></span></div>`;

  // ---------- where every figure comes from ----------
  function sources(el) {
    const o = opt(), S = [['w_s1', 'real', 'w_s1a', 'w_s1b', 'w_s1c', 'w_s1d'], ['w_s2', 'est', 'w_s2a', '=ERA5', 'w_s2c', 'w_s2d'], ['w_s3', 'est', 'w_s3a', 'w_s3b', 'w_s3c', 'w_s3d'], ['w_s4', 'est', 'w_s2a', 'w_s4b', 'w_s2c', 'w_s4d'], ['w_s5', 'fc', 'w_s5a', '=Best Match', 'w_s5c', 'w_s5d'], ['w_s6', 'fc', 'w_s5a', '=Best Match', 'w_s5c', 'w_s6d'], ['w_s7', 'est', 'w_s7a', '=ERA5', 'w_s7c', 'w_s7d'], ['w_s8', '', 'w_s8a', 'w_s8b', 'w_s8c', 'w_s8d']];
    const x = v => esc(v[0] === '=' ? v.slice(1) : t(v, {v: mm(o.mm)})), kk = a => a ? k(a) : `<span class="pill sm">${esc(t('w_sysMade'))}</span>`;
    el.innerHTML = DPUI.mtitle(t('w_srcBtn')) + `<div class="w-page"><div class="w-top"><div class="acts"><button class="btn line" data-bk>${icon('chevL')}${esc(t('w_backTo'))}</button></div></div>${bar()}
      <div class="card w-card"><div class="card-h"><h3>${esc(t('w_what'))}</h3></div><div class="w-expl">${[['real', 'rn_gauge', '', 'w_eG', 'w_eGu'], ['est', '=ERA5', 'w_eEs', 'w_eE', 'w_eEu'], ['fc', '=Best Match', 'w_eBs', 'w_eB', 'w_eBu']].map(([a, h, s, d, u]) => `<div class="w-ex">${k(a, '', false)}<h4>${x(h)}${s ? `<small>${esc(t(s))}</small>` : ''}</h4><p>${esc(t(d))}</p><span class="use">${esc(t(u))}</span></div>`).join('')}</div></div>
      ${phone() ? `<div class="card w-card"><div class="card-h"><h3>${esc(t('w_eachSrc'))}</h3></div><div class="w-sl">${S.map(s => `<div><div class="t">${x(s[0])}${kk(s[1])}</div><p><b>${esc(t('w_c1'))}</b> ${x(s[2])}<br><b>${esc(t('w_c2'))}</b> ${x(s[3])}<br><b>${esc(t('w_c3'))}</b> ${x(s[4])}<br><b>${esc(t('w_c4'))}</b> ${x(s[5])}</p></div>`).join('')}</div></div>`
        : `<div class="card pad0 w-tbl"><div class="card-h"><h3>${esc(t('w_eachSrc'))}</h3></div><div class="tblwrap"><table class="tbl w-st"><thead><tr>${['w_c0', 'w_cK', 'w_c1', 'w_c2', 'w_c3', 'w_c4'].map(c => `<th>${esc(t(c))}</th>`).join('')}</tr></thead><tbody>${S.map(s => `<tr><td>${x(s[0])}</td><td>${kk(s[1])}</td><td>${x(s[2])}</td><td>${x(s[3])}</td><td>${x(s[4])}</td><td>${x(s[5])}</td></tr>`).join('')}</tbody></table></div></div>`}
      <p class="muted w-cc">${esc(t('w_credit'))} <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a></p></div>`;
    $('[data-bk]', el).onclick = () => App.go('weather');
  }

  // ---------- the box on the map page ----------
  const boxes = new Map();
  async function mapBox(box, site) {
    if (!box) return;
    let c = boxes.get(site); if (!c || Date.now() - c.at > 6e5) { c = {at: Date.now(), p: Promise.all([DPStore.get('weather', site), DPStore.list('rains', readQ(site, today(), today()))]).catch(() => [null, []])}; boxes.set(site, c); }
    const [w, r] = await c.p; if (!box.isConnected) return;
    const d = w && w.fc && w.fc.days.find(x => x.d === today()), l = r.filter(x => !x.deleted), v = l.length ? M.r1(l.reduce((a, x) => a + x.mm, 0)) : null;
    box.innerHTML = `<button class="w-map"><span class="wi">${sky(d ? d.c : null)}</span><span class="tx"><b>${esc(t('w_mapT', {s: App.siteName(site)}))}</b>${d && d.p != null ? `<small>${esc(t('w_mapP', {p: d.p}))}${k('fc')}</small>` : ''}<small>${v == null ? esc(t('w_mapNo')) : esc(mm(v)) + k('real')}</small></span>${icon('chevR')}</button>`;
    box.firstElementChild.onclick = () => App.go('weather', {site});
  }

  // ---------- export ----------
  const wxOut = (pre = {}) => {
    const U = PX.ui, ck = (id, on, l) => `<button type="button" class="w-ck ${id} ${on ? 'on' : ''}" data-ck="${id}"><span class="bx">${on ? icon('check') : ''}</span>${esc(t(l))}</button>`, sel = {real: pre.real !== false, est: pre.est !== false, by: pre.by || 'day'};
    return PX.open({title: t('x_weather'), lead: t('w_xLead'),
      body: U.field(t('sites'), '<div data-sites></div>') + U.field(t('x_dates'), '<div data-range></div>') + U.field(t('w_xRow'), `<div class="seg" data-rowby>${[['day', 'w_oneDay'], ['month', 'w_oneMonth'], ['year', 'w_oneYear']].map(([v, l]) => `<button type="button" data-v="${v}">${esc(t(l))}</button>`).join('')}</div>`, t('w_xRowHint')) + U.field(t('w_xKinds'), `<div class="w-cks" data-cks></div>`, t('w_xKindsHint')),
      init: s => {
        const c = {sites: U.multi(s.q('[data-sites]'), U.siteItems(), pre.site ? [pre.site] : []), range: U.range(s.q('[data-range]'), '30'), sel};
        if (pre.from) { s.q('[data-f]').value = pre.from; s.q('[data-t]').value = pre.to; $$('[data-k]', s.q('[data-range]')).forEach(b => b.classList.remove('on')); }
        const rb = s.q('[data-rowby]'), rp = () => $$('[data-v]', rb).forEach(b => b.classList.toggle('on', b.dataset.v === sel.by)); rb.onclick = e => { const b = e.target.closest('[data-v]'); if (b) { sel.by = b.dataset.v; rp(); } }; rp();
        const cb = s.q('[data-cks]'), cp = () => { cb.innerHTML = ck('real', sel.real, 'w_ckReal') + ck('est', sel.est, 'w_ckEst'); }; cb.onclick = e => { const b = e.target.closest('[data-ck]'); if (!b) return; const id = b.dataset.ck, other = id === 'real' ? 'est' : 'real'; sel[id] = !sel[id]; if (!sel[id] && !sel[other]) sel[other] = true; cp(); }; cp();
        return c;
      },
      async run(c, format) {
        const {rows, from, to} = await exportRows({sites: c.sites.get(), ...c.range.get(), ...c.sel}); if (rows.length < 2) return 0;
        const W = APP_CFG.name === 'workers', about = W ? [[t('w_c1')], ['Open-Meteo.com (CC BY 4.0)']] : [[t('w_c0'), t('w_cK'), t('w_c1'), t('w_c2'), t('w_c4')], ...[['w_s1', 'w_real', 'w_s1a', 'w_s1b', 'w_s1d'], ['w_s2', 'w_est', 'w_s2a', '=ERA5', 'w_s2d'], ['w_s3', 'w_est', 'w_s3a', 'w_s3b', 'w_s3d'], ['w_s4', 'w_est', 'w_s2a', 'w_s4b', 'w_s4d'], ['w_s8', 'w_sysMade', 'w_s8a', 'w_s8b', 'w_s8d']].map(r => r.map(v => v[0] === '=' ? v.slice(1) : t(v, {v: mm(opt().mm)}))), [], [t('w_credit') + ' Open-Meteo.com']];
        const one = c.sites.get(); await PX.save(format, `${t('nav_weather')}${one.length === 1 ? '-' + App.siteName(one[0]) : ''}-${from}-${to}`, [{name: t('nav_weather'), rows, widths: c.sel.by === 'day' ? [12, 18, 12, 14, 12, 14, 14, 18, 14, 30, 18, 10, 8] : [12, 18, 12, 12, 12, 26, 14, 14, 16, 16, 24, 14, 34]}, {name: t(W ? 'w_c1' : 'w_xAbout'), rows: about, widths: [26, 12, 44, 26, 60]}], rows);
        return rows.length - 1;
      }});
  };
  // one row per day (or month, year), garden and kind of figure; a day nobody read the gauge says so and has no figure
  if (!PX.__lazy) PX.weather = wxOut;
  async function exportRows({sites, from, to, by, real, est}) {
    const o = opt(), day = by === 'day', out = [], C = {real: [t('rn_gauge'), t('w_noModel')], est: ['Open-Meteo', 'ERA5'], tmp: ['Open-Meteo', 'Best Match']};
    let a0 = from, b0 = to || today(); if (b0 > today()) b0 = today();
    const head = day ? [t('date'), t('site'), t('w_cK'), t('w_xMm'), t('w_xWet'), t('w_xHi'), t('w_xLo'), t('w_c1'), t('w_c2'), t('note'), t('rn_who'), t('x_time'), t('photos')] : [t(by === 'month' ? 'w_month' : 'w_year'), t('site'), t('w_cK'), t('w_xWetN'), t('w_xDryN'), t('w_xBlankN'), t('w_xNoneN'), t('w_xMm'), t('w_xHiA'), t('w_xLoA'), t('w_c1'), t('w_c2'), t('note')];
    const yn = v => v == null ? '' : t(v ? 'w_yes' : 'w_no'), v0 = v => v == null ? '' : v;
    for (const site of sites) {
      const e = est || !from ? await estOf(site) : new Map(); let a = from; const [r, bf] = await Promise.all([DPStore.list('rains', readQ(site, a || '1940-01-01', b0)), a ? hadBefore(site, a) : false]), rm = M.realMap(r, {from: a, to: lastOver(b0), before: bf});
      if (!a) a = [e.keys().next().value, rm.keys().next().value].filter(Boolean).sort()[0]; if (!a) continue; if (!a0 || a < a0) a0 = a;
      const open = b0 === today() && !rm.has(b0), end = open ? DP.addDays(b0, -1) : b0, name = App.siteName(site), rows = [];
      if (day) for (let d = a; d <= end; d = M.addD(d, 1)) {
        const g = rm.get(d), x = est ? e.get(d) : null;
        if (real && g) {
          const L = g.list, last = L[L.length - 1];
          rows.push([d, name, t('w_real'), g.mm, yn(!g.none && g.mm >= o.mm), '', '', ...C.real, g.none ? t('w_blank') : L.length > 1 ? t('w_xTwice', {n: L.length}) : '', last ? DP.uname(last.byName) || '' : '', last ? fmt.time(last.at) : '', L.reduce((n, y) => n + PC.photoList(y).length, 0) || '']);
        }
        if (x) rows.push([d, name, t('w_est'), x.r, yn(x.r >= o.estMm), x.hi, x.lo, ...(x.k === 'b' ? C.tmp : C.est), x.k === 'b' ? t('w_xTmp') : '', '', '', '']);
      } else for (const p of M.parts(a, end, by, rm, e, {...o, real, est})) {
        if (real && p.sure) rows.push([p.key, name, t('w_real'), p.wetR, p.dryR + p.blank, p.blank, p.days - p.sure, p.realMm, '', '', ...C.real, t('w_filledOf', {a: p.filled, b: p.days})]);
        if (est && p.estDays) rows.push([p.key, name, t('w_est'), p.estWet, p.estDays - p.estWet, '', p.days - p.estDays, p.estMm, v0(p.hi), v0(p.lo), ...C.est, p.tmp ? t('w_xTmpN', {n: p.tmp}) : '']);
        if (real && est && p.sure && p.estDays) rows.push([p.key, name, t('w_xBoth'), p.wet, p.dry, p.blank, p.none, p.mm, v0(p.hi), v0(p.lo), `${t('rn_gauge')} + Open-Meteo`, 'ERA5', t('w_nTotalA')]);
      }
      if (day && real && open) rows.push([b0, name, t('w_real'), '', '', '', '', ...C.real, t('rn_notYet'), '', '', '']);
      out.push(...rows);
    }
    return {rows: [head, ...out], from: a0 || '', to: b0};
  }
  window.DPWeather = {mapBox, exportRows, wxOut, estOf, _: {quickRange, autoBy, readQ, hadBefore, sky, k}};
})();
