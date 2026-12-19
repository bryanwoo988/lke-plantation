// Videos in chats (Bryan 12-19): kept 90 days, then the file is taken away and the message says "video expired".
const DAYS = 90;
async function expire(db, bucket, now = Date.now()) {
  const cut = now - DAYS * 864e5;
  let n = 0;
  for (const col of ['taskMsgs', 'dmMsgs']) {
    for (;;) {
      const qs = await db.collection(col).where('vd', '==', true).where('at', '<', cut).limit(200).get();
      if (qs.empty) break;
      for (const d of qs.docs) {
        const v = d.data().video || {};
        if (v.path) await bucket.file(v.path).delete({ignoreNotFound: true}).catch(e => console.warn('video expire', d.id, String(e && e.message || e).slice(0, 200)));
        await d.ref.update({vd: false, video: {exp: true, dur: v.dur || 0, at: now}});
        n++;
      }
      if (qs.size < 200) break;
    }
  }
  return n;
}
module.exports = {expire, DAYS};
