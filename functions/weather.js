// Weather of each garden (Bryan 12-31). Everything comes from Open-Meteo (open-meteo.com) and is kept in our own database,
// so opening the page never calls Open-Meteo, and the figures stay when Open-Meteo can't be reached.
//   past rain and temperature: the archive, model ERA5, asked for by name (without a name Open-Meteo mixes several models)
//   the newest days, which ERA5 does not have yet (about 5 days late): the forecast's own past days (Best Match);
//     they are marked and replaced by ERA5 as soon as it is out
//   the next 7 days: the forecast (Best Match, Open-Meteo's own choice of models)
// weather/{site}            = {lat, lng, fc: {at, days: [{d, c, p, mm, hi, lo}], h0, hp}, eraTo, done: {year: true}, err, errAt}
// weatherYears/{site_year}  = {site, y, r, hi, lo, k}: one value per day of the year from 1 January, written as "0.4,3.2,,…"
//     r = rain in mm, hi / lo = highest / lowest temperature, k = one letter per day: e = ERA5, b = Best Match, - = nothing
// A day that Open-Meteo has no figure for stays empty. Nothing is ever made up here.
const TZ = 'Asia/Kuala_Lumpur', FIRST = 2010, OLD = 14;
const ERA = 'https://archive-api.open-meteo.com/v1/archive', FC = 'https://api.open-meteo.com/v1/forecast';
const DAY = 864e5;
const klDay = ms => new Date(ms + 8 * 36e5).toISOString().slice(0, 10);   // Malaysia is always 8 hours ahead
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const dayNo = d => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(d.slice(0, 4) + '-01-01T00:00:00Z')) / DAY);
const yearLen = y => dayNo(y + '-12-31') + 1;
const num = v => typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : null;
const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.32, (a.lng - b.lng) * 111.32 * Math.cos(a.lat * Math.PI / 180));

module.exports = ({db, fetch: get = fetch, wait = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now()}) => {
  // one request; the answer is always a list, one entry per place asked for
  async function ask(url, params, n) {
    const u = url + '?' + Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    let e = null;
    for (let i = 0; i < 3; i++) {
      if (i) await wait(e && e.limit === 'minute' ? 61e3 : 4000 * i);
      try {
        const r = await get(u, {signal: AbortSignal.timeout(40e3)});
        const j = await r.json().catch(() => null);
        if (r.ok && j) { const l = Array.isArray(j) ? j : [j]; if (l.length !== n) throw Object.assign(new Error('places ' + l.length), {kind: 'bad'}); return l; }
        const why = String((j && j.reason) || 'http ' + r.status).slice(0, 160);
        e = Object.assign(new Error(why), {kind: r.status === 429 ? 'limit' : r.status >= 500 ? 'net' : 'bad', limit: /minute/i.test(why) ? 'minute' : ''});
        if (e.kind === 'bad' || (e.kind === 'limit' && e.limit !== 'minute')) throw e;
      } catch (x) { if (x.kind) { if (x.kind === 'bad' || (x.kind === 'limit' && x.limit !== 'minute')) throw x; e = x; } else e = Object.assign(x, {kind: 'net'}); }
    }
    throw e;
  }
  const places = l => ({latitude: l.map(x => x.lat.toFixed(4)).join(','), longitude: l.map(x => x.lng.toFixed(4)).join(',')});
  const daysOf = (j, src) => {
    const o = {}, D = (j && j.daily) || {}, T = D.time || [];
    T.forEach((d, i) => {
      const r = num((D.precipitation_sum || [])[i]), hi = num((D.temperature_2m_max || [])[i]), lo = num((D.temperature_2m_min || [])[i]);
      if (r != null && r >= 0 && hi != null && lo != null) o[d] = {r, hi, lo, k: src};   // a day that is not complete yet is left out
    });
    return o;
  };
  const past = async (l, from, to) => (await ask(ERA, {...places(l), start_date: from, end_date: to, daily: 'precipitation_sum,temperature_2m_max,temperature_2m_min', models: 'era5', timezone: TZ}, l.length)).map(j => daysOf(j, 'e'));

  // puts days into the garden's year records; ERA5 is never replaced by Best Match, and a missing day never removes a figure
  async function keep(site, days) {
    const by = {};
    for (const d of Object.keys(days)) (by[d.slice(0, 4)] = by[d.slice(0, 4)] || []).push(d);
    for (const [y, l] of Object.entries(by)) {
      const ref = db.doc(`weatherYears/${site}_${y}`), cur = (await ref.get()).data() || {}, n = yearLen(y);
      const col = k => { const a = String(cur[k] || '').split(','); return Array.from({length: n}, (_, i) => a[i] || ''); };
      const r = col('r'), hi = col('hi'), lo = col('lo'), k = Array.from({length: n}, (_, i) => (cur.k || '')[i] || '-');
      let ch = false;
      for (const d of l) {
        const i = dayNo(d), x = days[d]; if (x.k === 'b' && k[i] === 'e') continue;
        const v = [String(x.r), String(x.hi), String(x.lo), x.k];
        if (r[i] === v[0] && hi[i] === v[1] && lo[i] === v[2] && k[i] === v[3]) continue;
        [r[i], hi[i], lo[i], k[i]] = v; ch = true;
      }
      if (ch) await ref.set({site, y: +y, r: r.join(','), hi: hi.join(','), lo: lo.join(','), k: k.join(''), updatedAt: now()});
    }
  }

  // the middle of a garden: from its trees (the median, so a few wrong points can't move it), else the centre kept on the garden
  async function middle(s) {
    const t = (await db.collection('trees').where('site', '==', s.id).select('lat', 'lng', 'status').get()).docs.map(d => d.data()).filter(x => typeof x.lat === 'number' && typeof x.lng === 'number' && x.status !== 'dead');
    if (t.length) return {lat: med(t.map(x => x.lat)), lng: med(t.map(x => x.lng))};
    return typeof s.cLat === 'number' && typeof s.cLng === 'number' ? {lat: s.cLat, lng: s.cLng} : null;
  }

  // one round. ms: how long it may take; the older years are filled a few at a time, newest first
  async function run({ms = 480e3} = {}) {
    const t0 = now(), today = klDay(t0), yest = addDays(today, -1), out = {gardens: 0, noPlace: [], forecast: 0, era: 0, years: 0, left: 0, err: ''};
    const sites = (await db.collection('sites').get()).docs.map(d => ({id: d.id, ...d.data()})).filter(s => !s.deleted);
    const have = Object.fromEntries((await db.collection('weather').get()).docs.map(d => [d.id, d.data()]));
    const list = [];
    for (const s of sites) {
      const w = have[s.id] || {};
      let pos = typeof w.lat === 'number' ? {lat: w.lat, lng: w.lng} : null;
      if (!pos && w.noPlace && t0 - (w.posAt || 0) < 5.5 * 36e5 && (s.nTrees ?? null) === (w.nTrees ?? null)) { out.noPlace.push(s.id); continue; }   // looked not long ago
      if (!pos || t0 - (w.posAt || 0) > 7 * DAY || (s.nTrees != null && s.nTrees !== w.nTrees)) {
        const m = await middle(s);
        if (!m && !pos) { out.noPlace.push(s.id); await db.doc('weather/' + s.id).set({site: s.id, noPlace: true, posAt: t0, nTrees: s.nTrees ?? null}, {merge: true}); continue; }
        const moved = m && (!pos || km(m, pos) > 3); if (moved) { pos = m; w.done = {}; w.eraTo = ''; }
        Object.assign(w, {lat: pos.lat, lng: pos.lng, posAt: t0, nTrees: s.nTrees ?? null});
        // a garden that moved more than 3 km gets its past years again (done starts empty)
        await db.doc('weather/' + s.id).set({site: s.id, lat: pos.lat, lng: pos.lng, posAt: t0, nTrees: w.nTrees, noPlace: false, ...(moved ? {done: {}, eraTo: ''} : {})}, {mergeFields: ['site', 'lat', 'lng', 'posAt', 'nTrees', 'noPlace', ...(moved ? ['done', 'eraTo'] : [])]});
      }
      list.push({id: s.id, ...w, lat: pos.lat, lng: pos.lng});
    }
    out.gardens = list.length;
    if (!list.length) return out;
    const note = async e => { out.err = `${e.kind || 'net'}: ${String(e.message || e).slice(0, 160)}`; for (const g of list) await db.doc('weather/' + g.id).set({err: e.kind || 'net', errAt: now()}, {merge: true}); };

    // the next 7 days, and the newest past days; at most every 3 hours
    const due = list.filter(g => !g.fc || t0 - (g.fc.at || 0) > 2.8 * 36e5 || (g.fc.days || [{}])[0].d !== today);
    if (due.length) try {
      const res = await ask(FC, {...places(due), daily: 'weather_code,precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min', hourly: 'precipitation_probability', past_days: OLD, forecast_days: 7, timezone: TZ}, due.length);
      for (let i = 0; i < due.length; i++) {
        const j = res[i], D = j.daily || {}, H = j.hourly || {}, all = daysOf(j, 'b'), old = {};
        for (const d of Object.keys(all)) if (d < today) old[d] = all[d];
        const days = (D.time || []).map((d, n) => ({d, c: (D.weather_code || [])[n] ?? null, p: num((D.precipitation_probability_max || [])[n]), mm: num((D.precipitation_sum || [])[n]), hi: num((D.temperature_2m_max || [])[n]), lo: num((D.temperature_2m_min || [])[n])})).filter(x => x.d >= today);
        if (!days.length) throw Object.assign(new Error('no days'), {kind: 'bad'});
        const h = (H.time || []).findIndex(x => x.slice(0, 10) === today);
        await keep(due[i].id, old);
        await db.doc('weather/' + due[i].id).set({fc: {at: now(), days, h0: today, hp: h < 0 ? '' : (H.precipitation_probability || []).slice(h, h + 48).map(v => num(v) ?? '').join(',')}, err: '', errAt: 0}, {mergeFields: ['fc', 'err', 'errAt']});
        out.forecast++;
      }
    } catch (e) { await note(e); if (e.kind === 'limit') return out; }

    // ERA5: the last weeks once a day (on Mondays the last 100 days, in case a figure was corrected), further back after a long gap
    const eraDue = list.filter(g => g.eraDay !== today);
    if (eraDue.length) try {
      const last = eraDue.map(g => g.eraTo).filter(Boolean).sort()[0], monday = new Date(today + 'T00:00:00Z').getUTCDay() === 1;
      let from = addDays(today, monday ? -100 : -20); if (last && last < from) from = last < addDays(today, -360) ? addDays(today, -360) : last;
      const res = await past(eraDue, from, yest);
      for (let i = 0; i < eraDue.length; i++) {
        const g = eraDue[i], ds = Object.keys(res[i]).sort(), to = ds[ds.length - 1] || g.eraTo || '';
        await keep(g.id, res[i]);
        await db.doc('weather/' + g.id).set({eraTo: to, eraDay: today, eraAt: now()}, {merge: true});
        out.era++;
      }
    } catch (e) { await note(e); if (e.kind === 'limit') return out; }

    // the years before, newest first; about 26 of Open-Meteo's counts for one garden and year, 600 a minute allowed
    const todo = [];
    for (let y = +today.slice(0, 4); y >= FIRST; y--) for (const g of list) if (!(g.done || {})[y]) todo.push([y, g]);
    out.left = todo.length;
    let n = 0;
    for (const [y, g] of todo) {
      if (now() - t0 > ms || n >= 110) break;
      const from = `${y}-01-01`, to = `${y}-12-31` < yest ? `${y}-12-31` : yest;
      try {
        if (from <= to) { if (n) await wait(3000); await keep(g.id, (await past([g], from, to))[0]); }
        await db.doc('weather/' + g.id).set({done: {[y]: true}}, {merge: true});
        n++; out.years++; out.left--;
      } catch (e) { out.err = `${e.kind || 'net'}: ${String(e.message || e).slice(0, 160)}`; break; }   // the rest next time; the forecast above is fine, so the page shows no error
    }
    return out;
  }
  return {run, _: {keep, daysOf, dayNo, yearLen, klDay, addDays}};
};
module.exports.FIRST = FIRST;
