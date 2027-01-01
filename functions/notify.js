// Notices (the bell in the app) and phone alerts. Only the server writes notices now: each one is made here when
// something happens in the database (a task is given out, sent, checked; a problem is reported; ...), so a phone can
// never send notices on its own, and a change made offline still gives its notice once it reaches the server.
// Who gets what follows Settings > 通知 (company) and each person's own switches and quiet hours (notif-kinds.js).
// A notice carries `push`: 'now' (alert the phone), 'later' (in the person's quiet hours: one summary when they end)
// or 'no' (bell list only).
const K = require('./notif-kinds.js');
const TEXT = require('./notif-text.json');
const TR = require('./translate.js');

module.exports = ({db, FieldValue, getMessaging}) => {
  const OPEN = ['todo', 'doing', 'returned'];
  const MGMT = ['superadmin', 'management'];
  // Malaysia time (UTC+8, no summer time): dates in the app are local days
  const klNow = () => new Date(Date.now() + 8 * 3600e3);
  const today = () => klNow().toISOString().slice(0, 10);
  const dayAdd = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const minuteNow = () => { const d = klNow(); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  const treeCode = id => String(id || '').replace('-', ' ');
  const sitesOf = tk => (tk && Array.isArray(tk.sites) && tk.sites.length ? tk.sites : tk && tk.site ? [tk.site] : []);

  // settings, people and gardens: read at most every 5 minutes by one running copy of the function, and once for
  // notices that arrive together (they wait for the same read). Someone not in it yet (just added) makes it read again.
  // A change in Settings > 通知, a role or a language reaches the notices within 5 minutes.
  const CTX_MS = 5 * 60000;
  let C = null, cAt = 0, cP = null;
  async function ctx(fresh) {
    if (!fresh && C && Date.now() - cAt < CTX_MS) return C;
    if (cP) return cP;
    cP = ctx0().finally(() => { cP = null; });
    return cP;
  }
  async function ctx0() {
    const [s, us, st] = await Promise.all([db.doc('settings/app').get(), db.collection('users').get(), db.collection('sites').get()]);
    const settings = s.data() || {}, all = us.docs.map(d => ({id: d.id, ...d.data()})), users = all.filter(u => !u.deleted);
    C = {settings, cfg: settings.notif || {}, users, gone: new Set(all.filter(u => u.deleted).map(u => u.id)), byId: Object.fromEntries(users.map(u => [u.id, u])), sites: Object.fromEntries(st.docs.map(d => [d.id, d.data() || {}]))};
    cAt = Date.now();
    return C;
  }
  const active = c => c.users.filter(u => u.active !== false);
  const mgmt = c => active(c).filter(u => MGMT.includes(u.role)).map(u => u.id);
  const supers = c => active(c).filter(u => u.role === 'superadmin').map(u => u.id);
  const managersOf = (c, sites) => active(c).filter(u => u.role === 'manager' && (!(u.sites || []).length || (u.sites || []).some(x => sites.includes(x)))).map(u => u.id);
  // management hears about a task they gave out; about every task only when Settings > 通知 says so
  const mgmtFor = (c, tk) => c.cfg.mgmtAll ? mgmt(c) : mgmt(c).filter(id => id === tk.by);
  const siteName = (c, id) => (c.sites[id] && c.sites[id].name) || id || '';
  // the page a notice opens must be one this person may open, or the app shows its first page instead
  const DEF = {problems: ['superadmin', 'management', 'manager'], trees: ['superadmin', 'management'], assign: ['superadmin', 'management', 'manager']};
  const may = (c, u, p) => perm(c, u, p, DEF[p]);
  const homeOf = u => MGMT.includes(u.role) ? 'dash' : 'home';
  // the same permission check as the database rules (firestore.rules perm())
  function perm(c, u, p, roles) {
    if (!u || u.active === false) return false;
    if (u.role === 'superadmin') return true;
    const over = (u.permOver || {})[p]; if (over === true) return true; if (over === false) return false;
    const rp = (u.rolePerms || {})[p]; if (rp === true) return true; if (rp === false) return false;
    const table = c.settings.perms && Array.isArray(c.settings.perms[p]) ? c.settings.perms[p] : roles;
    return table.includes(u.role);
  }

  // make the notices: one per person, never to the person who did it.
  // key: the same key and person give one notice only (several records written together, a function run twice)
  async function deliver(kind, to, data, opt = {}) {
    let c = opt.c || await ctx();
    const ids = [...new Set((to || []).filter(Boolean))];
    // a person added in the last seconds is not in the kept copy yet: read again once
    if (ids.some(uid => !c.byId[uid] && !(c.gone && c.gone.has(uid)))) c = await ctx(true);
    const from = opt.from || null, fromUser = from ? c.byId[from] : null, m = minuteNow();
    const jobs = [];
    for (const uid of ids) {
      if (uid === from) continue;
      const u = c.byId[uid], d = typeof data === 'function' ? data(u, c) : data, r = K.forPerson(c.cfg, kind, u, d);
      if (!r) continue;
      const push = !r.push ? 'no' : !opt.loud && K.inQuiet(K.quietOf(u), m) ? 'later' : 'now';   // loud: a manager's own reminder rings also in quiet hours
      const ref = opt.key ? db.collection('notifs').doc(`${opt.key}_${uid}`.replace(/[^\w-]/g, '_').slice(0, 300)) : db.collection('notifs').doc();
      // create, not set: when the same event arrives twice the first notice stays as it is (still read, no second alert)
      jobs.push(ref.create({to: uid, kind, data: d || {}, from, fromName: (fromUser && fromUser.name) || opt.fromName || '', at: Date.now(), read: false, srv: true, push, must: r.must})
        .then(() => 1, e => { if (e && (e.code === 6 || /already exists/i.test(e.message || ''))) return 0; throw e; }));
    }
    return (await Promise.all(jobs)).reduce((x, y) => x + y, 0);
  }

  // ---------- words in the person's own language ----------
  const W = lang => ({...(TEXT.en || {}), ...(TEXT[lang] || {})});
  const named = (c, cat, key, lang, base) => { const v = c.settings.names && c.settings.names[cat] && c.settings.names[cat][key] && c.settings.names[cat][key][lang]; return typeof v === 'string' && v.trim() ? v.trim() : base; };
  const BUILTIN_TYPES = ['tie', 'harvest', 'prune', 'measure', 'water', 'weed', 'fertilize', 'spray'];
  function typeName(c, id, lang) {
    const w = W(lang), st = (c.settings.taskTypes || []).find(x => x && x.id === id) || {};
    const base = BUILTIN_TYPES.includes(id) && !st.name ? (w['tt_' + id] || id) : (st.name || w['tt_' + id] || id);
    return named(c, 'type', id, lang, base);
  }
  const PK = ['pest', 'disease', 'trunkCrack', 'waterlog', 'fruitDrop', 'other', 'unknown'];
  const kindName = (c, k, lang) => PK.includes(k) ? (W(lang)['pk_' + k] || k) : named(c, 'pk', k, lang, k);
  // 'extended to 21 Dec, added Joseph' from the change items; an older notice (no items) shows its dates
  const LOC = {'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', ms: 'ms-MY', en: 'en-GB', id: 'id-ID', vi: 'vi-VN', th: 'th-TH', my: 'my-MM', km: 'km-KH', bn: 'bn-BD', ne: 'ne-NP'};
  const day = (iso, lang) => String(iso || '').split('~').map(x => { try { return new Intl.DateTimeFormat(LOC[lang] || 'en-GB', {month: 'short', day: 'numeric', timeZone: 'UTC'}).format(new Date(x + 'T00:00:00Z')); } catch (e) { return x; } }).join(' – ');
  function changeText(d, w, lang) {
    if (!Array.isArray(d.chg) || !d.chg.length) return d.date || '';
    return d.chg.map(({k, v}) => fill(w['chg_' + k] || k, {v: ['dates', 'ext', 'short'].includes(k) ? day(v, lang) : v})).join(w.chg_sep || ', ');
  }
  const fill = (s, v) => String(s || '').replace(/\{(\w+)\}/g, (x, k) => v[k] != null ? String(v[k]) : '');
  function text(c, n, lang) {
    const w = W(lang), d = {...(n.data || {})};
    if (d.typeId) d.type = typeName(c, d.typeId, lang);
    if (d.kindId) d.kind = kindName(c, d.kindId, lang);
    if (n.kind === 'announce' && !d.title && d.preset) d.title = w['np_' + d.preset] || '';
    const from = n.from && c.byId[n.from];
    d.who = (from && from.name) || n.fromName || '';
    if (n.kind === 'taskChanged') d.what = changeText(d, w, lang);
    if (n.kind === 'rainNew') { d.mm = numText(d.mm, lang); d.tm = whenText(d.rat, n.at, lang); d.more = (d.ph ? fill(w.nf_rainPh, {n: numText(d.ph, lang)}) : '') + (d.vd ? w.nf_rainVd || '' : ''); }
    if ((n.kind === 'taskMsg' || n.kind === 'chatReact' || n.kind === 'dm') && !d.msg) d.msg = d.voice ? (w.chatVoiceMsg || '🎤') : d.video ? (w.chatVideoMsg || '🎬') : d.photo ? (w.chatPhotoMsg || '📷') : d.msg;
    return fill(w['nf_' + n.kind] || '', d).replace(/\b\d{4}-\d{2}-\d{2}(?:~\d{4}-\d{2}-\d{2})?\b/g, x => day(x, lang)).slice(0, 180);   // 2026-12-18 → 18 Dec
  }
  // the hour a rain gauge was read (with the day when that was not the day the notice was made), and its figure, as the app writes them
  const numText = (v, lang) => { try { return new Intl.NumberFormat(LOC[lang] || 'en-GB', {maximumFractionDigits: 1}).format(+v); } catch (e) { return String(v); } };
  const klDay = ms => new Date((ms || 0) + 8 * 3600e3).toISOString().slice(0, 10);
  const whenText = (ms, at, lang) => { try { return new Intl.DateTimeFormat(LOC[lang] || 'en-GB', {...(klDay(ms) === klDay(at || ms) ? {} : {month: 'short', day: 'numeric'}), hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur'}).format(new Date(ms)); } catch (e) { return ''; } };
  const appOf = u => MGMT.includes(u.role) ? 'management' : 'workers';
  const urlOf = (u, data) => `/${appOf(u)}/` + (data && data.page ? '#/' + data.page + (data.params ? '?' + new URLSearchParams(data.params).toString() : '') : '');

  async function sendPush(c, uid, body, url, u0) {
    // u0: the person just read (onNotice). Otherwise the kept copy when it was read in the last 2 minutes, or read now.
    const ref = db.doc(`users/${uid}`), u = u0 || (c && Date.now() - cAt < 120000 && c.byId && c.byId[uid]) || (await ref.get()).data();
    const tokens = (u && u.active !== false && Array.isArray(u.pushTokens)) ? u.pushTokens.slice(-10) : [];
    if (!tokens.length || !body) return 0;
    const w = W(u.lang);
    const r = await getMessaging().sendEachForMulticast({tokens, data: {title: w.brand || 'LKE', body, url},
      webpush: {headers: {Urgency: 'high', TTL: '86400'}}});
    // forget phones that no longer take alerts
    const dead = tokens.filter((tk, i) => !r.responses[i].success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test((r.responses[i].error || {}).code || ''));
    if (dead.length) await ref.update({pushTokens: FieldValue.arrayRemove(...dead)}).catch(() => {});
    return r.successCount;
  }
  // a new notice: alert the phone now when it says so
  async function onNotice(n) {
    if (!n || n.push !== 'now' || !n.to) return;
    // this one person read now: a phone just turned on, a language just changed or someone just switched off counts at once
    // (Bryan 12-21: the kept copy of everyone is up to 5 minutes old)
    const [c, us] = await Promise.all([ctx(), db.doc(`users/${n.to}`).get()]), u = us.data();
    if (!u || u.deleted) return;
    const ok = await sendPush(c, n.to, text(c, n, u.lang), urlOf(u, n.data), u);
    // one line per alert (no names, no text): shows in the log reader whether phones are being reached
    console.log('push', JSON.stringify({k: n.kind, u: String(n.to).slice(0, 6), phones: (u.pushTokens || []).length, ok}));
  }

  // ---------- what happened → who hears ----------
  const taskData = (id, a, page) => ({typeId: a.type || '', date: a.due && a.due > a.date ? a.date + ' → ' + a.due : (a.date || ''), page: page || 'work', params: {id}});
  const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  const TASK_FIELDS = ['date', 'due', 'site', 'sites', 'block', 'type', 'note', 'planTrees'];
  async function onTask(id, b, a) {
    if (!a || a.deleted) return;
    const from = a.updatedBy || a.by || null, v = a.updatedAt || '';   // v: one key per change, so the same event twice gives one notice
    const doers = (a.doneBy && a.doneBy.length ? a.doneBy : a.assignees) || [];
    if (!b) {
      if (a.movedFrom) return;   // their own part, moved by themselves (the old task tells everyone, below)
      if (OPEN.includes(a.status) && !a.backfill) await deliver('taskNew', a.assignees, taskData(id, a), {from, key: `tn_${id}`});
      return;
    }
    if (b.status !== a.status) {
      if (a.status === 'cancelled') { const c = await ctx(); return deliver('taskCancelled', [...(a.assignees || []), ...watchers(c, b, a)], taskData(id, a), {c, from, key: `tc_${id}_${v}`}); }
      if (a.status === 'submitted') { const c = await ctx(); return deliver('taskSubmitted', [a.by, ...managersOf(c, sitesOf(a)), ...mgmtFor(c, a)], (u, c2) => taskData(id, a, may(c2, u, 'assign') ? 'task' : 'work'), {c, from, key: `ts_${id}_${a.submittedAt || ''}`}); }
      if (a.status === 'approved' && !a.backfill) return deliver('taskApproved', doers, taskData(id, a), {from, key: `ta_${id}_${v}`});
      if (a.status === 'returned') {
        // the reason in each worker's own language, also in the phone notice (Bryan 12-19)
        const c = await ctx(), why = String((a.review && a.review.reason) || ''), tr = await translateReason(id, a, doers, c);
        return deliver('taskReturned', doers, u => ({...taskData(id, a), reason: String(tr[(u && u.lang) || ''] || why).slice(0, 120)}), {c, from, key: `tr_${id}_${a.returnedCount || 0}`});
      }
      return;
    }
    if (!OPEN.includes(a.status)) return;
    // a worker said they were sent somewhere else: whoever gave the work out (must), the managers of both places (must)
    // and management / Super Admin by the same switch as other changes; nothing else about this write
    const mv = (a.moves || []).filter(m => !(b.moves || []).some(x => x.to === m.to));
    if (mv.length) {
      const c = await ctx();
      for (const m of mv) {
        const d = u => ({typeId: m.type, fromSite: [...new Set(sitesOf(b))].map(x => siteName(c, x)).join(', '), toSite: siteName(c, m.site), page: may(c, u, 'assign') ? 'task' : 'work', params: {id: m.to}});
        await deliver('workMoved', [a.by], u => ({...d(u), own: true}), {c, from: m.by, key: `mv_${m.to}`});
        await deliver('workMoved', [...managersOf(c, [...new Set([...sitesOf(b), m.site])]), ...mgmt(c)], d, {c, from: m.by, key: `mv_${m.to}`});
      }
      return;
    }
    const was = b.assignees || [], now = a.assignees || [];
    const added = now.filter(x => !was.includes(x)), gone = was.filter(x => !now.includes(x));
    const changed = TASK_FIELDS.some(f => !same(b[f], a[f]));
    if (!added.length && !gone.length && !changed) return;   // a tree row, a timer, a photo: nobody to tell, nothing read
    if (added.length) await deliver('taskNew', added, taskData(id, a), {from, key: `tn_${id}_${v}`});
    if (gone.length) await deliver('taskRemoved', gone, u => ({...taskData(id, a), page: homeOf(u), params: {}}), {from, key: `tx_${id}_${v}`});
    // everyone else who follows this work hears what changed, in one notice: the workers who stay on it, the garden's
    // managers, and management / Super Admin while Settings > 通知 has that switch on (Bryan 12-18)
    const c = await ctx(), chg = await changesOf(c, b, a, added, gone);
    if (!chg.length) return;
    const stay = now.filter(x => !added.includes(x));
    await deliver('taskChanged', [...stay, ...watchers(c, b, a)].filter(x => !added.includes(x) && !gone.includes(x)), {...taskData(id, a), chg}, {c, from, key: `th_${id}_${v}`});
  }
  // the garden's managers (before and after a move to another garden) and management / Super Admin
  const watchers = (c, b, a) => [...managersOf(c, [...new Set([...sitesOf(b), ...sitesOf(a)])]), ...mgmt(c)];
  // what changed, as short items the phone text is made from in each language: {k: kind, v: value} (Firestore allows no arrays inside arrays)
  async function changesOf(c, b, a, added, gone) {
    const out = [], bDue = b.due && b.due > b.date ? b.due : b.date, aDue = a.due && a.due > a.date ? a.due : a.date;
    if (b.date !== a.date) out.push({k: 'dates', v: a.date + (aDue > a.date ? '~' + aDue : '')});
    else if (bDue !== aDue) out.push({k: aDue > bDue ? 'ext' : 'short', v: aDue});
    if (!same(sitesOf(b), sitesOf(a))) out.push({k: 'site', v: sitesOf(a).map(x => siteName(c, x)).join(', ')});
    if (!same(b.block || null, a.block || null)) { let nm = ''; if (a.block) { const s = await db.doc(`blocks/${a.block}`).get(); nm = (s.exists && s.data().name) || a.block; } out.push({k: 'block', v: nm}); }
    if (!same(b.type, a.type)) out.push({k: 'type', v: ''});
    if (!same(b.planTrees || [], a.planTrees || [])) out.push({k: 'trees', v: String((a.planTrees || []).length)});
    const nm = id => (c.byId[id] && c.byId[id].name) || '';
    if (added.length) out.push({k: 'add', v: added.map(nm).filter(Boolean).join(', ')});
    if (gone.length) out.push({k: 'del', v: gone.map(nm).filter(Boolean).join(', ')});
    if (!same(b.note || '', a.note || '')) out.push({k: 'note', v: ''});
    return out;
  }
  // a message under a task (Bryan 12-18): the workers on it, the one who gave it out, the garden's managers, and
  // everyone who already wrote there. Not must: quiet hours hold it, a person may switch it off.
  async function onTaskMsg(id, m) {
    if (!m || !m.task) return;
    const s = await db.doc(`tasks/${m.task}`).get(); if (!s.exists) return;
    const tk = s.data(), c = await ctx();
    // who wrote in this talk before: one record per talk (chatPeople/{task}), not every earlier message; a talk from
    // before it existed is read once to make it
    const cp = db.doc(`chatPeople/${m.task}`), cs = await cp.get();
    let earlier = cs.exists ? (cs.data().by || []) : null;
    if (!earlier) earlier = [...new Set((await db.collection('taskMsgs').where('task', '==', m.task).get()).docs.map(d => d.data().by).filter(Boolean))];
    if (m.by && (!cs.exists || !earlier.includes(m.by))) await cp.set({by: cs.exists ? FieldValue.arrayUnion(m.by) : [...new Set([...earlier, m.by])], at: Date.now()}, {merge: true});
    const to = [...(tk.assignees || []), tk.by, ...managersOf(c, sitesOf(tk)), ...earlier];
    const msg = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    // translated first (Bryan 12-18), so each person also gets the notice in their own language
    const tr = await translateMsg(id, m, [...to, ...mgmt(c)].map(u => (c.byId[u] || {}).lang), c);
    const msgFor = u => tr[(u && u.lang) || ''] ? String(tr[u.lang]).replace(/\s+/g, ' ').trim().slice(0, 100) : msg;
    await deliver('taskMsg', to, u => ({typeId: tk.type || '', msg: msgFor(u), photo: !msg && !m.vc && !m.vd, voice: !msg && !!m.vc, video: !msg && !!m.vd, page: may(c, u, 'assign') ? 'task' : 'work', params: {id: m.task, chat: '1'}}), {c, from: m.by, key: `tm_${id}`});
  }
  // a message's words in the languages of the people around it: kept on the message (tr.<lang>, src = written in)
  async function translateMsg(id, m, langs, c, col = 'taskMsgs') {
    const text = String(m.text || '').trim(); if (!text || m.gone) return {};
    try {
      const want = langs.filter(Boolean);
      if (m.by && c && c.byId[m.by] && c.byId[m.by].lang) want.push(c.byId[m.by].lang);
      const {tr, src} = await TR.many(text, want);
      await db.doc(`${col}/${id}`).update({tr, src, trOf: text, trL: [...new Set(want)]});   // trL: languages tried (one that came back the same is not in tr)
      return tr;
    } catch (e) { console.warn('translate', id, String(e && e.message || e).slice(0, 300)); return {}; }
  }
  // the manager's note on a task, in the languages of the people on it (Bryan 12-19): the workers, the one who gave
  // it out, the garden's managers and management. noteTrL = the languages already tried (a language that comes back
  // the same is not kept in noteTr), so the many other writes to a task (tree rows, timers) cost one lookup and no call.
  // A write that changes neither the note nor the people (a tree row, a timer, a photo) stops here before anything is
  // read. After a failed call (API off, quota) the note is left alone for 6 hours instead of being tried on every write.
  const NOTE_RETRY_MS = 6 * 3600 * 1000;
  const sameJson = (x, y) => JSON.stringify(x || null) === JSON.stringify(y || null);
  async function translateNote(id, b, a) {
    if (!a || a.deleted) return;
    const text = String(a.note || '').trim();
    if (b && String(b.note || '').trim() === text && b.by === a.by && sameJson(b.assignees, a.assignees) && sameJson(sitesOf(b), sitesOf(a))
      && (!text ? !(a.noteTr || a.noteTrOf || a.noteSrc || a.noteTrL) : a.noteTrOf === text || (a.noteTrErrAt && Date.now() - a.noteTrErrAt < NOTE_RETRY_MS))) return;
    if (!text) { if (a.noteTr || a.noteTrOf || a.noteSrc || a.noteTrL) await db.doc(`tasks/${id}`).update({noteTr: FieldValue.delete(), noteTrOf: FieldValue.delete(), noteSrc: FieldValue.delete(), noteTrL: FieldValue.delete(), noteTrErrAt: FieldValue.delete()}); return; }
    const c = await ctx();
    const want = [...new Set([...(a.assignees || []), a.by, ...managersOf(c, sitesOf(a)), ...mgmt(c)].map(u => (c.byId[u] || {}).lang).filter(Boolean))];
    const fresh = a.noteTrOf === text, tried = fresh ? (a.noteTrL || []) : [];
    const need = want.filter(l => !tried.includes(l));
    if (!need.length) return;
    try {
      const {tr, src} = await TR.many(text, need);
      const L = [...new Set([...tried, ...need])];
      if (fresh) { const upd = {noteTrL: L, noteTrErrAt: FieldValue.delete()}; for (const l in tr) upd['noteTr.' + l] = tr[l]; if (src) upd.noteSrc = src; await db.doc(`tasks/${id}`).update(upd); }
      else await db.doc(`tasks/${id}`).update({noteTr: tr, noteSrc: src || '', noteTrOf: text, noteTrL: L, noteTrErrAt: FieldValue.delete()});
    } catch (e) {
      console.warn('translate note', id, String(e && e.message || e).slice(0, 300));
      await db.doc(`tasks/${id}`).update({noteTrErrAt: Date.now()}).catch(() => {});
    }
  }
  // a return reason, in the languages of the workers, the one who gave the work out, the garden's managers and
  // management: kept on the review (reasonTr.<lang>, reasonTrOf = the words they are of); {} when nothing to do
  async function translateReason(id, a, doers, c) {
    const rv = a.review || {}, text = String(rv.reason || '').trim();
    if (!text) return {};
    if (rv.reasonTrOf === text) return rv.reasonTr || {};
    const want = [...new Set([...(doers || []), a.by, ...managersOf(c, sitesOf(a)), ...mgmt(c)].map(u => (c.byId[u] || {}).lang).filter(Boolean))];
    try {
      const {tr, src} = await TR.many(text, want);
      await db.doc(`tasks/${id}`).update({'review.reasonTr': tr, 'review.reasonTrOf': text, 'review.reasonSrc': src || ''});
      return tr;
    } catch (e) { console.warn('translate reason', id, String(e && e.message || e).slice(0, 300)); return {}; }
  }
  // edited: translated again into the same languages; deleted: the translations go with the words
  async function onTaskMsgEdit(id, b, a, col = 'taskMsgs') {
    if (!a || !b) return;
    if (a.gone) { if (a.tr || a.trOf || a.src) await db.doc(`${col}/${id}`).update({tr: FieldValue.delete(), trOf: FieldValue.delete(), src: FieldValue.delete(), trL: FieldValue.delete()}); return; }
    if (a.text === b.text || !a.text || a.trOf === a.text) return;
    const c = await ctx();
    await translateMsg(id, a, Object.keys(a.tr || {}), c, col);
  }
  // a person asks for a message in their language (one not done when it was sent)
  async function translateFor(id, lang, col = 'taskMsgs', uid = null) {
    const s = await db.doc(`${col}/${id}`).get(); if (!s.exists) return null;
    if (col === 'dmMsgs' && !(s.data().members || []).includes(uid)) return null;   // a private talk: only its two people
    const m = s.data(), text = String(m.text || '').trim(); if (!text || m.gone) return null;
    if (m.trOf === text && m.tr && m.tr[lang]) return {t: m.tr[lang], src: m.src || ''};
    if (m.trOf === text && m.src === lang) return {t: '', src: lang};
    // tried before and it came back the same (a name, a number): no new call each time someone taps
    if (m.trOf === text && (m.trL || []).includes(lang)) return {t: '', src: m.src || ''};
    const r = await TR.one(text, lang), same = r.src === lang || r.t.trim() === text;
    const upd = m.trOf === text ? {src: r.src, trL: FieldValue.arrayUnion(lang)} : {tr: {}, src: r.src, trOf: text};
    if (!same) upd['tr.' + lang] = r.t;
    if (m.trOf === text) await db.doc(`${col}/${id}`).update(upd); else await db.doc(`${col}/${id}`).set({tr: same ? {} : {[lang]: r.t}, src: r.src, trOf: text, trL: [lang]}, {merge: true});
    return {t: same ? '' : r.t, src: r.src};
  }
  // someone put an emoji on a message (Bryan 12-18): only the one who wrote it hears, once per person and emoji
  async function onTaskMsgReact(id, b, a) {
    if (!a || !b || a.gone || !a.task) return;
    const was = b.rx || {}, now = a.rx || {};
    const who = Object.keys(now).filter(k => now[k] && now[k] !== was[k] && k !== a.by);
    if (!who.length) return;
    const s = await db.doc(`tasks/${a.task}`).get(); if (!s.exists) return;
    const tk = s.data(), c = await ctx();
    const msg = String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    for (const k of who) await deliver('chatReact', [a.by], u => ({emoji: now[k], msg, photo: !msg && !a.vc && !a.vd, voice: !msg && !!a.vc, video: !msg && !!a.vd, page: may(c, u, 'assign') ? 'task' : 'work', params: {id: a.task, chat: '1'}}), {c, from: k, key: `rx_${id}_${k}_${now[k]}`});
  }
  // ---------- private talk between two people (Bryan 12-19) ----------
  // A new message: the talk's newest line (dms/{pair}.last, also in the other one's language for the list) and a notice
  // to the other one, in their own language. The newest line only moves forward (two messages can arrive out of order).
  const dmLine = (id, m, tr) => ({id, by: m.by, at: m.at || Date.now(), text: String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 100),
    ph: !!m.ph, vc: !!m.vc, vd: !!m.vd, gone: !!m.gone, tr: Object.fromEntries(Object.entries(tr || {}).map(([k, v]) => [k, String(v).replace(/\s+/g, ' ').trim().slice(0, 100)]))});
  async function dmLast(m, line, onlyIf) {
    const ref = db.doc(`dms/${m.dm}`);
    await db.runTransaction(async tx => {
      const cur = (await tx.get(ref)).data() || {}, last = cur.last || {};
      if (onlyIf ? !onlyIf(last) : (last.at || 0) > line.at) return;
      tx.set(ref, {members: m.members, last: line, at: Math.max(line.at, cur.at || 0)}, {merge: true});
    });
  }
  async function onDmMsg(id, m) {
    if (!m || !m.dm || !Array.isArray(m.members) || m.members.length !== 2) return;
    const c = await ctx(), other = m.members.find(x => x !== m.by);
    // the other person's language read now (one read): a language changed in the last minutes is used at once
    const [, os] = await Promise.all([dmLast(m, dmLine(id, m, {})), db.doc(`users/${other}`).get()]), oLang = ((os.data() || c.byId[other] || {}).lang) || '';
    const msg = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const tr = await translateMsg(id, m, [oLang], c, 'dmMsgs');
    if (Object.keys(tr).length) await dmLast(m, dmLine(id, m, tr), last => last.id === id);
    const msgFor = () => tr[oLang] ? String(tr[oLang]).replace(/\s+/g, ' ').trim().slice(0, 100) : msg;
    await deliver('dm', [other], u => ({msg: msgFor(u), photo: !msg && !m.vc && !m.vd, voice: !msg && !!m.vc, video: !msg && !!m.vd, page: 'dm', params: {id: m.dm}}), {c, from: m.by, key: `dm_${id}`});
  }
  // edited or deleted: translated again (as under a task), and the talk's newest line follows when it is this message
  async function onDmMsgEdit(id, b, a) {
    if (!a || !b || !a.dm) return;
    await onTaskMsgEdit(id, b, a, 'dmMsgs');
    if (a.text === b.text && !!a.gone === !!b.gone && JSON.stringify(a.tr || {}) === JSON.stringify(b.tr || {})) return;
    await dmLast(a, dmLine(id, a, a.gone ? {} : (a.trOf === a.text ? a.tr : {})), last => last.id === id);
  }
  async function onDmMsgReact(id, b, a) {
    if (!a || !b || a.gone || !a.dm) return;
    const was = b.rx || {}, now = a.rx || {};
    const who = Object.keys(now).filter(k => now[k] && now[k] !== was[k] && k !== a.by && (a.members || []).includes(k));
    if (!who.length) return;
    const c = await ctx(), msg = String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    for (const k of who) await deliver('chatReact', [a.by], {emoji: now[k], msg, photo: !msg && !a.vc && !a.vd, voice: !msg && !!a.vc, video: !msg && !!a.vd, page: 'dm', params: {id: a.dm}}, {c, from: k, key: `rx_${id}_${k}_${now[k]}`});
  }
  async function onProblem(id, b, a) {
    if (!a || (b && !(b.status !== 'resolved' && a.status === 'resolved'))) return;
    const c = await ctx(), from = a.updatedBy || a.by || null;
    const data = {kindId: a.kind || '', tree: a.tree ? treeCode(a.tree) : siteName(c, a.site), page: 'problems', params: {id}};
    const forMe = (u, c2) => may(c2, u, 'problems') ? data : {...data, ...(a.tree ? {page: 'tree', params: {id: a.tree}} : {page: homeOf(u), params: {}})};
    if (!b) return deliver('problemNew', [...managersOf(c, [a.site]), ...mgmt(c)], forMe, {c, from: a.by, key: `pn_${id}`});
    if (b.status !== 'resolved' && a.status === 'resolved') return deliver('problemDone', [a.by], forMe, {c, from: a.resolvedBy || from, key: `pd_${id}_${a.resolvedAt || a.updatedAt || ''}`});
  }
  async function onReview(id, b, a) {
    if (!a || (b && !(b.status === 'open' && a.status !== 'open'))) return;
    const c = await ctx(), data = {tree: treeCode(a.tree), page: 'reviews'};
    // several changes to one tree in one go give one notice
    if (!b) return deliver('review', [...managersOf(c, [a.site]), ...mgmt(c)], (u, c2) => may(c2, u, 'trees') ? data : {...data, page: 'tree', params: {id: a.tree}}, {c, from: a.by, key: `rv_${a.tree}_${Math.floor((a.at || Date.now()) / 120000)}`});
    if (b.status === 'open' && a.status !== 'open') return deliver('reviewDone', [a.by], {...data, ok: a.status === 'applied' ? 1 : 0, page: 'tree', params: {id: a.tree}}, {c, from: a.doneBy || a.updatedBy, key: `rd_${id}`});
  }
  const outItems = (c, r) => {
    if (!r || r.deleted || !r.values) return [];
    return (c.settings.measureItems || []).filter(i => { const v = r.values[i.id]; if (v == null || v === '' || !isFinite(+v)) return false;
      return (i.min != null && i.min !== '' && +v < +i.min) || (i.max != null && i.max !== '' && +v > +i.max); });
  };
  async function onMeasure(id, b, a) {
    if (!a || a.deleted) return;
    const c = await ctx(), was = new Set(outItems(c, b).map(i => i.id)), out = outItems(c, a).filter(i => !was.has(i.id));
    if (!out.length) return;
    let block = ''; if (a.block) { const s = await db.doc(`blocks/${a.block}`).get(); block = (s.exists && s.data().name) || ''; }
    // only people switched on for 土壤 (access/soil; nobody listed: the Super Admin only), Bryan 01-01
    const so = await db.doc('access/soil').get(), on = ((so.exists && so.data()) || {}).on || {}, soil = id => { const v = on[id], u = (c.users || []).find(x => x.id === id); return typeof v === 'boolean' ? v : !!u && u.role === 'superadmin'; };
    await deliver('measureOut', [...managersOf(c, [a.site]), ...mgmt(c)].filter(soil), {s: siteName(c, a.site), b: block, i: out.map(i => i.name).join(', '), page: 'measure', params: {site: a.site, block: a.block || ''}},
      {c, from: a.updatedBy || a.by, key: `mo_${id}_${out.map(i => i.id).join('-')}_${a.updatedAt || ''}`});
  }
  // a rain gauge reading was filled in (Bryan 12-31: one notice for every garden, at once): the garden's managers, management and
  // Super Admin, never the person who filled it in. Only a new reading: a change, a photo that arrives or a deleted one tells nobody.
  // Kept on the phone without a signal: the notice goes out when it arrives and says when the gauge was read (rat).
  async function onRain(id, a) {
    if (!a || a.deleted || !a.site || typeof a.mm !== 'number') return;
    const c = await ctx(), ph = Object.keys(a.photos || {}).length, d = {s: siteName(c, a.site), mm: a.mm, rat: a.at || Date.now(), ...(ph ? {ph} : {}), ...(a.video ? {vd: 1} : {})};   // the photos are in the record from the start, their files arrive a little later
    // management opens the day on the 天气 page; the workers app has no such page and shows that day's readings by themselves
    return deliver('rainNew', [...managersOf(c, [a.site]), ...mgmt(c)], u => ({...d, ...(MGMT.includes(u.role) ? {page: 'weather', params: {site: a.site, day: a.d}} : {page: 'home', params: {rain: a.site + '_' + a.d}})}), {c, from: a.by, fromName: a.byName, key: `rn_${id}`});
  }
  async function onAnnounce(id, a) {
    if (!a || a.deleted) return;
    const c = await ctx(), sites = a.sites || [];
    const to = active(c).filter(u => !sites.length || !(u.sites || []).length || u.sites.some(x => sites.includes(x))).map(u => u.id);
    await deliver('announce', to, {preset: a.preset || '', title: a.title || '', pin: a.pin ? 1 : 0, page: 'news'}, {c, from: a.by, key: `an_${id}`});
  }
  async function onPost(id, a) {
    if (!a || a.deleted) return;
    const c = await ctx();
    await deliver('postNew', [...managersOf(c, [a.site]), ...mgmt(c)], {s: siteName(c, a.site), page: 'news', params: {tab: 'posts'}}, {c, from: a.by, key: `po_${id}`});
  }
  // store mode only: an item that falls to its low mark (not every move after that)
  const eff = m => !m || m.deleted ? 0 : (m.dir === 'in' ? 1 : -1) * Number(m.qty || 0);
  async function onStockMove(id, b, a) {
    const c = await ctx();
    if ((c.settings.stockMode || 'usage') !== 'stock') return;
    const itemId = (a && a.item) || (b && b.item); if (!itemId) return;
    const it = (await db.doc(`stockItems/${itemId}`).get()).data();
    if (!it || it.deleted || it.low == null || it.low === '') return;
    const low = +it.low, mark = db.doc(`notifMarks/low_${itemId}`.replace(/[^\w/-]/g, '_'));
    // the balance and the mark are read and changed together: of several moves written at once, one sees the fall.
    // The balance is the one the server keeps (stockBal, stock.js); until those are worked out, every move of the item is read.
    const fell = await db.runTransaction(async tx => {
      const [ready, bs] = await Promise.all([tx.get(db.doc('settings/stockBal')), tx.get(db.doc(`stockBal/${itemId}`))]);
      const bal = ready.exists && bs.exists ? Number(bs.data().total) || 0
        : (await tx.get(db.collection('stockMoves').where('item', '==', itemId))).docs.reduce((x, d) => x + eff(d.data()), 0);
      const m = await tx.get(mark), was = m.exists && m.data().low === true;
      if (bal <= low && !was) { tx.set(mark, {low: true, at: Date.now()}); return {bal}; }
      if (bal > low && was) tx.set(mark, {low: false, at: Date.now()});
      return null;
    });
    if (!fell) return;
    const bal = fell.bal;
    const to = active(c).filter(u => perm(c, u, 'stock', ['superadmin', 'management', 'manager'])).map(u => u.id);
    await deliver('lowStock', to, {item: it.name || '', n: Math.round(bal * 1000) / 1000, u: it.unit || '', page: 'stock'}, {c, from: (a && (a.updatedBy || a.by)) || null, key: `ls_${itemId}_${Date.now()}`});
  }
  // SMS login trouble: Super Admin hears at most once an hour
  async function onLoginTrouble(cat, ref) {
    const mark = db.doc('notifMarks/loginFail');
    const ok = await db.runTransaction(async tx => { const s = await tx.get(mark); if (s.exists && Date.now() - (s.data().at || 0) < 3600e3) return false; tx.set(mark, {at: Date.now()}); return true; });
    if (!ok) return;
    const c = await ctx();
    await deliver('loginFail', supers(c), {cat: cat || '', ref: ref || '', page: 'loginIssues'}, {c});
  }

  // ---------- every 30 minutes ----------
  // 1) people whose quiet hours have ended get one alert for what came in meanwhile
  async function sendLater(c) {
    const q = await db.collection('notifs').where('push', '==', 'later').limit(500).get();
    const by = {}; q.docs.forEach(d => (by[d.data().to] = by[d.data().to] || []).push(d));
    const m = minuteNow(); let sent = 0;
    for (const [uid, docs] of Object.entries(by)) {
      const u = c.byId[uid];
      if (u && K.inQuiet(K.quietOf(u), m)) continue;
      const unread = docs.filter(d => !d.data().read);
      if (u && unread.length) {
        const w = W(u.lang), one = unread.length === 1 ? unread[0].data() : null;
        await sendPush(c, uid, one ? text(c, one, u.lang) : fill(w.nf_summary || '', {n: unread.length}), one ? urlOf(u, one.data) : `/${appOf(u)}/`).catch(e => console.warn('later push', uid, e.message));
        sent++;
      }
      const b = db.batch(); docs.forEach(d => b.update(d.ref, {push: 'done'})); await b.commit();
    }
    return sent;
  }
  // 2) once each morning (Settings > 通知, 07:00 unless changed): today's work, work that went past its last day
  //    yesterday, how much is waiting to be checked, and the SMS balance
  async function morning(c, opts = {}) {
    const day = today(), yday = dayAdd(day, -1);
    if (!opts.force) {
      const at0 = K.mins(c.cfg.morning || K.DEFAULTS.morning), at = at0 == null ? null : Math.min(12 * 60, Math.max(4 * 60, at0)), m = minuteNow();
      if (at == null || m < at || m >= at + 180) return 'not now';
      const ok = await db.runTransaction(async tx => { const r = db.doc(`notifMarks/morning-${day}`), s = await tx.get(r), d = s.exists ? s.data() : null;
        if (d && (d.done || Date.now() - (d.at || 0) < 10 * 60e3)) return false;   // sent, or another run is at it
        tx.set(r, {at: Date.now(), done: false}); return true; });
      if (!ok) return 'done already';
    }
    const res = await morningSend(c, opts, day, yday);
    if (!opts.force) await db.doc(`notifMarks/morning-${day}`).set({done: true, doneAt: Date.now()}, {merge: true});
    return res;
  }
  async function morningSend(c, opts, day, yday) {
    const open = (await db.collection('tasks').where('status', 'in', OPEN).get()).docs.map(d => ({id: d.id, ...d.data()})).filter(x => !x.deleted);
    const count = {};
    for (const tk of open) {
      const last = tk.due && tk.due > tk.date ? tk.due : tk.date;
      if (tk.date <= day && last >= day) for (const u of tk.assignees || []) count[u] = (count[u] || 0) + 1;
      if (last === yday) await deliver('taskOverdue', [...(tk.assignees || []), ...managersOf(c, sitesOf(tk)), ...mgmtFor(c, tk)], (u, c2) => taskData(tk.id, tk, may(c2, u, 'assign') ? 'task' : 'work'), {c, key: `to_${tk.id}_${yday}`});
    }
    for (const [uid, n] of Object.entries(count)) await deliver('todayWork', [uid], u => ({n, page: MGMT.includes(u.role) ? 'tasks' : 'home'}), {c, key: `tw_${day}`});
    const sent = (await db.collection('tasks').where('status', '==', 'submitted').get()).docs.map(d => d.data()).filter(x => !x.deleted);
    for (const u of active(c)) {
      let n = 0;
      if (u.role === 'manager') n = sent.filter(tk => !(u.sites || []).length || sitesOf(tk).some(s => u.sites.includes(s))).length;
      else if (MGMT.includes(u.role)) n = sent.filter(tk => c.cfg.mgmtAll || tk.by === u.id).length;
      if (n) await deliver('reviewWaiting', [u.id], {n, page: 'tasks', params: {tab: 'submitted', range: 'quarter'}}, {c, key: `rw_${day}`});
    }
    if (opts.smsBalance) {
      const bal = await opts.smsBalance().catch(() => null), lim = Number(c.cfg.smsLowAt ?? K.DEFAULTS.smsLowAt);
      if (bal && isFinite(bal.balance) && bal.balance < lim) await deliver('smsLow', supers(c), {n: bal.balance.toFixed(2), u: bal.currency || 'USD', page: 'loginIssues'}, {c, key: `sl_${day}`});
    }
    return 'sent';
  }
  async function tick(opts) { const c = await ctx(true); const later = await sendLater(c); const m = await morning(c, opts); return {later, morning: m}; }

  return {deliver, onNotice, onTask, translateNote, onTaskMsg, onTaskMsgReact, onTaskMsgEdit, translateFor, onDmMsg, onDmMsgEdit, onDmMsgReact, onProblem, onReview, onMeasure, onRain, onAnnounce, onPost, onStockMove, onLoginTrouble, tick, morning, sendLater, text, ctx, _t: {today, minuteNow, urlOf}};
};
