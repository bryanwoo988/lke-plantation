// functions/weather.js with a stand-in database and a stand-in Open-Meteo: what is kept, what is never overwritten,
// and that a day without a figure stays empty. Run: node tools/check/weather-test.js
const W = require('../../functions/weather.js'), fake = require('./fake-db.js');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : x); };
const D = 864e5, iso = ms => new Date(ms).toISOString().slice(0, 10);
(async () => {
  const db = fake(); let clock = Date.parse('2026-12-31T06:00:00Z'), calls = [], mode = '';   // 2 in the afternoon in Malaysia
  db.data.sites = {AA: {name: 'a', nTrees: 3}, BB: {name: 'b', cLat: 3.9, cLng: 101.9}, CC: {name: 'c'}, ZZ: {name: 'z', deleted: true, cLat: 1, cLng: 1}};
  db.data.trees = {t1: {site: 'AA', lat: 3.8, lng: 101.8}, t2: {site: 'AA', lat: 3.8002, lng: 101.8002}, t3: {site: 'AA', lat: 9, lng: 90}};
  const rain = d => (Date.parse(d) / D) % 7 === 0 ? 12.34 : (Date.parse(d) / D) % 2;
  const get = async u => {
    const q = Object.fromEntries(new URL(u).searchParams); calls.push({u, q});
    if (mode === '429') return {ok: false, status: 429, json: async () => ({error: true, reason: 'Hourly API request limit exceeded.'})};
    if (mode === 'down') throw new Error('fetch failed');
    const n = q.latitude.split(',').length, today = iso(clock + 8 * 36e5);
    const a = q.start_date || iso(Date.parse(today) - q.past_days * D), b = q.end_date || iso(Date.parse(today) + (q.forecast_days - 1) * D), t = [];
    for (let x = Date.parse(a); x <= Date.parse(b); x += D) t.push(iso(x));
    const arch = u.includes('archive-api'), late = iso(Date.parse(today) - 5 * D), v = (d, f) => arch && d > late ? null : f(d);
    const one = {daily: {time: t, precipitation_sum: t.map(d => v(d, x => arch ? rain(x) : 5)), temperature_2m_max: t.map(d => v(d, () => arch ? 32.04 : 30)), temperature_2m_min: t.map(d => v(d, () => 23)), weather_code: t.map(() => 80), precipitation_probability_max: t.map(() => 70)},
      hourly: {time: t.flatMap(d => Array.from({length: 24}, (_, h) => d + 'T' + String(h).padStart(2, '0') + ':00')), precipitation_probability: t.flatMap(() => Array.from({length: 24}, (_, h) => h))}};
    return {ok: true, status: 200, json: async () => n === 1 ? one : Array.from({length: n}, () => one)};
  };
  const w = W({db, fetch: get, wait: async () => {}, now: () => clock});
  const at = (s, d) => { const y = db.data.weatherYears[s + '_' + d.slice(0, 4)], i = w._.dayNo(d); return y && [y.r, y.hi, y.lo].map(x => x.split(',')[i]).concat(y.k[i]); };
  let r = await w.run();
  ok('two gardens with a place, one without, a deleted one left out', r.gardens === 2 && r.noPlace.join() === 'CC' && db.data.weather.CC.noPlace === true && !db.data.weather.ZZ, JSON.stringify(r));
  ok('the middle is not moved by one wrong point', Math.abs(db.data.weather.AA.lat - 3.8) < .01);
  ok('past days ask for ERA5 by name', calls.filter(c => c.u.includes('archive')).every(c => c.q.models === 'era5'));
  ok('the forecast leaves the choice of model to Open-Meteo', calls.filter(c => c.u.includes('/forecast')).every(c => !('models' in c.q)));
  ok('all in Malaysia time', calls.every(c => c.q.timezone === 'Asia/Kuala_Lumpur'));
  ok('forecast: 7 days from today', db.data.weather.AA.fc.days.length === 7 && db.data.weather.AA.fc.days[0].d === '2026-12-31' && db.data.weather.AA.fc.days[6].d === '2027-01-06');
  ok('hours of today and tomorrow', db.data.weather.AA.fc.hp.split(',').length === 48 && db.data.weather.AA.fc.hp.split(',')[15] === '15');
  ok('an old day is ERA5, rounded to one decimal', JSON.stringify(at('AA', '2026-12-10')) === JSON.stringify([String(Math.round(rain('2026-12-10') * 10) / 10), '32', '23', 'e']), JSON.stringify(at('AA', '2026-12-10')));
  ok('the newest days are Best Match for now', at('AA', '2026-12-28')[3] === 'b' && at('AA', '2026-12-26')[3] === 'e');
  ok('today and later are not kept as past weather', at('AA', '2026-12-31')[3] === '-' && at('AA', '2026-12-31')[0] === '');
  ok('ERA5 is up to 26 December', db.data.weather.AA.eraTo === '2026-12-26');
  ok('every year since ' + W.FIRST + ' for both gardens', r.left === 0 && Object.keys(db.data.weatherYears).length === 2 * (2026 - W.FIRST + 1), Object.keys(db.data.weatherYears).length);
  ok('a leap year has 366 days', db.data.weatherYears.AA_2024.k.length === 366 && db.data.weatherYears.AA_2024.k === 'e'.repeat(366));
  ok('every year is whole', Object.values(db.data.weatherYears).filter(x => x.y < 2026).every(x => /^e+$/.test(x.k)));
  calls = []; clock += 36e5; r = await w.run(); ok('an hour later nothing is asked again', calls.length === 0, calls.length);
  clock += 3 * 36e5; r = await w.run(); ok('three hours later only the forecast', calls.length === 1 && calls[0].u.includes('/forecast'));
  // two days later, across new year: Best Match days turn into ERA5
  clock = Date.parse('2027-01-02T06:00:00Z'); calls = []; r = await w.run();
  ok('28 December is ERA5 now', at('AA', '2026-12-28')[3] === 'e' && at('AA', '2026-12-31')[3] === 'b', JSON.stringify([at('AA', '2026-12-28'), at('AA', '2026-12-31')]));
  ok('new year has its own record', at('AA', '2027-01-01')[3] === 'b' && db.data.weatherYears.AA_2027.k.length === 365);
  // Open-Meteo away
  const before = JSON.stringify(db.data.weatherYears); mode = 'down'; clock += 864e5; r = await w.run();
  ok('Open-Meteo away: the garden says so, what was kept stays', db.data.weather.AA.err === 'net' && JSON.stringify(db.data.weatherYears) === before && !!db.data.weather.AA.fc.days.length);
  mode = '429'; calls = []; r = await w.run(); ok('over the limit: one try, no more', calls.length === 1 && db.data.weather.AA.err === 'limit', calls.length);
  mode = ''; r = await w.run(); ok('back again: the notice goes', db.data.weather.AA.err === '' && r.err === '');
  // a garden that gets its first trees
  db.data.trees.t9 = {site: 'CC', lat: 3.7, lng: 101.7}; db.data.sites.CC.nTrees = 1; r = await w.run();
  ok('a new garden is filled by itself', r.gardens === 3 && db.data.weatherYears.CC_2015 && !db.data.weather.CC.noPlace, JSON.stringify(r));
  console.log(bad ? bad + ' FAILED' : 'weather ok'); process.exit(bad ? 1 : 0);
})();
