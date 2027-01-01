// Business rules shared by both apps: tree numbers, task types and their fields, durian seasons,
// checks that send things for review, blocks (which block a GPS point is in), permissions, ranking.
(function () {
  const {t} = DP;

  // ---------- tree numbers: "LG25", "lg 025", "LG-25" are the same tree ----------
  // a typed list of trees ("1, 2, RA 3, RB-4 5") → tree ids. "RA 3" is one tree: a garden code followed by a number
  // is joined back (the edit box shows trees as "RA 3", so splitting on spaces alone broke them into "RA" and "3")
  function treeList(text, site) {
    // a range "1-50", "RA 1-50" or "RA1-RA50" means every number in it (the box's own example says 1-50)
    // "RA 12" is first joined to "RA12", so "RA 12-RA 14" and "RA 12 - RA 14" (the way the edit box shows trees) are ranges too
    const src = String(text || '').replace(/([A-Za-z]+)\s+(?=\d)/g, '$1').replace(/([A-Za-z])\s*-\s*(?=\d)/g, '$1-').replace(/\s*[-~–—至到]\s*(?=[A-Za-z]*[\s-]*\d)/g, (m, i, all) => /\d\s*$/.test(all.slice(0, i)) ? '~' : m);
    const tok = src.split(/[,，;、\s]+/).filter(Boolean), out = [];
    for (let i = 0; i < tok.length; i++) {
      let x = tok[i];
      if (/^[A-Za-z]+$/.test(x) && i + 1 < tok.length && /^\d+~/.test(tok[i + 1])) x += tok[++i];
      const r = x.match(/^([A-Za-z]*)-?0*(\d+)~([A-Za-z]*)-?0*(\d+)$/);
      if (r && (!r[3] || r[3].toUpperCase() === r[1].toUpperCase() || !r[1])) {
        const pre = (r[1] || r[3] || site || '').toUpperCase(), a = +r[2], b = +r[4];
        if (pre && Math.abs(b - a) <= 2000) { for (let k = Math.min(a, b); k <= Math.max(a, b); k++) { const id = `${pre}-${k}`; if (!out.includes(id)) out.push(id); } continue; }
      }
      if (/^[A-Za-z]+$/.test(x) && i + 1 < tok.length && /^\d/.test(tok[i + 1])) x += ' ' + tok[++i];
      if (x.includes('~')) continue;   // a range that could not be read is left out, never saved as a made-up tree
      const k = treeKey(x, site); if (k && !out.includes(k)) out.push(k);
    }
    return out;
  }
  function treeKey(raw, site) {
    let s = String(raw || '').trim().toUpperCase().replace(/[\s_.\-]+/g, ' ');
    if (!s) return '';
    if (/^\d+$/.test(s) && site) s = site + ' ' + s;
    const m = s.match(/^([A-Z]+)\s*0*(\d+)([A-Z]?)$/);
    if (m) return `${m[1]}-${Number(m[2])}${m[3]}`;
    return s.replace(/\s+/g, '-');
  }
  const treeCode = id => String(id || '').replace('-', ' ');
  // the garden a tree belongs to is the first part of its number (DA-12 → DA)
  const siteOfTree = id => String(id || '').split('-')[0];
  // a task can cover more than one garden (sites); older tasks have only site. The first garden is site.
  const taskSites = tk => (tk && Array.isArray(tk.sites) && tk.sites.length ? tk.sites : tk && tk.site ? [tk.site] : []);
  const onSite = (tk, s) => taskSites(tk).includes(s);
  const onSites = (tk, list) => taskSites(tk).some(s => list.includes(s));

  // ---------- task types ----------
  // Each field: 'off' | 'optional' | 'required'. Per-tree fields are filled for every tree row.
  const ENTRY_FIELDS = ['count', 'variety', 'girth', 'gps', 'eremark'];
  const TASK_FIELDS = {tree: ['photo', 'remark'], block: ['percent', 'amount', 'product', 'dose', 'ratio', 'weather', 'photo', 'remark']};
  // mats (用料: several items + amounts, written to 用量记录) is set apart from the single-value fields
  const fieldsOfKind = k => [...(k === 'tree' ? [...ENTRY_FIELDS, ...TASK_FIELDS.tree] : TASK_FIELDS.block), 'mats'];
  const DEFAULT_TYPES = [
    {id: 'tie', builtin: 'tie', kind: 'tree', icon: 'tie', order: 1, fields: {count: 'required', variety: 'off', girth: 'off', gps: 'off', eremark: 'optional', photo: 'optional', remark: 'optional'}},
    {id: 'harvest', builtin: 'harvest', kind: 'tree', icon: 'fruit', order: 2, fields: {count: 'required', variety: 'optional', girth: 'off', gps: 'off', eremark: 'optional', photo: 'optional', remark: 'optional'}},
    {id: 'prune', builtin: 'prune', kind: 'tree', icon: 'scissors', order: 3, kpi: true, fields: {count: 'off', variety: 'off', girth: 'off', gps: 'off', eremark: 'off', photo: 'optional', remark: 'optional'}},
    {id: 'measure', builtin: 'measure', kind: 'tree', icon: 'gauge', order: 4, fields: {count: 'off', variety: 'off', girth: 'required', gps: 'optional', eremark: 'optional', photo: 'optional', remark: 'optional'}},
    {id: 'water', builtin: 'water', kind: 'block', icon: 'drop', order: 5, fields: {percent: 'optional', amount: 'optional', product: 'off', dose: 'off', ratio: 'off', weather: 'off', photo: 'optional', remark: 'optional'}},
    {id: 'weed', builtin: 'weed', kind: 'block', icon: 'sprout', order: 6, fields: {percent: 'optional', amount: 'off', product: 'off', dose: 'off', ratio: 'off', weather: 'off', photo: 'optional', remark: 'optional'}},
    {id: 'fertilize', builtin: 'fertilize', kind: 'block', icon: 'leaf', order: 7, fields: {mats: 'optional', percent: 'optional', amount: 'optional', product: 'optional', dose: 'off', ratio: 'off', weather: 'off', photo: 'optional', remark: 'optional'}},
    {id: 'spray', builtin: 'spray', kind: 'block', icon: 'spray', order: 8, fields: {mats: 'optional', percent: 'optional', amount: 'optional', product: 'optional', dose: 'optional', ratio: 'optional', weather: 'optional', photo: 'optional', remark: 'optional'}},
  ];
  // stored types override the defaults (same id), custom ones are added
  function mergeTypes(stored) {
    const by = Object.fromEntries((stored || []).map(x => [x.id, x]));
    const out = DEFAULT_TYPES.map(d => by[d.id] ? {...d, ...by[d.id], fields: {...d.fields, ...(by[d.id].fields || {})}} : d);
    for (const x of stored || []) if (!DEFAULT_TYPES.some(d => d.id === x.id)) out.push({icon: 'tasks', order: 50, ...x});
    return out.filter(x => !x.deleted).sort((a, b) => (a.order || 99) - (b.order || 99));
  }
  // a name set per language in Settings (名称翻译): names[cat][key][lang]; empty = built-in word or the name as typed.
  // Records keep the base name or id, so reports and stats never split by language.
  const nameIn = (cat, key, base) => { const n = window.App && App.settings && App.settings.names, v = n && n[cat] && n[cat][key] && n[cat][key][DP.lang]; return typeof v === 'string' && v.trim() ? v.trim() : base; };
  const typeName = ty => !ty ? '' : nameIn('type', ty.id, ty.builtin && !ty.name ? t('tt_' + ty.builtin) : (ty.name || t('tt_' + ty.builtin)));
  const varName = v => v ? nameIn('var', v, v) : v;
  const itemName = i => !i ? '' : nameIn('si', i.id, i.name || '');
  const measName = m => !m ? '' : nameIn('meas', m.id, m.name);
  // a task template's own fields (name, text / number / choice, off / optional / required); values are kept as c_<id>
  const customOf = ty => ((ty && ty.custom) || []).filter(c => c && c.id && c.name);
  const cfKey = c => 'c_' + c.id;
  const cfName = (ty, c) => nameIn('cf', ty.id + ':' + c.id, c.name);
  const optName = (ty, c, o) => nameIn('opt', ty.id + ':' + c.id + ':' + o, o);
  // a per-tree task always offers one photo for each tree (Bryan 12-16: every single-tree task works tree by tree),
  // so its photo is optional or required, never off
  const mode = (ty, f) => { const m = (ty && ty.fields && ty.fields[f]) || 'off'; return f === 'photo' && ty && ty.kind === 'tree' && m === 'off' ? 'optional' : m; };

  // ---------- start and due date ----------
  // A task runs from `date` (start) to `due` (last day; old tasks have none, so due = start).
  // Lists look back this many days so tasks that started earlier and are still running show up.
  const MAX_DAYS = 62;
  const dueOf = tk => tk && tk.due && tk.due > tk.date ? tk.due : (tk && tk.date) || '';
  const multiDay = tk => !!(tk && tk.due && tk.due > tk.date);
  // overdue: past the due day and not sent; late: sent after the due day; ontime: sent by the due day; running: within the days
  function timeState(tk, today = DP.today()) {
    if (!tk || tk.status === 'cancelled' || !tk.date) return '';
    const due = dueOf(tk);
    if (tk.status === 'submitted' || tk.status === 'approved') { const at = tk.submittedAt ? DP.ymd(new Date(tk.submittedAt)) : ''; return at && at > due ? 'late' : 'ontime'; }
    if (today > due) return 'overdue';
    return tk.date <= today ? 'running' : 'later';
  }
  // the task's days overlap [a, b], or it is overdue (still open past its due day)
  const inRange = (tk, a, b, today = DP.today()) => (tk.date <= b && dueOf(tk) >= a) || timeState(tk, today) === 'overdue';

  // ---------- durian seasons ----------
  // From the days that had tying or harvesting: a gap longer than gapDays starts a new season.
  function seasonsFrom(days, gapDays = 60) {
    const ds = [...new Set(days)].filter(Boolean).sort();
    const out = [];
    for (const d of ds) {
      const last = out[out.length - 1];
      if (last && (Date.parse(d) - Date.parse(last.end)) / 864e5 <= gapDays) last.end = d;
      else out.push({start: d, end: d});
    }
    const perYear = {};
    for (const s of out) { const y = s.start.slice(0, 4); perYear[y] = (perYear[y] || 0) + 1; s.year = +y; s.n = perYear[y]; s.key = s.start; }
    return out;
  }
  // From the tying days and the picking days, each with how many fruit (t, h: {day: n}; functions/yield.js keeps them per garden).
  // A gap longer than gapDays starts a new season, except that a season that has only tying so far always goes on with the
  // picking that follows (Bryan 12-31: the wait for the fruit to ripen does not cut a season in two), if that picking
  // comes within waitDays of the last tying. Each season: start, end (last picking), tie1 (first tying), pick1 (first picking), tied, harvested.
  function seasonsFromKinds(t0, h0, gapDays = 60, waitDays = 180) {
    const tt = {}, hh = {};
    for (const [d, n] of Object.entries(t0 || {})) if (+n > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d)) tt[d] = +n;
    for (const [d, n] of Object.entries(h0 || {})) if (+n > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d)) hh[d] = +n;
    const ds = [...new Set([...Object.keys(tt), ...Object.keys(hh)])].sort(), out = [];
    for (const d of ds) {
      const last = out[out.length - 1], gap = last ? (Date.parse(d) - Date.parse(last.end)) / 864e5 : Infinity;
      if (last && (gap <= gapDays || (!last.pick1 && hh[d] && gap <= waitDays))) last.end = d;
      else out.push({start: d, end: d, tie1: null, pick1: null, tied: 0, harvested: 0});
      const s = out[out.length - 1];
      if (tt[d]) { s.tied += tt[d]; if (!s.tie1) s.tie1 = d; }
      if (hh[d]) { s.harvested += hh[d]; if (!s.pick1) s.pick1 = d; }
    }
    const perYear = {};
    for (const s of out) { const y = s.start.slice(0, 4); perYear[y] = (perYear[y] || 0) + 1; s.year = +y; s.n = perYear[y]; s.key = s.start; s.kinds = true; }
    return out;
  }
  const seasonLabel = s => s ? t('seasonLabel', {y: s.year, n: s.n}) : '';
  const seasonOf = (seasons, date) => seasons.find(s => date >= s.start && date <= s.end) || null;
  // manual past seasons use keys like "2019-1"; give them the same shape
  const manualSeason = key => { const [y, n] = String(key).split('-'); return {key, year: +y, n: +n || 1, start: `${y}-01-01`, end: `${y}-01-01`, manual: true}; };

  // ---------- tied vs harvested per tree, per season ----------
  // tasks: tie/harvest tasks (any status except cancelled). Returns {treeId: {seasonKey: {tied, harvested}}}
  function yieldByTree(tasks, seasonsBySite, manual = []) {
    const out = {};
    const add = (tree, key, f, n) => { const a = out[tree] || (out[tree] = {}); const b = a[key] || (a[key] = {tied: 0, harvested: 0}); b[f] += n; };
    for (const tk of tasks) {
      if (tk.status === 'cancelled' || !['tie', 'harvest'].includes(tk.type)) continue;
      const f = tk.type === 'tie' ? 'tied' : 'harvested';
      for (const e of Object.values(tk.entries || {})) {
        if (!e.tree || !(e.count > 0)) continue;
        const s = seasonOf(seasonsBySite[siteOfTree(e.tree)] || seasonsBySite[tk.site] || [], e.date || tk.date);
        add(e.tree, s ? s.key : (e.date || tk.date).slice(0, 4) + '-x', f, Number(e.count));
      }
    }
    for (const m of manual) { if (m.tied) add(m.tree, m.season, 'tied', +m.tied); if (m.harvested) add(m.tree, m.season, 'harvested', +m.harvested); }
    return out;
  }

  // ---------- why a tree shows red ----------
  function redReasons(tree, ctx = {}) {
    const r = [];
    if (ctx.problems && ctx.problems[tree.id]) r.push('reasonProblem');
    const y = ctx.season && ctx.season[tree.id];
    if (y && y.harvested > y.tied) r.push('reasonHarvest');
    if (tree.status === 'dead' || tree.status === 'replant') r.push('reasonDead');
    if (ctx.reviews && ctx.reviews[tree.id]) r.push('reasonReview');
    return r;
  }

  // ---------- geometry ----------
  const metres = (a, b) => {
    const R = 6371000, r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  function inPoly(p, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i], [yj, xj] = poly[j];
      if ((yi > p.lat) !== (yj > p.lat) && p.lng < (xj - xi) * (p.lat - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  // distance from a point to the edge of a polygon (rough, metres)
  function distToPoly(p, poly) {
    let best = Infinity;
    const k = Math.cos(p.lat * Math.PI / 180) * 111320, m = 110540;
    const P = [p.lng * k, p.lat * m];
    for (let i = 0; i < poly.length; i++) {
      const a = [poly[i][1] * k, poly[i][0] * m], b = [poly[(i + 1) % poly.length][1] * k, poly[(i + 1) % poly.length][0] * m];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
      const u = Math.max(0, Math.min(1, ((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / L));
      best = Math.min(best, Math.hypot(P[0] - a[0] - u * dx, P[1] - a[1] - u * dy));
    }
    return best;
  }
  // Which block a GPS point is in; outside every block → nearest block, with its distance.
  function blockAt(p, blocks) {
    if (!p || !blocks.length) return null;
    const withPoly = blocks.filter(b => b.poly && b.poly.length > 2);
    for (const b of withPoly) if (inPoly(p, b.poly)) return {block: b.id, inside: true, dist: 0};
    let best = null;
    for (const b of withPoly) { const d = distToPoly(p, b.poly); if (!best || d < best.dist) best = {block: b.id, inside: false, dist: Math.round(d)}; }
    return best;
  }
  const centroid = poly => { const n = poly.length; return {lat: poly.reduce((a, p) => a + p[0], 0) / n, lng: poly.reduce((a, p) => a + p[1], 0) / n}; };
  const polyArea = poly => { // square metres (shoelace on a local flat projection)
    if (!poly || poly.length < 3) return 0;
    const c = centroid(poly), k = Math.cos(c.lat * Math.PI / 180) * 111320, m = 110540;
    let a = 0; for (let i = 0; i < poly.length; i++) { const [y1, x1] = poly[i], [y2, x2] = poly[(i + 1) % poly.length]; a += x1 * k * y2 * m - x2 * k * y1 * m; }
    return Math.abs(a / 2);
  };

  // ---------- permissions (Super Admin can change who has what) ----------
  const PERMS = {
    people:   ['superadmin', 'management'],
    roles:    ['superadmin'],
    trees:    ['superadmin', 'management'],
    importTrees: ['superadmin', 'management'],
    assign:   ['superadmin', 'management', 'manager'],
    review:   ['superadmin', 'management', 'manager'],
    problems: ['superadmin', 'management', 'manager'],
    stock:    ['superadmin', 'management', 'manager'],
    reports:  ['superadmin', 'management', 'manager'],
    map:      ['superadmin', 'management'],   // 地图 (Bryan 01-01): managers and workers see no map until switched on one by one
    audit:    ['superadmin', 'management'],
    loginIssues: ['superadmin'],
    settings: ['superadmin', 'management'],
    contact:  ['superadmin', 'management', 'manager'],
  };
  function can(user, perm, settings) {
    if (!user) return false;
    if (user.role === 'superadmin') return true;
    // per-person setting (People > open a person > Permissions) beats the role
    if (user.permOver && perm !== 'roles' && typeof user.permOver[perm] === 'boolean') return user.permOver[perm];
    const custom = user.roleId && settings && (settings.roles || []).find(r => r.id === user.roleId);
    if (custom && custom.perms && perm in custom.perms) return !!custom.perms[perm];
    const p = (settings && settings.perms && settings.perms[perm]) || PERMS[perm] || [];
    return p.includes(user.role);
  }
  // you can only manage people below your own level
  // what the person would have from the role alone (shown as 'default' next to their own setting)
  const roleCan = (user, perm, settings) => can({...user, permOver: null}, perm, settings);
  const canManage = (me, other) => me && other && (me.role === 'superadmin' || DP.levelOf(me) < DP.levelOf(other));
  const roleLabel = (u, settings) => { const c = u && u.roleId && settings && (settings.roles || []).find(r => r.id === u.roleId); return c ? c.name : t('role_' + (u && u.role)); };

  // ---------- review checks on a per-tree row ----------
  // returns list of {kind, ...} that management should look at
  function entryChecks(e, tree, cfg = {}) {
    const out = [];
    if (!tree) return out;
    if (e.variety && tree.variety && e.variety.trim().toLowerCase() !== tree.variety.trim().toLowerCase())
      out.push({kind: 'variety', from: tree.variety, to: e.variety});
    if (e.gps && typeof tree.lat === 'number') {
      const d = metres(e.gps, tree);
      if (d > (cfg.farMetres || 30)) out.push({kind: 'location', dist: Math.round(d), to: {lat: e.gps.lat, lng: e.gps.lng, acc: e.gps.acc}});
    }
    return out;
  }

  // ---------- tasks ----------
  const STATUS = ['todo', 'doing', 'submitted', 'approved', 'returned', 'cancelled'];
  // on screen 待做 and 进行中 are one state, 进行中: given out and not finished (Bryan 12-20: two states were confusing).
  // The record keeps todo / doing, so who has started is still known.
  const stShow = s => s === 'todo' ? 'doing' : s;
  const statusPill = s => ({todo: '', doing: 'blue', submitted: 'amber', approved: 'green', returned: 'red', cancelled: ''}[s] || '');
  const entryList = tk => Object.entries(tk.entries || {}).map(([id, e]) => ({id, ...e})).sort((a, b) => (a.at || 0) - (b.at || 0));
  // a task read without its tree rows carries a summary of them (agg, see store.js): the counts below use it when it is there
  const hasAgg = tk => !!(tk && tk.agg && tk.agg.v === 1);
  const treeSet = tk => hasAgg(tk) && Array.isArray(tk.treeIds) ? new Set(tk.treeIds) : new Set(entryList(tk).map(e => e.tree));
  const treeCount = tk => treeSet(tk).size;
  // fruit counted per garden and day: [{site, d, n}] (tying and harvest totals by the day each row was recorded)
  const rowSums = (tk, site) => {
    const out = [];
    if (hasAgg(tk)) { for (const [s, by] of Object.entries(tk.agg.cnt || {})) if (!site || s === site) for (const [d, n] of Object.entries(by || {})) if (+n > 0) out.push({site: s, d, n: +n}); return out; }
    const many = taskSites(tk).length > 1;
    for (const e of Object.values(tk.entries || {})) {
      if (!e || e.moved || !(+e.count > 0)) continue;
      const s = (many && siteOfTree(e.tree)) || tk.site;
      if (!site || s === site) out.push({site: s, d: e.date || tk.date, n: +e.count});
    }
    return out;
  };
  // rows written per person and day: {uid: {day: n}}
  const rowsByDay = tk => {
    if (hasAgg(tk)) { const o = {}; for (const [u, by] of Object.entries(tk.agg.ud || {})) { const w = {}; for (const [d, n] of Object.entries(by || {})) if (+n > 0) w[d] = +n; if (Object.keys(w).length) o[u] = w; } return o; }
    const o = {}; for (const e of entryList(tk)) { if (!e.by || e.moved) continue; const d = e.date || tk.date, u = o[e.by] = o[e.by] || {}; u[d] = (u[d] || 0) + 1; } return o;
  };
  const sessionList = tk => Object.entries(tk.sessions || {}).map(([id, s]) => ({id, ...s})).sort((a, b) => (a.startAt || 0) - (b.startAt || 0));
  // a block task gets a red flag when a start or finish GPS is outside its block (reference only)
  // a task with no block is for the whole site: a GPS point counts as outside only when it is more than 50 m from every block outline
  const isOutside = (tk, w) => !!w && (tk.block ? w.block !== tk.block : !w.inside && w.dist > 50);
  // can the 区块外 check run at all? (needs the task's block, or for a whole-site task any block, to have an outline)
  const hasOutline = (tk, blocks) => (blocks || []).some(b => (!tk.block || b.id === tk.block) && b.poly && b.poly.length > 2);
  // (per-tree work: only a manager; other work: the workers send it themselves)
  const workerCanFinish = (tk, ty) => tk && tk.workerFinish != null ? !!tk.workerFinish : !(ty && ty.kind === 'tree');
  const sessionFlags = (tk, s) => {
    const f = [];
    if (isOutside(tk, s.startBlock)) f.push('startOutside');
    if (isOutside(tk, s.endBlock)) f.push('endOutside');
    if (tk.block && s.startBlock && !s.startBlock.inside && s.startBlock.block === tk.block && s.startBlock.dist > 50) f.push('startNear');
    return f;
  };
  // the planned trees of a per-tree task against what was written down: {n, done, missing: [tree ids]} or null
  const planGap = tk => { const plan = (tk && tk.planTrees) || []; if (!plan.length) return null;
    const got = treeSet(tk); const missing = plan.filter(id => !got.has(id)); return {n: plan.length, done: plan.length - missing.length, missing}; };
  const flagMemo = new WeakMap();   // a task object from a snapshot never changes, so its flags are worked out once
  const taskFlags = tk => {
    if (tk && typeof tk === 'object' && flagMemo.has(tk)) return flagMemo.get(tk).slice();
    const f = new Set();
    for (const s of sessionList(tk)) sessionFlags(tk, s).filter(x => x !== 'startNear').forEach(x => f.add('outside'));
    if (hasAgg(tk)) (tk.agg.chk || []).forEach(k => f.add(k));
    else for (const e of entryList(tk)) (e.checks || []).forEach(c => f.add(c.kind));
    const out = [...f]; if (tk && typeof tk === 'object') flagMemo.set(tk, out); return out.slice();
  };

  // ---------- ranking (approved work only) ----------
  // points per task type can be set in settings; KPI for pruning = trees per day
  function ranking(tasks, users, {points = {}} = {}) {
    const by = {};
    const row = uid => by[uid] || (by[uid] = {uid, done: 0, returned: 0, points: 0, trees: 0, pruneTrees: 0, pruneDays: new Set(), days: new Set(), late: 0});
    for (const tk of tasks) {
      if (tk.status === 'cancelled' || tk.imported) continue;   // imported past yield is not anyone's work
      const who = tk.doneBy && tk.doneBy.length ? tk.doneBy : tk.assignees || [];
      for (const uid of who) {
        const r = row(uid);
        if (tk.status === 'approved') { r.done++; r.points += Number(points[tk.type] ?? 1); r.days.add(tk.date); }
        if (tk.returnedCount) r.returned += tk.returnedCount;
      }
      for (const [uid, by] of Object.entries(rowsByDay(tk))) for (const [d, n] of Object.entries(by)) {
        const r = row(uid); r.trees += n;
        if (tk.type === 'prune') { r.pruneTrees += n; r.pruneDays.add(d); }
      }
    }
    return Object.values(by).map(r => ({...r, user: users.find(u => (u.uid || u.id) === r.uid), prunePerDay: r.pruneDays.size ? r.pruneTrees / r.pruneDays.size : 0, days: r.days.size}))
      .filter(r => r.user);
  }

  // ---------- stock ----------
  // the same from the balances the server keeps (stockBal: {item, total, sites: {site: n, _: n}}): one garden, the
  // gardens in `inSites` (and records with no garden), or everything
  function stockBalFrom(bals, items, site, inSites) {
    const bal = Object.fromEntries(items.map(i => [i.id, 0]));
    for (const b of bals || []) { const id = b.item || b.id, s = b.sites || {};
      bal[id] = site ? Number(s[site]) || 0 : inSites ? inSites.reduce((a, k) => a + (Number(s[k]) || 0), Number(s._) || 0) : Number(b.total) || 0; }
    return bal;
  }
  function stockBalance(moves, items, site) {
    const bal = Object.fromEntries(items.map(i => [i.id, 0]));
    for (const m of moves) if (!site || m.site === site) bal[m.item] = (bal[m.item] || 0) + (m.dir === 'in' ? 1 : -1) * Number(m.qty || 0);
    return bal;
  }

  // ---------- default settings ----------
  const DEFAULT_SETTINGS = {
    seasonGapDays: 60, farMetres: 30,
    rainDayMm: 1, rainDayEst: 1,   // how many mm make a rain day: by the rain gauge, and by Open-Meteo's estimate
    varieties: ['Musang King (D197)', 'Black Thorn (D200)', 'D24', 'XO', 'Red Prawn (D175)', 'D101', 'IOI', 'Tekka (D160)'],
    problemKinds: ['pest', 'disease', 'trunkCrack', 'waterlog', 'fruitDrop', 'other'],
    measureItems: [
      {id: 'ph', name: 'pH', unit: '', what: 'soil', min: 5.5, max: 6.5, onDash: true},
      {id: 'ec', name: 'EC', unit: 'mS/cm', what: 'soil', min: null, max: null, onDash: true},
    ],
    units: ['bag', 'kg', 'L', 'bottle', 'pack'],
    stockKinds: ['fertilizer', 'pesticide', 'other'],
    stockMode: 'usage',   // 'usage' = 用量记录 (what was used, where, how much); 'stock' = stock in + out with balances
    stockFields: {supplier: 'optional', note: 'optional', site: 'optional', block: 'off', person: 'off'},
    stockCustom: [],
    points: {}, managersCanAddWorkers: false, roles: [], perms: null,
  };

  window.DPLogic = {MAX_DAYS, stShow, treeList, workerCanFinish, siteOfTree, taskSites, onSite, onSites, dueOf, multiDay, timeState, inRange, treeKey, treeCode, ENTRY_FIELDS, TASK_FIELDS, fieldsOfKind, DEFAULT_TYPES, mergeTypes, typeName, mode, nameIn, varName, itemName, measName, customOf, cfKey, cfName, optName,
    seasonsFrom, seasonsFromKinds, seasonLabel, seasonOf, manualSeason, yieldByTree, redReasons, metres, inPoly, blockAt, isOutside, hasOutline, centroid, polyArea,
    PERMS, can, roleCan, canManage, roleLabel, entryChecks, STATUS, statusPill, planGap, entryList, treeCount, hasAgg, rowSums, rowsByDay, sessionList, sessionFlags, taskFlags,
    ranking, stockBalance, stockBalFrom, DEFAULT_SETTINGS};
})();
