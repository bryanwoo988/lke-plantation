// Demo data for trying the apps before Firebase is set up. Only runs in demo mode (no FIREBASE_CONFIG),
// only once, and only in this browser. Every name and position here is made up — no company data.
(function () {
  if (!DP.demo) return;
  const S = () => DPStore;
  const today = DP.today(), add = DP.addDays, Y = +today.slice(0, 4);
  // small random generator with a fixed start, so the demo looks the same every time
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = a => a[Math.floor(rnd() * a.length)];

  const SITES = [
    {id: 'DA', name: '示范园 A', lat: 3.8105, lng: 101.8512, cols: 12, rows: 10},
    {id: 'DB', name: '示范园 B', lat: 3.8188, lng: 101.8660, cols: 10, rows: 9},
    {id: 'DC', name: '示范园 C', lat: 3.8031, lng: 101.8725, cols: 9, rows: 8},
  ];
  const VAR = ['Musang King (D197)', 'Musang King (D197)', 'Musang King (D197)', 'Black Thorn (D200)', 'D24', 'XO', 'Red Prawn (D175)'];
  const USERS = [
    {id: 'u_demo_mg', name: 'Lim Mei Ling', phone: '+60120000001', role: 'management', lang: 'zh-Hans', sites: []},
    {id: 'u_demo_m1', name: 'Ali Hassan', phone: '+60120000002', role: 'manager', lang: 'ms', sites: ['DA', 'DB']},
    {id: 'u_demo_m2', name: 'Tan Wei Jie', phone: '+60120000003', role: 'manager', lang: 'zh-Hans', sites: ['DC']},
    {id: 'u_demo_w1', name: 'Aung Ko', phone: '+60120000011', role: 'worker', lang: 'my', sites: ['DA']},
    {id: 'u_demo_w2', name: 'Budi Santoso', phone: '+60120000012', role: 'worker', lang: 'id', sites: ['DA']},
    {id: 'u_demo_w3', name: 'Nguyen Van Minh', phone: '+60120000013', role: 'worker', lang: 'vi', sites: ['DB']},
    {id: 'u_demo_w4', name: 'Rahim Uddin', phone: '+60120000014', role: 'worker', lang: 'bn', sites: ['DB']},
    {id: 'u_demo_w5', name: 'Somchai Dee', phone: '+60120000015', role: 'worker', lang: 'th', sites: ['DC']},
    {id: 'u_demo_w6', name: 'Bishal Gurung', phone: '+60120000016', role: 'worker', lang: 'ne', sites: ['DC', 'DA']},
  ];
  const workersOf = s => USERS.filter(u => u.role === 'worker' && u.sites.includes(s)).map(u => u.id);
  const managerOf = s => (USERS.find(u => u.role === 'manager' && u.sites.includes(s)) || USERS[0]).id;
  let n = 0; const id = p => p + '_demo_' + (++n).toString(36);

  async function seedIfEmpty(me) {
    const sites = await S().list('sites');
    if (sites.length) return;
    const t0 = Date.now(), at = (d, h = 9) => new Date(d + 'T' + String(h).padStart(2, '0') + ':' + String(ri(0, 59)).padStart(2, '0') + ':00').getTime();
    await S().setMany('users', USERS.filter(u => u.phone !== me.phone).map(u => ({id: u.id, data: {...u, active: true, createdAt: t0}})));
    await S().set('settings', 'app', {seasonGapDays: 60});

    const trees = [], blocks = [];
    for (const s of SITES) {
      await S().set('sites', s.id, {name: s.name, order: SITES.indexOf(s)});
      const mLat = 1 / 111320, mLng = 1 / (111320 * Math.cos(s.lat * Math.PI / 180)), gap = 10;
      const nb = 3, per = Math.ceil(s.cols / nb);
      for (let b = 0; b < nb; b++) {
        const c0 = b * per, c1 = Math.min(s.cols, c0 + per) - 1;
        const x0 = (c0 - .5) * gap, x1 = (c1 + .5) * gap, y0 = -.5 * gap, y1 = (s.rows - .5) * gap;
        const P = (x, y) => [+(s.lat + y * mLat).toFixed(7), +(s.lng + x * mLng).toFixed(7)];
        blocks.push({id: `${s.id}_b${b + 1}`, data: {site: s.id, name: String.fromCharCode(65 + b) + ' 区', poly: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]}});
      }
      let num = 0;
      for (let c = 0; c < s.cols; c++) for (let r = 0; r < s.rows; r++) {
        num++;
        const missing = s.id === 'DB' && (num === 7 || num === 33);
        const dx = (rnd() - .5) * 2, dy = (rnd() - .5) * 2;
        trees.push({id: `${s.id}-${num}`, data: {site: s.id, n: num, block: `${s.id}_b${Math.floor(c / per) + 1}`,
          lat: missing ? null : +(s.lat + (r * gap + dy) * mLat).toFixed(7), lng: missing ? null : +(s.lng + (c * gap + dx) * mLng).toFixed(7),
          variety: rnd() < .9 ? pick(VAR) : '', planted: rnd() < .85 ? `${ri(2008, 2016)}-0${ri(1, 9)}-15` : '',
          girth: ri(70, 160), status: num === 15 && s.id === 'DA' ? 'dead' : 'normal', locBy: 'import'}});
      }
    }
    await S().setMany('blocks', blocks);
    for (let i = 0; i < trees.length; i += 400) await S().setMany('trees', trees.slice(i, i + 400));
    const treesOf = b => trees.filter(x => x.data.block === b && x.data.status !== 'dead').map(x => x.id);

    // ---- past seasons: tying then harvest about 2 months later, per block ----
    const tasks = [], days = {}, tied = {};
    const mark = (s, d) => { days[s] = days[s] || {}; days[s][d] = (days[s][d] || 0) + 1; };
    const kd = {}, markK = (s, f, d, n) => { const o = kd[s] = kd[s] || {site: s, t: {}, h: {}}; o[f][d] = (o[f][d] || 0) + n; };
    for (const yr of [Y - 2, Y - 1, Y]) for (const b of blocks) {
      const s = b.data.site, ws = workersOf(s), ids = treesOf(b.id);
      const tieDay = `${yr}-05-${String(ri(6, 20)).padStart(2, '0')}`, harvDay = add(tieDay, ri(68, 80));
      for (const [type, d] of [['tie', tieDay], ['harvest', harvDay]]) {
        const entries = {}, by = ws.length ? ws : [managerOf(s)];
        ids.forEach((tr, i) => {
          const who = by[i % by.length], k = tr + yr;
          let count;
          if (type === 'tie') count = tied[k] = ri(12, 48) + (yr - Y + 2) * 3;
          else count = rnd() < .03 ? tied[k] + ri(1, 4) : Math.max(0, tied[k] - ri(0, 6));
          entries[id('e')] = {tree: tr, by: who, at: at(d, 8 + i % 8), date: d, count};
        });
        const stat = d <= today ? 'approved' : 'todo';
        tasks.push({id: id('tk'), data: {type, kind: 'tree', site: s, block: b.id, date: d, assignees: by, doneBy: by, planTrees: [], note: '', plan: {}, values: {},
          by: managerOf(s), byName: '', status: stat, entries, sessions: {}, treeIds: ids, returnedCount: 0, createdAt: at(d, 7), submittedAt: at(d, 17),
          review: stat === 'approved' ? {by: managerOf(s), at: at(d, 18), result: 'approved'} : null}});
        mark(s, d); markK(s, type === 'tie' ? 't' : 'h', d, Object.values(entries).reduce((a, e) => a + (e.count || 0), 0));
      }
    }
    // ---- recent weeks: pruning, watering, weeding, fertilising, spraying ----
    for (let k = 40; k >= 1; k--) {
      const d = add(today, -k);
      if (new Date(d + 'T12:00').getDay() === 0) continue;
      for (const s of SITES) {
        const b = pick(blocks.filter(x => x.data.site === s.id)), ws = workersOf(s.id);
        if (!ws.length) continue;
        if (k % 3 === 0) {
          const ids = treesOf(b.id).slice(0, ri(18, 34)), entries = {};
          ids.forEach((tr, i) => { entries[id('e')] = {tree: tr, by: ws[i % ws.length], at: at(d, 8 + (i % 8)), date: d}; });
          tasks.push({id: id('tk'), data: {type: 'prune', kind: 'tree', site: s.id, block: b.id, date: d, assignees: ws, doneBy: ws, planTrees: [], note: '', plan: {}, values: {},
            by: managerOf(s.id), status: 'approved', entries, sessions: {}, treeIds: ids, returnedCount: 0, createdAt: at(d, 7), review: {by: managerOf(s.id), at: at(d, 18), result: 'approved'}}});
        } else {
          const type = pick(['water', 'water', 'weed', 'fertilize', 'spray']), w = pick(ws), c = b.data.poly;
          const g = h => ({lat: (c[0][0] + c[2][0]) / 2 + (rnd() - .5) * .0003, lng: (c[0][1] + c[2][1]) / 2 + (rnd() - .5) * .0003, acc: ri(4, 15), at: at(d, h)});
          const out = rnd() < .06;
          tasks.push({id: id('tk'), data: {type, kind: 'block', site: s.id, block: b.id, date: d, assignees: [w], doneBy: [w], planTrees: [], note: '', plan: {}, entries: {}, treeIds: [],
            values: type === 'fertilize' ? {product: 'NPK 15-15-15', amount: ri(4, 12)} : type === 'spray' ? {product: '杀菌剂', amount: ri(40, 120), weather: 'sunny'} : {percent: 100},
            by: managerOf(s.id), status: 'approved', returnedCount: 0, createdAt: at(d, 7), review: {by: managerOf(s.id), at: at(d, 18), result: 'approved'},
            sessions: {[id('s')]: {by: w, startAt: at(d, 8), endAt: at(d, 11), startGps: g(8), endGps: g(11), startBlock: {block: out ? null : b.id, inside: !out, dist: out ? 140 : 0}, endBlock: {block: b.id, inside: true, dist: 0}}}}});
        }
      }
    }
    // ---- today and tomorrow ----
    const tA = USERS[3].id, tB = USERS[4].id;
    const todayTask = (type, site, b, who, status, extra = {}) => tasks.push({id: id('tk'), data: {type, kind: ['tie', 'harvest', 'prune', 'measure'].includes(type) ? 'tree' : 'block', site, block: b, date: extra.date || today, assignees: who, doneBy: [], planTrees: [], note: extra.note || '', plan: extra.plan || {}, values: {}, by: managerOf(site), byName: '', status, entries: extra.entries || {}, sessions: extra.sessions || {}, treeIds: extra.treeIds || [], returnedCount: extra.returnedCount || 0, createdAt: Date.now() - 864e5, review: extra.review || null}});
    todayTask('prune', 'DA', 'DA_b1', [tA, tB], 'todo', {note: '先修下面的枝'});
    todayTask('water', 'DA', 'DA_b2', [tA], 'todo');
    todayTask('fertilize', 'DA', 'DA_b3', [tB], 'returned', {returnedCount: 1, review: {by: USERS[1].id, byName: USERS[1].name, at: Date.now() - 36e5, result: 'returned', reason: '请写用了几包'}});
    todayTask('spray', 'DB', 'DB_b1', workersOf('DB'), 'todo', {date: add(today, 1)});
    todayTask('weed', 'DA', 'DA_b1', [tA], 'todo', {date: add(today, 1)});
    { // one waiting for checking, with a harvest count above tying
      const ids = treesOf('DB_b2').slice(0, 12), entries = {};
      ids.forEach((tr, i) => { entries[id('e')] = {tree: tr, by: USERS[5].id, at: Date.now() - (12 - i) * 6e5, date: today, girth: ri(80, 160)}; });
      todayTask('measure', 'DB', 'DB_b2', [USERS[5].id], 'submitted', {entries, treeIds: ids});
    }
    { const w = USERS[7].id, b = blocks.find(x => x.id === 'DC_b2').data.poly;
      todayTask('water', 'DC', 'DC_b2', [w], 'doing', {sessions: {[id('s')]: {by: w, startAt: Date.now() - 52e5, startGps: {lat: b[0][0] + .0001, lng: b[0][1] + .0001, acc: 6, at: Date.now() - 52e5}, startBlock: {block: 'DC_b2', inside: true, dist: 0}}}}); }
    for (let i = 0; i < tasks.length; i += 400) await S().setMany('tasks', tasks.slice(i, i + 400));
    await S().setMany('siteDays', Object.entries(days).map(([s, d]) => ({id: s, data: {days: d}})));
    await S().setMany('seasonDays', Object.entries(kd).map(([s, d]) => ({id: s, data: d})));

    // ---- problems ----
    const probs = [['DA-23', 'pest', '树干有小洞，好像有虫', 'open', 1], ['DA-57', 'disease', '叶子黄，一边干', 'open', 3],
      ['DB-40', 'trunkCrack', '', 'seen', 6], ['DC-12', 'waterlog', '下雨后积水', 'resolved', 20], ['DB-61', 'fruitDrop', '', 'open', 0]];
    for (const [tr, kind, note, status, ago] of probs) {
      const x = trees.find(y => y.id === tr).data, w = workersOf(x.site)[0] || USERS[1].id;
      await S().add('problems', {site: x.site, tree: tr, block: x.block, kind, note, gps: x.lat ? {lat: x.lat, lng: x.lng, acc: 5} : null, by: w, byName: USERS.find(u => u.id === w).name,
        at: Date.now() - ago * 864e5 - 3e6, status, ...(status === 'resolved' ? {resolvedAt: Date.now() - (ago - 3) * 864e5, resolvedBy: managerOf(x.site), resolveNote: '已开沟排水'} : {})});
    }
    // a location to check (worker's GPS far from the map)
    { const x = trees.find(y => y.id === 'DA-88').data;
      await S().add('reviews', {kind: 'location', tree: 'DA-88', site: 'DA', from: {lat: x.lat, lng: x.lng}, to: {lat: x.lat + .0006, lng: x.lng + .0004, acc: 7}, dist: 78, by: tA, byName: USERS[3].name, at: Date.now() - 2e7, status: 'open'}); }
    { await S().add('reviews', {kind: 'variety', tree: 'DB-15', site: 'DB', from: trees.find(y => y.id === 'DB-15').data.variety || '', to: 'D24', by: USERS[5].id, byName: USERS[5].name, at: Date.now() - 5e7, status: 'open'}); }

    // ---- store ----
    const items = [['NPK 15-15-15', 'fertilizer', 'bag', 10, '每区 2 包'], ['鸡粪', 'fertilizer', 'bag', 20, ''], ['杀菌剂', 'pesticide', 'bottle', 6, '1 瓶兑 200 L 水'], ['杀虫剂', 'pesticide', 'bottle', 4, '']];
    const itemIds = [];
    for (const [name, kind, unit, low, recipe] of items) itemIds.push(await S().add('stockItems', {name, kind, unit, low, recipe}));
    for (const s of SITES) for (let k = 0; k < itemIds.length; k++) {
      await S().add('stockMoves', {item: itemIds[k], dir: 'in', qty: [40, 60, 12, 8][k], site: s.id, date: add(today, -35), note: '', by: me.uid, at: Date.now() - 35 * 864e5});
      await S().add('stockMoves', {item: itemIds[k], dir: 'out', qty: [33, 18, 7, 5][k] + (s.id === 'DC' && k === 2 ? 2 : 0), site: s.id, date: add(today, -ri(2, 20)), note: '', by: managerOf(s.id), at: Date.now() - ri(2, 20) * 864e5});
    }
    // ---- measurements: soil pH and EC each month ----
    const ms = [];
    for (const b of blocks) for (let k = 8; k >= 0; k--) {
      const d = add(today, -k * 30 - ri(0, 4)), out = b.id === 'DB_b3' && k === 0;
      ms.push({id: id('ms'), data: {site: b.data.site, block: b.id, date: d, values: {ph: out ? 4.9 : +(5.6 + rnd() * .8).toFixed(1), ec: +(.4 + rnd() * .5).toFixed(2)}, note: '', by: managerOf(b.data.site), at: at(d, 10)}});
    }
    await S().setMany('measurements', ms);
    // ---- weather (made up, like everything here): 11 years as the server keeps them, 7 days ahead, and a rain gauge read since October ----
    { const D = (y, m, d) => new Date(Date.UTC(y, m, d)), iso = x => x.toISOString().slice(0, 10), wetM = [.42, .33, .48, .6, .52, .4, .37, .42, .52, .66, .74, .66], yest = add(today, -1), era = add(today, -6);
      const kept = {}; for (let y = Y - 10; y <= Y; y++) { const r = [], hi = [], lo = [], k = []; for (let i = 0; iso(D(y, 0, 1 + i)).startsWith(String(y)); i++) { const d = iso(D(y, 0, 1 + i)), w = rnd() < wetM[+d.slice(5, 7) - 1], v = w ? Math.round((rnd() ** 2 * 38 + 1) * 10) / 10 : Math.round(rnd() * 8) / 10; if (d > yest) { r.push(''); hi.push(''); lo.push(''); k.push('-'); continue; } r.push(v); hi.push(+(32.8 - Math.min(3.4, v * .12) + rnd() - .5).toFixed(1)); lo.push(+(23.6 - Math.min(.8, v * .03) + (rnd() - .5) * .8).toFixed(1)); k.push(d > era ? 'b' : 'e'); kept[d] = v; }
        for (const s of SITES) await S().set('weatherYears', s.id + '_' + y, {site: s.id, y, r: r.join(','), hi: hi.join(','), lo: lo.join(','), k: k.join('')}); }
      const c = [95, 80, 2, 1, 61, 95, 63], pr = [80, 65, 30, 15, 55, 75, 60], m = [14, 8, 1.5, 0, 6, 19, 9.5];
      for (const s of SITES) await S().set('weather', s.id, {site: s.id, lat: s.lat, lng: s.lng, err: '', eraTo: era, fc: {at: Date.now() - 36e5, h0: today, hp: Array.from({length: 48}, (_, h) => h % 24 >= 15 && h % 24 < 18 ? 80 : h % 24 > 11 && h % 24 < 21 ? 55 : 12).join(','), days: c.map((x, i) => ({d: add(today, i), c: x, p: pr[i], mm: m[i], hi: [31, 31, 32, 33, 32, 31, 31][i], lo: [24, 24, 24, 23, 24, 24, 24][i]}))}});
      const gs = [], who = {DA: USERS[3], DB: USERS[1], DC: USERS[7]}; for (const s of SITES) for (let d = add(today, -88); d <= (s.id === 'DB' ? yest : today); d = add(d, 1)) { const v = kept[add(d, -1)] || 0; if (d !== today && rnd() < (v < 1 ? .55 : .04)) continue; const q = Math.max(0, Math.round((v < 1 ? 0 : v * (.6 + rnd() * .9)) * 2) / 2); gs.push({id: id('rn'), data: {site: s.id, d, sd: s.id + '_' + d, at: Math.min(at(d, 8), Date.now() - 6e5), mm: q, how: rnd() < .8 ? 'gps' : 'pick', gps: null, emptied: true, by: who[s.id].id, byName: who[s.id].name}}); }
      await S().setMany('rains', gs); }
    // ---- announcements ----
    await S().add('announcements', {title: '', preset: 'safetyGear', text: '', sites: [], pin: true, by: me.uid, byName: me.name, at: Date.now() - 3 * 864e5});
    await S().add('announcements', {title: '星期五开会', preset: '', text: '早上 8 点在示范园 A 办公室。', sites: ['DA', 'DB'], pin: false, by: USERS[1].id, byName: USERS[1].name, at: Date.now() - 864e5});
    // ---- login records ----
    for (const u of USERS) for (let k = 0; k < 4; k++) {
      const s = SITES.find(x => u.sites.includes(x.id)) || SITES[0];
      await S().add('logins', {uid: u.id, name: u.name, role: u.role, app: DP.isMgmt(u) ? 'management' : 'workers', at: Date.now() - ri(1, 30) * 864e5 - ri(0, 8e7), lat: s.lat + (rnd() - .5) * .002, lng: s.lng + (rnd() - .5) * .002, acc: ri(5, 30), ua: 'demo'});
    }
  }
  window.DPDemo = {seedIfEmpty, USERS};
})();
