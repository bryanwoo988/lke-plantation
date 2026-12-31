// The real Open-Meteo, with a stand-in database (nothing is written anywhere): what functions/weather.js would keep is
// compared, day by day, with what Open-Meteo answers when it is asked again in another way (hour by hour, added up here).
// The places are made up (the repository is public). Run: node tools/check/weather-live.js
const W = require('../../functions/weather.js'), fake = require('./fake-db.js');
const P = {AA: [3.81, 101.85], BB: [3.85, 101.88]};
const near = (a, b, e) => a != null && b != null && Math.abs(a - b) <= e;
(async () => {
  let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', n, x); };
  const db = fake(); db.data.sites = Object.fromEntries(Object.entries(P).map(([k, [a, b]]) => [k, {name: k, cLat: a, cLng: b}]));
  let n = 0; const w = W({db, fetch: (...a) => { n++; return fetch(...a); }});
  const t0 = Date.now(), r = await w.run({ms: 20e3});
  console.log('run', JSON.stringify(r), 'requests', n, 'seconds', Math.round((Date.now() - t0) / 1000));
  ok('forecast and ERA5 came for both places', r.forecast === 2 && r.era === 2 && !r.err);
  const fc = db.data.weather.AA.fc; console.log('forecast', JSON.stringify(fc.days)); console.log('hours', fc.hp);
  ok('7 days with rain, chance and temperature', fc.days.length === 7 && fc.days.every(d => d.mm != null && d.p != null && d.hi != null && d.lo != null && d.c != null));
  const eraTo = db.data.weather.AA.eraTo, from = w._.addDays(eraTo, -14);
  console.log('ERA5 up to', eraTo);
  const u = `https://archive-api.open-meteo.com/v1/archive?latitude=${P.AA[0]}&longitude=${P.AA[1]}&start_date=${from}&end_date=${eraTo}&hourly=precipitation,temperature_2m&models=era5&timezone=Asia%2FKuala_Lumpur`;
  const j = await (await fetch(u)).json(); if (!j.hourly) console.log(JSON.stringify(j).slice(0, 300));
  const by = {}; j.hourly.time.forEach((t, i) => { const d = by[t.slice(0, 10)] = by[t.slice(0, 10)] || {r: 0, T: []}; d.r += j.hourly.precipitation[i]; d.T.push(j.hourly.temperature_2m[i]); });
  const kept = d => { const y = db.data.weatherYears['AA_' + d.slice(0, 4)], i = w._.dayNo(d); return {r: +y.r.split(',')[i], hi: +y.hi.split(',')[i], lo: +y.lo.split(',')[i], k: y.k[i]}; };
  for (const [d, x] of Object.entries(by)) { const k = kept(d), hi = Math.max(...x.T), lo = Math.min(...x.T);
    ok(d + ' kept = Open-Meteo hour by hour', k.k === 'e' && near(k.r, x.r, .11) && near(k.hi, hi, .31) && near(k.lo, lo, .31), `kept ${k.r} mm ${k.lo}–${k.hi}° | hours ${x.r.toFixed(1)} mm ${lo}–${hi}°`); }
  // and the same days asked for as days, the way the page shows them
  const dj = await (await fetch(u.replace('hourly=precipitation,temperature_2m', 'daily=precipitation_sum,temperature_2m_max,temperature_2m_min'))).json();
  dj.daily.time.forEach((d, i) => { const k = kept(d); ok(d + ' kept = Open-Meteo by day', near(k.r, dj.daily.precipitation_sum[i], .051) && near(k.hi, dj.daily.temperature_2m_max[i], .051) && near(k.lo, dj.daily.temperature_2m_min[i], .051)); });
  const y = db.data.weatherYears.AA_2026 || {}; console.log('2026 letters', y.k);
  const last = w._.addDays(w._.klDay(Date.now()), -1); ok('yesterday is there, as Best Match', kept(last).k === 'b', JSON.stringify(kept(last)));
  for (const [id, x] of Object.entries(db.data.weatherYears)) if (/^AA/.test(id)) { const v = x.r.split(',').filter(s => s !== '').map(Number); console.log(id, 'days', v.length, 'rain mm', Math.round(v.reduce((a, b) => a + b, 0)), 'days with at least 1, 2, 3, 5, 8, 10 mm', [1, 2, 3, 5, 8, 10].map(m => v.filter(q => q >= m).length).join(' ')); }
  console.log(bad ? bad + ' FAILED' : 'weather live ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
