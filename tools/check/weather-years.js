// Read-only: are the gardens' past years of weather filled in, and are they what Open-Meteo gives? Prints counts only (the logs are public):
// no garden names, no positions, no addresses of requests. Writes nothing.
const {initializeApp} = require('firebase-admin/app'), {getFirestore} = require('firebase-admin/firestore'); initializeApp({projectId: 'lke-plantation'}); const db = getFirestore();
const W = require('../../functions/weather.js')({db: null}), {dayNo, yearLen, klDay, addDays} = W._, FIRST = require('../../functions/weather.js').FIRST;
const today = klDay(Date.now()), Y = +today.slice(0, 4), near = (a, b, e) => a != null && b != null && Math.abs(a - b) <= e, r1 = v => v == null ? null : Math.round(v * 10) / 10;
(async () => {
  const sites = (await db.collection('sites').get()).docs.map(d => ({id: d.id, ...d.data()})).filter(s => !s.deleted), w = Object.fromEntries((await db.collection('weather').get()).docs.map(d => [d.id, d.data()]));
  const docs = Object.fromEntries((await db.collection('weatherYears').get()).docs.map(d => [d.id, d.data()]));
  const G = sites.filter(s => w[s.id] && typeof w[s.id].lat === 'number');
  console.log('gardens', sites.length, '| with a position', G.length, '| year records', Object.keys(docs).length, '| gardens showing a fetch error', G.filter(g => w[g.id].err).length, '| oldest forecast, minutes', Math.round((Date.now() - Math.min(...G.map(g => (w[g.id].fc || {}).at || 0))) / 6e4), '| ERA5 up to', [...new Set(G.map(g => w[g.id].eraTo))].join(' '));
  let missing = 0, whole = 0; const ok = {};
  for (let y = Y; y >= FIRST; y--) {
    const want = y === Y ? dayNo(today) : yearLen(y); let full = 0, done = 0, e = 0, b = 0, gap = 0, odd = 0;
    for (const g of G) {
      if ((w[g.id].done || {})[y]) done++;
      const x = docs[`${g.id}_${y}`]; if (!x) { gap += want; continue; }
      const c = ['r', 'hi', 'lo'].map(k => String(x[k]).split(',')); let m = 0;
      for (let i = 0; i < want; i++) { const k = x.k[i], v = c.map(q => q[i] === '' || q[i] == null ? NaN : +q[i]); if (k === 'e') e++; else if (k === 'b') b++; if ((k !== 'e' && k !== 'b') || v.some(n => !isFinite(n))) m++; else if (v[0] < 0 || v[0] > 400 || v[1] > 42 || v[2] < 12 || v[1] < v[2]) odd++; }
      if (c.some(q => q.length !== yearLen(y)) || x.k.length !== yearLen(y)) odd++;
      gap += m; if (!m) { full++; (ok[y] = ok[y] || []).push(g); }
    }
    missing += gap; whole += full;
    console.log(y, 'gardens complete', full + '/' + G.length, '| marked done', done, '| days ERA5', e, 'Best Match', b, 'missing', gap, '| odd figures', odd);
  }
  console.log('TOTAL garden-years complete', whole + '/' + G.length * (Y - FIRST + 1), '| days missing', missing);
  // five days of every filled year, every garden, asked again from Open-Meteo
  let n = 0, same = 0, rain = 0; const bad = {}; let failed = 0;
  for (const y of Object.keys(ok).map(Number).sort()) {
    const l = ok[y], last = y === Y ? dayNo(G.map(g => w[g.id].eraTo).sort()[0]) : yearLen(y) - 1, from = addDays(`${y}-01-01`, Math.floor(Math.random() * (last - 4))), to = addDays(from, 4);
    const q = {latitude: l.map(g => w[g.id].lat.toFixed(4)).join(','), longitude: l.map(g => w[g.id].lng.toFixed(4)).join(','), start_date: from, end_date: to, daily: 'precipitation_sum,temperature_2m_max,temperature_2m_min', models: 'era5', timezone: 'Asia/Kuala_Lumpur'};
    let j = null; for (let t = 0; t < 3 && !j; t++) { try { const r = await fetch('https://archive-api.open-meteo.com/v1/archive?' + new URLSearchParams(q), {signal: AbortSignal.timeout(20e3)}); if (r.ok) j = await r.json(); else if (t < 2) await new Promise(s => setTimeout(s, 4000)); } catch (x) { await new Promise(s => setTimeout(s, 3000)); } }
    if (!j) { failed++; console.log(y, 'Open-Meteo gave no answer'); continue; }
    let a = 0, s = 0; (Array.isArray(j) ? j : [j]).forEach((x, i) => { const d = docs[`${l[i].id}_${y}`], c = ['r', 'hi', 'lo'].map(k => d[k].split(',')); x.daily.time.forEach((day, m) => { const p = dayNo(day), v = [x.daily.precipitation_sum[m], x.daily.temperature_2m_max[m], x.daily.temperature_2m_min[m]]; a++; if (v[0] > 0) rain++; if (d.k[p] === 'e' && v.every((z, h) => near(+c[h][p], r1(z), .051))) s++; }); });
    n += a; same += s; console.log(y, 'days compared', a, 'same', s); await new Promise(r => setTimeout(r, 700));
  }
  console.log('COMPARED', n, 'same', same, 'different', n - same, '| of them with rain', rain, '| years without an answer', failed);
})().catch(e => { console.log('stopped:', e.code || e.name); process.exit(1); });
