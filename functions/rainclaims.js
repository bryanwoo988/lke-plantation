// Who may put photos and videos with a rain gauge reading (Bryan 12-31: the same people who may fill in the figure, access/rainLog,
// and those who may change a reading, access/rainEdit).
// The storage rules can't read the database without an extra account permission, so the server writes the answer onto each
// person's sign-in instead (a custom claim, rain: true | false), and the storage rules read it there.
//   on in either list → yes; off in the list → no; not in the list → yes for the Super Admin only (as in firestore.rules).
//   A person who is switched off on the account (active false) → no.
// It is written when the list changes (onAccess) and when the app asks (set, from the rainClaim call: when someone was
// just switched on, or the mark on their sign-in is missing, as after this first went live).
module.exports = ({db, getAuth}) => {
  async function want(uid) {
    const [a, b, u] = await Promise.all([db.doc('access/rainLog').get(), db.doc('access/rainEdit').get(), db.doc(`users/${uid}`).get()]);
    const me = (u.exists && u.data()) || null;
    if (!me || me.active === false) return false;
    return [a, b].some(d => { const on = ((d.exists && d.data()) || {}).on || {}; return typeof on[uid] === 'boolean' ? on[uid] : me.role === 'superadmin'; });
  }
  async function set(uid) {
    if (!uid || /[\/]/.test(uid)) return null;
    const v = await want(uid);
    let rec;
    try { rec = await getAuth().getUser(uid); } catch (e) { if (e && e.code === 'auth/user-not-found') return null; throw e; }
    const c = rec.customClaims || {};
    if (c.rain === v) return v;
    await getAuth().setCustomUserClaims(uid, {...c, rain: v});   // other marks on the sign-in are kept
    return v;
  }
  return {
    want, set,
    // a list changed: everyone whose entry changed
    async onAccess(b, a) {
      const ob = (b && b.on) || {}, oa = (a && a.on) || {};
      const ids = [...new Set([...Object.keys(ob), ...Object.keys(oa)])].filter(k => ob[k] !== oa[k]);
      for (const id of ids) await set(id).catch(e => console.warn('rainClaim', e.code || '', e.message || e));
      return ids.length;
    },
  };
};
