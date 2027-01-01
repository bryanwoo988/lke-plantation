// 「问我」 reads photos (Bryan 01-01): a chat message of the boss, or any note about work on the land. The server's AI only copies what
// is typed (functions/ask.js, read); everything that needs knowing is worked out here, from the app's own lists: which days, which garden,
// which material, the unit. What is not plain is asked back, all in one go, and never guessed. The answer comes back as values (fill).
// 帮我开单: a clear order opens 新工作 filled in (tasks.js, params fill). The person checks it and presses 派工作 or 补录 themselves.
(function () {
  const {esc, t} = DP, {icon, fmt} = DPUI, L = DPLogic, MAX = 5;
  // ---------- numbers and dates as people type them ----------
  const ZH = {零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10};
  const zhNum = s => { const m = String(s).match(/^([一二两兩三四五六七八九])?十([一二三四五六七八九])?$/); return m ? (m[1] ? ZH[m[1]] : 1) * 10 + (m[2] ? ZH[m[2]] : 0) : s.length === 1 && s in ZH ? ZH[s] : null; };
  const flat = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[‐‑‒–—−]/g, '-').replace(/\s+/g, ' ').trim();
  // "3", "1.5", "1/2", "1 1/2", "一", "一包半", "3l" (a unit stuck to it is given back). null = not one plain number
  function amount(a, u = '') {
    let s = flat(String(a ?? '').replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4')).replace(/^[-:=x×*]\s*/, ''), un = flat(u), add = 0; if (!s) return {n: null, u: un};
    const half = /半/.test(s + un); if (half) { const h = (s + un).replace(/半/g, ''); add = .5; un = un.replace(/半/g, ''); s = s.replace(/半/g, ''); if (!h.replace(/[^\d一二两兩三四五六七八九十]/g, '')) return {n: .5, u: un || s.trim()}; }
    let m = s.match(/^(\d+) (\d)\/(\d)\s*(\D*)$/); if (m && +m[3]) return {n: +m[1] + m[2] / m[3] + add, u: un || m[4].trim()};
    m = s.match(/^(\d+)\/(\d+)\s*(\D*)$/); if (m && +m[2]) return {n: m[1] / m[2] + add, u: un || m[3].trim()};
    m = s.match(/^(\d{1,3}(?:,\d{3})+|\d+(?:[.,]\d{1,3})?|\.\d+)\s*([^\d]*)$/); if (m && !/[-~/+]/.test(m[2])) return {n: +(/,\d{3}(,|$)/.test(m[1]) ? m[1].replace(/,/g, '') : m[1].replace(',', '.')) + add, u: un || m[2].trim()};
    m = s.match(/^([一二两兩三四五六七八九十]+)\s*(\D*)$/); const z = m && zhNum(m[1]); return z != null && z !== false && m && !/[一二两兩三四五六七八九十\d]/.test(m[2]) ? {n: z + add, u: un || m[2].trim()} : {n: null, u: un};
  }
  const r4 = n => Math.round(n * 1e4) / 1e4, okN = n => typeof n === 'number' && isFinite(n) && n > 0 && n < 1e6;
  const MON = [['jan'], ['feb'], ['mar', 'mac'], ['apr'], ['may', 'mei'], ['jun'], ['jul'], ['aug', 'ogo', 'agu'], ['sep'], ['oct', 'okt'], ['nov'], ['dec', 'dis', 'des']];
  const iso = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : ''; };
  const dist = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
  // {days: [ISO…], noYear} | {maybe: {days, noYear}, as: [from, to]} (most likely that, but it can be read another way) | {years: [md…]} (which year?) | {} (not understood)
  function dates(raw, today = DP.today()) {
    let s = flat(raw).replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\b(isnin|selasa|rabu|khamis|kamis|jumaat|jumat|sabtu|ahad|minggu)\b|(星期|周|週|礼拜|禮拜)[一二三四五六日天]/g, ' ').replace(/[()（）:]/g, ' ').replace(/號|号/g, '日').replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/\s+/g, ' ').trim();
    s = s.replace(/[一二三四五六七八九十]+(?=月|日)/g, x => { const n = zhNum(x); return n == null ? x : n; });
    let y = 0, sure = true;
    s = s.replace(/\b(20\d\d)\s*年?/, (_, v) => { y = +v; return ' '; }).replace(/年/g, ' ').trim(); const isoish = y && /^[-/.]?\s*\d{1,2}\s*[-/.]\s*\d{1,2}$/.test(s) && /^\s*20\d\d/.test(flat(raw)); if (isoish) { const [m, d] = s.match(/\d+/g).map(Number), v = m <= 12 && iso(y, m, d); return v ? {days: [v]} : {}; }
    const names = []; s = s.replace(/[a-z]{3,}/g, w => { const i = MON.findIndex(l => l.some(x => w.startsWith(x))); if (i < 0) return /^(hingga|until|till|sampai|sehingga)$/.test(w) ? '-' : /^(and|dan)$/.test(w) ? ',' : ' ? '; names.push(i + 1); return ' M' + (i + 1) + ' '; });
    s = s.replace(/(\d{1,2})\s*月/g, (_, m) => { names.push(+m); return ' M' + +m + ' '; }).replace(/日/g, ' ').replace(/\b(to|hb)\b|到|至|~/g, '-').replace(/[&+、，;和跟与與]/g, ',').replace(/\s*([-/.,])\s*/g, '$1').replace(/\s+/g, ' ').replace(/^[-/.,\s]+|[-/.,\s]+$/g, '').trim();
    if (!s || /[^\d\s\-/.,M]/.test(s)) return {};
    const yy = +today.slice(0, 4), one = (m, d) => ({m, d}); let L0 = null;   // the days as {m, d}
    const range = (a, b) => { const Y = y || yy, f = iso(Y, a.m, a.d), e = iso(b.m < a.m ? Y + 1 : Y, b.m, b.d); if (!f || !e || e < f || dist(f, e) > 61) return null; const o = []; for (let x = f; x <= e; x = new Date(Date.parse(x) + 864e5).toISOString().slice(0, 10)) o.push(one(+x.slice(5, 7), +x.slice(8))); return o; };
    // "3/4/6-8" → 3 4 6 7 8; only going up
    const list = str => { const o = []; for (const p of str.split(/[/,.\s]+/).filter(Boolean)) { const m = p.match(/^(\d{1,2})(?:-(\d{1,2}))?$/); if (!m) return null; const a = +m[1], b = m[2] ? +m[2] : a; if (!a || b < a || b > 31) return null; for (let i = a; i <= b; i++) o.push(i); } return o.length && o.every((v, i) => !i || v > o[i - 1]) ? o : null; };
    if (names.length) {
      const set = new Set(names), x = s.replace(/M(\d+)/g, ' M$1 ').replace(/\s+/g, ' ').trim(); if (names.some(m => m < 1 || m > 12)) return {};
      let k = x.match(/^(?:M(\d+) )?(\d{1,2})(?: M(\d+))? ?- ?(?:M(\d+) )?(\d{1,2})(?: M(\d+))?$/);   // 3 Dec - 6 Dec, 12月30日到1月2日
      const two = k && names.length === 2 ? [one(+(k[1] || k[3]), +k[2]), one(+(k[4] || k[6]), +k[5])] : null;
      if (two && two.every(v => v.m)) L0 = range(...two);
      else if (set.size === 1) { const d = list(x.replace(/M\d+/g, ' ').replace(/ ?([-/,.]) ?/g, '$1').replace(/^[-/,.\s]+|[-/,.\s]+$/g, '').trim()); if (d) L0 = d.map(v => one(names[0], v)); }
      if (!L0) return {};
    } else {
      let m = s.match(/^(\d{1,2})[/.](\d{1,2})-(\d{1,2})[/.](\d{1,2})$/); if (m && +m[2] <= 12 && +m[4] <= 12) { L0 = range(one(+m[2], +m[1]), one(+m[4], +m[3])); if (!L0) return {}; }   // 30/11 - 2/12
      else {
        const n = s.match(/\d+/g).map(Number), sep = s.match(/[^\d]+/g) || [];
        if (!y && n.length > 2 && [yy, yy - 1].some(v => v % 100 === n[n.length - 1]) && n[n.length - 2] <= 12 && (n.length > 3 || sep[0] === sep[1])) { y = 2000 + n.pop(); sep.pop(); }   // 9/10/26
        if (n.length < 2 || sep.length !== n.length - 1) return {};
        const last = n.pop(), ls = sep.pop(); if (last < 1 || last > 12) return {};
        const ds = n.length === 1 ? n : list(n.map((v, i) => v + (sep[i] || '')).join('')); if (!ds || ds.some(d => d < 1 || d > 31)) return {};
        L0 = ds.map(d => one(last, d));
        // the month stands apart (3/4/5-12) or can't be a day going up (28/29/12): plain. Else it can be read another way
        if (n.length === 1) sure = !(ls === '-' && n[0] < last) || !!y; else sure = !sep.includes(ls) || n[n.length - 1] > last || !!y;
        if (!sure && n.length === 1) { const r = year(L0); return r.days ? {maybe: r, as: [n[0], last]} : r; }
      }
    }
    const r = year(L0); return sure || !r.days ? r : {maybe: r};
    function year(l) {
      if (y) { const o = days(y, l); return o ? {days: o} : {}; }
      const c = [yy - 1, yy, yy + 1].map(v => days(v, l)).filter(Boolean).sort((a, b) => dist(a[0], today) - dist(b[0], today)); if (!c.length) return {};
      return dist(c[0][0], today) > (c[0][0] > today ? 45 : 150) ? {years: l} : {days: c[0], noYear: true};   // about half a year off, or well ahead: which year is asked
    }
    function days(Y, l) { let add = 0; const o = l.map((v, i) => { if (i && v.m < l[i - 1].m) add = 1; return iso(Y + add, v.m, v.d); }); return o.every(Boolean) ? o : null; }
  }
  const runs = days => days.reduce((o, d) => { const l = o[o.length - 1]; if (l && DP.addDays(l[l.length - 1], 1) === d) l.push(d); else o.push([d]); return o; }, []);

  // ---------- names against the app's own lists ----------
  const norm = s => flat(s).replace(/[\s\-_.()·/®™'"*:]+/g, '');
  function lev(a, b) { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
  // l = [{id, names}] → {id} when one name is the same, else {near: [ids]} that only look like it
  function find(text, l, clean = x => x) {
    const a = norm(text), a2 = norm(clean(flat(text))); if (!a) return {near: []}; const L1 = l.map(x => ({id: x.id, n: [...new Set(x.names.filter(Boolean).flatMap(v => [norm(v), norm(clean(flat(v)))]))].filter(Boolean)}));
    for (const q of [a, a2]) { const same = q ? L1.filter(x => x.n.includes(q)) : []; if (same.length === 1) return {id: same[0].id}; if (same.length) return {near: same.map(x => x.id).slice(0, 4)}; }
    const q = a2 || a, sc = L1.map(x => ({id: x.id, s: Math.min(...x.n.map(n => q.length > 2 && n.length > 2 && (n.includes(q) || q.includes(n)) ? 1 : lev(q, n) <= (Math.min(q.length, n.length) > 6 ? 2 : Math.min(q.length, n.length) > 3 ? 1 : 0) ? 2 : 9))})).filter(x => x.s < 9).sort((x, y) => x.s - y.s);
    return {near: sc.slice(0, 4).map(x => x.id)};
  }
  const langNames = (cat, id) => Object.values((((App.settings.names || {})[cat] || {})[id]) || {});
  const gardens = () => App.mySites().map(id => ({id, names: [id, App.siteName(id), ...langNames('site', id)]}));
  const GW = /(园地|園地|果园|果園|农场|農場|园|園|\b(garden|kebun|ladang|dusun|estate|farm|tapak|site)\b)/g, noGarden = s => s.replace(GW, ' ');
  const stock = () => App.stockItems.map(i => ({id: i.id, names: [i.name, L.itemName(i), ...String(i.alias || '').split(/[,，、/;]/), ...langNames('si', i.id)]}));
  const types = () => App.types.filter(x => x.active !== false);
  const WORK = {spray: /喷|噴|打药|打藥|农药|農藥|\b(spray|spraying|racun|meracun|sembur|menyembur|semburan|semprot|phun)/, fertilize: /施肥|下肥|放肥|\b(fertili[sz]|baja|membaja|pembajaan|pupuk|memupuk|manure)/, weed: /除草|割草|\b(weed|rumput|merumput|slash)/, water: /浇水|澆水|淋水|\b(watering|siram|menyiram|irrigat)/, prune: /修枝|剪枝|\b(prun|cantas|pangkas|trim)/};
  function workOf(s) { const x = flat(s); if (!x) return ''; const l = types(), e = l.filter(y => [y.id, L.typeName(y), ...langNames('type', y.id)].some(n => n && norm(n) === norm(x))); if (e.length === 1) return e[0].id; const k = Object.keys(WORK).filter(k => WORK[k].test(x) && l.some(y => y.id === k)); return k.length === 1 ? k[0] : ''; }
  // ---------- units ----------
  const U = [['L', 1, 'l lt ltr ltrs liter liters litre litres 升 公升 ລິດ ลิตร লিটার लिटर lít လီတာ លីត្រ'], ['L', .001, 'ml mls mll mil cc 毫升 มล মিলি'], ['kg', 1, 'kg kgs kgm kilo kilos kilogram kilograms 公斤 千克 กก กิโล কেজি केजी ကီလို គីឡូ'], ['kg', .001, 'g gm gms gram grams 克 กรัม গ্রাম ग्राम'], ['bottle', 1, 'bottle bottles btl botol 瓶 chai ขวด বোতল बोतल ပုလင်း ដប'], ['bag', 1, 'bag bags beg guni karung 包 袋 bao ถุง ব্যাগ বস্তা बोरा झोला အိတ် បាវ'], ['pack', 1, 'pack packs packet packets pek paket 盒 gói ห่อ প্যাকেট प्याकेट']].flatMap(([c, k, w]) => w.split(' ').map(x => [norm(x), {c, k}]));
  const unitOf = s => { const a = norm(s); if (!a) return null; const own = (App.settings.units || []).concat(App.stockItems.map(i => i.unit)).find(u => u && (norm(u) === a || (window.unitName && norm(unitName(u)) === a))), m = U.find(x => x[0] === a) || (own && U.find(x => x[0] === norm(own))); return m ? m[1] : own ? {c: own, k: 1} : null; };
  const uName = u => u && window.unitName ? unitName(u) : u || '';

  // ---------- what was read → orders of this app ----------
  // each order: {d: date as typed, days, noYear, maybe, as, years, g, site, near, w, type, per: round | day | total, rounds, items: [{n, id, near, a, n0, u, qty, bad}], done}
  const perOf = s => { const x = flat(s); if (!x) return ''; const T = /总|總|全部|一共|合计|几天|幾天|\b(total|semua|jumlah|kesemua|all)\b|[2-9]\d?\s*(天|日|days?\b|hari\b)/.test(x), R = /轮|輪|一次|每次|\b(rounds?|pusingan|putaran|per spray)\b/.test(x), D = /一天|每天|一日|每日|天天|\b(a|per|each|every|one) ?day\b|\/ ?(day|hari)|\b(sehari|satu hari|1 hari|1 day|setiap hari|tiap hari)\b|^1天$/.test(x); return T + R + D === 1 ? (T ? 'total' : R ? 'round' : 'day') : ''; };
  const roundsOf = s => { const x = flat(s); if (!/轮|輪|次|回|\b(rounds?|pusingan|putaran|kali|times|twice|x)\b/.test(x)) return 0; if (/twice/.test(x)) return 2; const m = x.match(/\d+/); if (m) return +m[0] >= 1 && +m[0] <= 9 ? +m[0] : 0; const z = x.match(/[一二两兩三四五六七八九](?=轮|輪|次|回)/g); if (z) return ZH[z[z.length - 1]]; return {satu: 1, dua: 2, tiga: 3, empat: 4, one: 1, two: 2, three: 3, four: 4}[(x.match(/\b(satu|dua|tiga|empat|one|two|three|four)\b/) || [])[0]] || 0; };
  const setDate = (o, r) => { for (const k of ['days', 'noYear', 'maybe', 'as', 'years']) delete o[k]; Object.assign(o, r); };
  function setItem(it) {   // the amount in the unit that this material has in the app's own list
    const i = App.stockItems.find(x => x.id === it.id), u = unitOf(it.u), iu = i && i.unit ? unitOf(i.unit) : null; delete it.qty; it.bad = '';
    if (!okN(it.n0)) { it.bad = 'amount'; return; } if (!it.u) { it.bad = 'unit'; return; } if (!i) return;
    if (!iu || !u || u.c !== iu.c) { if (norm(it.u) === norm(i.unit)) it.qty = it.n0; else it.bad = 'conv'; return; } it.qty = r4(it.n0 * u.k / iu.k); if (!okN(it.qty)) it.bad = 'amount';
  }
  function build(orders) {
    return orders.map(r => {
      const g0 = r.garden || '', o = {d: r.date, g: g0, w: r.work || '', type: workOf(r.work || ''), items: []}; setDate(o, dates(r.date)); let g = find(g0, gardens(), noGarden);
      if (!g.id) { const ws = Object.values(WORK).reduce((s, re) => s.replace(new RegExp('(?:' + re.source + ')[a-z药藥水枝草]*', 'g'), ' '), flat(g0)); if (ws !== flat(g0)) { const g2 = find(ws, gardens(), noGarden); if (g2.id || g2.near.length) g = g2; if (!o.type) o.type = workOf(g0); } }   // the kind of work typed in the garden's line
      o.site = g.id || ''; o.near = g.near || [];
      o.items = r.items.map(x => { const a = amount(x.amount, x.unit), f = find(x.name.replace(/[\s\-:=]+$/, ''), stock()), it = {n: x.name.replace(/[\s\-:=]+$/, ''), id: f.id || '', near: f.near || [], a: x.amount, n0: a.n == null ? null : r4(a.n), u: a.u}; setItem(it); return it; });
      const ps = r.items.map(x => perOf(x.per)), all = ps.length && ps[0] && ps.every(p => p === ps[0]) ? ps[0] : '', aDay = s => { const n = roundsOf(s); return n > 1 || (n && /天|日|\b(day|hari|sehari)\b/.test(flat(s))) ? n : 0; }, rd = aDay(r.rounds) || aDay(r.per) || Math.max(0, ...r.items.map(x => aDay(x.per)));   // "一轮" says what the amount is for, not how many rounds a day
     
      o.per = all || (ps.some(Boolean) ? '' : perOf(r.per)) || perOf(r.rounds.replace(/[二两兩三四2-9]\s*(轮|輪)/g, '')); if (!o.per) { const some = [...new Set(ps.concat(perOf(r.per)).filter(Boolean))]; if (some.length === 1) o.perSug = some[0]; } if (rd) o.rounds = rd;
      return o;
    });
  }
  // the kind of work that the materials point to: only offered in the question, never filled in. Fertilizer is also mixed into a spray
  const typeSug = o => { const k = [...new Set(o.items.map(x => (App.stockItems.find(i => i.id === x.id) || {}).kind).filter(Boolean))], s = k.includes('pesticide') ? 'spray' : k.length === 1 && k[0] === 'fertilizer' ? 'fertilize' : ''; return s && types().some(x => x.id === s) ? s : ''; };
  const oneDay = o => o.days && o.days.length === 1;
  const mayOrder = () => App.can('assign') && App.feat('askOrder');
  const maySort = () => App.can('assign');

  // ---------- the words of an order ----------
  const D = (d, y) => DP.intl('DateTimeFormat', {...(y ? {year: 'numeric'} : {}), month: 'long', day: 'numeric', timeZone: 'UTC'}).format(new Date(d + 'T12:00:00Z'));
  const dayText = o => o.days ? runs(o.days).map((r, i) => { const y = !i && (o.noYear || r[0].slice(0, 4) !== DP.today().slice(0, 4)); return r.length > 1 ? t('ask_pTo', {a: D(r[0], y), b: D(r[r.length - 1])}) : D(r[0], y); }).join(DP.lang.startsWith('zh') ? '、' : ', ') : o.d || '';
  const list = l => l.join(DP.lang.startsWith('zh') ? '、' : ', ');
  const num = n => fmt.n(n, 4), iName = it => it.id ? L.itemName(App.stockItems.find(i => i.id === it.id)) : it.n;
  const iUnit = it => { const i = App.stockItems.find(x => x.id === it.id); return i ? i.unit : ''; };
  const sugUnit = it => it.id && iUnit(it) ? iUnit(it) : '';
  const amt = it => it.n0 == null ? it.a || '' : num(it.n0) + (it.u ? ' ' + (unitOf(it.u) ? uName({L: {1: 'L', 0.001: 'ml'}, kg: {1: 'kg', 0.001: 'g'}}[unitOf(it.u).c]?.[unitOf(it.u).k] || unitOf(it.u).c) : it.u) : '');

  // ---------- what is still open ----------
  // places for the AI: id, what it is, what is there, whether it is asked, the suggestion, the values allowed
  function places(O) {
    const gs = gardens().map(g => App.siteName(g.id)), ts = types().map(x => L.typeName(x)), P = [];
    O.forEach((o, k) => { const a = `order ${k + 1}`, put = (id, what, now, ask, sug = '', opts = []) => P.push({id: k + 1 + '.' + id, what: a + ', ' + what, now: String(now || ''), ask: !!ask, sug, opts});
      put('date', `days of the work, typed "${o.d}"`, o.days ? o.days[0] + (o.days.length > 1 ? ' … ' + o.days[o.days.length - 1] : '') : '', !o.days, o.maybe ? 'A' : '', o.as ? [`A (= day ${o.as[0]} of month ${o.as[1]})`, 'or the days as said'] : o.maybe ? [`A (= ${o.maybe.days.join(', ')})`, 'or the days as said'] : []);
      if (o.years) put('year', `year of "${o.d}"`, '', true);
      put('garden', `garden, typed "${o.g}"`, o.site && App.siteName(o.site), !o.site, !o.site && o.near.length === 1 ? App.siteName(o.near[0]) : '', gs);
      const s = typeSug(o); put('work', 'kind of work', o.type && App.typeName(o.type), !o.type, !o.type && s ? App.typeName(s) : '', ts);
      put('per', 'the amounts are for', o.per, !o.per && o.items.length, o.perSug || '', ['round', 'day', 'total']); if (o.per !== 'day' && o.per !== 'total') put('rounds', 'rounds a day', o.rounds, o.per === 'round' && !o.rounds);
      o.items.forEach((it, i) => { const nm = `"${iName(it)}"`, j = 'i' + (i + 1); put(j + '.amount', `amount of ${nm}`, it.n0 == null ? '' : it.n0, it.bad === 'amount'); put(j + '.unit', `unit of ${nm} (amount ${it.n0 ?? '?'})`, it.u, it.bad === 'unit', it.bad === 'unit' ? sugUnit(it) : '');
        if (it.bad === 'conv') put(j + '.conv', `how many ${iUnit(it)} is ${amt(it)} of ${nm}, a number`, '', true); if (!it.id) put(j + '.name', `which material is ${nm}`, '', it.near.length > 0, it.near.length === 1 ? L.itemName(App.stockItems.find(x => x.id === it.near[0])) : '', it.near.map(x => L.itemName(App.stockItems.find(y => y.id === x)))); }); });
    return P;
  }
  // the same as questions for a person: one line for everything of one kind
  function questions(O) {
    if (!maySort()) return []; const Q = [], n = O.length, who = l => n > 1 && l.length < n ? t('ask_pNth', {n: list(l.map(o => O.indexOf(o) + 1))}) + (DP.lang.startsWith('zh') ? '：' : ': ') : '', put = (l, s) => Q.push(who(l) + s);
    const group = (l, key) => [...l.reduce((m, o) => m.set(key(o), (m.get(key(o)) || []).concat(o)), new Map())];
    for (const o of O) if (!o.days) put([o], !o.d ? t('ask_pqDateNo') : o.years ? t('ask_pqYear', {x: o.d}) : o.as ? t('ask_pqDate2', {x: o.d, a: D(o.maybe.days[0]), b: o.as[0], c: o.as[1]}) : o.maybe ? t('ask_pqIs', {x: o.d, g: dayText(o.maybe)}) : t('ask_pqDate', {x: o.d}));
    for (const [g, l] of group(O.filter(o => !o.site), o => o.g)) put(l, !g ? t('ask_pqSiteNo') : l[0].near.length === 1 ? t('ask_pqIs', {x: g, g: App.siteName(l[0].near[0])}) : t('ask_pqSite', {x: g}));
    for (const [s, l] of group(O.filter(o => !o.type), typeSug)) put(l, s ? t('ask_pqWork1', {w: App.typeName(s)}) : t('ask_pqWork'));
    const items = O.flatMap(o => o.items.map(it => ({o, it}))), uniq = l => [...new Map(l.map(x => [norm(x.it.n), x])).values()];
    for (const x of uniq(items.filter(x => !x.it.id && x.it.near.length))) { const l = x.it.near.map(i => L.itemName(App.stockItems.find(y => y.id === i))); Q.push(t(l.length > 1 ? 'ask_pqWhich' : 'ask_pqIs', {x: x.it.n, g: list(l)})); }
    for (const [u, l] of group(items.filter(x => x.it.bad === 'unit'), x => sugUnit(x.it))) { const s = list([...new Set(l.map(x => iName(x.it) + ' ' + num(x.it.n0)))]); Q.push(u ? t('ask_pqUnit1', {l: s, u: uName(u)}) : t('ask_pqUnit', {l: s})); }
    for (const x of items.filter(x => x.it.bad === 'conv')) put([x.o], t('ask_pqConv', {n: iName(x.it), a: amt(x.it), u: uName(iUnit(x.it))}));
    for (const x of items.filter(x => x.it.bad === 'amount')) put([x.o], t('ask_pqAmt', {n: iName(x.it)}));
    for (const [one, l] of group(O.filter(o => !o.per && o.items.length), o => !!oneDay(o))) put(l, t(one ? 'ask_pqPer1' : 'ask_pqPer'));
    const r = O.filter(o => o.per === 'round' && !o.rounds); if (r.length) put(r, t('ask_pqRounds'));
    return Q;
  }
  // what the person answered. Every value is checked against the lists again; one that fits nothing is left out. → how many took hold
  function apply(O, set) {
    let n = 0;
    for (const {id, value} of set) {
      const m = String(id).match(/^(\d+)\.(date|year|garden|work|per|rounds|i(\d+)\.(amount|unit|name|conv))$/), o = m && O[m[1] - 1], v = String(value || '').trim(); if (!o || !v) continue; const k = m[4] || m[2], it = m[3] ? o.items[m[3] - 1] : null; if (m[3] && !it) continue; let ok = false;
      if (k === 'date') { if (/^a\b/i.test(v) && o.maybe) { setDate(o, o.maybe); ok = true; } else { const r = dates(v); if (r.days || r.maybe) { setDate(o, r.days ? r : r.maybe); ok = true; } } }
      else if (k === 'year') { const y = (v.match(/20\d\d/) || [])[0]; if (y && o.years) { const d = o.years.map(x => iso(+y, x.m, x.d)); if (d.every(Boolean)) { setDate(o, {days: d}); ok = true; } } }
      else if (k === 'garden') { const g = find(v, gardens(), noGarden); if (g.id) { o.site = g.id; ok = true; } }
      else if (k === 'work') { const w = workOf(v); if (w) { o.type = w; ok = true; } }
      else if (k === 'per') { const p = ['round', 'day', 'total'].includes(v) ? v : perOf(v); if (p) { o.per = p; ok = true; } }
      else if (k === 'rounds') { const r = +(v.match(/\d+/) || [0])[0] || roundsOf(v) || zhNum(v) || 0; if (r >= 1 && r <= 9) { o.rounds = r; ok = true; } }
      else if (k === 'name') { const f = find(v, stock()); if (f.id) { it.id = f.id; it.near = []; setItem(it); ok = true; } }
      else if (k === 'amount') { const a = amount(v); if (okN(a.n)) { it.n0 = r4(a.n); if (a.u) it.u = a.u; setItem(it); ok = true; } }
      else if (k === 'unit') { const u = unitOf(v); if (u || v.length < 12) { it.u = v; setItem(it); ok = true; } }
      else if (k === 'conv') { const a = amount(v); if (okN(a.n) && it.id) { it.n0 = r4(a.n); it.u = iUnit(it); setItem(it); ok = true; } }
      if (ok) n++;
    }
    return n;
  }

  // ---------- the card ----------
  function card(O, i, asked) {
    const many = O.length > 1, sort = maySort(), row = (a, b) => `<div class="r"><span>${a}</span>${b}</div>`, tag = s => ` <span class="q">${esc(s)}</span>`;
    const body = O.map((o, k) => { const ty = o.type ? App.typeName(o.type) + ' · ' : '', g = o.site ? App.siteName(o.site) : o.g, typed = [o.d, o.g].filter(Boolean).join(' · '), R = o.days ? runs(o.days).length : 1;
      return `<div class="po">${many ? `<em>${esc(t('ask_pNth', {n: k + 1}))}</em>` : ''}<h5>${esc(ty + [dayText(o), g].filter(Boolean).join(' · '))}</h5>${typed || o.noYear ? `<small>${typed ? esc(t('ask_pTyped', {x: typed})) : ''}${o.noYear ? (typed ? '<br>' : '') + esc(t('ask_pNoYear')) : ''}</small>` : ''}`
        + o.items.map(it => { const conv = it.qty != null && it.id && unitOf(it.u) && unitOf(iUnit(it)) && unitOf(it.u).k !== unitOf(iUnit(it)).k; return row(esc(iName(it)) + (sort && !it.id && !it.near.length ? tag(t('ask_pNotIn')) : ''), `<b>${esc(amt(it))}${conv ? ` = ${esc(num(it.qty) + ' ' + uName(iUnit(it)))}` : ''}${!it.u && it.n0 != null ? tag(t('ask_pNoUnit')) : ''}</b>`); }).join('')
        + (o.items.length && o.per ? row(esc(t('ask_pAmt')), `<b>${esc(o.per === 'round' ? o.rounds ? t('ask_pRound', {r: o.rounds}) : t('ask_pRound0') : t(o.per === 'day' ? 'ask_pDay' : 'ask_pTotal'))}</b>`) : '') + (R > 1 && mayOrder() ? `<div class="s">${esc(t('ask_pSplit', {n: R}))}</div>` : '') + '</div>'; }).join('');
    const Q = questions(O), B = mayOrder() ? O.flatMap((o, k) => { if (!ready(o) || !(asked || !open(o))) return []; const rs = runs(o.days); return rs.map((r, j) => ({k, j, full: !open(o) && o.items.every(x => x.id), done: (o.done || [])[j], lab: (many ? t('ask_pNth', {n: k + 1}) : '') + (rs.length > 1 ? (many ? ' · ' : '') + (r.length > 1 ? t('ask_pTo', {a: D(r[0]), b: D(r[r.length - 1])}) : D(r[0])) : '')})); }) : [];
    return `<div class="qa-c">${body}</div>${Q.length ? `<div class="pq"><b>${esc(t('ask_pAskH', {n: Q.length}))}</b>${Q.length > 1 ? `<ol>${Q.map(q => `<li>${esc(q)}</li>`).join('')}</ol>` : `<p>${esc(Q[0])}</p>`}</div>` : ''}`
      + B.map((b, n) => b.done ? `<div class="qa-w pdone">${icon('check')}<span>${esc((b.lab ? b.lab + ' · ' : '') + t('ask_pSaved'))}</span></div>` : `<button type="button" class="qa-goto${B.findIndex(x => !x.done) === n ? '' : ' alt'}" data-fill="${i}.${b.k}.${b.j}">${icon('plus')}<span>${b.lab ? `<small>${esc(b.lab)}</small>` : ''}${esc(t(b.full ? 'ask_pOpen' : 'ask_pOpenL'))}</span>${icon('chevR')}</button>`).join('');
  }
  const ready = o => !!(o.days && o.site && o.type), open = o => !ready(o) || o.items.some(x => x.bad || (!x.id && x.near.length)) || (o.items.length > 0 && !o.per) || (o.per === 'round' && !o.rounds);
  // one order as 新工作 takes it. What is not clear stays empty: the page doesn't send a half-filled material
  function task(o, j = 0) {
    if (!o || !ready(o)) return null; const rs = runs(o.days), r = rs[j]; if (!r) return null; const whole = o.per === 'day' || o.per === 'round' && o.rounds || (o.per === 'total' && rs.length === 1), off = L.mode(App.typeOf(o.type), 'mats') === 'off';
    const mats = off ? [] : o.items.map(x => ({item: x.id, qty: whole && x.id && !x.bad && x.qty != null ? x.qty : '', text: x.id ? '' : x.n}));
    const note = [t('ask_pNote')]; if (o.noYear) note.push(t('ask_pNoteYear', {y: r[0].slice(0, 4)})); if (off && o.items.length) note.push(t('ask_pNoteMats', {w: App.typeName(o.type)})); if (mats.some(m => m.qty === '')) note.push(t('ask_pNoteEmpty')); const not = off ? [] : o.items.filter(x => !x.id).map(x => (x.n + ' ' + amt(x)).trim()); if (not.length) note.push(t('ask_pNoteIn', {x: list(not)}));
    return {type: o.type, site: o.site, date: r[0], days: r.length, mats: {mats, each: o.per === 'total' ? 'total' : 'day', rounds: o.per === 'round' && o.rounds ? o.rounds : 1}, note: note.join(DP.lang.startsWith('zh') ? '' : ' ')};
  }
  window.DPAskPhoto = {MAX, build, places, questions, apply, card, task, maySort, mayOrder, _: {dates, amount, find, unitOf, perOf, roundsOf, runs, workOf}};
})();
