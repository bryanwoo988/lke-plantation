// Runs after each deploy: moves any phone number still kept in users/{id} into contacts/{id}
// (which only some people may read), then removes it from users/{id}. Safe to run again. Prints counts only.
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
(async () => {
  const users = await db.collection('users').get();
  let moved = 0, dropped = 0;
  for (const d of users.docs) {
    const u = d.data();
    if (!u.phone) continue;
    const b = db.batch();
    if (u.deleted) dropped++;
    else { b.set(db.doc(`contacts/${d.id}`), {phone: u.phone}, {merge: true}); moved++; }
    b.update(d.ref, {phone: FieldValue.delete()});
    await b.commit();
  }
  const c = (await db.collection('contacts').count().get()).data().count;
  console.log('users', users.size, 'moved', moved, 'removed from deleted people', dropped, 'contacts now', c);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
