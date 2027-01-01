// 「问我」: the lookups. functions/ask.js says which lookup, which gardens and which dates; this file reads the records with the
// person's own sign-in and the same helpers as the pages, so a figure here is the figure on the page.
// Each lookup returns:
//   facts  a short summary for the sentence (names and figures only: no locations, no phone numbers, never the whole list)
//   card   what is drawn under the sentence (blocks, see pages/ask.js)
//   look   what was looked at, in words;  page: where to open it;  excel: the file it can make
(function () {
  const {t} = DP, {fmt} = DPUI, L = DPLogic, R = DPRain;
  const today = () => DP.today(), yest = () => DP.addDays(today(), -1);
  const sites = a => a.sites && a.sites.length ? a.sites.filter(s => App.mySites().includes(s)) : App.mySites();
  const sName = s => App.siteName(s), sText = l => l.length === App.mySites().length && l.length > 1 ? t('allSites') : l.map(sName).join('、');
  const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d));
  // the dates asked for, in order and never after `max`
  const span = (a, from, to, max) => { let f = isDay(a.from) ? a.from : from, z = isDay(a.to) ? a.to : (isDay(a.from) && !isDay(a.to) ? max || to : to); if (f > z) [f, z] = [z, f]; if (max && z > max) z = max; if (max && f > max) f = max; return [f, z]; };
  const dayW = d => DP.intl('DateTimeFormat', d.slice(0, 4) === today().slice(0, 4) ? {month: 'long', day: 'numeric'} : {year: 'numeric', month: 'long', day: 'numeric'}).format(new Date(d + 'T12:00:00'));
  const spanW = (f, z) => f === z ? (f === today() ? t('today') : dayW(f)) : f.endsWith('-01-01') && z.endsWith('-12-31') && f.slice(0, 4) === z.slice(0, 4) ? f.slice(0, 4) : t('ask_span', {a: dayW(f), b: dayW(z)});
  const yearBack = d => { const x = (+d.slice(0, 4) - 1) + d.slice(4); return x.endsWith('-02-29') ? x.slice(0, 8) + '28' : x; };
  const r1 = v => Math.round(v * 10) / 10, sumBy = (l, f) => l.reduce((a, x) => a + (f(x) || 0), 0);
  const fold = s => String(s || '').toLowerCase().replace(/[\s()（）\-_.]/g, '');
  const cap = (n, d, m = 60) => Math.max(1, Math.min(m, Number(n) || d));
  const nm = s => DP.uname(s || '');
  const optR = () => ({mm: +App.settings.rainDayMm > 0 ? +App.settings.rainDayMm : 1, estMm: +App.settings.rainDayEst > 0 ? +App.settings.rainDayEst : 1});
  const deny = {no: 'perm'}, me = () => App.user.uid;
  // without the permission to give out work a person sees only what they did or reported themselves, and no names of others
  const alone = () => !App.can('assign');

  // ---------- Excel: the same files as under 导出资料, made without the export sheet ----------
  const pickAll = l => ({get: () => l, all: () => false, picked: () => l}), rangeOf = (from, to) => ({get: () => ({from: from || '', to: to || ''})});
  const direct = (kind, ctx) => async () => { await PC.exportsReady(); if (!PX.weather) PX.weather = DPWeather.wxOut; return PX.direct(kind, ctx); };
  const plain = (name, rows, widths) => async () => { await PC.exportsReady(); if (rows.length < 2) return 0; await PX.save('xlsx', name, [{name: name.slice(0, 28), rows, widths}], rows); App.audit('export', name, {n: rows.length - 1, format: 'xlsx'}); return rows.length - 1; };

  // ---------- weather ----------
  async function weather(a) {
    const all = sites(a), s0 = all.includes(App.site()) && !(a.sites || []).length ? App.site() : all[0]; if (!s0) return none('weather');
    const w = await DPStore.get('weather', s0).catch(() => null), fc = w && w.fc, days = fc ? fc.days.filter(x => x.d >= today()) : [];
    const page = ['weather', {site: s0}, 'nav_weather'], look = [t('nav_weather'), sName(s0)];
    if (!days.length) return {facts: {garden: sName(s0), forecast: 'not available now'}, card: [], look, page};
    const src = t('ask_wxSrc', {t: fmt.time(fc.at)});
    if (a.what === 'now') {
      const n = DP.demo ? {t: 30, c: days[0].c, time: '15:00'} : await DP.callFn('ask', {op: 'now', site: s0}).catch(() => ({t: null}));
      const d = days[0], h = new Date(), pk = R.peak(fc, {d: today(), h: h.getHours()});
      return {facts: {garden: sName(s0), kind: 'est', temperature_now: n.t == null ? 'not available now' : n.t, sky: n.c == null ? '' : t('w_sky_' + R.sky(n.c)), today: {kind: 'fc', highest: d.hi, lowest: d.lo, chance_of_rain_percent: d.p}},
        card: [n.t != null && {k: 'now', big: fmt.n(n.t, 1) + '°', code: n.c, kind: 'est', sub: t('ask_nowAt', {t: n.time || fmt.time(Date.now())})}, {k: 'days', days: days.slice(0, 7)}, {k: 'note', text: src}], look, page, pk};
    }
    if (a.what === 'hours') {
      const p = String(fc.hp || '').split(',').map(v => v === '' ? null : +v), off = R.gap(fc.h0, today()) * 24, h0 = new Date().getHours(), H = [];
      for (let i = off + h0; i < p.length && H.length < 40; i++) if (i >= 0 && p[i] != null) H.push({d: R.addD(fc.h0, Math.floor(i / 24)), h: i % 24, p: p[i]});
      const best = l => { if (!l.length) return null; const m = l.reduce((x, y) => y.p > x.p ? y : x); let i = l.indexOf(m), j = i; while (l[i - 1] && l[i - 1].p >= Math.max(30, m.p - 10)) i--; while (l[j + 1] && l[j + 1].p >= Math.max(30, m.p - 10)) j++; return {from: `${l[i].h}:00`, to: `${l[j].h + 1}:00`, chance_percent: m.p}; };
      const td = H.filter(x => x.d === today()), tm = H.filter(x => x.d === DP.addDays(today(), 1));
      return {facts: {garden: sName(s0), kind: 'fc', rest_of_today_most_likely: best(td), tonight_most_likely: best(td.filter(x => x.h >= 18)), tomorrow_most_likely: best(tm), today_whole_day: {chance_percent: days[0].p, millimetres: days[0].mm}, tomorrow_whole_day: days[1] && {chance_percent: days[1].p, millimetres: days[1].mm}},
        card: [{k: 'hours', list: H.filter((x, i) => i < 36)}, {k: 'note', text: src}], look, page};
    }
    const D = days.slice(0, 7), others = all.length > 1, pickDay = (k, v, u) => { const l = D.filter(x => v(x) != null); if (!l.length) return {}; const hi = Math.max(...l.map(v)); return {[k]: l.filter(x => v(x) === hi).map(x => ({date: x.d, [u]: hi}))}; };
    return {facts: {garden: sName(s0), ...(others ? {note: 'the gardens are close together, their forecasts are nearly the same'} : {}), kind: 'fc', forecast_reaches_only_until: D[D.length - 1].d, ...pickDay('day_with_most_rain', x => x.mm, 'millimetres'), ...pickDay('hottest_day', x => x.hi, 'highest'), days: D.map((x, i) => ({date: x.d, weekday: DP.intl('DateTimeFormat', {weekday: 'long'}).format(new Date(x.d + 'T12:00:00')), when: i === 0 && x.d === today() ? 'today' : i === 1 ? 'tomorrow' : '', chance_of_rain_percent: x.p, rain_millimetres: x.mm, highest: x.hi, lowest: x.lo}))},
      card: [{k: 'days', days: D, more: true}, {k: 'note', text: src}], look, page,
      excel: {name: t('ask_xForecast', {s: sName(s0)}), sub: t('ask_xForecastD'), run: plain(t('ask_xForecast', {s: sName(s0)}), [[t('date'), t('site'), t('w_cK'), t('w_chance') + ' (%)', t('w_xMm'), t('w_xHi'), t('w_xLo'), t('w_c1')], ...D.map(x => [x.d, sName(s0), t('w_fc'), x.p ?? '', x.mm ?? '', x.hi ?? '', x.lo ?? '', 'Open-Meteo, Best Match'])], [12, 18, 12, 16, 12, 16, 16, 26])}};
  }

  // ---------- rain that has fallen ----------
  const W = () => DPWeather._;
  async function maps(s, from, to) {   // the days of one garden: what the gauge read (days not filled in = no rain) and the estimate
    const z = to >= today() ? yest() : to;
    const [e, l, bf] = await Promise.all([DPWeather.estOf(s), DPStore.list('rains', W().readQ(s, from, to)), W().hadBefore(s, from)]);
    return {e, r: R.realMap(l, {from, to: z, before: bf}), l: l.filter(x => !x.deleted)};
  }
  async function rain(a) {
    const all = sites(a), one = (a.sites || []).length === 1, s0 = one ? all[0] : (a.sites || []).length ? all[0] : all.includes(App.site()) ? App.site() : all[0]; if (!s0) return none('rain');
    const o = optR(), page = ['weather', {site: s0}, 'nav_weather'];
    if (a.what === 'gauge') {
      const [from, to] = span(a, today(), today(), today()); let l = [];
      for (const s of all) l = l.concat((await DPStore.list('rains', W().readQ(s, from, to))).filter(x => !x.deleted));
      l.sort((x, y) => y.d.localeCompare(x.d) || (y.at || 0) - (x.at || 0));
      return {facts: {kind: 'real', gardens: sText(all), from, to, readings_filled_in: l.length, readings: l.slice(0, 15).map(x => ({garden: sName(x.site), date: x.d, millimetres: x.mm, filled_in_at: fmt.time(x.at), ...(alone() ? {} : {by: nm(x.byName)})}))},
        card: [l.length ? {k: 'list', rows: l.slice(0, 12).map(x => ({icon: 'raingauge', tone: 'blue', title: `${sName(x.site)} · ${fmt.n(x.mm, 1)} ${t('rn_mm')}`, sub: [fmt.day(x.d), fmt.time(x.at), alone() ? '' : nm(x.byName)].filter(Boolean).join(' · ')})), more: l.length - 12} : {k: 'empty', text: t('ask_noGauge')}], look: [t('rn_gauge'), sText(all), spanW(from, to)], page,
        excel: l.length ? wxExcel(all, from, to, 'day') : null};
    }
    if (a.what === 'dry') {
      const from = DP.addDays(today(), -90), rows = [];
      for (const s of all) { const m = await maps(s, from, today()); let last = null; for (let d = today(); d >= from; d = DP.addDays(d, -1)) { const x = R.dayOf(d, m.r, m.e, o); if (x.wet) { last = {d, src: x.src, mm: x.g ? x.g.mm : x.e.r}; break; } }
        rows.push({s, last, n: last ? R.gap(last.d, today()) : null}); }
      const main = rows.find(x => x.s === s0), sorted = rows.slice().sort((x, y) => (y.n ?? 999) - (x.n ?? 999));
      const f = x => ({garden: sName(x.s), last_rain: x.last ? x.last.d : 'not in the last 90 days', days_since: x.n, millimetres_that_day: x.last && x.last.mm, kind: x.last && x.last.src});
      return {facts: {today: today(), ...f(main), ...(rows.length > 1 ? {all_gardens: sorted.map(f)} : {})}, card: [{k: 'bars', head: t('ask_drySince'), unit: t('days'), rows: sorted.map(x => ({l: sName(x.s), n: x.n ?? 90, x: x.last ? fmt.day(x.last.d) + ' · ' + t(x.last.src === 'real' ? 'w_real' : 'w_est') : t('ask_over90')}))}], look: [t('nav_weather'), sText(all)], page};
    }
    const d30 = DP.addDays(yest(), -29); let [from, to] = span(a, d30, yest(), today()); if (from < '2010-01-01') from = '2010-01-01';
    const by = a.by || (R.gap(from, to) <= 45 ? 'day' : R.gap(from, to) <= 750 ? 'month' : 'year');
    const m = await maps(s0, from, to), end = to === today() && !m.r.has(to) ? (from <= yest() ? yest() : to) : to, S = R.sum(from, end, m.r, m.e, o), P = R.parts(from, end, by, m.r, m.e, o);
    const f = {garden: sName(s0), from, to: end, days: S.days, days_with_rain: S.wet, days_without_rain: S.dry, rain_millimetres: S.mm, most_in_one_day: S.topDay ? {date: S.topDay, millimetres: S.topMm} : null, kind: S.filled + S.blank === 0 ? 'est' : S.estDays && S.wetE + S.dryE ? 'part real, part est' : 'real', days_from_rain_gauge: S.filled, days_not_filled_in_counted_as_no_rain: S.blank, days_estimated: S.wetE + S.dryE, average_highest_temperature: S.hi, average_lowest_temperature: S.lo};
    if (S.none) f.days_without_any_figure = S.none;
    if (by !== 'day') { const mx = P.slice().sort((x, y) => y.mm - x.mm)[0]; f.wettest_part = mx && {when: mx.key, millimetres: mx.mm, days_with_rain: mx.wet}; if (P.length <= 17) f.parts = P.map(p => ({when: p.key, millimetres: p.mm, days_with_rain: p.wet})); }
    const card = [{k: 'k3', items: [[S.wet, t('ask_wet')], [S.dry, t('ask_dry')], [fmt.n(S.mm, 1), t('ask_mm')]]}, {k: 'rain', by, parts: P, sums: S}];
    if (a.last_year) {
      const f2 = yearBack(from), z2 = yearBack(end), m2 = await maps(s0, f2, z2), S2 = R.sum(f2, z2, m2.r, m2.e, o);
      f.same_dates_last_year = {from: f2, to: z2, days_with_rain: S2.wet, rain_millimetres: S2.mm, kind: S2.filled + S2.blank ? 'part real, part est' : 'est'}; f.more_millimetres_than_last_year = r1(S.mm - S2.mm);
      card.push({k: 'two', unit: t('rn_mm'), rows: [[spanW(from, end), S.mm], [spanW(f2, z2), S2.mm]], d: 1});
    }
    if (all.length > 1) {
      const rows = []; for (const s of all) { const x = s === s0 ? S : (q => R.sum(from, end, q.r, q.e, o))(await maps(s, from, to)); rows.push({s, wet: x.wet, mm: x.mm, real: x.filled}); }
      rows.sort((x, y) => y.mm - x.mm); f.all_gardens = rows.map(x => ({garden: sName(x.s), days_with_rain: x.wet, millimetres: x.mm, days_from_rain_gauge: x.real}));
      card.push({k: 'bars', head: t('ask_eachMm'), rows: rows.map(x => ({l: sName(x.s), n: x.mm, x: t('ask_nWet', {n: x.wet})})), d: 1});
    }
    return {facts: f, card, look: [t('nav_weather'), sName(s0), spanW(from, end)], page, excel: wxExcel((a.sites || []).length ? all : [s0], from, to, by)};
  }
  const wxExcel = (l, from, to, by) => ({name: t('ask_xRain', {s: sText(l), d: spanW(from, to)}), sub: t('ask_xRainD'), run: direct('weather', {sites: pickAll(l), range: rangeOf(from, to), sel: {real: true, est: true, by}})});

  // ---------- fruit tied and picked ----------
  const wholeYears = (f, z) => f.endsWith('-01-01') && (z.endsWith('-12-31') || z === today());
  const manualIn = async (l, f, z) => wholeYears(f, z) ? (await DPStore.list('manualSeasons', {where: [['season', '>=', f.slice(0, 4) + '-0'], ['season', '<=', z.slice(0, 4) + '-9']]}).catch(() => [])).filter(m => l.includes(m.site)) : [];
  const lastOfMonth = d => DP.addDays(d, 1).slice(8) === '01';
  async function rowsOf(from, to) {   // the single records, for dates that don't follow the months
    const l = await DPStore.list('tasks', {where: [['type', 'in', ['tie', 'harvest']], ['date', '>=', DP.addDays(from, -L.MAX_DAYS)], ['date', '<=', to]]}), out = [];
    for (const tk of l) { if (tk.status === 'cancelled') continue; for (const e of Object.values(tk.entries || {})) { const d = e && (e.date || tk.date); if (e && !e.moved && e.tree && e.count > 0 && d >= from && d <= to) out.push({tree: e.tree, d, k: tk.type === 'tie' ? 'tied' : 'harvested', n: +e.count}); } }
    return out;
  }
  // {tree: {tied, harvested}} between two days
  async function perTree(l, from, to) {
    const out = {}, add = (tr, k, n) => { if (!n || !l.includes(L.siteOfTree(tr))) return; (out[tr] = out[tr] || {tied: 0, harvested: 0})[k] += n; };
    if (App.yieldReady && from.endsWith('-01') && (lastOfMonth(to) || to >= today())) {
      for (const d of await DPStore.list('yieldMonths', {where: [['month', '>=', from.slice(0, 7)], ['month', '<=', to.slice(0, 7)]]})) if (l.includes(d.site)) for (const [tr, v] of Object.entries(PC.addMonth({}, d))) { add(tr, 'tied', v.tied); add(tr, 'harvested', v.harvested); }
    } else for (const x of await rowsOf(from, to)) add(x.tree, x.k, x.n);
    for (const m of await manualIn(l, from, to)) { add(m.tree, 'tied', +m.tied || 0); add(m.tree, 'harvested', +m.harvested || 0); }
    return out;
  }
  // {site: {tied, harvested, years: {y: {tied, harvested}}}} between two days
  async function perSite(l, from, to) {
    const out = Object.fromEntries(l.map(s => [s, {tied: 0, harvested: 0, years: {}}]));
    const add = (s, y, k, n) => { const o = out[s]; if (!o || !n) return; o[k] += n; (o.years[y] = o.years[y] || {tied: 0, harvested: 0})[k] += n; };
    if (App.seasonDaysReady) await Promise.all(l.map(async s => { const k = await DPStore.get('seasonDays', s).catch(() => null); for (const [f, n] of [['t', 'tied'], ['h', 'harvested']]) for (const [d, v] of Object.entries((k && k[f]) || {})) if (d >= from && d <= to && +v > 0) add(s, d.slice(0, 4), n, +v); }));
    else for (const x of await rowsOf(from, to)) add(L.siteOfTree(x.tree), x.d.slice(0, 4), x.k, x.n);
    for (const m of await manualIn(l, from, to)) for (const [f, k] of [['tied', 'tied'], ['harvested', 'harvested']]) add(m.site, String(m.season).slice(0, 4), k, +m[f] || 0);
    return out;
  }
  const YW = {tied: 'tied', harvested: 'harvested'};
  async function yld(a) {
    const l = sites(a), page = ['yield', l.length === 1 ? {site: l[0]} : {}, 'nav_yield'], K = a.kind === 'tie' ? 'tied' : 'harvested', both = a.kind === 'both', least = a.order === 'least';
    const kw = both ? t('tied') + '、' + t('harvested') : t(K), word = {tied: 'tied_fruits', harvested: 'picked_fruits'}, two = v => both ? {tied_fruits: v.tied, picked_fruits: v.harvested} : {[word[K]]: v[K]};
    const xl = (s, f, z, tree) => ({name: t('ask_xYield', {s: tree ? L.treeCode(tree) : sText(s), d: spanW(f, z)}), sub: t('ask_xYieldD'), run: direct('harvest', {sites: pickAll(s), range: rangeOf(f, z), ty: both ? 'both' : a.kind === 'tie' ? 'tie' : 'harvest', tree: {value: tree ? L.treeCode(tree) : ''}, only: tree ? new Set([tree]) : null})});
    // one tree, year by year
    if (a.tree) {
      const tr = await PC.findTree(a.tree, l.length === 1 ? l[0] : ''); if (!tr) return noTree(a.tree);
      const by = {}, add = (y, k, n) => { if (n) (by[y] = by[y] || {tied: 0, harvested: 0})[k] += n; };
      if (App.yieldReady) for (const d of await DPStore.list('yieldMonths', {where: [['site', '==', tr.site]]})) { add(d.month.slice(0, 4), 'tied', +((d.t || {})[tr.id]) || 0); add(d.month.slice(0, 4), 'harvested', +((d.h || {})[tr.id]) || 0); }
      else for (const x of await rowsOf('2010-01-01', today())) if (x.tree === tr.id) add(x.d.slice(0, 4), x.k, x.n);
      for (const m of await DPStore.list('manualSeasons', {where: [['tree', '==', tr.id]]}).catch(() => [])) { add(String(m.season).slice(0, 4), 'tied', +m.tied || 0); add(String(m.season).slice(0, 4), 'harvested', +m.harvested || 0); }
      const ys = Object.keys(by).sort().filter(y => (!isDay(a.from) || y >= a.from.slice(0, 4)) && (!isDay(a.to) || y <= a.to.slice(0, 4)));
      return {facts: {tree: L.treeCode(tr.id), garden: sName(tr.site), years: ys.map(y => ({year: y, tied_fruits: by[y].tied, picked_fruits: by[y].harvested})), ...(ys.length ? {} : {note: 'no records for this tree'})},
        card: [ys.length ? {k: 'table', head: [t('year'), t('tied'), t('harvested')], rows: ys.slice().reverse().map(y => [y, fmt.n(by[y].tied), fmt.n(by[y].harvested)])} : {k: 'empty', text: t('ask_noYield')}], look: [t('nav_yield'), L.treeCode(tr.id)], page: ['tree', {id: tr.id}, 'ask_theTree'], excel: ys.length ? xl([tr.site], ys[0] + '-01-01', today(), tr.id) : null};
    }
    let from, to, seasonW = '';
    const wantSeason = a.season || (a.more_picked_than_tied && !isDay(a.from) ? 'this' : '');
    if (wantSeason) {
      const S = []; for (const s of l) { const ss = await PC.seasons(s), x = ss[ss.length - (a.season === 'last' ? 2 : 1)]; if (x) S.push({s, x, on: !!PC.currentSeason(ss) && x === ss[ss.length - 1]}); }
      if (!S.length) return {facts: {note: 'no season recorded', gardens: sText(l)}, card: [{k: 'empty', text: t('ask_noYield')}], look: [t('nav_yield'), sText(l)], page};
      const one = S.length === 1 && S[0], F = q => ({garden: sName(q.s), season: L.seasonLabel(q.x), going_on_now: q.on, tying_started: q.x.tie1 || q.x.start, days_since_tying_started: R.gap(q.x.tie1 || q.x.start, today()), last_day: q.x.end, tied_fruits: q.x.tied ?? null, picked_fruits: q.x.harvested ?? null, tied_minus_picked_fruits: q.x.tied != null ? q.x.tied - q.x.harvested : null});
      if (!['block', 'variety', 'tree'].includes(a.by) && !a.more_picked_than_tied) {
        return {facts: one ? F(one) : {gardens: S.map(F), all_these_gardens_together: {tied_fruits: sumBy(S, q => q.x.tied || 0), picked_fruits: sumBy(S, q => q.x.harvested || 0)}}, card: one ? [{k: 'two', unit: t('ask_fruit'), rows: [[t('tied'), one.x.tied || 0], [t('harvested'), one.x.harvested || 0]], same: true}, {k: 'kv', rows: [[t('season'), L.seasonLabel(one.x)], [t('ask_tieFrom'), fmt.date(one.x.tie1 || one.x.start)], [t('ask_tieDays'), t('w_nDays', {n: fmt.n(R.gap(one.x.tie1 || one.x.start, today()))})]]}]
          : [{k: 'table', head: [t('site'), t('season'), t('tied'), t('harvested')], rows: S.map(q => [sName(q.s), L.seasonLabel(q.x), fmt.n(q.x.tied || 0), fmt.n(q.x.harvested || 0)])}],
          look: [t('nav_yield'), sText(l), one ? L.seasonLabel(one.x) : t('season')], page, excel: xl(S.map(q => q.s), S.map(q => q.x.start).sort()[0], today())};
      }
      from = S.map(q => q.x.start).sort()[0]; to = a.season === 'last' ? S.map(q => q.x.end).sort().pop() : today(); seasonW = one ? L.seasonLabel(one.x) : t('season');
    } else [from, to] = span(a, today().slice(0, 4) + '-01-01', today(), today());
    const look = [t('nav_yield'), kw, sText(l), seasonW || spanW(from, to)], base = {counted_in: 'fruits', gardens: sText(l), from, to, ...(seasonW ? {season: seasonW} : {})};
    if (['block', 'tree', 'variety'].includes(a.by) || a.more_picked_than_tied || a.block) {
      const [T] = await Promise.all([perTree(l, from, to), ...l.map(s => PC.trees(s))]), info = id => PC.treeNow(L.siteOfTree(id), id) || {};
      let ent = Object.entries(T); if (a.block) ent = ent.filter(([id]) => fold(App.blockName(info(id).block)).includes(fold(a.block)));
      const total = {tied: sumBy(ent, x => x[1].tied), harvested: sumBy(ent, x => x[1].harvested)};
      if (a.more_picked_than_tied) {
        const x = ent.filter(([, v]) => v.harvested > v.tied).map(([id, v]) => ({id, ...v, d: v.harvested - v.tied})).sort((p, q) => q.d - p.d), n = cap(a.top, 10);
        return {facts: {...base, trees_with_more_picked_than_tied: x.length, top: x.slice(0, 8).map(q => ({tree: L.treeCode(q.id), tied_fruits: q.tied, picked_fruits: q.harvested, more: q.d}))}, card: [x.length ? {k: 'table', head: [t('tree'), t('tied'), t('harvested'), t('ask_more')], rows: x.slice(0, n).map(q => [L.treeCode(q.id), fmt.n(q.tied), fmt.n(q.harvested), '+' + fmt.n(q.d)]), more: x.length - n} : {k: 'empty', text: t('ask_noneSuch')}], look, page: ['tievs', l.length === 1 ? {site: l[0]} : {}, 'nav_tievs'], excel: xl(l, from, to)};
      }
      const g = {}; for (const [id, v] of ent) { const i = info(id), k = a.by === 'tree' ? id : a.by === 'variety' ? i.variety || '' : L.siteOfTree(id) + '|' + (i.block || ''); const o = g[k] = g[k] || {k, tied: 0, harvested: 0, trees: 0}; o.tied += v.tied; o.harvested += v.harvested; o.trees++; }
      const name = k => a.by === 'tree' ? L.treeCode(k) : a.by === 'variety' ? L.varName(k) || t('ask_blankVar') : (l.length > 1 ? sName(k.split('|')[0]) + ' · ' : '') + (App.blockName(k.split('|')[1]) || t('noBlock'));
      const rows = Object.values(g).filter(x => x[K] > 0).sort((p, q) => least ? p[K] - q[K] : q[K] - p[K]), n = cap(a.top, a.by === 'tree' ? 10 : 20);
      return {facts: {...base, ...(a.by === 'variety' ? {all_varieties_together: two(total)} : {}), order: least ? 'least first' : 'most first', ['number_of_' + (a.by === 'tree' ? 'trees' : a.by === 'variety' ? 'varieties' : 'blocks')]: rows.length, ...(rows.length ? {first_place: rows.filter(x => x[K] === rows[0][K]).slice(0, 6).map(x => name(x.k)).join('、')} : {}), rows: rows.slice(0, Math.min(n, 12)).map(x => ({name: name(x.k), ...two(x), ...(a.by === 'tree' ? {} : {trees: x.trees})})), ...(a.by === 'variety' && g[''] ? {trees_without_variety_filled_in: g[''].trees} : {})},
        card: [rows.length ? {k: 'bars', head: kw, rows: rows.slice(0, n).map(x => ({l: name(x.k), n: x[K], mut: a.by === 'variety' && !x.k, x: both ? `${t('tied')} ${fmt.n(x.tied)}` : ''})), more: rows.length - n} : {k: 'empty', text: t('ask_noYield')}], look, page, excel: rows.length ? xl(l, from, to) : null};
    }
    const T = await perSite(l, from, to), sum = {tied: sumBy(l, s => T[s].tied), harvested: sumBy(l, s => T[s].harvested)}, f = {...base, total: two(sum)}, card = [];
    if (both) f.tied_minus_picked = sum.tied - sum.harvested;
    const years = {}; l.forEach(s => Object.entries(T[s].years).forEach(([y, v]) => { const o = years[y] = years[y] || {tied: 0, harvested: 0}; o.tied += v.tied; o.harvested += v.harvested; }));
    const ys = Object.keys(years).sort();
    if (a.last_year || (!sum[K] && from === today().slice(0, 4) + '-01-01')) {   // also when this year has nothing yet (early January)
      const f2 = yearBack(from), z2 = yearBack(to), P = await perSite(l, f2, z2), p = {tied: sumBy(l, s => P[s].tied), harvested: sumBy(l, s => P[s].harvested)}, d = sum[K] - p[K], full = from.endsWith('-01-01') && to === today() && !to.endsWith('-12-31');
      f.last_year_same_dates = {from: f2, to: z2, ...two(p)}; f.difference = d; if (p[K]) f.difference_percent = Math.abs(Math.round(d / p[K] * 100)); f.more_or_less = d > 0 ? 'more than last year' : d < 0 ? 'less than last year' : 'the same';
      let whole = null; if (full) { const y = +from.slice(0, 4) - 1, Q = await perSite(l, y + '-01-01', y + '-12-31'); whole = sumBy(l, s => Q[s][K]); f.last_year_whole_year = {year: y, [word[K]]: whole}; }
      card.push({k: 'two', unit: t('ask_fruit'), rows: [[spanW(from, to), sum[K]], [spanW(f2, z2), p[K]], ...(whole != null ? [[String(+from.slice(0, 4) - 1) + ' ' + t('wholeYear'), whole]] : [])]});
      if (l.length > 1) { const rows = l.map(s => [s, P[s][K], T[s][K]]).filter(r => r[1] || r[2]).sort((x, y) => y[2] - x[2]); f.each_garden = rows.map(r => ({garden: sName(r[0]), last_year: r[1], this_year: r[2]})); if (rows.length) card.push({k: 'table', head: [t('site'), f2.slice(0, 4), from.slice(0, 4), ''], rows: rows.map(r => [sName(r[0]), fmt.n(r[1]), fmt.n(r[2]), {pc: r[1] ? Math.round((r[2] - r[1]) / r[1] * 100) : null}])}); }
      return {facts: f, card, look, page, excel: xl(l, f2, to)};
    }
    if (a.by === 'year' || (ys.length > 1 && a.by === 'total')) {
      f.years = ys.map(y => ({year: y, ...two(years[y])}));
      card.push(both ? {k: 'table', head: [t('year'), t('tied'), t('harvested')], rows: ys.slice().reverse().map(y => [y, fmt.n(years[y].tied), fmt.n(years[y].harvested)])} : {k: 'bars', head: kw, rows: ys.slice().reverse().map(y => ({l: y, n: years[y][K]}))});
    } else {
      if (both) card.push({k: 'two', unit: t('ask_fruit'), rows: [[t('tied'), sum.tied], [t('harvested'), sum.harvested]], same: true});
      const rows = l.map(s => ({s, ...T[s]})).filter(x => x[K] || (both && x.tied)).sort((p, q) => least ? p[K] - q[K] : q[K] - p[K]);
      if (l.length > 1) { f.each_garden = rows.map(x => ({garden: sName(x.s), ...two(x)})); if (rows.length) card.push(both ? {k: 'table', head: [t('site'), t('tied'), t('harvested')], rows: rows.map(x => [sName(x.s), fmt.n(x.tied), fmt.n(x.harvested)])} : {k: 'bars', head: kw, rows: rows.map(x => ({l: sName(x.s), n: x[K]}))}); }
      else if (!both) card.push({k: 'k3', items: [[fmt.n(sum[K]), kw + ' · ' + t('ask_fruit')]]});
    }
    if (!sum.tied && !sum.harvested) return {facts: {...f, note: 'nothing recorded in this time'}, card: [{k: 'empty', text: t('ask_noYield')}], look, page};
    return {facts: f, card, look, page, excel: xl(l, from, to)};
  }

  // ---------- work ----------
  const who = tk => [...new Set([...((tk.doneBy || []).length ? tk.doneBy : tk.assignees || [])])].filter(Boolean);
  const person = q => { if (!q) return null; const f = fold(q), us = App.users.filter(u => !u.deleted), hit = us.filter(u => fold(DP.uname(u.name)) === f); return hit.length ? hit : us.filter(u => fold(DP.uname(u.name)).includes(f) || (f.length > 2 && f.includes(fold(DP.uname(u.name)))) || String(u.name || '').toLowerCase().split(/\s+/).some(w => w.length > 2 && f.includes(w))); };
  const typeOk = id => App.types.some(x => x.id === id) ? id : '';
  async function tasks(a) {
    const l = sites(a), ty = typeOk(a.type), st = a.status || 'any', dated = isDay(a.from) || isDay(a.to);
    const people = a.mine ? [{...App.user, id: me()}] : person(a.person); if (a.person && !a.mine && !people.length) return {facts: {note: 'no person with this name in the system', name_asked: a.person}, card: [{k: 'empty', text: t('ask_noPerson', {n: a.person})}], look: [t('nav_people')], page: ['people', {}, 'nav_people', 'people']};
    const ids = people && people.map(u => u.id), whoW = people ? people.map(u => nm(u.name)).join('、') : '';
    let [from, to] = span(a, a.by === 'person' || a.by === 'type' ? today().slice(0, 8) + '01' : today(), today()), list;
    const openSt = ['open', 'overdue', 'returned', 'waiting'].includes(st) && !dated;
    if (a.mine) list = (await DPStore.list('tasks', {where: [['assignees', 'array-contains', me()]]})).filter(x => !openSt || (st === 'waiting' ? x.status === 'submitted' : st === 'returned' ? x.status === 'returned' : ['todo', 'doing', 'returned'].includes(x.status)));
    else if (openSt) list = await DPStore.list('tasks', {where: [['status', 'in', st === 'waiting' ? ['submitted'] : st === 'returned' ? ['returned'] : ['todo', 'doing', 'returned']]]});
    else list = await DPStore.list('tasks', {where: [['date', '>=', DP.addDays(from, -L.MAX_DAYS)], ['date', '<=', to]]});
    list = list.filter(x => x.status !== 'cancelled' && !x.imported && L.onSites(x, l) && (!ty || x.type === ty) && (!ids || [...(x.assignees || []), ...who(x), ...Object.keys(L.rowsByDay(x))].some(u => ids.includes(u))));
    if (!openSt) list = list.filter(x => L.dueOf(x) >= from && x.date <= to);
    const late = x => L.timeState(x) === 'overdue', done = x => x.status === 'submitted' || x.status === 'approved';
    if (st === 'open') list = list.filter(x => !done(x)); if (st === 'overdue') list = list.filter(late); if (st === 'waiting') list = list.filter(x => x.status === 'submitted'); if (st === 'returned') list = list.filter(x => x.status === 'returned'); if (st === 'approved') list = list.filter(x => x.status === 'approved');
    const when = openSt ? t('ask_untilNow') : spanW(from, to), look = [t('nav_tasks'), ty ? App.typeName(ty) : '', whoW, sText(l), when].filter(Boolean), page = alone() ? ['mine', {}, 'nav_mine'] : ['tasks', l.length === 1 ? {site: l[0]} : {}, 'nav_tasks'];
    const base = {...(a.mine ? {whose: 'only the work of the person asking'} : {}), gardens: sText(l), ...(openSt ? {when: 'now'} : {from, to}), ...(ty ? {work: App.typeName(ty)} : {}), ...(whoW ? {person: whoW} : {})};
    const xf = openSt ? DP.addDays(today(), -365) : from, xt = openSt ? today() : to;
    const excel = list.length ? {name: t('ask_xWork', {s: whoW || sText(l), d: when}), sub: t('ask_xWorkD'), run: direct('work', {sites: pickAll(l), range: rangeOf(xf, xt), who: {value: ids && ids.length === 1 ? ids[0] : ''}, types: pickAll(ty ? [ty] : App.types.map(x => x.id)), only: st === 'any' && !a.mine ? null : new Set(list.map(x => x.id))})} : null;
    if (a.by === 'started') {
      const P = {}; const put = (u, x, at) => { if (ids && !ids.includes(u)) return; const o = P[u] = P[u] || {at: 0, w: new Set()}; o.w.add(App.typeName(x.type)); if (at && (!o.at || at < o.at)) o.at = at; };
      for (const x of list) { for (const s of L.sessionList(x)) { const d = s.startAt && DP.ymd(new Date(DP.toMs(s.startAt))); if (d && d >= from && d <= to) put(s.by, x, DP.toMs(s.startAt)); } for (const [u, by] of Object.entries(L.rowsByDay(x))) if (Object.keys(by).some(d => d >= from && d <= to)) put(u, x, 0); }
      const rows = Object.entries(P).sort((x, y) => (x[1].at || 9e15) - (y[1].at || 9e15));
      return {facts: {...base, people_started: rows.length, people: rows.slice(0, 30).map(([u, o]) => ({name: App.userName(u), work: [...o.w].join('、'), ...(o.at ? {started_at: fmt.time(o.at)} : {})}))}, card: [rows.length ? {k: 'list', rows: rows.slice(0, 15).map(([u, o]) => ({icon: 'user', title: App.userName(u), sub: [[...o.w].join('、'), o.at ? fmt.time(o.at) : ''].filter(Boolean).join(' · ')})), more: rows.length - 15} : {k: 'empty', text: t('ask_noStart')}], look, page, excel};
    }
    if (a.by === 'person') {
      const P = {}, row = u => P[u] = P[u] || {u, ok: 0, all: 0, trees: 0, days: new Set(), fr: {tie: 0, harvest: 0}};
      for (const x of list) { for (const u of who(x)) { const o = row(u); o.all++; if (x.status === 'approved') o.ok++; } for (const [u, by] of Object.entries(L.rowsByDay(x))) for (const [d, n] of Object.entries(by)) if (d >= from && d <= to) { const o = row(u); o.trees += n; o.days.add(d); } if (['tie', 'harvest'].includes(x.type)) for (const e of Object.values(x.entries || {})) if (e && !e.moved && e.count > 0 && (e.date || x.date) >= from && (e.date || x.date) <= to && P[e.by]) P[e.by].fr[x.type] += +e.count; }
      const rows = Object.values(P).filter(o => !ids || ids.includes(o.u)).sort((x, y) => y.ok - x.ok || y.trees - x.trees), avg = o => o.days.size ? r1(o.trees / o.days.size) : null, tree = rows.some(o => o.trees);
      const T = {ok: sumBy(rows, o => o.ok), trees: sumBy(rows, o => o.trees), days: sumBy(rows, o => o.days.size)};
      return {facts: {...base, tasks_in_all: list.length, tasks_approved_in_all: list.filter(x => x.status === 'approved').length, people: rows.slice(0, 25).map(o => ({name: App.userName(o.u), tasks_approved: o.ok, tasks_all: o.all, trees_done: o.trees, ...(avg(o) != null ? {days_with_trees: o.days.size, trees_a_day_on_average: avg(o)} : {}), ...(o.fr.harvest ? {fruits_picked_by_this_person: o.fr.harvest} : {}), ...(o.fr.tie ? {fruits_tied_by_this_person: o.fr.tie} : {})})), ...(T.days && rows.length > 1 ? {average_trees_a_day_per_person: r1(T.trees / T.days)} : {})},
        card: [rows.length === 1 && a.mine ? {k: 'k3', items: [[fmt.n(rows[0].all), t('nav_tasks')], [fmt.n(rows[0].ok), t('st_approved')], [fmt.n(rows[0].trees), t('trees')]]} : rows.length ? {k: 'table', head: [t('person'), t('st_approved'), ...(tree ? [t('trees'), t('ask_perDay')] : [])], rows: rows.slice(0, 20).map(o => [App.userName(o.u), fmt.n(o.ok), ...(tree ? [fmt.n(o.trees), avg(o) == null ? '' : fmt.n(avg(o), 1)] : [])]), more: rows.length - 20} : {k: 'empty', text: t('ask_noWork')}, ...(rows.length === 1 && (rows[0].fr.harvest || rows[0].fr.tie) ? [{k: 'kv', rows: [['harvest', 'harvested'], ['tie', 'tied']].filter(([k]) => rows[0].fr[k]).map(([k, w]) => [t(w), fmt.n(rows[0].fr[k]) + ' ' + t('ask_fruit')])}] : [])], look, page: App.can('reports') ? ['rank', {}, 'nav_rank'] : page, excel};
    }
    if (a.by === 'type' || a.by === 'site') {
      const g = {}; for (const x of list) for (const k of a.by === 'type' ? [x.type] : L.taskSites(x).filter(s => l.includes(s))) { const o = g[k] = g[k] || {k, n: 0, ok: 0}; o.n++; if (done(x)) o.ok++; }
      const rows = Object.values(g).sort((x, y) => y.n - x.n), name = k => a.by === 'type' ? App.typeName(k) : sName(k);
      return {facts: {...base, tasks: list.length, rows: rows.map(o => ({name: name(o.k), tasks: o.n, done: o.ok}))}, card: [rows.length ? {k: 'bars', head: t('nav_tasks'), rows: rows.map(o => ({l: name(o.k), n: o.n, x: t('ask_nDone', {n: o.ok})}))} : {k: 'empty', text: t('ask_noWork')}], look, page, excel};
    }
    const days = x => R.gap(L.dueOf(x), today()), rank = x => late(x) ? 0 : x.status === 'returned' ? 1 : done(x) ? 3 : 2;
    list.sort((x, y) => rank(x) - rank(y) || (late(x) ? days(y) - days(x) : 0) || (x.date || '').localeCompare(y.date || ''));
    const reason = x => x.status === 'returned' && x.review ? PC.reasonTr(x.review) || x.review.reason || '' : '';
    const nDone = list.filter(done).length;
    return {facts: {...base, status_asked: st, tasks: list.length, ...(st === 'any' ? {finished_by_workers: nDone, not_finished: list.length - nDone} : {}), overdue: list.filter(late).length, how_many_of_each: list.reduce((g, x) => { const k = t('st_' + L.stShow(x.status)); g[k] = (g[k] || 0) + 1; return g; }, {}), list: list.slice(0, 15).map(x => ({work: App.typeName(x.type), garden: App.taskSiteNames(x), block: App.blockName(x.block) || '', ...(alone() ? {} : {people: (x.assignees || []).map(App.userName).join('、')}), status: t('st_' + L.stShow(x.status)), day: x.date, ...(late(x) ? {overdue_days: days(x)} : {}), ...(reason(x) ? {sent_back_because: String(reason(x)).slice(0, 160)} : {})}))},
      card: [list.length ? {k: 'list', rows: list.slice(0, 8).map(x => ({ic: PC.typeIcon(x.type), title: App.typeName(x.type), sub: [App.taskSiteNames(x), App.blockName(x.block), alone() ? '' : (x.assignees || []).map(App.userName).join('、'), late(x) ? t('ask_late', {n: days(x)}) : x.date !== today() ? fmt.day(x.date) : '', reason(x)].filter(Boolean).join(' · '), pill: late(x) ? [t('ts_overdue'), 'red'] : [t('st_' + L.stShow(x.status)), L.statusPill(L.stShow(x.status))], go: [alone() ? 'work' : 'task', {id: x.id}]})), more: list.length - 8} : {k: 'empty', text: t(st === 'any' ? 'ask_noWork' : 'ask_noneSuch')}], look, page, excel};
  }
  async function lastWork(a) {
    const l = sites(a), ty = typeOk(a.type); if (!ty) return none('last_work');
    const list = (await DPStore.list('tasks', {where: a.mine ? [['assignees', 'array-contains', me()]] : [['type', '==', ty]]})).filter(x => x.type === ty && ['submitted', 'approved'].includes(x.status) && !x.imported && L.onSites(x, l));
    const dayOf = x => x.doneDate || (L.dueOf(x) > today() ? x.date : L.dueOf(x)), mats = x => [TaskMats.text(x.mats || [], x.matsEach, TaskMats.roundsOf(x), x), x.values && x.values.product ? `${((App.stockItems || []).find(i => i.id === x.values.product) || {name: x.values.product}).name}${x.values.amount ? ` (${t('quantity')} ${x.values.amount})` : ''}` : ''].filter(Boolean).join('、');
    const by = a.by === 'block' ? 'block' : a.by === 'site' ? 'site' : l.length === 1 ? 'block' : 'site', keys = by === 'site' ? l.map(s => ({s, b: ''})) : l.flatMap(s => App.blocksOf(s).map(b => ({s, b: b.id})));
    const rows = keys.map(k => { const m = list.filter(x => L.taskSites(x).includes(k.s) && (!k.b || !x.block || x.block === k.b)).sort((x, y) => dayOf(y).localeCompare(dayOf(x)))[0]; return {...k, m, d: m && dayOf(m), n: m ? R.gap(dayOf(m), today()) : null}; }).sort((x, y) => a.by === 'block' ? (y.n ?? 1e6) - (x.n ?? 1e6) : (x.n ?? 1e6) - (y.n ?? 1e6));
    const name = r => r.b ? (l.length > 1 ? sName(r.s) + ' · ' : '') + App.blockName(r.b) : sName(r.s), new1 = rows.filter(r => r.m).sort((x, y) => x.n - y.n)[0];
    const f = r => ({name: name(r), last_done: r.d || 'no record', days_ago: r.n, ...(r.m && r.m.block && !r.b ? {block: App.blockName(r.m.block)} : {}), ...(r.m && mats(r.m) ? {used: mats(r.m)} : {})});
    return {facts: {...(a.mine ? {whose: 'only the work of the person asking'} : {}), work: App.typeName(ty), gardens: sText(l), today: today(), last_time: new1 ? f(new1) : 'no record', ...(a.by === 'block' && rows.some(x => x.m) ? {waited_longest: {...(rows.some(x => !x.m) ? {first_these_have_no_record_at_all: rows.filter(x => !x.m).map(name)} : {}), of_those_with_a_record: f(rows.filter(x => x.m).sort((x, y) => y.n - x.n)[0])}} : {}), ...(rows.length > 1 && (a.by === 'block' || l.length > 1) ? {each: rows.slice(0, 14).map(f)} : {})},
      card: [{k: 'list', rows: rows.slice(0, 14).map(r => ({ic: PC.typeIcon(ty), title: name(r), sub: r.m ? [fmt.date(r.d), r.m.block && !r.b ? App.blockName(r.m.block) : '', mats(r.m)].filter(Boolean).join(' · ') : t('ask_never'), pill: r.m ? [r.n === 0 ? t('today') : t('ask_ago', {n: fmt.n(r.n)}), ''] : null, go: r.m ? [alone() ? 'work' : 'task', {id: r.m.id}] : null})), more: rows.length - 14}], look: [t('nav_tasks'), App.typeName(ty), a.mine ? nm(App.user.name) : '', sText(l)].filter(Boolean), page: alone() ? ['mine', {}, 'nav_mine'] : ['tasks', l.length === 1 ? {site: l[0]} : {}, 'nav_tasks']};
  }

  // ---------- trees ----------
  const stW = s => t('ts_' + (s || 'normal'));
  async function trees(a) {
    const l = sites(a); let list = (await Promise.all(l.map(s => PC.trees(s)))).flat().filter(x => !x.deleted); const all = list.length, F = [];
    const age = x => DPTrees.ageYears(x.planted), iss = new Map(); l.forEach(s => DPTrees.locationIssues(list.filter(x => x.site === s)).forEach((v, k) => iss.set(k, v)));
    const vq = fold(a.variety); if (vq) { list = list.filter(x => fold(x.variety).includes(vq) || fold(L.varName(x.variety)).includes(vq)); F.push(a.variety); }
    if (['dead', 'replant', 'normal'].includes(a.status)) { list = list.filter(x => (x.status || 'normal') === a.status); F.push(stW(a.status)); }
    const pool = list.length, noDate = list.filter(x => age(x) == null).length;
    if (a.older_than) { list = list.filter(x => age(x) != null && age(x) > a.older_than); F.push(t('ask_older', {n: a.older_than})); }
    if (a.younger_than) { list = list.filter(x => age(x) != null && age(x) < a.younger_than); F.push(t('ask_younger', {n: a.younger_than})); }
    if (a.missing === 'location') { list = list.filter(x => iss.has(x.id)); F.push(t('x_noLoc')); } if (a.missing === 'variety') { list = list.filter(x => !x.variety); F.push(t('ask_blankVar')); } if (a.missing === 'planted') { list = list.filter(x => !x.planted); F.push(t('ask_blankDate')); }
    const cnt = f => { const g = {}; list.forEach(x => { const k = f(x); g[k] = (g[k] || 0) + 1; }); return Object.entries(g).sort((x, y) => y[1] - x[1]); };
    const f = {gardens: sText(l), trees: list.length, ...(F.length ? {only: F.join('、'), all_trees: all} : {})}, card = [];
    if (a.older_than || a.younger_than) f.trees_without_planted_date_not_counted = noDate;
    const dead = cnt(x => x.status || 'normal'); if (!a.status || a.status === 'any') f.status = Object.fromEntries(dead.map(([k, n]) => [stW(k), n]));
    if (a.missing === 'location') { const kd = {}; list.forEach(x => { const k = iss.get(x.id).kind; kd[k] = (kd[k] || 0) + 1; }); f.no_location = kd.missing || 0; f.same_point_as_another_tree = kd.shared || 0; f.point_far_from_the_garden = kd.far || 0; }
    const by = a.by === 'list' || a.missing === 'location' || (F.length && list.length <= 30 && a.by === 'total') ? 'list' : a.by === 'total' ? (a.excel ? 'variety' : l.length > 1 ? 'site' : 'status') : a.by;
    if (by === 'list') {
      f.tree_numbers = list.slice(0, 20).map(x => L.treeCode(x.id)); if (l.length > 1) f.each_garden = cnt(x => sName(x.site)).slice(0, 12).map(([k, n]) => ({garden: k, trees: n}));
      card.push(list.length ? {k: 'k3', items: [[fmt.n(list.length), F.join('、') || t('trees')]]} : {k: 'empty', text: t('ask_noneSuch')}); if (list.length) card.push({k: 'chips', rows: list.slice(0, 30).map(x => ({l: L.treeCode(x.id), go: ['tree', {id: x.id}]})), more: list.length - 30});
    } else {
      const g = by === 'site' ? cnt(x => x.site) : by === 'status' ? dead : cnt(x => x.variety || ''), name = k => by === 'site' ? sName(k) : by === 'status' ? stW(k) : L.varName(k) || t('ask_blankVar');
      f['each_' + by] = g.slice(0, 20).map(([k, n]) => ({name: name(k), trees: n}));
      card.push({k: 'bars', head: t(by === 'site' ? 'ask_perSite' : by === 'status' ? 'status' : 'ask_perVar'), rows: g.slice(0, 20).map(([k, n]) => ({l: name(k), n, mut: by === 'variety' && !k})), more: g.length - 20});
    }
    const miss = list.filter(x => !DPTrees.hasLoc(x)).length; if (a.excel) f.trees_with_no_location_so_empty_in_the_file = miss;
    const filtered = F.length > 0, base = a.missing === 'location' ? {name: t('ask_xNoLoc', {s: sText(l)}), sub: t('ask_xNoLocD'), run: direct('noLoc', {sites: pickAll(l)})}
      : filtered ? {name: t('ask_xTreesF', {s: sText(l), f: F.join('、')}), sub: t('ask_xTreesD'), run: plain(`${t('x_trees')} ${sText(l)} ${F.join(' ')}`, [[t('treeNo'), t('site'), t('block'), t('lat'), t('lng'), t('variety'), t('planted'), t('ask_age'), t('status'), t('x_missingLoc'), t('girthCm')], ...list.map(x => [L.treeCode(x.id), sName(x.site), App.blockName(x.block), DPTrees.hasLoc(x) ? x.lat : '', DPTrees.hasLoc(x) ? x.lng : '', x.variety || '', x.planted || '', age(x) == null ? '' : Math.floor(age(x)), stW(x.status), DPTrees.hasLoc(x) ? '' : t('noLocation'), x.girth || ''])], [10, 16, 12, 12, 12, 20, 12, 8, 10, 14, 10])}
      : {name: t('ask_xTrees', {s: sText(l)}), sub: t('ask_xTreesD'), run: direct('trees', {sites: pickAll(l), seasons: {checked: false}, blocks: null})};
    return {facts: f, card, look: [t('trees'), sText(l), ...F], page: !App.can('trees') ? ['map', l.length === 1 ? {site: l[0]} : {}, 'nav_map'] : a.missing === 'location' ? ['locations', {}, 'nav_locations'] : ['trees', l.length === 1 ? {site: l[0]} : {}, 'nav_trees'], excel: list.length && !a.noFile && App.can('trees') ? base : null, pool};
  }
  const noTree = code => ({facts: {note: 'there is no tree with this number', number_asked: String(code).slice(0, 20)}, card: [{k: 'empty', text: t('ask_noTree', {n: String(code).slice(0, 20)})}], look: [t('trees')], page: App.can('trees') ? ['trees', {}, 'nav_trees'] : null});
  async function tree(a) {
    const l = sites(a), x = await PC.findTree(a.code, l.length === 1 ? l[0] : ''); if (!x || !App.mySites().includes(x.site)) return noTree(a.code);
    const [tk, probs] = await Promise.all([DPStore.list('tasks', {where: [['treeIds', 'array-contains', x.id]]}).catch(() => []), App.can('problems') || alone() ? DPStore.list('problems', {where: [['tree', '==', x.id]]}).then(l => App.can('problems') ? l : l.filter(p => p.by === me())).catch(() => []) : []]);
    const ev = [], girth = [];
    for (const k of tk) { if (k.status === 'cancelled') continue; for (const e of Object.values(k.entries || {})) if (e && !e.moved && e.tree === x.id) { const d = e.date || k.date; if (e.girth) girth.push({d, v: +e.girth}); if (alone() && e.by !== me()) continue; if (!e.count || alone() || App.can('reports')) ev.push({d, ty: k.type, w: App.typeName(k.type), n: e.count ? fmt.n(e.count) + ' ' + t('ask_fruit') : e.girth ? e.girth + ' cm' : '', by: k.imported || e.imp ? t('importedTag') : App.userName(e.by)}); } }
    for (const p of probs) if (!p.deleted) ev.push({d: DP.ymd(new Date(DP.toMs(p.at))), prob: 1, w: problemKindName(p.kind), n: t('ps_' + p.status), by: App.userName(p.by)});
    ev.sort((p, q) => q.d.localeCompare(p.d)); girth.sort((p, q) => p.d.localeCompare(q.d));
    if (x.girth && !girth.some(g => g.v === +x.girth) && x.girthAt) girth.push({d: x.girthAt, v: +x.girth});
    const pl = x.planted ? PX.plantedText(x) : '', g0 = girth[0], g1 = girth[girth.length - 1];
    const f = {tree: L.treeCode(x.id), garden: sName(x.site), block: App.blockName(x.block) || 'not filled in', variety: L.varName(x.variety) || 'not filled in', planted: pl || 'not filled in', age: x.planted ? PC.age(x.planted) : 'not known', status: stW(x.status), girth_centimetres_now: x.girth || 'not measured', girth_measured: girth.slice(-10).map(g => ({date: g.d, centimetres: g.v})), ...(girth.length > 1 ? {girth_grew_by_centimetres: r1(g1.v - g0.v)} : {}), has_location: DPTrees.hasLoc(x), ...(alone() ? {whose: 'the records are only those of the person asking'} : {}), records: ev.length, latest_records: ev.slice(0, 8).map(e => ({date: e.d, ...(e.prob ? {problem_reported: e.w, problem_status: e.n} : {work_done: e.w, detail: e.n}), ...(alone() ? {} : {by: e.by})}))};
    const kv = {k: 'kv', rows: [[t('variety'), L.varName(x.variety) || t('ask_notFilled')], [t('planted'), pl ? pl + ' · ' + PC.age(x.planted) : t('ask_notFilled')], [t('site'), [sName(x.site), App.blockName(x.block)].filter(Boolean).join(' · ')], [t('status'), stW(x.status)], [t('girthCm'), x.girth ? fmt.n(x.girth, 1) : t('ask_notFilled')]]};
    const rec = {k: 'list', rows: ev.slice(0, 8).map(e => ({ic: e.prob ? 'bug' : PC.typeIcon(e.ty), title: e.w + (e.n ? ' · ' + e.n : ''), sub: [fmt.date(e.d), alone() ? '' : e.by].filter(Boolean).join(' · ')})), more: ev.length - 8};
    const gt = {k: 'table', head: [t('date'), t('girthCm')], rows: girth.slice(-10).reverse().map(g => [fmt.date(g.d), fmt.n(g.v, 1)])};
    return {facts: f, card: a.about === 'girth' ? [girth.length ? gt : {k: 'empty', text: t('ask_noneSuch')}] : a.about === 'records' ? [ev.length ? rec : {k: 'empty', text: t('ask_noneSuch')}] : [kv, ev.length ? {...rec, head: t('ask_records')} : null], look: [t('trees'), L.treeCode(x.id)], page: ['tree', {id: x.id}, 'ask_theTree']};
  }

  // ---------- problems ----------
  async function problems(a) {
    const l = sites(a), dated = isDay(a.from) || isDay(a.to), [from, to] = span(a, '2000-01-01', today(), today());
    let list = (await DPStore.list('problems', a.mine ? {where: [['by', '==', me()]]} : a.status === 'open' ? {where: [['status', 'in', ['open', 'seen']]]} : dated ? {where: [['at', '>=', new Date(from + 'T00:00:00').getTime()]]} : {}))  .filter(x => !x.deleted && (a.mine ? x.by === me() : l.includes(x.site)));
    const day = x => DP.ymd(new Date(DP.toMs(x.at))), kinds = App.settings.problemKinds || [], kq = a.kind && (kinds.find(k => k === a.kind) || kinds.find(k => fold(problemKindName(k)) === fold(a.kind)));
    if (dated) list = list.filter(x => day(x) >= from && day(x) <= to); if (a.status === 'solved') list = list.filter(x => x.status === 'resolved'); if (kq) list = list.filter(x => x.kind === kq); if (a.tree) { const k = L.treeKey(a.tree, l.length === 1 ? l[0] : ''); list = list.filter(x => x.tree === k); }
    list.sort((x, y) => DP.toMs(y.at) - DP.toMs(x.at));
    const age = x => Math.max(0, R.gap(day(x), today())), look = [t('nav_problems'), kq ? problemKindName(kq) : '', a.tree ? L.treeCode(L.treeKey(a.tree)) : '', sText(l), dated ? spanW(from, to) : a.status === 'open' ? t('ask_untilNow') : ''].filter(Boolean);
    const cnt = f => { const g = {}; list.forEach(x => { const k = f(x); g[k] = (g[k] || 0) + 1; }); return Object.entries(g).sort((x, y) => y[1] - x[1]); };
    const f = {...(a.mine ? {whose: 'only the problems reported by the person asking'} : {}), gardens: sText(l), ...(dated ? {from, to} : {}), ...(kq ? {kind: problemKindName(kq)} : {}), ...(a.status === 'open' ? {problems_not_solved_yet_in_all: list.length} : {problems: list.length, not_solved_yet: list.filter(x => x.status !== 'resolved').length}), each_garden: cnt(x => sName(x.site)).map(([k, n]) => ({garden: k, problems: n})), each_kind: cnt(x => problemKindName(x.kind)).map(([k, n]) => ({kind: k, problems: n})),
      list: list.slice(0, 12).map(x => ({tree: x.tree ? L.treeCode(x.tree) : '', garden: sName(x.site), kind: problemKindName(x.kind), reported: day(x), ...(x.status === 'resolved' ? {} : {days_ago: age(x)}), reported_by: App.userName(x.by), ...(a.status === 'open' ? {} : {status: t('ps_' + x.status)}), ...(x.note ? {note: String(x.note).slice(0, 120)} : {}), ...(x.status === 'resolved' ? {solved_by: App.userName(x.resolvedBy), solved_on: x.resolvedAt ? DP.ymd(new Date(DP.toMs(x.resolvedAt))) : '', how: String(x.resolveNote || '').slice(0, 160)} : {})}))};
    const card = !list.length ? [{k: 'empty', text: t(a.status === 'open' ? 'ask_noProb' : 'ask_noneSuch')}] : a.by === 'site' || a.by === 'kind' ? [{k: 'bars', head: t('nav_problems'), rows: cnt(x => a.by === 'site' ? sName(x.site) : problemKindName(x.kind)).map(([k, n]) => ({l: k, n}))}]
      : [{k: 'list', rows: list.slice(0, 8).map(x => ({ic: 'bug', tone: 'red', title: [x.tree ? L.treeCode(x.tree) : sName(x.site), problemKindName(x.kind)].join(' · '), sub: [fmt.date(day(x)), App.userName(x.by), x.note || '', x.status === 'resolved' ? t('ps_resolved') + ' ' + App.userName(x.resolvedBy) + (x.resolveNote ? ' · ' + x.resolveNote : '') : ''].filter(Boolean).join(' · '), pill: [t('ps_' + x.status), {open: 'red', seen: 'amber', resolved: 'green'}[x.status] || ''], go: App.can('problems') ? ['problems', {id: x.id}] : null})), more: list.length - 8}];
    return {facts: f, card, look, page: ['problems', {}, 'nav_problems'], excel: list.length ? {name: t('ask_xProb', {s: sText(l)}), sub: t('ask_xProbD'), run: direct('problems', {sites: pickAll(l), ps: a.status === 'open' ? 'open' : 'all', only: new Set(list.map(x => x.id))})} : null};
  }

  // ---------- materials used ----------
  async function usage(a) {
    const l = sites(a), all = l.length === App.mySites().length, [from, to] = span(a, today().slice(0, 4) + '-01-01', today(), today()), it = id => App.stockItems.find(x => x.id === id) || {name: '?', unit: ''};
    const kinds = App.settings.stockKinds || [], kq = a.kind && (kinds.find(k => k === a.kind) || kinds.find(k => fold(stockKindName(k)) === fold(a.kind))), iq = fold(a.item);
    const list = usageOf(await DPStore.list('stockMoves', {where: [['date', '>=', from], ['date', '<=', to]]})).filter(m => (m.site ? l.includes(m.site) : all) && (!kq || it(m.item).kind === kq) && (!iq || fold(L.itemName(it(m.item))).includes(iq) || fold(it(m.item).name).includes(iq)));
    const un = id => unitName(it(id).unit || ''), q = v => Math.round(v * 1000) / 1000, g = {}; list.forEach(m => { const o = g[m.item] = g[m.item] || {id: m.item, n: 0, s: {}, mo: {}}; o.n += +m.qty || 0; o.s[m.site || ''] = (o.s[m.site || ''] || 0) + (+m.qty || 0); const k = m.date.slice(0, 7); o.mo[k] = (o.mo[k] || 0) + (+m.qty || 0); });
    const items = Object.values(g).sort((x, y) => y.n - x.n), kw = kq ? stockKindName(kq) : a.item || '';
    const f = {gardens: sText(l), from, to, ...(kw ? {only: kw} : {}), records: list.length, items: items.slice(0, 15).map(o => ({name: L.itemName(it(o.id)), amount: q(o.n), unit: un(o.id), ...(a.by === 'site' ? {each_garden: Object.entries(o.s).sort((x, y) => y[1] - x[1]).slice(0, 12).map(([s, n]) => ({garden: s ? sName(s) : t('noSite'), amount: q(n)}))} : a.by === 'month' ? {each_month: Object.entries(o.mo).sort().map(([m, n]) => ({month: m, amount: q(n)}))} : {})}))};
    if (a.by === 'site' && new Set(items.map(o => un(o.id))).size === 1) { const S = {}; list.forEach(m => { const k = m.site || ''; S[k] = (S[k] || 0) + (+m.qty || 0); }); f.each_garden_all_items = Object.entries(S).sort((x, y) => y[1] - x[1]).slice(0, 12).map(([k, n]) => ({garden: k ? sName(k) : t('noSite'), amount: q(n), unit: un(items[0].id)})); const v = Object.entries(S), hi = Math.max(...v.map(x => x[1])); f.garden_that_used_most = v.filter(x => q(x[1]) === q(hi)).map(([k]) => k ? sName(k) : t('noSite')).join('、') + (v.filter(x => q(x[1]) === q(hi)).length > 1 ? ' (the same amount each)' : ''); }
    const last = list.slice().sort((x, y) => y.date.localeCompare(x.date)); if (a.by === 'list' || list.length <= 12) f.latest = last.slice(0, 10).map(m => ({date: m.date, name: L.itemName(it(m.item)), amount: q(+m.qty || 0), unit: un(m.item), garden: m.site ? sName(m.site) : ''}));
    // different things are never added up: one row of bars per item
    const card = !items.length ? [{k: 'empty', text: t('ask_noUse')}] : a.by === 'list' ? [{k: 'list', rows: last.slice(0, 10).map(m => ({ic: 'box', title: `${L.itemName(it(m.item))} · ${fmt.n(m.qty, 3)} ${un(m.item)}`, sub: [fmt.date(m.date), m.site ? sName(m.site) : '', m.block ? App.blockName(m.block) : ''].filter(Boolean).join(' · ')})), more: last.length - 10}]
      : a.by === 'item' ? [{k: 'table', head: [t('itemName'), t('quantity'), t('unit')], rows: items.slice(0, 15).map(o => [L.itemName(it(o.id)), fmt.n(o.n, 3), un(o.id)]), more: items.length - 15}]
      : items.slice(0, 4).map(o => ({k: 'bars', head: `${L.itemName(it(o.id))} (${un(o.id)})`, d: 3, rows: (a.by === 'site' ? Object.entries(o.s).sort((x, y) => y[1] - x[1]).map(([s, n]) => ({l: s ? sName(s) : t('noSite'), n})) : Object.entries(o.mo).sort().map(([m, n]) => ({l: PC.monthName(m), n})))}));
    return {facts: f, card, look: [t('nav_usage'), kw, sText(l), spanW(from, to)].filter(Boolean), page: ['stock', {}, App.usageMode() ? 'nav_usage' : 'nav_stock'], excel: list.length ? {name: t('ask_xUse', {s: sText(l), d: spanW(from, to)}), sub: t('ask_xUseD'), run: direct('usage', {sites: pickAll(l), range: rangeOf(from, to)})} : null};
  }

  // ---------- readings (pH, EC, …) ----------
  async function measure(a) {
    const l = sites(a), M = App.settings.measureItems || [], pick = a.item && M.filter(m => m.id === a.item || fold(L.measName(m)) === fold(a.item)), items = pick && pick.length ? pick : M, rows = [], bq = fold(a.block);
    const rd = (await Promise.all(l.map(s => DPStore.list('measurements', {where: [['site', '==', s]], order: ['date', 'desc'], limit: 300})))).flat().filter(r => !r.deleted).sort((x, y) => (y.date || '').localeCompare(x.date || '') || (y.at || 0) - (x.at || 0));
    const seen = {}; for (const r of rd) for (const m of items) { const v = (r.values || {})[m.id]; if (v == null || v === '') continue; const k = r.site + '|' + (r.block || '') + '|' + m.id; if (!seen[k]) { seen[k] = {s: r.site, b: r.block, m, v: +v, d: r.date}; rows.push(seen[k]); } else if (seen[k].p == null) { seen[k].p = +v; seen[k].pd = r.date; } }
    const has = v => v != null && v !== '', out = x => (has(x.m.min) && x.v < +x.m.min) || (has(x.m.max) && x.v > +x.m.max), rng = m => has(m.min) || has(m.max) ? `${m.min ?? ''} – ${m.max ?? ''}` : '';
    let R1 = rows.filter(x => !bq || fold(App.blockName(x.b)).includes(bq)); const n = R1.length, nOut = R1.filter(out).length; if (a.what === 'outside') R1 = R1.filter(out);
    R1.sort((x, y) => (out(y) ? 1 : 0) - (out(x) ? 1 : 0) || l.indexOf(x.s) - l.indexOf(y.s) || App.blockName(x.b).localeCompare(App.blockName(y.b), undefined, {numeric: true}));
    const nmB = x => [l.length > 1 ? sName(x.s) : '', App.blockName(x.b)].filter(Boolean).join(' · ') || sName(x.s), mw = m => L.measName(m) + (m.unit ? ` (${m.unit})` : '');
    const f = {gardens: sText(l), readings_looked_at: n, outside_the_normal_range: nOut, normal_range: items.map(m => ({item: L.measName(m), range: rng(m) || 'not set'})), rows: R1.slice(0, 18).map(x => ({block: nmB(x), item: L.measName(x.m), value: x.v, date: x.d, ...(rng(x.m) ? {in_range: !out(x)} : {}), ...(a.what === 'change' && x.p != null ? {before: x.p, before_date: x.pd, change: Math.round((x.v - x.p) * 100) / 100} : {})}))};
    const ch = a.what === 'change', many = items.length > 1;
    if (!ch && items.length === 1 && R1.length > 1) { const o = R1.slice().sort((x, y) => x.v - y.v), z = o[o.length - 1]; f.lowest = {block: nmB(o[0]), value: o[0].v}; f.highest = {block: nmB(z), value: z.v}; }
    if (ch) { const D = R1.filter(x => x.p != null); f.compared_with_the_reading_before = {blocks_higher: D.filter(x => x.v > x.p).length, blocks_lower: D.filter(x => x.v < x.p).length, blocks_the_same: D.filter(x => x.v === x.p).length}; }
    return {facts: f, card: [R1.length ? {k: 'table', head: [t('block'), ...(many ? [t('x_param')] : []), many ? t('x_value') : mw(items[0]), ...(ch ? [t('ask_before')] : []), t('date')], rows: R1.slice(0, 16).map(x => [nmB(x), ...(many ? [L.measName(x.m)] : []), {v: fmt.n(x.v, 2), bad: out(x)}, ...(ch ? [x.p == null ? '' : fmt.n(x.p, 2)] : []), fmt.date(x.d)]), more: R1.length - 16} : {k: 'empty', text: t(n ? 'ask_allOk' : 'ask_noneSuch')}, items.some(rng) ? {k: 'note', text: t('normalRange') + ' ' + items.filter(rng).map(m => `${L.measName(m)} ${rng(m)}`).join('、')} : null],
      look: [t('nav_measure'), items.map(L.measName).join('、'), sText(l)], page: ['measure', l.length === 1 ? {site: l[0]} : {}, 'nav_measure'], excel: n ? {name: t('ask_xMeas', {s: sText(l)}), sub: t('ask_xMeasD'), run: direct('measure', {sites: pickAll(l), items: pickAll(items.map(m => m.id)), range: rangeOf(isDay(a.from) ? a.from : '', isDay(a.to) ? a.to : '')})} : null};
  }

  // ---------- gardens, people, announcements ----------
  async function places(a) {
    const l = sites(a), rows = []; await Promise.all(l.map(s => PC.trees(s)));
    for (const s of l) { const b = App.blocksOf(s), d = b.filter(x => x.poly && x.poly.length > 2), own = App.users.filter(u => u.role === 'manager' && u.active !== false && !u.deleted && (u.sites || []).includes(s)); rows.push({s, b: b.length, d: d.length, ac: Math.round(sumBy(d, x => L.polyArea(x.poly)) / 4046.86 * 100) / 100, n: (PC.treesNow(s) || []).length, m: own.map(u => nm(u.name)).join('、')}); }
    const anyMgr = App.users.filter(u => u.role === 'manager' && u.active !== false && !u.deleted && !(u.sites || []).length).map(u => nm(u.name)).join('、');
    return {facts: {gardens: rows.map(r => ({garden: sName(r.s), blocks: r.b, blocks_drawn_on_the_map: r.d, area_acres_of_drawn_blocks: r.d ? r.ac : 'not drawn yet', trees: r.n, managers: r.m || (anyMgr ? 'no one for this garden alone' : 'none')})), ...(anyMgr ? {managers_for_all_gardens: anyMgr} : {})},
      card: l.length === 1 ? [{k: 'kv', rows: [[t('blocks'), fmt.n(rows[0].b)], [t('ask_area'), rows[0].d ? `${fmt.n(rows[0].ac, 2)} ${t('acre')}` : t('ask_notDrawn')], [t('trees'), fmt.n(rows[0].n)], [t('role_manager'), rows[0].m || anyMgr || t('ask_nobody')]]}] : [{k: 'table', head: [t('site'), t('blocks'), t('trees'), t('role_manager')], rows: rows.map(r => [sName(r.s), fmt.n(r.b), fmt.n(r.n), r.m || anyMgr || ''])}], look: [t('sites'), sText(l)], page: ['map', l.length === 1 ? {site: l[0]} : {}, 'nav_map']};
  }
  async function people() {
    const us = App.users.filter(u => !u.deleted && u.active !== false), g = {}; us.forEach(u => { g[u.role] = (g[u.role] || 0) + 1; });
    const rows = ['superadmin', 'management', 'manager', 'worker'].filter(r => g[r]);
    return {facts: {how_many_of_each_role: Object.fromEntries(rows.map(r => [t('role_' + r), g[r]])), all_roles_together: us.length}, card: [{k: 'bars', head: t('nav_people'), rows: rows.map(r => ({l: t('role_' + r), n: g[r]}))}], look: [t('nav_people')], page: ['people', {}, 'nav_people']};
  }
  async function news() {
    const list = (await DPStore.list('announcements', {order: ['at', 'desc'], limit: 20})).filter(n => !n.deleted && (!(n.sites || []).length || n.sites.some(s => App.mySites().includes(s)))).slice(0, 5);
    return {facts: {announcements: list.map(n => ({date: DP.ymd(new Date(DP.toMs(n.at))), typed_title: newsTitle(n), typed_text: String(n.text || '').slice(0, 200), by: nm(n.byName)}))}, card: [list.length ? {k: 'list', rows: list.map(n => ({ic: 'megaphone', tone: 'gold', title: newsTitle(n) || n.text, sub: [n.text, fmt.date(DP.toMs(n.at)), nm(n.byName)].filter(Boolean).join(' · ')}))} : {k: 'empty', text: t('ask_noneSuch')}], look: [t('nav_news')], page: ['news', {}, 'nav_news']};
  }
  const none = k => ({facts: {note: 'nothing found', looked_for: k}, card: [{k: 'empty', text: t('ask_noneSuch')}], look: [], page: null});

  const F = {weather, rain, yield: yld, tasks, last_work: lastWork, trees, tree, problems, usage, measure, places, people, news};
  // the page's permission is asked here too (the server has asked already): both have to say yes
  const NEED = {yield: 'reports', tasks: 'assign', last_work: 'assign', problems: 'problems', usage: 'stock', measure: 'measure'};
  window.DPAsk = {run: async (name, args) => { if (!F[name]) return null; if (NEED[name] && !App.can(NEED[name]) && !(args && args.mine)) return deny; const r = await F[name](args || {}); if (r && r.card) r.card = r.card.filter(Boolean); return r; }, spanW, _: {perTree, perSite}};
})();
