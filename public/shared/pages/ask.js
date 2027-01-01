// 「问我」 (Bryan 12-31): the durian in the top bar. A question in one's own words; the answer is one sentence, what was looked at,
// a chart or list drawn here from the system's own figures, and the Excel for people who may take data out.
// functions/ask.js checks who may ask and today's limit and speaks with Google's AI; pages/askdata.js reads the figures.
// On a computer it opens at the right side and stays open while the pages change; on a phone it is a sheet.
// The talk is kept 30 days on this device only (Bryan 01-01), each person's apart: the words and the small cards, never the rows of an Excel
// (the download reads the figures again, with today's permissions). Photos that were sent are kept with it, smaller, and go with it.
// 「清空」 asks first. The server keeps no question and no answer.
(function () {
  const {$, $$, esc, t} = DP, {icon, fmt, toast} = DPUI, L = DPLogic;
  const PIC = DP.BASE + 'ask/', bot = (m = 'small') => `<img class="bot" src="${PIC}${m}.svg" alt="" draggable="false">`;
  const call = d => (window.DPAskCall || (x => DP.callFn('ask', x)))(d);
  const may = () => App.user && App.feat('askMe') && (!DP.demo || window.DPAskCall), mayFile = () => may() && App.feat('askData');
  // the workers app fetches the lookups when 「问我」 is first used (they are in the offline store too): most phones never need them
  let got = null; const ready = () => window.DPAsk && window.DPWeather && window.DPAskHow && window.DPAskPhoto ? Promise.resolve() : got || (got = ['rainmath.js', 'pages/weather.js', 'pages/askdata.js', 'pages/askhow.js', 'pages/askphoto.js'].reduce((p, f) => p.then(() => DP.loadScript(DP.BASE + f)), Promise.resolve()).then(() => { if (!window.DPAsk || !window.DPWeather || !window.DPAskHow || !window.DPAskPhoto) { got = null; throw Object.assign(new Error('lookups not loaded'), {code: 'net'}); } }));
  const alone = () => !App.can('assign');
  let TALK = [], box = null, busy = false, mine = '', PH = [], loaded = Promise.resolve();   // PH: photos chosen and not sent yet {full, pic} or {wait}
  const wide = () => innerWidth >= 700;

  // ---------- the talk of the last 30 days, on this device ----------
  const DAYS = 30, PAGE = 30, since = () => Date.now() - DAYS * 864e5; let shown = PAGE, dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('dp-ask', 1); r.onupgradeneeded = () => r.result.createObjectStore('talk', {keyPath: 'id'}); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }).catch(e => { dbp = null; throw e; }));
  const store = (mode, f) => db().then(d => new Promise((res, rej) => { const x = d.transaction('talk', mode), q = f(x.objectStore('talk')); x.oncomplete = () => res(q && q.result); x.onerror = x.onabort = () => rej(x.error); })).catch(e => { console.warn('ask talk', e); return null; });
  // older than 30 days goes, whoever asked it; so does everything of one person when they press 清空
  const drop = f => store('readwrite', s => { s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { if (f(c.value)) c.delete(); c.continue(); } }; });
  const save = async (m, uid) => { const r = await put(m, uid, m.pics); if (r == null && m.pics) await put(m, uid, null); };   // no room for the photos: the words are kept
  const put = (m, uid, pics) => store('readwrite', s => s.put({pics: pics || undefined, orders: m.orders, asked: m.asked, other: m.other, id: uid + '|' + m.at, uid, app: App.cfg.name, at: m.at, q: m.q, text: m.text, calls: m.calls, did: m.did, cannot: m.cannot, hello: m.hello, instead: m.instead, no: m.no, also: m.also, how: m.how, res: JSON.parse(JSON.stringify(m.res.map(r => ({card: r.card, look: r.look, page: r.page, call: r.call, xl: r.excel ? {name: r.excel.name, sub: r.excel.sub} : null}))))}));
  async function load(uid) {
    await drop(x => !(x.at > since())); const l = await store('readonly', s => s.getAll()); if (!l || mine !== uid) return;
    const old = l.filter(x => x.uid === uid && x.app === App.cfg.name && !TALK.some(m => m.at === x.at)).sort((a, b) => a.at - b.at).map(x => ({...x, st: 'done', res: x.res.map(r => ({...r, excel: r.xl && {...r.xl, again: true}}))}));
    if (old.some(x => x.res.length || x.how || x.orders)) await ready().catch(() => 0);   // the small weather pictures of older cards
    if (old.length && mine === uid) { TALK = old.concat(TALK); if (box) draw(TALK.length > old.length); }
  }

  // ---------- the button in the top bar ----------
  function pill() {
    const at = $('.top [data-langmenu]'), old = $('.top .qa-pill'); if (!at) return;
    if (!may()) { if (old) old.remove(); if (box) shut(); return; }
    if (mine !== App.user.uid) { mine = App.user.uid; TALK = []; PH = []; shown = PAGE; loaded = load(mine); }
    if (!old) { const b = document.createElement('button'); b.type = 'button'; b.className = 'qa-pill'; b.dataset.askme = ''; b.innerHTML = bot() + `<span class="lg">${esc(t('ask_name'))}</span><span class="sm">${esc(t('ask_short'))}</span>`; b.setAttribute('aria-label', t('ask_name')); b.onclick = () => box ? shut() : open(); at.before(b); }
    $('.top .qa-pill').classList.toggle('on', !!box);
  }
  ['dp-shell', 'dp-access'].forEach(e => addEventListener(e, () => { if (e === 'dp-shell' && box) { const was = box; shut(); if (was.side) setTimeout(() => may() && open(), 0); } pill(); }));
  addEventListener('online', () => foot()); addEventListener('offline', () => foot());

  // ---------- pieces of a card ----------
  const kind = (k, s) => `<span class="w-k ${k} sm">${icon({real: 'raingauge', est: 'calc', fc: 'cal'}[k])}${esc(s || t({real: 'w_real', est: 'w_est', fc: 'w_fc'}[k]))}</span>`;
  const more = n => n > 0 ? `<div class="qa-more">${esc(t('ask_moreN', {n: fmt.n(n)}))}</div>` : '';
  const wk = d => DP.intl('DateTimeFormat', {weekday: 'short'}).format(new Date(d + 'T12:00:00')).replace(/^周|^週/, ''), md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  const lab = (h, r = '') => h || r ? `<div class="qa-lab"><span>${esc(h || '')}</span>${r}</div>` : '';
  const sky = c => window.DPWeather ? DPWeather._.sky(c) : '';
  const B = {
    now: x => `<div class="qa-in qa-now">${sky(x.code)}<strong class="num">${esc(x.big)}</strong><span class="x">${kind(x.kind)}<br>${esc(x.sub)}</span></div>`,
    days: x => { const m = Math.max(...x.days.map(d => d.p || 0)); return `<div class="qa-in">${lab(t('ask_7d', {n: x.days.length}), kind('fc'))}<div class="qa-7" style="grid-template-columns:repeat(${x.days.length},1fr)">${x.days.map((d, i) => `<div class="${d.p >= 60 ? 'hot' : ''}">${esc(i === 0 && d.d === DP.today() ? t('today') : wk(d.d))}${sky(d.c)}<b class="num">${d.p == null ? '' : d.p + '%'}</b>${x.more ? `<small class="num">${d.mm == null ? '' : fmt.n(d.mm, 1)}</small><small class="num">${d.hi == null ? '' : Math.round(d.hi) + '°'}</small>` : ''}</div>`).join('')}</div>${x.more ? `<div class="qa-key">${esc(t('ask_7key'))}</div>` : ''}</div>`; },
    hours: x => { const l = x.list, W0 = 330, H = 84, w = W0 / l.length, y = v => H - v / 100 * (H - 14); let s = ''; l.forEach((h, i) => { s += `<rect x="${i * w + .8}" y="${y(h.p)}" width="${Math.max(1.5, w - 1.6)}" height="${Math.max(1.5, H - y(h.p))}" rx="2" class="${h.p >= 60 ? 'hi' : ''}"><title>${h.h}:00 ${h.p}%</title></rect>`; if (h.h % 6 === 0 && i > 0 && i < l.length - 1) s += `<text x="${i * w + w / 2}" y="${H + 14}" text-anchor="middle">${h.h}</text>`; if (h.h === 0 && i) s += `<line x1="${i * w}" x2="${i * w}" y1="0" y2="${H}" class="nd"/><text x="${i * w + 5}" y="10">${esc(t('ask_tmr'))}</text>`; });
      return `<div class="qa-in">${lab(t('ask_hours'), kind('fc'))}<svg class="qa-hc" viewBox="0 0 ${W0} ${H + 20}" role="img"><line x1="0" x2="${W0}" y1="${y(50)}" y2="${y(50)}" class="gl"/><text x="${W0}" y="${y(50) - 3}" text-anchor="end">50%</text>${s}<line x1="0" x2="${W0}" y1="${H}" y2="${H}" class="ax"/></svg></div>`; },
    k3: x => `<div class="qa-in"><div class="qa-k3" style="grid-template-columns:repeat(${x.items.length},1fr)">${x.items.map(([n, l]) => `<div><b class="num">${esc(n)}</b><small>${esc(l)}</small></div>`).join('')}</div></div>`,
    rain: x => {
      const P = x.parts, S = x.sums, day = x.by === 'day', W0 = 330, H = 96, w = W0 / P.length, v = p => p.mm, mx = Math.max(1, ...P.map(v)), st = Math.max(1, Math.ceil(P.length / (day ? 5 : 6))), rx = Math.min(2.2, w / 4), gp = w > 5 ? 1.4 : .3;
      const bar = (p, i) => { const real = p.filled + p.blank >= p.estDays && p.filled + p.blank > 0 && !(p.wetE + p.dryE > p.filled + p.blank); if (day && p.blank) return `<circle cx="${i * w + w / 2}" cy="${H - 4}" r="${Math.min(2.6, w / 3)}" class="bl"/>`; if (p.none && !p.mm) return ''; const h = Math.max(1.5, v(p) / mx * (H - 16)); return `<rect x="${i * w + gp}" y="${H - h}" width="${Math.max(1, w - gp * 2)}" height="${h}" rx="${rx}" class="${real ? 'r' : 'e'}"><title>${esc(day ? fmt.day(p.key) : p.key)} ${esc(fmt.n(v(p), 1))} ${esc(t('rn_mm'))}</title></rect>`; };
      const lb = P.map((p, i) => i % st ? '' : `<text x="${Math.max(0, i * w + (i ? w / 2 : 0))}" y="${H + 14}" text-anchor="${i ? i * w + w > W0 - 14 ? 'end' : 'middle' : 'start'}">${esc(day ? md(p.key) : x.by === 'month' ? (P.length > 12 && p.key.slice(5) !== '01' && i ? +p.key.slice(5) : p.key.slice(2).replace('-', '/')) : p.key)}</text>`).join('');
      const est = S.wetE + S.dryE;
      return `<div class="qa-in"><svg class="qa-rc" viewBox="0 0 ${W0} ${H + 20}" role="img">${[.5, 1].map(f => `<line x1="0" x2="${W0}" y1="${H - f * (H - 16)}" y2="${H - f * (H - 16)}" class="gl"/>`).join('')}<text x="0" y="11">${esc(fmt.n(mx, 1))} ${esc(t('rn_mm'))}</text>${P.map(bar).join('')}<line x1="0" x2="${W0}" y1="${H}" y2="${H}" class="ax"/>${lb}</svg><div class="qa-rl">${S.filled ? `<span><i></i>${esc(t('w_real') + ' ' + t('w_nDays', {n: fmt.n(S.filled)}))}</span>` : ''}${est ? `<span><i class="e"></i>${esc(t('w_est') + ' ' + t('w_nDays', {n: fmt.n(est)}))}</span>` : ''}${S.blank ? `<span><i class="b"></i>${esc(t('w_blankN', {n: fmt.n(S.blank)}))}</span>` : ''}</div></div>`; },
    bars: x => { const mx = Math.max(1, ...x.rows.map(r => r.n)); return `<div class="qa-in">${lab(x.head, x.unit ? `<small>${esc(x.unit)}</small>` : '')}<div class="qa-v">${x.rows.map(r => `<span>${esc(r.l)}${r.x ? `<small>${esc(r.x)}</small>` : ''}</span><i${r.mut ? ' class="o"' : ''}><b style="width:${Math.max(r.n > 0 ? 2 : 0, r.n / mx * 100)}%"></b></i><span class="n num">${esc(fmt.n(r.n, x.d || 0))}</span>`).join('')}</div>${more(x.more)}</div>`; },
    two: x => { const mx = Math.max(1, ...x.rows.map(r => r[1])); return `<div class="qa-in"><div class="qa-y">${x.rows.map(([l, n], i) => `<span class="${i && !x.same ? 'mut' : ''}">${esc(l)}</span><i class="${i && !x.same ? 'o' : ''}"><b style="width:${Math.max(n > 0 ? 2 : 0, n / mx * 100)}%"></b></i><span class="n num ${i && !x.same ? 'mut' : ''}">${esc(fmt.n(n, x.d || 0))}</span>`).join('')}</div></div>`; },
    table: x => `<div class="qa-in qa-tw"><table class="qa-g num"><tr>${x.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${x.rows.map(r => `<tr>${r.map(c => c && typeof c === 'object' ? 'pc' in c ? `<td class="${c.pc == null ? '' : c.pc >= 0 ? 'up' : 'dn'}">${c.pc == null ? '' : (c.pc >= 0 ? '+' : '−') + Math.abs(c.pc) + '%'}</td>` : `<td class="${c.bad ? 'dn' : ''}">${esc(c.v)}</td>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>${more(x.more)}</div>`,
    list: x => `${x.head ? `<div class="qa-in qa-lh">${lab(x.head)}</div>` : ''}<div class="qa-l"><div class="list">${x.rows.map(r => `<${r.go ? 'button type="button"' : 'div'} class="li${r.go ? ' tap' : ''}" ${r.go ? `data-go="${esc(r.go[0])}" data-p="${esc(JSON.stringify(r.go[1] || {}))}"` : ''}><span class="l-ic ${r.tone || 'brand'}">${icon(r.ic || r.icon || 'tasks')}</span><span class="l-main"><b>${esc(r.title)}</b><small>${esc(r.sub || '')}</small></span>${r.pill ? `<span class="pill ${esc(r.pill[1] || '')}">${esc(r.pill[0])}</span>` : ''}</${r.go ? 'button' : 'div'}>`).join('')}</div></div>${more(x.more)}`,
    kv: x => `<div class="qa-in"><dl class="qa-kv">${x.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`,
    chips: x => `<div class="qa-in qa-tc">${x.rows.map(r => `<button type="button" data-go="${esc(r.go[0])}" data-p="${esc(JSON.stringify(r.go[1]))}">${esc(r.l)}</button>`).join('')}${more(x.more)}</div>`,
    note: x => `<div class="qa-s">${esc(x.text)}</div>`,
    empty: x => `<div class="qa-in qa-no">${icon('info')}<span>${esc(x.text)}</span></div>`,
  };
  const PG = {mine: 'history', weather: 'rain', yield: 'fruit', tasks: 'tasks', trees: 'tree', tree: 'tree', locations: 'pin', problems: 'bug', stock: 'box', measure: 'soil', map: 'map', people: 'users', news: 'megaphone', rank: 'trophy', tievs: 'chart'};
  function card(r, i, j) {
    const body = r.card.map(b => (B[b.k] || (() => ''))(b)).join(''), pg = r.page && App.pages[r.page[0]] && (!App.pages[r.page[0]].perm || App.can(App.pages[r.page[0]].perm)) && (!App.pages[r.page[0]].show || App.pages[r.page[0]].show(App.user)) ? r.page : null, x = mayFile() && r.excel;
    const goB = pg ? `<button type="button" class="qa-go" data-go="${esc(pg[0])}" data-p="${esc(JSON.stringify(pg[1] || {}))}">${icon(PG[pg[0]] || 'open')}<span>${esc(t('ask_open', {p: t(pg[2])}))}</span>${icon('chevR')}</button>` : '';
    const file = x ? `<div class="qa-file"><span class="x">Excel</span><div><b>${esc(x.name)}</b><small>${esc(x.sub)}</small>${x.again ? `<small>${esc(t('ask_xNow'))}</small>` : ''}</div></div><button type="button" class="qa-dl" data-xl="${i}.${j}">${icon('download')}${esc(t('ask_dl'))}</button>` : '';
    return `${r.look && r.look.length ? `<div class="qa-w">${icon('search')}<span>${esc(t('ask_looked', {s: r.look.filter(Boolean).join(' · ')}))}</span></div>` : ''}<div class="qa-c">${body}${goB}${file}</div>`;
  }
  const bold = s => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '');
  const says = (html, cardH = '', m) => `<div class="qa-r">${bot(m)}<div>${html ? `<p class="qa-t">${html}</p>` : ''}${cardH}</div></div>`, dots = `<span class="qa-dots" role="status" aria-label="${esc(t('ask_wait'))}"><i></i><i></i><i></i></span>`;
  function answer(m, i) {
    if (m.st === 'wait') return says(dots);
    if (m.st === 'err') return says(esc(m.text), m.again ? `<div class="qa-alt"><button type="button" data-again="${i}">${esc(t('ask_again'))}</button></div>` : '', 'sad');
    if (m.how) return how(m, i);
    if (m.orders) return window.DPAskPhoto ? says(bold(m.text), m.orders.length ? DPAskPhoto.card(m.orders, i, m.asked) : m.other ? `<div class="qa-c"><div class="qa-in qa-otx">${esc(m.other)}</div></div>` : '', m.orders.length || m.other ? 'small' : 'sad') : says(esc(m.text));
    if (m.no) return says(esc(t('ask_noPerm')), `<div class="qa-note lock">${icon('lock')}<span>${esc(t(m.no === 'excel' ? 'ask_noFile' : m.no === 'treeFile' ? 'ask_noTreeFile' : 'ask_permNote'))}</span></div>`, 'sad');
    if (m.cannot) return says(esc(m.text), m.instead ? `<div class="qa-alt"><button type="button" data-q="${esc(m.instead)}">${esc(m.instead)}</button></div>` : '', m.hello ? 'small' : 'sad');
    const last = i === TALK.length - 1 && !busy, F = last ? follow(m) : [];
    return says(m.text == null ? dots : bold(m.text), m.res.map((r, j) => card(r, i, j)).join('') + (m.also ? `<div class="qa-note lock">${icon('lock')}<span>${esc(t(m.also === 'excel' ? 'ask_noFile' : m.also === 'treeFile' ? 'ask_noTreeFile' : 'ask_partPerm'))}</span></div>` : '')) + (F.length ? `<div class="qa-ch">${F.map(k => `<button type="button" data-q="${esc(t(k))}">${esc(t(k))}</button>`).join('')}</div>` : '');
  }
  // how to use the app (pages/askhow.js): what to do, where it is, and a button that goes there
  function how(m, i) {
    const r = window.DPAskHow && DPAskHow.make(m.how); if (!r) return says(esc(m.text || t('ask_cUnclear')), '', 'sad');
    const say = bold(DPAskHow.text(r)); if (r.no) return says(say, r.note ? `<div class="qa-note lock">${icon('lock')}<span>${esc(r.note)}</span></div>` : '', 'sad');
    const btn = (x, k) => `<button type="button" class="qa-goto" data-how="${i}.${k}">${icon(x.go.icon || 'open')}<span>${esc(x.go.full ? x.go.label : t('ask_open', {p: x.go.label}))}</span>${icon('chevR')}</button>`;
    return says(say, r.many ? r.many.map(btn).join('') : r.go ? `<div class="qa-w">${icon('pin')}<span>${esc(r.path.join(' › '))}</span></div>${btn(r, 0)}` : '');
  }
  async function goHow(m, k, side) {
    const r = DPAskHow.make(m.how), x = r && (r.many ? r.many[k] : r); if (!x || !x.go) return draw(true); if (!side) shut();
    const e = await DPAskHow.go(x.go); if (!e || !box || e.closest('dialog')) return;
    const a = e.getBoundingClientRect(), b = box.el.getBoundingClientRect(); if (a.right > b.left - 8 && a.bottom > b.top && a.top < b.bottom) shut();   // the panel would lie over the place to press
  }
  const FOL = {weather: ['ask_q_rainMonth', 'ask_q_hour'], rain: ['ask_q_dry', 'ask_q_days'], yield: ['ask_q_block', 'ask_q_tied'], tasks: ['ask_q_late', 'ask_q_prob'], problems: ['ask_q_pest'], trees: ['ask_q_variety', 'ask_q_noloc'], usage: ['ask_q_useMonth'], last_work: ['ask_q_spray']};
  const asked = k => TALK.some(m => m.q === t(k));
  const NEED = {ask_q_yield: 'reports', ask_q_block: 'reports', ask_q_tied: 'reports', ask_q_today: 'assign', ask_q_late: 'assign', ask_q_fert: 'assign', ask_q_spray: 'assign', ask_q_prob: 'problems', ask_q_pest: 'problems', ask_q_variety: 'trees', ask_q_noloc: 'trees', ask_q_useMonth: 'stock', ask_q_howAcc: 'people'};
  const FOL1 = {weather: ['ask_q_rainMonth', 'ask_q_mine'], rain: ['ask_q_dry', 'ask_q_days'], tasks: ['ask_q_mineMonth', 'ask_q_mineLate'], news: ['ask_q_mine'], tree: ['ask_q_mine'], trees: ['ask_q_variety']};   // for workers: their own work
  const follow = m => ((alone() ? FOL1 : FOL)[m.calls && m.calls[0]] || []).filter(k => !asked(k) && (!NEED[k] || App.can(NEED[k]) || (NEED[k] === 'trees' && k === 'ask_q_variety')));
  const START = [['rain', 'blue', 'ask_q_days'], ['sun', 'gold', 'ask_q_now'], ['fruit', 'brand', 'ask_q_yield'], ['tasks', 'brand', 'ask_q_today'], ['leaf', 'brand', 'ask_q_fert'], ['users', 'gold', 'ask_q_howAcc']];
  const START1 = [['tasks', 'brand', 'ask_q_mine'], ['rain', 'blue', 'ask_q_days'], ['sun', 'gold', 'ask_q_now'], ['check', 'brand', 'ask_q_mineMonth'], ['megaphone', 'gold', 'ask_q_news'], ['bell', 'brand', 'ask_q_howNotif']];
  const empty = () => `<div class="qa-e">${bot('head')}<h3>${esc(t('ask_what'))}</h3><p>${esc(t('ask_how'))}</p></div><div class="qa-q">${(alone() ? START1 : START).filter(x => !NEED[x[2]] || App.can(NEED[x[2]])).map(([i, c, k]) => k === 'ask_q_howNotif' && !(window.DPPush && DPPush.supported() && DPPush.state() === 'default') ? '' : `<button type="button" data-q="${esc(t(k))}"><span class="l-ic ${c}">${icon(i)}</span><span>${esc(t(k))}</span>${icon('chevR')}</button>`).join('')}</div>`;

  // ---------- the panel ----------
  const dayOf = m => DP.ymd(new Date(m.at || Date.now()));
  function draw(stay) {
    if (!box) return; const b = $('.qa-b', box.el), y = b.scrollTop;
    const at0 = Math.max(0, TALK.length - shown);
    b.innerHTML = TALK.length ? (at0 ? `<div class="qa-ch qa-old"><button type="button" data-old>${icon('clock')}${esc(t('ask_earlier'))}</button></div>` : '') + TALK.map((m, i) => i < at0 ? '' : (i > at0 && dayOf(TALK[i - 1]) === dayOf(m) ? '' : `<div class="qa-day"><span>${esc(dayOf(m) === DP.today() ? t('today') : DP.intl('DateTimeFormat', {month: 'long', day: 'numeric', weekday: 'long'}).format(new Date(m.at)))}</span></div>`) + (m.pics ? `<div class="qa-up" ${m.q ? '' : `data-u="${i}"`}>${m.pics.map((s, k) => `<button type="button" data-big="${i}.${k}" aria-label="${esc(t('photos') + ' ' + (k + 1))}"><img src="${esc(s)}" alt=""></button>`).join('')}</div>` : '') + (m.q ? `<div class="qa-u" data-u="${i}">${esc(m.q)}</div>` : '') + answer(m, i)).join('') : empty();
    $('.qa-h .clr', box.el).hidden = !TALK.length;
    if (stay) b.scrollTop = y; else { let u = $$('[data-u]', b).pop(); if (u && u.previousElementSibling && u.previousElementSibling.matches('.qa-up')) u = u.previousElementSibling; b.scrollTop = u ? u.offsetTop - b.offsetTop - 12 : 0; }
    foot();
  }
  // the box is one line high and grows with the question, to about five lines; then it scrolls inside. What stood just above it stays in sight.
  function grow() {
    if (!box) return; const i = $('.qa-box textarea', box.el), b = $('.qa-b', box.el), end = b.scrollHeight - b.scrollTop - b.clientHeight < 40, y = b.scrollTop;
    i.style.height = ''; i.classList.remove('full'); if (i.value) { const h = Math.max(i.scrollHeight, i.clientHeight); i.classList.toggle('full', h > 130); i.style.height = Math.min(h, 130) + 'px'; }
    b.scrollTop = end ? b.scrollHeight : y;   // Safari moves the talk while the box is measured
  }
  // a computer: Enter sends, Shift + Enter makes a new line. On a phone or tablet the return key makes a new line and the arrow sends (Bryan 01-01).
  const desk = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
  const oneLine = s => String(s || '').replace(/\s*\n\s*/g, ' ');   // the AI gets the question as one line, as before
  function foot() {
    if (!box) return; const off = navigator.onLine === false, inp = $('.qa-box textarea', box.el), go = $('.qa-box [type=submit]', box.el), add = $('.qa-add', box.el);
    inp.placeholder = t(off ? 'ask_offPh' : 'ask_ph'); inp.disabled = off; go.disabled = off || busy || (!inp.value.trim() && !PH.length) || PH.some(x => x.wait); add.disabled = off; $('.qa-off', box.el).hidden = !off;
  }
  // ---------- photos: at most 5 a send, made smaller here; the full one goes out once, a smaller one stays with the talk ----------
  const touch = () => matchMedia('(pointer: coarse)').matches, read64 = b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(b); });
  async function take(files) {
    const l = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp|gif|bmp)$/i.test(f.name || '')); if (!l.length) { if (files.length) toast(t('ask_pBad'), true); return; }
    for (const f of l) {
      if (PH.length >= 5) { toast(t('chatMaxPh', {n: 5}), true); break; } const x = {wait: true}; PH.push(x); thumbs();
      try { const a = await DPPhotos.shrink(f, 1600, .82); x.full = await read64(a); x.pic = await read64(await DPPhotos.shrink(a, 1000, .6)); x.wait = false; } catch (e) { PH = PH.filter(y => y !== x); toast(t('ask_pBad'), true); }
      thumbs();
    }
  }
  function thumbs() {
    if (!box) return; const e = $('.qa-ths', box.el), b = $('.qa-b', box.el), end = b.scrollHeight - b.scrollTop - b.clientHeight < 40; e.hidden = !PH.length;
    e.innerHTML = PH.length ? `<div class="l">${PH.map((x, i) => `<span class="th">${x.wait ? '<span class="spin sm"></span>' : `<img src="${x.pic}" alt="">`}<button type="button" class="rm" data-rmph="${i}" aria-label="${esc(t('delete'))}">${icon('x')}</button></span>`).join('')}${PH.length < 5 ? `<button type="button" class="n" data-addph aria-label="${esc(t('ask_pAdd'))}">${icon('plus')}</button>` : ''}</div><div class="inf">${icon('info')}<span>${esc(t('ask_pInfo', {n: 5}))}</span></div>` : '';
    if (end) b.scrollTop = b.scrollHeight; foot();
  }
  const menu = on => { const m = box && $('.qa-mn', box.el); if (!m) return; m.hidden = !on; $('.qa-add', box.el).classList.toggle('on', on); $('.qa-add', box.el).setAttribute('aria-expanded', on); };
  const addPhoto = () => { if (navigator.onLine === false) return; if (PH.length >= 5) return toast(t('chatMaxPh', {n: 5}), true); if (touch()) menu($('.qa-mn', box.el).hidden); else $('[data-lib]', box.el).click(); };
  function big(src) { const d = document.createElement('dialog'); d.className = 'qa-big'; d.innerHTML = `<img src="${esc(src)}" alt=""><button type="button" aria-label="${esc(t('close'))}">${icon('x')}</button>`; d.onclick = () => d.close(); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); }

  function open() {
    if (box) return; if (TALK.length && !(TALK[0].at > since())) { TALK = TALK.filter(m => m.at > since()); drop(x => !(x.at > since())); }
    const side = wide(), el = document.createElement(side ? 'aside' : 'dialog'); el.className = side ? 'qa-side' : 'sheet qa'; el.setAttribute('aria-label', t('ask_name'));
    el.innerHTML = `<div class="qa-h">${bot()}<div><b>${esc(t('ask_name'))}</b><small>${esc(t('ask_sub'))}</small></div><button type="button" class="clr" hidden>${esc(t('ask_clear'))}</button><button type="button" data-shut aria-label="${esc(t('close'))}">${icon('x')}</button></div><div class="qa-keep">${icon('clock')}<span>${esc(t('ask_keep'))}</span></div><div class="qa-b" aria-live="polite"></div>
      <form class="qa-f"><div class="qa-mn" hidden><label>${icon('camera')}<span>${esc(t('rn_photo'))}</span><input type="file" accept="image/*" capture="environment" hidden data-cam></label><label>${icon('image')}<span>${esc(t('ask_pAlbum'))}</span><input type="file" accept="image/*" multiple hidden data-lib></label></div><div class="qa-note qa-off" hidden>${icon('cloudOff')}<span>${esc(t('ask_off'))}</span></div><div class="qa-ths" hidden></div><div class="qa-box"><button type="button" class="qa-add" aria-label="${esc(t('ask_pAdd'))}" title="${esc(t('ask_pAdd'))}" aria-expanded="false">${icon(touch() ? 'camera' : 'image')}</button><textarea rows="1" maxlength="300" autocomplete="off" aria-label="${esc(t('ask_ph'))}"></textarea><button type="submit" aria-label="${esc(t('send'))}">${icon('sendUp')}</button></div><small>${esc(t('ask_check'))}</small></form>`;
    document.body.append(el); box = {el, side}; document.documentElement.classList.toggle('qa-open', side);
    const inp = $('.qa-box textarea', el), form = $('form', el);
    form.onsubmit = e => { e.preventDefault(); const q = inp.value.trim().replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n'); if ((q || PH.length) && !busy && navigator.onLine !== false && !PH.some(x => x.wait)) { const ph = PH; PH = []; inp.value = ''; grow(); thumbs(); menu(false); ask(q, ph.length ? ph : null); if (!side) inp.blur(); } };
    $$('.qa-mn input', el).forEach(i => i.onchange = () => { const l = [...i.files]; i.value = ''; menu(false); take(l); });
    inp.onpaste = e => { const l = [...((e.clipboardData || {}).files || [])].filter(f => /^image\//.test(f.type)); if (l.length) { e.preventDefault(); take(l); } };   // a copied screenshot
    el.addEventListener('pointerdown', e => { if (!e.target.closest('.qa-mn,.qa-add')) menu(false); });
    inp.oninput = () => { grow(); foot(); };
    inp.onkeydown = e => { if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;   // 229: the Enter that only picks a word (Safari says so after the picking is over)
      if (e.metaKey || e.ctrlKey || (desk() && !e.shiftKey && !e.altKey)) { e.preventDefault(); if (!e.repeat) form.requestSubmit ? form.requestSubmit() : $('.qa-box [type=submit]', el).click(); } };
    el.onclick = e => {
      const g = s => e.target.closest(s); let x;
      if (e.target === el && !side) return shut(); if (g('[data-shut]')) return shut(); if (g('.clr')) { if (!busy) DPUI.ask(t('ask_clearD'), {title: t('ask_clearT'), ok: t('ask_clearOk'), danger: true}).then(y => { if (y && !busy) { const uid = mine; TALK = []; shown = PAGE; drop(x => x.uid === uid); draw(); } }); return; }
      if (g('.qa-add') || g('[data-addph]')) return addPhoto(); if (x = g('[data-rmph]')) { PH.splice(+x.dataset.rmph, 1); return thumbs(); }
      if (x = g('[data-big]')) { const [i, k] = x.dataset.big.split('.'); return big(TALK[i].pics[k]); }
      if (x = g('[data-fill]')) { const [i, k, j] = x.dataset.fill.split('.'); if (!side) shut(); return App.go('newtask', {fill: [TALK[i].at, k, j].join('.')}); }
      if (g('[data-old]')) { const b = $('.qa-b', el), h = b.scrollHeight; shown += PAGE; draw(true); b.scrollTop = b.scrollHeight - h; return; }
      if (x = g('[data-q]')) return busy ? null : ask(x.dataset.q); if (x = g('[data-again]')) { if (busy) return; const m = TALK.splice(+x.dataset.again, 1)[0]; return ask(m.q, m.ph); }
      if (x = g('[data-how]')) { const [i, k] = x.dataset.how.split('.'); return goHow(TALK[+i], +k, side); }
      if (x = g('[data-go]')) { const p = JSON.parse(x.dataset.p || '{}'); if (!side) shut(); return App.go(x.dataset.go, p); }
      if (x = g('[data-xl]')) return file(x);
    };
    if (!side) {
      el.addEventListener('close', () => { if (box && box.el === el) shut(); }); el.tabIndex = -1; el.showModal(); el.focus();
      const vv = window.visualViewport; if (vv) { box.vv = () => { const kb = innerHeight - vv.height - vv.offsetTop; /* the keyboard came up: what stood just above the box stays in sight */ const b = $('.qa-b', el), end = b.scrollHeight - b.scrollTop - b.clientHeight < 40; el.style.setProperty('--kb', (kb > 80 ? Math.round(kb) : 0) + 'px'); if (end) b.scrollTop = b.scrollHeight; }; vv.addEventListener('resize', box.vv); vv.addEventListener('scroll', box.vv); }
    } else setTimeout(() => inp.focus(), 60);
    draw(); thumbs(); pill();
  }
  function shut() { const b = box; if (!b) return; box = null; document.documentElement.classList.remove('qa-open'); if (b.vv) { visualViewport.removeEventListener('resize', b.vv); visualViewport.removeEventListener('scroll', b.vv); } if (b.el.open) b.el.close(); b.el.remove(); pill(); }
  addEventListener('keydown', e => { if (e.key === 'Escape' && box && box.side && box.el.contains(document.activeElement)) shut(); });
  addEventListener('resize', () => { if (box && box.side !== wide()) { shut(); open(); } else grow(); });
  async function file(b) {
    const [i, j] = b.dataset.xl.split('.').map(Number), r = TALK[i] && TALK[i].res[j]; if (!r || !r.excel || !mayFile()) return;
    const keep = b.innerHTML; b.disabled = true; b.innerHTML = `<span class="spin sm"></span>${esc(t('x_working'))}`;
    try { let xl = r.excel; if (!xl.run) { await ready(); const x = r.call ? await DPAsk.run(r.call.name, r.call.args) : null; if (x && x.no) return toast(t('ask_noPerm'), true); xl = x && x.excel; } const n = xl ? await xl.run() : 0; toast(n ? t('x_done', {n: fmt.n(n)}) : t('x_none'), !n); } catch (e) { console.warn(e); toast(t('netErr'), true); }
    finally { b.disabled = false; b.innerHTML = keep; }
  }

  // ---------- one question ----------
  const WHY = {not_recorded: 'ask_cNone', guess: 'ask_cGuess', read_only: 'ask_cRead', private: 'ask_cPriv', outside: 'ask_cOut', unclear: 'ask_cUnclear', no_function: 'ask_cNoHow', hello: 'ask_cHello'};
  const CHIPS = [...new Set([START, START1].flat().map(x => x[2]).concat(Object.values(FOL).flat(), Object.values(FOL1).flat()))];   // the server knows what these look up
  // the orders of a photo that this message may be answering: the latest ones, while the talk is still about them
  const pend = () => { if (!window.DPAskPhoto || !DPAskPhoto.maySort()) return null; const l = TALK.slice(-3).reverse(), i = l.findIndex(m => m.orders && m.orders.length && m.st === 'done' && m.at > Date.now() - 6 * 36e5); return i < 0 || (i > 0 && !DPAskPhoto.questions(l[i].orders).length) ? null : l[i]; };
  const copyO = o => JSON.parse(JSON.stringify(o)), leftText = o => { const n = DPAskPhoto.questions(o).length; return n ? t('ask_pLeft', {n}) : t('ask_pClear'); };
  async function photo(m, q1) {
    await ready(); const P = DPAskPhoto, r = await call({op: 'read', photos: m.ph.map(x => x.full.slice(x.full.indexOf(',') + 1)), lang: DP.lang}), O = P.build(r.orders); let said = 0;
    if (q1 && O.length && P.questions(O).length) try { said = P.apply(O, (await call({op: 'fill', q: q1, places: P.places(O), lang: DP.lang})).set || []); } catch (e) { console.warn('ask fill', e && e.code || e); }   // what was typed with the photos may already answer it
    m.orders = O; m.asked = said > 0; m.other = O.length ? '' : r.other; m.calls = ['photo']; m.did = 'read orders in photos';
    m.text = O.length ? t('ask_pGot', {p: m.ph.length, n: '**' + O.length + '**'}) : t(r.other ? 'ask_pNone' : 'ask_pNoText'); delete m.ph; m.st = 'done';
  }
  async function ask(q, ph) {
    const was = ph ? null : pend(), hist = TALK.filter(m => m.st === 'done' && m.at > Date.now() - 6 * 36e5).slice(-3).map(m => ({q: oneLine(m.q), a: m.text || '', did: m.did || ''})), q1 = oneLine(q), m = {q, st: 'wait', res: [], at: Date.now(), ...(ph ? {ph, pics: ph.map(x => x.pic)} : {})}, uid = App.user.uid; TALK.push(m); busy = true; draw();
    try {
      if (ph) return await photo(m, q1);
      const r = await call({op: 'ask', q: q1, ...(was ? {places: DPAskPhoto.places(was.orders)} : {}), chip: CHIPS.find(k => t(k) === q), lang: DP.lang, hist, types: App.types.map(x => ({id: x.id, name: L.typeName(x)})), kinds: (App.settings.problemKinds || []).map(k => k + ' = ' + problemKindName(k))});
      if (r.set) { m.orders = copyO(was.orders); DPAskPhoto.apply(m.orders, r.set); m.asked = true; m.calls = ['photo']; m.did = 'orders in photos'; m.text = leftText(m.orders); m.st = 'done'; return; }
      m.calls = r.calls.map(c => c.name); m.did = r.calls.map(c => c.name + ' ' + JSON.stringify(c.args || {})).join('; ').slice(0, 300);
      const h = r.calls.find(c => c.name === 'how_to' && !c.no);
      if (h) { await ready(); const who = h.args.person ? '' : DPAskHow.whoIn(h.args.topic, q1); if (who) h.args.person = who; const x = DPAskHow.make(h.args); if (x) { m.how = h.args; m.text = DPAskHow.text(x).replace(/\*\*/g, ''); } else { m.cannot = true; m.text = t('ask_cUnclear'); } m.st = 'done'; return; }
      const c0 = r.calls.find(c => c.name === 'cannot'), rest = r.calls.filter(c => c.name !== 'cannot');
      if (!rest.length) { m.cannot = true; m.hello = c0.args.why === 'hello'; m.text = c0.args.say || t(c0.args.why === 'no_function' && App.user.role === 'superadmin' ? 'ask_cNoHowSuper' : WHY[c0.args.why] || 'ask_cUnclear');   // the Super Admin is not told to ask the Super Admin
        m.instead = c0.args.instead || ''; m.st = 'done'; return; }
      const facts = []; await ready();
      for (const c of rest) {
        const x = c.no ? {no: c.no} : await DPAsk.run(c.name, c.args); if (!x) continue;
        if (x.no) m.also = x.no; else { x.call = {name: c.name, args: c.args}; m.res.push(x); facts.push({looked_up: c.name, ...x.facts}); }
      }
      if (!m.res.length) { m.no = m.also || 'perm'; m.text = t('ask_noPerm'); m.st = 'done'; return; }
      m.st = 'done'; m.text = null; if (box && App.user && App.user.uid === uid) draw();
      try { m.text = (await call({op: 'say', q: q1, lang: DP.lang, facts: facts.length === 1 ? facts[0] : facts})).text || t('ask_below'); } catch (e) { m.text = t('ask_below'); }
    } catch (e) {
      const c = e && e.code; m.st = 'err'; console.warn('ask', c || e);
      m.text = t(c === 'limit' ? 'ask_limit' : c === 'noAccess' ? 'ask_noPerm' : c === 'net' ? 'ask_off' : 'ask_err'); m.again = !['limit', 'noAccess'].includes(c);
    } finally { busy = false; if (m.st === 'done' && TALK.includes(m)) save(m, uid); draw(); }
  }
  // 新工作 asks for one order of a photo (key = time of the message . order . piece), and says when it is saved
  const at = key => { const [a, k, j] = String(key).split('.').map(Number), m = TALK.find(x => x.at === a); return m && m.orders && m.orders[k] ? {m, o: m.orders[k], j} : null; };
  async function order(key) { await Promise.all([ready(), loaded]); const x = at(key), r = x && DPAskPhoto.mayOrder() ? DPAskPhoto.task(x.o, x.j) : null; return r && App.mySites().includes(r.site) ? {...r, key} : null; }
  function filed(key) { const x = at(key); if (!x) return; (x.o.done = x.o.done || [])[x.j] = true; save(x.m, mine); draw(true); }
  window.DPAskUI = {order, filed, take, draw, open, shut, ask, pill, talk: () => TALK, busy: () => busy};
})();
