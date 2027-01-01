// Who may put photos and videos with a rain gauge reading (Bryan 12-31: the same people who may fill in the figure, access/rainLog,
// and those who may change a reading, access/rainEdit).
// The storage rules can't read the database without an extra account permission, so the server writes the answer onto each
// person's sign-in instead (a custom claim, rain: true | false), and the storage rules read it there.
//   on in either list → yes; off in the list → no; not in the list → yes for the Super Admin only (as in firestore.rules).
//   A person who is switched off on the account (active false) → no.
// It is written when the list changes (onAccess) and when the app asks (set, from the rainClaim call: when someone was
// just switched on, or the mark on their sign-in is missing, as after this first went live).
module.exports = ({db, getAuth}) => {
  // soil readings (土壤, Bryan 01-01) get the same kind of mark, soil: true, from access/soil and access/soilEdit
  const LISTS = {rain: ['rainLog', 'rainEdit'], soil: ['soil', 'soilEdit']};
  async function wantAll(uid) {
    const names = Object.values(LISTS).flat();
    const [u, ...docs] = await Promise.all([db.doc(`users/${uid}`).get(), ...names.map(n => db.doc('access/' + n).get())]);
    const me = (u.exists && u.data()) || null, by = Object.fromEntries(names.map((n, i) => [n, docs[i]]));
    const out = {};
    for (const [k, l] of Object.entries(LISTS)) out[k] = !!me && me.active !== false && l.some(n => { const d = by[n], on = ((d.exists && d.data()) || {}).on || {}; return typeof on[uid] === 'boolean' ? on[uid] : me.role === 'superadmin'; });
    return out;
  }
  const want = async uid => (await wantAll(uid)).rain;
  async function set(uid) {
    if (!uid || /[\/]/.test(uid)) return null;
    const w = await wantAll(uid);
    let rec;
    try { rec = await getAuth().getUser(uid); } catch (e) { if (e && e.code === 'auth/user-not-found') return null; throw e; }
    const c = rec.customClaims || {};
    if (c.rain === w.rain && c.soil === w.soil) return w.rain;
    await getAuth().setCustomUserClaims(uid, {...c, rain: w.rain, soil: w.soil});   // other marks on the sign-in are kept
    return w.rain;
  }
  return {
    want, wantAll, set, LISTS,
    // a list changed: everyone whose entry changed
    async onAccess(b, a) {
      const ob = (b && b.on) || {}, oa = (a && a.on) || {};
      const ids = [...new Set([...Object.keys(ob), ...Object.keys(oa)])].filter(k => ob[k] !== oa[k]);
      for (const id of ids) await set(id).catch(e => console.warn('rainClaim', e.code || '', e.message || e));
      return ids.length;
    },
  };
};
