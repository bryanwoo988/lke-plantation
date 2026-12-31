// Rain and temperature put together, for the 天气 page, the map, the export and the tests. No screen code here.
// Three kinds of figures, never mixed without saying so:
//   real = read off the garden's own rain gauge (rains), est = Open-Meteo's past weather (weatherYears), forecast = weather/{site}.fc
// Bryan 12-31: once a garden has its first reading, a day nobody filled in had no rain: 0 mm, a dry day, and it is always marked as "not filled in"
// (none: true), so it never looks like a 0 somebody read. A reading counts only on its own day. Before the first reading: the estimate.
(function () {
  const DAY = 864e5, ms = d => Date.parse(d + 'T00:00:00Z');
  const addD = (d, n) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
  const gap = (a, b) => Math.round((ms(b) - ms(a)) / DAY);          // whole days from a to b
  const r1 = v => Math.round(v * 10) / 10;
  const yLen = y => gap(y + '-01-01', (+y + 1) + '-01-01');

  // the year records of one garden -> Map(day -> {r, hi, lo, k})
  function estMap(years) {
    const m = new Map();
    for (const y of years || []) {
      const [r, hi, lo] = ['r', 'hi', 'lo'].map(k => String(y[k] || '').split(',')), k = y.k || '', d0 = y.y + '-01-01';
      for (let i = 0; i < k.length; i++) if (k[i] !== '-' && r[i] !== '') m.set(addD(d0, i), {r: +r[i], hi: +hi[i], lo: +lo[i], k: k[i]});
    }
    return m;
  }
  // the gauge readings of one garden -> Map(day -> {mm, list}), and {mm: 0, list: [], none: true} for the days nobody filled in.
  // o = {from, to: the days to fill up (to = yesterday: today is not over), before: there is a reading earlier than from}
  function realMap(readings, o = {}) {
    const by = new Map(), out = new Map();
    for (const x of readings || []) { if (!x || x.deleted || !x.d || typeof x.mm !== 'number') continue; const g = by.get(x.d) || by.set(x.d, []).get(x.d); g.push(x); }
    const days = [...by.keys()].sort(), first = o.before && o.from ? o.from : days[0];
    if (first && o.to) for (let d = first > (o.from || '') ? first : o.from; d <= o.to; d = addD(d, 1)) out.set(d, {mm: 0, list: [], none: true});
    for (const d of days) { const list = by.get(d).sort((a, b) => (a.at || 0) - (b.at || 0)); out.set(d, {mm: r1(list.reduce((a, b) => a + b.mm, 0)), list}); }
    return out;
  }
  // one day: what is known about it. wet: true / false / null (not known)
  //   src 'real' = from the gauge (g.none: nobody filled it in, so no rain); 'est' = Open-Meteo; '' = nothing
  function dayOf(d, real, est, o) {
    const g = real && real.get(d) || null, e = est && est.get(d) || null, x = {d, g, e, wet: null, src: ''};
    if (g) { x.wet = !g.none && g.mm >= o.mm; x.src = 'real'; }
    else if (e) { x.wet = e.r >= o.estMm; x.src = 'est'; }
    return x;
  }
  // totals of a stretch of days. o = {mm, estMm, real: true|false, est: true|false}
  // filled = days somebody filled in, blank = days nobody did (no rain), none = days without any figure
  function sum(from, to, real, est, o) {
    const R = o.real === false ? null : real, E = o.est === false ? null : est;
    const s = {from, to, days: 0, wetR: 0, dryR: 0, blank: 0, wetE: 0, dryE: 0, none: 0, filled: 0, realMm: 0, fillMm: 0, estMm: 0, estDays: 0, estWet: 0, tmp: 0, hi: 0, lo: 0, topDay: null, topMm: 0, topSrc: ''};
    if (from > to) return done(s);
    for (let d = from; d <= to; d = addD(d, 1)) {
      const x = dayOf(d, R, E, o); s.days++;
      if (x.g && x.g.none) s.blank++;
      else if (x.src === 'real') x.wet ? s.wetR++ : s.dryR++;
      else if (x.src === 'est') x.wet ? s.wetE++ : s.dryE++;
      else s.none++;
      if (x.g && !x.g.none) { s.filled++; s.realMm += x.g.mm; }
      if (x.e) { s.estMm += x.e.r; s.estDays++; if (x.e.r >= o.estMm) s.estWet++; s.hi += x.e.hi; s.lo += x.e.lo; if (x.e.k === 'b') s.tmp++; if (!x.g) s.fillMm += x.e.r; }
      const v = x.g ? x.g.mm : x.e ? x.e.r : 0;
      if (v > s.topMm) { s.topMm = v; s.topDay = d; s.topSrc = x.src; }
    }
    return done(s);
  }
  const done = s => { for (const k of ['realMm', 'fillMm', 'estMm']) s[k] = r1(s[k]); s.mm = r1(s.realMm + s.fillMm); s.wet = s.wetR + s.wetE; s.dry = s.dryR + s.blank + s.dryE; s.hi = s.estDays ? r1(s.hi / s.estDays) : null; s.lo = s.estDays ? r1(s.lo / s.estDays) : null; s.sure = s.filled + s.blank; return s; };
  // the stretch cut into days / months / years: [{key, from, to, ...totals}]
  function parts(from, to, by, real, est, o) {
    const out = [];
    for (let a = from; a <= to;) {
      const y = +a.slice(0, 4), m = +a.slice(5, 7);
      let b = by === 'day' ? a : by === 'month' ? addD(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1) : `${y}-12-31`;
      if (b > to) b = to;
      out.push({key: by === 'day' ? a : by === 'month' ? a.slice(0, 7) : a.slice(0, 4), ...sum(a, b, real, est, o)});
      a = addD(b, 1);
    }
    return out;
  }
  // Open-Meteo's rain on the same dates in the 10 years before: {mm, years} or null when a year is not whole
  function before(from, to, est, n = 10) {
    const y0 = +from.slice(0, 4), len = gap(from, to); if (len > 366) return null;
    let mm = 0;
    for (let i = 1; i <= n; i++) {
      const f = `${y0 - i}${from.slice(4) === '-02-29' ? '-02-28' : from.slice(4)}`, ty = +to.slice(0, 4) - i, t = `${ty}${to.slice(4) === '-02-29' ? '-02-28' : to.slice(4)}`;
      for (let d = f; d <= t; d = addD(d, 1)) { const e = est.get(d); if (!e) return null; mm += e.r; }
    }
    return {mm: r1(mm / n), years: n};
  }
  // when rain is most likely, from the chance hour by hour (48 hours from h0 0:00). now = {d, h}; only what is still to come
  function peak(fc, now) {
    if (!fc || !fc.hp || !now) return null;
    const p = fc.hp.split(',').map(v => v === '' ? null : +v), off = gap(fc.h0, now.d) * 24;
    if (off < 0 || off > 24) return null;
    const a = off + now.h, b = off + 24; let best = -1;
    for (let i = a; i < b && i < p.length; i++) if (p[i] != null && (best < 0 || p[i] > p[best])) best = i;
    if (best < 0) return null;
    const top = p[best]; if (top < 30) return {p: top, low: true};
    let f = best, t = best; const lim = Math.max(30, top - 10);
    while (f - 1 >= a && p[f - 1] >= lim) f--;
    while (t + 1 < b && t + 1 < p.length && p[t + 1] >= lim) t++;
    return {p: top, from: f - off, to: t - off + 1};
  }
  // WMO weather code -> picture
  const sky = c => c == null ? 'cloud' : c <= 1 ? 'sun' : c === 2 ? 'part' : c <= 48 ? 'cloud' : c >= 95 ? 'storm' : 'rain';

  const api = {addD, gap, r1, yLen, estMap, realMap, dayOf, sum, parts, before, peak, sky};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.DPRain = api;
})();
