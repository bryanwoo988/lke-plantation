// Cloud Functions: login by SMS code (Twilio Verify) and saving people (phone number + name + role).
// Secrets are set by the owner with the Firebase CLI, never written in code or chat:
//   firebase functions:secrets:set TWILIO_ACCOUNT_SID
//   firebase functions:secrets:set TWILIO_AUTH_TOKEN
//   firebase functions:secrets:set TWILIO_VERIFY_SID
//   firebase functions:secrets:set SUPERADMIN_PHONE     (the owner's own number, e.g. +60123456789)
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {onDocumentCreated, onDocumentUpdated, onDocumentWritten} = require('firebase-functions/v2/firestore');
const {getMessaging} = require('firebase-admin/messaging');
const {onSchedule} = require('firebase-functions/v2/scheduler');
const {setGlobalOptions} = require('firebase-functions/v2');
const {defineSecret} = require('firebase-functions/params');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
const {getAuth} = require('firebase-admin/auth');

initializeApp();
const db = getFirestore();
const N = require('./notify.js')({db, FieldValue, getMessaging});
const Y = require('./yield.js')({db, FieldValue});
const RC = require('./rainclaims.js')({db, getAuth});
const ST = require('./stock.js')({db, FieldValue});
setGlobalOptions({region: 'asia-southeast1', maxInstances: 5});

const TWILIO_ACCOUNT_SID = defineSecret('TWILIO_ACCOUNT_SID');
const TWILIO_AUTH_TOKEN = defineSecret('TWILIO_AUTH_TOKEN');
const TWILIO_VERIFY_SID = defineSecret('TWILIO_VERIFY_SID');
const SUPERADMIN_PHONE = defineSecret('SUPERADMIN_PHONE');
const twilioSecrets = [TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SID, SUPERADMIN_PHONE];

const ROLES = ['superadmin', 'management', 'manager', 'worker'];
const fail = (code, msg) => { throw new HttpsError('failed-precondition', msg || code, {code}); };
const isE164 = p => typeof p === 'string' && /^\+\d{8,15}$/.test(p);

async function twilio(path, form) {
  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID.value()}:${TWILIO_AUTH_TOKEN.value()}`).toString('base64');
  let r;
  try {
    r = await fetch(`https://verify.twilio.com/v2/Services/${TWILIO_VERIFY_SID.value()}/${path}`, {
      method: 'POST', headers: {Authorization: 'Basic ' + auth, 'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(15000),
    });
  } catch (e) { return {status: 0, body: {message: String(e.message || e).slice(0, 200)}}; }
  const j = await r.json().catch(() => ({}));
  return {status: r.status, body: j};
}

// When Twilio refuses to send or check a code: sort the error into a plain category, keep a record
// (Management app > Login problems, Super Admin) and give the phone a short code to tell management.
function twilioCat(status, code) {
  if (!status) return 'down';
  if (status >= 500) return 'down';
  if ([20003].includes(code)) return 'auth';
  if ([20005, 20008, 10001, 21608].includes(code)) return 'account';
  if ([20404].includes(code)) return 'service';
  if ([60200, 60205, 21211, 21614, 21612, 21408].includes(code)) return 'number';
  if ([60410, 60605, 60220, 60214, 60224].includes(code)) return 'blocked';
  if ([60203, 60202, 20429].includes(code) || status === 429) return 'rate';
  return 'other';
}
const maskPhone = p => String(p || '').replace(/^(\+\d{2,4})\d*(\d{4})$/, '$1 ****$2');
async function smsTrouble(step, phone, r) {
  const code = r.body && r.body.code ? Number(r.body.code) : null, cat = twilioCat(r.status, code);
  const ref = 'T' + (code || r.status || 0);
  console.error('twilio', step, r.status, code, cat);
  try {
    await db.collection('loginIssues').add({at: Date.now(), step, phone: maskPhone(phone), status: r.status || 0, code, cat, ref,
      msg: String((r.body && r.body.message) || '').slice(0, 300)});
  } catch (e) { console.error('loginIssues write', e.message || e); }
  await N.onLoginTrouble(cat, ref).catch(e => console.error('loginFail notice', e.message || e));
  throw new HttpsError('internal', 'sms', {code: 'sms', ref});
}

// Finds the person for a phone number. The very first login of the owner's number (SUPERADMIN_PHONE)
// creates the Super Admin, but only while nobody is registered yet.
async function personFor(phone) {
  const p = await db.doc(`phones/${phone}`).get();
  if (p.exists) {
    const u = await db.doc(`users/${p.data().uid}`).get();
    return u.exists && u.data().active ? {uid: u.id, ...u.data()} : null;
  }
  if (phone === SUPERADMIN_PHONE.value().trim()) {
    const any = await db.collection('users').limit(1).get();
    if (any.empty) return {uid: null, bootstrap: true, role: 'superadmin', name: '超级管理员', phone};
  }
  return null;
}

// At most 5 codes per number per 15 minutes (each SMS costs money).
async function rateLimit(phone) {
  const ref = db.doc(`rate/${phone}`), now = Date.now();
  await db.runTransaction(async tx => {
    const s = await tx.get(ref);
    const recent = (s.exists ? s.data().t : []).filter(x => now - x < 15 * 60e3);
    if (recent.length >= 5) fail('too-many');
    tx.set(ref, {t: [...recent, now]});
  });
}

exports.sendCode = onCall({secrets: twilioSecrets}, async req => {
  const phone = req.data && req.data.phone;
  if (!isE164(phone)) fail('bad-phone');
  if (!await personFor(phone)) fail('not-registered');
  await rateLimit(phone);
  const r = await twilio('Verifications', {To: phone, Channel: 'sms'});
  if (r.status === 429 && Number(r.body.code) === 60203) fail('too-many');
  if (!r.status || r.status >= 400) await smsTrouble('send', phone, r);
  return {ok: true};
});

exports.verifyCode = onCall({secrets: twilioSecrets}, async req => {
  const {phone, code} = req.data || {};
  if (!isE164(phone)) fail('bad-phone');
  if (!/^\d{4,10}$/.test(String(code || ''))) fail('bad-code');
  const person = await personFor(phone);
  if (!person) fail('not-registered');
  const r = await twilio('VerificationCheck', {To: phone, Code: String(code)});
  if (r.status === 429 && Number(r.body.code) === 60202) fail('too-many');
  if (r.status === 404 || (r.status && r.status < 400 && r.body.status !== 'approved')) fail('bad-code');
  if (!r.status || r.status >= 400) await smsTrouble('check', phone, r);
  let uid = person.uid;
  if (person.bootstrap) {
    uid = db.collection('users').doc().id;
    const b = db.batch();
    b.set(db.doc(`users/${uid}`), {name: person.name, role: 'superadmin', active: true, lang: 'zh-Hans', createdAt: FieldValue.serverTimestamp()});
    b.set(db.doc(`contacts/${uid}`), {phone});
    b.set(db.doc(`phones/${phone}`), {uid});
    await b.commit();
  }
  // the app itself records each login (with time and GPS when the phone allows), so nothing is written here
  let token;
  try { token = await getAuth().createCustomToken(uid); }
  catch (e) { console.error('createCustomToken', e.code || '', e.message || e); throw new HttpsError('internal', 'token', {code: 'token'}); }
  return {token};
});

const LANGS = ['zh-Hans', 'zh-Hant', 'en', 'ms', 'my', 'id', 'vi', 'th', 'km', 'bn', 'ne'];
// who may give which role. Super Admin: any. Management: manager and worker.
// Manager: worker only, and only when settings/app.managersCanAddWorkers is on.
async function giver(req) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  const me = (await db.doc(`users/${req.auth.uid}`).get()).data();
  if (!me || !me.active) throw new HttpsError('permission-denied', 'role');
  const settings = (await db.doc('settings/app').get()).data() || {};
  const may = {
    superadmin: ROLES,
    management: ['manager', 'worker'],
    manager: settings.managersCanAddWorkers ? ['worker'] : [],
  }[me.role] || [];
  return {me, may, settings};
}

// A manager with only some sites may change a worker only when every site of that worker is one of theirs
// (a worker on all sites, an empty list, is not theirs to change). Management and up are not limited.
const inMySites = (me, u) => {
  const mine = me.sites || [];
  if (me.role !== 'manager' || !mine.length) return true;
  const theirs = u.sites || [];
  return theirs.length > 0 && theirs.every(x => mine.includes(x));
};
// a merge write keeps old keys of a map; a key that is no longer set is removed on purpose
const permMap = (next, prev) => {
  const out = {...next};
  for (const k of Object.keys(prev || {})) if (!(k in out)) out[k] = FieldValue.delete();
  return out;
};

// A custom role's own permissions are copied onto each person who has it (users/{uid}.rolePerms),
// so the database rules can check them; only true/false values of known permissions are kept.
const PERM_KEYS_ALL = ['people', 'trees', 'importTrees', 'loginIssues', 'assign', 'review', 'problems', 'stock', 'measure', 'reports', 'map', 'audit', 'settings', 'contact'];
const rolePermsOf = (settings, roleId, prev) => {
  const r = roleId && (settings.roles || []).find(x => x && x.id === roleId);
  const next = {};
  if (r && r.perms) for (const k of PERM_KEYS_ALL) if (typeof r.perms[k] === 'boolean') next[k] = r.perms[k];
  return permMap(next, prev);
};

// Save a person (new or changed). Phone numbers are kept unique through phones/{phone}.
exports.saveUser = onCall(async req => {
  const {me, may, settings} = await giver(req);
  const {uid, name, phone, role, roleId = null, lang = 'zh-Hans', active = true, sites = [], permOver} = req.data || {};
  const PERM_KEYS = ['people', 'trees', 'importTrees', 'loginIssues', 'assign', 'review', 'problems', 'stock', 'measure', 'reports', 'map', 'audit', 'settings', 'contact'];
  if (permOver !== undefined) {
    if (!['superadmin', 'management'].includes(me.role)) throw new HttpsError('permission-denied', 'perms');
    if (!permOver || typeof permOver !== 'object' || Array.isArray(permOver) || Object.entries(permOver).some(([k, v]) => !PERM_KEYS.includes(k) || typeof v !== 'boolean')) fail('bad-perms');
    // login trouble records are Super Admin's own page; only Super Admin may hand it to someone
    if (me.role !== 'superadmin' && 'loginIssues' in permOver) throw new HttpsError('permission-denied', 'perms');
  }
  if (!name || !String(name).trim() || String(name).length > 80) fail('bad-name');
  if (!isE164(phone)) fail('bad-phone');
  if (!ROLES.includes(role) || !may.includes(role)) throw new HttpsError('permission-denied', 'role');
  if (roleId && !(settings.roles || []).some(r => r.id === roleId && r.base === role)) fail('bad-role');
  if (!LANGS.includes(lang)) fail('bad-lang');
  if (!Array.isArray(sites) || sites.length > 50 || sites.some(x => typeof x !== 'string' || x.length > 10)) fail('bad-sites');
  // a manager may only put workers on their own sites
  // (an empty list means all sites; a manager who has only some sites can't give "all")
  const mine = me.sites || [];
  if (me.role === 'manager' && mine.length && (!sites.length || sites.some(x => !mine.includes(x)))) throw new HttpsError('permission-denied', 'role');
  if (uid === req.auth.uid) throw new HttpsError('permission-denied', 'self');

  const id = uid || db.collection('users').doc().id;
  await db.runTransaction(async tx => {
    const old = uid ? await tx.get(db.doc(`users/${uid}`)) : null;
    const oldC = uid ? await tx.get(db.doc(`contacts/${uid}`)) : null;
    if (uid && !old.exists) fail('no-user');
    if (old && !may.includes(old.data().role)) throw new HttpsError('permission-denied', 'role');
    // a manager with some sites may only change workers who are on their sites alone
    if (old && !inMySites(me, old.data())) throw new HttpsError('permission-denied', 'role');
    const taken = await tx.get(db.doc(`phones/${phone}`));
    if (taken.exists && taken.data().uid !== id) fail('phone-used');
    // names are changed only by management and up (Bryan's rule)
    const keepName = old && me.role === 'manager' ? old.data().name : String(name).trim();
    const oldPhone = old ? (oldC && oldC.exists && oldC.data().phone) || old.data().phone : null;
    if (oldPhone && oldPhone !== phone) tx.delete(db.doc(`phones/${oldPhone}`));
    tx.set(db.doc(`phones/${phone}`), {uid: id});
    // the number is kept in contacts/{id}, which only some people may read (see firestore.rules)
    tx.set(db.doc(`contacts/${id}`), {phone});
    tx.set(db.doc(`users/${id}`), {name: keepName, phone: FieldValue.delete(), role, roleId: roleId || null, lang, active: !!active, sites,
      rolePerms: rolePermsOf(settings, roleId, old && old.data().rolePerms),
      ...(permOver !== undefined ? {permOver: permMap(role === 'superadmin' ? {} : role === 'worker' ? (typeof permOver.map === 'boolean' ? {map: permOver.map} : {}) : permOver, old && old.data().permOver)} : {}),
      ...(old ? {} : {createdAt: Date.now(), createdBy: req.auth.uid}),
      updatedAt: Date.now(), updatedBy: req.auth.uid, deleted: FieldValue.delete()}, {merge: true});
  });
  if (!active) await getAuth().revokeRefreshTokens(id).catch(() => {});
  return {uid: id};
});

// Remove a person: frees the phone number and signs them out everywhere. Their past work stays, under their name.
exports.deleteUser = onCall(async req => {
  const {me, may} = await giver(req);
  const uid = req.data && req.data.uid;
  if (!uid || uid === req.auth.uid) throw new HttpsError('permission-denied', 'self');
  const ref = db.doc(`users/${uid}`), u = await ref.get();
  if (!u.exists) fail('no-user');
  if (!may.includes(u.data().role)) throw new HttpsError('permission-denied', 'role');
  if (!inMySites(me, u.data())) throw new HttpsError('permission-denied', 'role');
  const c = await db.doc(`contacts/${uid}`).get();
  const ph = (c.exists && c.data().phone) || u.data().phone;
  const b = db.batch();
  if (ph) b.delete(db.doc(`phones/${ph}`));
  b.delete(db.doc(`contacts/${uid}`));
  b.set(ref, {active: false, deleted: true, pushTokens: [], phone: FieldValue.delete(), updatedAt: Date.now(), updatedBy: req.auth.uid}, {merge: true});
  await b.commit();
  await getAuth().revokeRefreshTokens(uid).catch(() => {});
  return {ok: true};
});

// ---------- notices and phone alerts (notify.js) ----------
// A new notice: the phone is alerted when the notice says so (not in quiet hours, not switched off by the person).
// A worker on a task says they were sent somewhere else (Bryan 12-18): the one who gave the work out did not know.
// Their part goes on in a new task at the new place (same dates, the type they pick), linked both ways. What they
// already did stays on the old task, which they leave. Their running timer there stops; on block work a new one
// starts at the new place, with the GPS read when they pressed. They may send it for checking; a manager finishes it.
exports.moveWork = onCall(async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  const uid = req.auth.uid, d = req.data || {};
  const str = (x, n) => typeof x === 'string' && x.length > 0 && x.length <= n;
  if (!str(d.task, 40) || !str(d.site, 10) || !str(d.type, 40) || !['tree', 'block'].includes(d.kind)) fail('bad-input');
  if (d.block != null && !str(d.block, 60)) fail('bad-input');
  const num = x => typeof x === 'number' && isFinite(x);
  const g = d.gps && num(d.gps.lat) && num(d.gps.lng) ? {lat: +d.gps.lat.toFixed(7), lng: +d.gps.lng.toFixed(7), acc: Math.round(num(d.gps.acc) ? d.gps.acc : 0), at: Date.now()} : null;
  const where = w => w && typeof w === 'object' && (w.block == null || str(w.block, 60)) ? {block: w.block || null, inside: !!w.inside, dist: num(w.dist) ? Math.round(w.dist) : 0} : null;
  const gpsErr = ['denied', 'timeout', 'unavailable', 'nogps'].includes(d.gpsErr) ? d.gpsErr : 'nogps';
  const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
  const [me, site, blk] = await Promise.all([db.doc(`users/${uid}`).get(), db.doc(`sites/${d.site}`).get(), d.block ? db.doc(`blocks/${d.block}`).get() : null]);
  if (!me.exists || me.data().active === false || me.data().deleted) throw new HttpsError('permission-denied', 'user');
  if (!site.exists || site.data().deleted) fail('bad-site');
  if (blk && (!blk.exists || blk.data().site !== d.site || blk.data().deleted)) fail('bad-block');
  const ref = db.doc(`tasks/${d.task}`), nref = db.collection('tasks').doc(), now = Date.now(), name = me.data().name || '';
  const rows = await db.collection('taskEntries').where('task', '==', d.task).where('by', '==', uid).get();
  await db.runTransaction(async tx => {
    const s = await tx.get(ref);
    if (!s.exists) fail('no-task');
    const a = s.data(), sites = Array.isArray(a.sites) && a.sites.length ? a.sites : [a.site];
    if (!(a.assignees || []).includes(uid)) throw new HttpsError('permission-denied', 'not-on-task');
    if (!['todo', 'doing', 'returned'].includes(a.status)) fail('task-closed');
    if (sites.length === 1 && sites[0] === d.site && (a.block || null) === (d.block || null) && a.type === d.type) fail('same-place');
    const due = a.due && a.due > a.date ? a.due : a.date, same = a.type === d.type;
    // their open timers on the old task end here
    const sess = {};
    for (const [sid, x] of Object.entries(a.sessions || {})) if (x && x.by === uid && !x.endAt) sess[sid] = {endAt: now, endGps: g, endBlock: where(d.endWhere), movedOut: true, ...(g ? {} : {endGpsErr: gpsErr})};
    const nw = {type: d.type, kind: d.kind, site: d.site, sites: [d.site], block: d.block || null, date: today, ...(due > today ? {due} : {}), assignees: [uid],
      planTrees: [], note: a.note || '', plan: same ? a.plan || {} : {}, showRecipe: same ? !!a.showRecipe : false, workerFinish: true,
      by: a.by || null, byName: a.byName || '', status: d.kind === 'block' ? 'doing' : 'todo', entries: {}, sessions: {}, values: {}, treeIds: [],
      doneBy: d.kind === 'block' ? [uid] : [], returnedCount: 0, createdAt: now, updatedAt: now, updatedBy: uid,
      movedFrom: {task: d.task, site: sites[0] || null, sites, block: a.block || null, type: a.type, by: uid, name, at: now, trees: rows.size},
      moveGps: g, moveWhere: where(d.where), ...(g ? {} : {moveGpsErr: gpsErr}), ...(d.kind === 'tree' ? {entSub: true, agg: {v: 1, chk: [], cnt: {}, ud: {}}} : {})};
    if (same && Array.isArray(a.mats) && a.mats.length) { nw.mats = a.mats; nw.matsEach = a.matsEach || 'day'; if (a.rounds) nw.rounds = a.rounds; }
    if (d.kind === 'block') nw.sessions = {[`m${now.toString(36)}`]: {by: uid, startAt: now, startGps: g, startBlock: where(d.where), movedIn: true, ...(g ? {} : {startGpsErr: gpsErr})}};
    tx.set(nref, nw);
    tx.set(ref, {assignees: FieldValue.arrayRemove(uid), sessions: sess, updatedAt: now, updatedBy: uid,
      moves: FieldValue.arrayUnion({by: uid, name, at: now, to: nref.id, site: d.site, block: d.block || null, type: d.type, trees: rows.size})}, {merge: true});
  });
  return {id: nref.id};
});

// A manager reminds the workers of a task with a short message of their own (Bryan 12-18), e.g. "remember to press
// start in the app". Always reaches the phone (must, also in quiet hours). The same worker at most once in 10 minutes.
// The task keeps a line of it for its history.
exports.remindWork = onCall(async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  const uid = req.auth.uid, d = req.data || {};
  const msg = typeof d.text === 'string' ? d.text.trim() : '';
  if (typeof d.task !== 'string' || !d.task || d.task.length > 40 || !msg || msg.length > 200 || !Array.isArray(d.to) || !d.to.length || d.to.length > 50) fail('bad-input');
  const [meS, tkS, setS] = await Promise.all([db.doc(`users/${uid}`).get(), db.doc(`tasks/${d.task}`).get(), db.doc('settings/app').get()]);
  const me = meS.data();
  if (!me || me.active === false || me.deleted || !['superadmin', 'management', 'manager'].includes(me.role)) throw new HttpsError('permission-denied', 'role');
  if (me.role !== 'superadmin') {   // the same "give out work" permission as the app (a person's own switch first)
    const over = (me.permOver || {}).assign, rp = (me.rolePerms || {}).assign, table = ((setS.data() || {}).perms || {}).assign;
    const ok = over != null ? over : rp != null ? rp : Array.isArray(table) ? table.includes(me.role) : true;
    if (!ok) throw new HttpsError('permission-denied', 'perm');
  }
  if (!tkS.exists) fail('no-task');
  const tk = tkS.data(), sites = Array.isArray(tk.sites) && tk.sites.length ? tk.sites : [tk.site];
  if (!['todo', 'doing', 'returned'].includes(tk.status)) fail('task-closed');
  if (me.role === 'manager' && (me.sites || []).length && tk.by !== uid && !sites.some(x => me.sites.includes(x))) throw new HttpsError('permission-denied', 'site');
  const now = Date.now(), last = {};
  for (const r of tk.reminds || []) for (const x of r.to || []) last[x] = Math.max(last[x] || 0, r.at || 0);
  const want = [...new Set(d.to)].filter(x => (tk.assignees || []).includes(x) && x !== uid);
  const soon = want.filter(x => now - (last[x] || 0) < 10 * 60e3), to = want.filter(x => !soon.includes(x));
  if (to.length) {
    // in each worker's own language, kept with the line and used in the phone notice (Bryan 12-19)
    const c = await N.ctx(), langs = to.map(x => (c.byId[x] || {}).lang).filter(Boolean);
    let tr = {}, src = '';
    try { ({tr, src} = await require('./translate.js').many(msg, langs)); } catch (e) { console.warn('translate remind', d.task, String(e && e.message || e).slice(0, 300)); }
    await tkS.ref.update({reminds: FieldValue.arrayUnion({by: uid, name: me.name || '', at: now, to, text: msg, tr, src: src || ''})});
    await N.deliver('remind', to, u => ({typeId: tk.type || '', msg: tr[(u && u.lang) || ''] || msg, page: 'work', params: {id: d.task}}), {c, from: uid, key: `rm_${d.task}_${now}`, loud: true});
  }
  return {sent: to, soon};
});

exports.pushNotice = onDocumentCreated('notifs/{id}', async ev => { await N.onNotice(ev.data && ev.data.data()); });
const both = ev => [ev.params.id, ev.data.before.exists ? ev.data.before.data() : null, ev.data.after.exists ? ev.data.after.data() : null];
exports.noticeTasks = onDocumentWritten('tasks/{id}', ev => { const [id, b, a] = both(ev); return Promise.all([N.onTask(id, b, a), N.translateNote(id, b, a), Y.onTask(id, b, a)]); });
// tying and harvest per tree and month, for the map (yield.js)
exports.yieldRows = onDocumentWritten('taskEntries/{id}', ev => { const [, b, a] = both(ev); return Y.onEntry(b, a); });
// who may put photos and videos with a rain gauge reading: written onto each person's sign-in (rainclaims.js)
exports.rainClaimsList = onDocumentWritten('access/{list}', ev => { const [, b, a] = both(ev); return ['rainLog', 'rainEdit', 'soil', 'soilEdit'].includes(ev.params.list) ? RC.onAccess(b, a) : null; });
// the server itself puts the photo and video of a reading onto the record once the file is up (rainphotos.js)
const rainPhotos = () => { const {getStorage, getDownloadURL} = require('firebase-admin/storage'); return require('./rainphotos.js')({db, bucket: getStorage().bucket(), urlOf: getDownloadURL}); };
exports.rainPhotoLinks = onDocumentWritten({document: 'rains/{id}', timeoutSeconds: 300}, ev => { const [, b, a] = both(ev); return rainPhotos().onWrite(ev.params.id, b, a); });
exports.rainClaim = onCall({timeoutSeconds: 30}, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  return {rain: await RC.set(req.auth.uid)};
});
// 「问我」: who may ask, today's limit, and Gemini (functions/ask.js). It reads only
const ASK = () => { const A = require('./ask.js'), {applicationDefault} = require('firebase-admin/app'), cred = ASK.cred = ASK.cred || applicationDefault();
  return ASK.one = ASK.one || A({db, FieldValue, fail, ai: A.gemini(process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT, async () => (await cred.getAccessToken()).access_token)}); };
exports.ask = onCall({timeoutSeconds: 60, memory: '256MiB'}, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  return ASK().run(req.auth.uid, req.data || {});
});
exports.rebuildYield = onCall({timeoutSeconds: 300, memory: '512MiB', maxInstances: 1}, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  const me = (await db.doc(`users/${req.auth.uid}`).get()).data();
  if (!me || me.active === false || !['superadmin', 'management'].includes(me.role)) throw new HttpsError('permission-denied', 'role');
  const done = await db.doc('settings/yieldMonths').get();
  if (done.exists && (done.data() || {}).v >= 3 && !(req.data && req.data.force)) return {already: true};   // v 2: worked out again once, after imported numbers were counted twice; v 3: with the days of tying and picking
  return Y.rebuild();
});
exports.noticeTaskMsgs = onDocumentCreated('taskMsgs/{id}', ev => N.onTaskMsg(ev.params.id, ev.data && ev.data.data()));
exports.noticeTaskMsgReacts = onDocumentUpdated({document: 'taskMsgs/{id}', memory: '512MiB', timeoutSeconds: 120}, ev => {
  const [id, b, a] = [ev.params.id, ev.data.before.data(), ev.data.after.data()];
  return Promise.all([N.onTaskMsgReact(id, b, a), N.onTaskMsgEdit(id, b, a), voiceFix(id, b, a), videoGone(id, b, a)]);
});
// private talk between two people (Bryan 12-19)
exports.noticeDmMsgs = onDocumentCreated('dmMsgs/{id}', ev => N.onDmMsg(ev.params.id, ev.data && ev.data.data()));
exports.noticeDmMsgEdits = onDocumentUpdated({document: 'dmMsgs/{id}', memory: '512MiB', timeoutSeconds: 120}, ev => {
  const [id, b, a] = [ev.params.id, ev.data.before.data(), ev.data.after.data()];
  return Promise.all([N.onDmMsgReact(id, b, a), N.onDmMsgEdit(id, b, a), voiceFix(id, b, a, 'dmMsgs'), videoGone(id, b, a)]);
});
// a video message deleted or expired: its file goes from Storage (the message stays, as "deleted" or "expired")
async function videoGone(id, b, a) {
  const p = b && b.video && b.video.path;
  if (!p || (a && !a.gone && a.video && a.video.path === p)) return;
  try { const {getStorage} = require('firebase-admin/storage'); await getStorage().bucket().file(p).delete({ignoreNotFound: true}); }
  catch (e) { console.warn('video delete', id, String(e && e.message || e).slice(0, 200)); }
}
// videos are kept 90 days (Bryan 12-19): every night the older ones are taken away; the message shows "video expired" (videos.js)
exports.expireVideos = onSchedule({schedule: 'every day 03:17', timeZone: 'Asia/Kuala_Lumpur', maxInstances: 1, timeoutSeconds: 540}, async () => {
  const {getStorage} = require('firebase-admin/storage');
  const n = await require('./videos.js').expire(db, getStorage().bucket());
  if (n) console.log('videos expired', n);
});
// weather of each garden from Open-Meteo, kept in our own database (weather.js). Every hour: a round does only what is due
// (forecast every 3 hours, ERA5 once a day, older years until all are in), so a failed round is made up an hour later
exports.weatherTick = onSchedule({schedule: '7 * * * *', timeZone: 'Asia/Kuala_Lumpur', maxInstances: 1, timeoutSeconds: 540, memory: '256MiB'}, async () => {
  await rainPhotos().sweep().then(n => { if (n) console.log('rain photos put on their readings', n); }).catch(e => console.warn('rain photos', String(e && e.message || e).slice(0, 200)));
  const r = await require('./weather.js')({db}).run({ms: 400e3});
  if (r.err) console.warn('weather', JSON.stringify(r)); else console.log('weather', JSON.stringify(r));
});
// a voice message whose file is up: make the copy every phone plays (voice.js); the phone's own file stays until then
async function voiceFix(id, b, a, col = 'taskMsgs') {
  const v = a && a.voice;
  if (!v || !v.url || !v.path || v.aac || a.gone || (b && b.voice && b.voice.url === v.url)) return;
  try {
    const {getStorage, getDownloadURL} = require('firebase-admin/storage');
    const out = await require('./voice.js').toAac(getStorage().bucket(), v.path, getDownloadURL);
    if (!out) return;
    const cur = (await db.doc(`${col}/${id}`).get()).data();
    if (!cur || cur.gone || !cur.voice || cur.voice.path !== v.path) return;   // deleted or changed meanwhile
    await db.doc(`${col}/${id}`).update(out.url ? {'voice.url': out.url, 'voice.path': out.path, 'voice.aac': true, 'voice.mime': 'audio/mp4'} : {'voice.aac': true});
  } catch (e) { console.warn('voice', id, String(e && e.message || e).slice(0, 300)); }
}
// "translate" under a message, for a language not done when it was sent
exports.translateMsg = onCall(async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'sign in');
  const me = (await db.doc(`users/${req.auth.uid}`).get()).data();
  if (!me || me.active === false || me.deleted) throw new HttpsError('permission-denied', 'no');
  const {id} = req.data || {}, lang = String((req.data || {}).lang || me.lang || ''), col = (req.data || {}).col === 'dmMsgs' ? 'dmMsgs' : 'taskMsgs';
  if (typeof id !== 'string' || !id || !LANGS.includes(lang)) fail('bad');
  try { return (await N.translateFor(id, lang, col, req.auth.uid)) || {t: '', src: ''}; }
  catch (e) { console.warn('translateMsg', String(e && e.message || e).slice(0, 300)); throw new HttpsError('unavailable', 'translate'); }
});
exports.noticeProblems = onDocumentWritten('problems/{id}', ev => N.onProblem(...both(ev)));
exports.noticeReviews = onDocumentWritten('reviews/{id}', ev => N.onReview(...both(ev)));
exports.noticeRain = onDocumentCreated('rains/{id}', ev => N.onRain(ev.params.id, ev.data && ev.data.data()));
exports.noticeMeasure = onDocumentWritten('measurements/{id}', ev => N.onMeasure(...both(ev)));
// the item's balance first (stock.js), then the low-stock notice, which reads it
exports.noticeStock = onDocumentWritten('stockMoves/{id}', async ev => { const [id, b, a] = both(ev); await ST.onMove(ev.id, b, a); return N.onStockMove(id, b, a); });
exports.rebuildStock = onCall({timeoutSeconds: 300, memory: '512MiB', maxInstances: 1}, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  const me = (await db.doc(`users/${req.auth.uid}`).get()).data();
  if (!me || me.active === false || !['superadmin', 'management'].includes(me.role)) throw new HttpsError('permission-denied', 'role');
  const done = await db.doc('settings/stockBal').get();
  if (done.exists && !(req.data && req.data.force)) return {already: true};
  return ST.rebuild();
});
exports.noticeNews = onDocumentCreated('announcements/{id}', ev => N.onAnnounce(ev.params.id, ev.data && ev.data.data()));
exports.noticePosts = onDocumentCreated('posts/{id}', ev => N.onPost(ev.params.id, ev.data && ev.data.data()));
// every 30 minutes: alerts held back in quiet hours, and once each morning the day's reminders
exports.noticeTick = onSchedule({schedule: 'every 30 minutes', timeZone: 'Asia/Kuala_Lumpur', secrets: twilioSecrets, maxInstances: 1},
  () => N.tick({smsBalance}).then(r => console.log('noticeTick', JSON.stringify(r))));

async function smsBalance() {
  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID.value()}:${TWILIO_AUTH_TOKEN.value()}`).toString('base64');
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID.value()}/Balance.json`, {headers: {Authorization: 'Basic ' + auth}, signal: AbortSignal.timeout(10000)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('balance ' + r.status), {status: r.status, code: j.code});
  return {balance: Number(j.balance), currency: j.currency || 'USD'};
}
// Twilio balance, for the Login problems page. Only people who may see that page.
exports.smsHealth = onCall({secrets: twilioSecrets}, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  const me = (await db.doc(`users/${req.auth.uid}`).get()).data();
  const over = me && me.permOver && me.permOver.loginIssues;
  if (!me || !me.active || !(me.role === 'superadmin' || over === true)) throw new HttpsError('permission-denied', 'perm');
  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID.value()}:${TWILIO_AUTH_TOKEN.value()}`).toString('base64');
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID.value()}/Balance.json`, {headers: {Authorization: 'Basic ' + auth}, signal: AbortSignal.timeout(10000)});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return {ok: false, status: r.status, code: j.code || null, cat: twilioCat(r.status, Number(j.code) || null)};
    return {ok: true, balance: Number(j.balance), currency: j.currency || 'USD'};
  } catch (e) { return {ok: false, status: 0, cat: 'down'}; }
});

// A phone reports a database list that stopped working (code and message only, no data), so the cause can be read
// in the function log (logs.yml). Signed-in people only; short fields; nothing is stored.
// (no smaller memory here: with the notice code the shared start-up no longer fits in 128 MB and the deploy failed)
exports.clientLog = onCall({maxInstances: 2}, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  const d = req.data || {}, s = (x, n) => String(x == null ? '' : x).slice(0, n);
  console.warn('clientLog', JSON.stringify({u: s(req.auth.uid, 6), what: s(d.what, 20), c: s(d.c, 30), code: s(d.code, 60), msg: s(d.msg, 300), page: s(d.page, 30), v: s(d.v, 12), ua: s(d.ua, 160)}));
  return {ok: true};
});

// When Super Admin changes or removes a custom role, everyone who has it gets the new permissions.
exports.syncRolePerms = onDocumentWritten('settings/app', async ev => {
  const before = (ev.data.before && ev.data.before.data()) || {}, after = (ev.data.after && ev.data.after.data()) || {};
  if (JSON.stringify(before.roles || []) === JSON.stringify(after.roles || [])) return;
  const users = await db.collection('users').where('roleId', '!=', null).get();
  const b = db.bulkWriter();
  for (const u of users.docs) {
    const d = u.data(), has = (after.roles || []).some(x => x && x.id === d.roleId);
    b.set(u.ref, {rolePerms: rolePermsOf(after, d.roleId, d.rolePerms), ...(has ? {} : {roleId: null})}, {merge: true});
  }
  await b.close();
});
