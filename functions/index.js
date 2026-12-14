// Cloud Functions: login by SMS code (Twilio Verify) and saving people (phone number + name + role).
// Secrets are set by the owner with the Firebase CLI, never written in code or chat:
//   firebase functions:secrets:set TWILIO_ACCOUNT_SID
//   firebase functions:secrets:set TWILIO_AUTH_TOKEN
//   firebase functions:secrets:set TWILIO_VERIFY_SID
//   firebase functions:secrets:set SUPERADMIN_PHONE     (the owner's own number, e.g. +60123456789)
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {setGlobalOptions} = require('firebase-functions/v2');
const {defineSecret} = require('firebase-functions/params');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
const {getAuth} = require('firebase-admin/auth');

initializeApp();
const db = getFirestore();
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
  const r = await fetch(`https://verify.twilio.com/v2/Services/${TWILIO_VERIFY_SID.value()}/${path}`, {
    method: 'POST', headers: {Authorization: 'Basic ' + auth, 'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams(form).toString(),
  });
  const j = await r.json().catch(() => ({}));
  return {status: r.status, body: j};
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
    if (any.empty) return {uid: null, bootstrap: true, role: 'superadmin', name: 'Super Admin', phone};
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
  if (r.status === 429) fail('too-many');
  if (r.status >= 400) { console.error('twilio send', r.status, r.body.code); throw new HttpsError('internal', 'sms', {code: 'sms'}); }
  return {ok: true};
});

exports.verifyCode = onCall({secrets: twilioSecrets}, async req => {
  const {phone, code} = req.data || {};
  if (!isE164(phone)) fail('bad-phone');
  if (!/^\d{4,10}$/.test(String(code || ''))) fail('bad-code');
  const person = await personFor(phone);
  if (!person) fail('not-registered');
  const r = await twilio('VerificationCheck', {To: phone, Code: String(code)});
  if (r.status === 404 || r.body.status !== 'approved') fail('bad-code');
  let uid = person.uid;
  if (person.bootstrap) {
    uid = db.collection('users').doc().id;
    const b = db.batch();
    b.set(db.doc(`users/${uid}`), {name: person.name, phone, role: 'superadmin', active: true, lang: 'zh-Hans', createdAt: FieldValue.serverTimestamp()});
    b.set(db.doc(`phones/${phone}`), {uid});
    await b.commit();
  }
  await db.collection('logins').add({uid, phone, at: FieldValue.serverTimestamp()});
  const token = await getAuth().createCustomToken(uid);
  return {token};
});

// Save a person. Super Admin: any role. Management: manager and worker.
// Manager: worker only, and only when Super Admin turned on settings/app.managersCanAddWorkers.
exports.saveUser = onCall(async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'login');
  const me = (await db.doc(`users/${req.auth.uid}`).get()).data();
  if (!me || !me.active) throw new HttpsError('permission-denied', 'role');
  const {uid, name, phone, role, active = true, sites = []} = req.data || {};
  if (!name || !String(name).trim()) fail('bad-name');
  if (!isE164(phone)) fail('bad-phone');
  if (!ROLES.includes(role)) fail('bad-role');
  const settings = (await db.doc('settings/app').get()).data() || {};
  const may = {
    superadmin: ROLES,
    management: ['manager', 'worker'],
    manager: settings.managersCanAddWorkers ? ['worker'] : [],
  }[me.role] || [];
  if (!may.includes(role)) throw new HttpsError('permission-denied', 'role');

  const id = uid || db.collection('users').doc().id;
  await db.runTransaction(async tx => {
    const old = uid ? await tx.get(db.doc(`users/${uid}`)) : null;
    if (uid && !old.exists) fail('no-user');
    if (old && !may.includes(old.data().role)) throw new HttpsError('permission-denied', 'role');
    // names are changed only by management and up (Bryan's rule)
    const keepName = old && me.role === 'manager' ? old.data().name : String(name).trim();
    const taken = await tx.get(db.doc(`phones/${phone}`));
    if (taken.exists && taken.data().uid !== id) fail('phone-used');
    if (old && old.data().phone !== phone) tx.delete(db.doc(`phones/${old.data().phone}`));
    tx.set(db.doc(`phones/${phone}`), {uid: id});
    tx.set(db.doc(`users/${id}`), {name: keepName, phone, role, active: !!active, sites,
      updatedAt: FieldValue.serverTimestamp(), updatedBy: req.auth.uid}, {merge: true});
  });
  if (!active) await getAuth().revokeRefreshTokens(id).catch(() => {});
  return {uid: id};
});
