// Videos in chats (Bryan 12-19): kept 90 days, then the file is taken away and the message says so.
// 「保留」 (Bryan 01-01): a message with keep on it is skipped. The mark is read again inside the same transaction that
// marks the video gone, so a keep pressed while the clean-up runs still counts; anything in keep counts as kept.
const DAYS = 90;
const kept = x => x && x.keep !== undefined && x.keep !== null && x.keep !== false;
async function expire(db, bucket, now = Date.now()) {
  const cut = now - DAYS * 864e5;
  let n = 0;
  for (const col of ['taskMsgs', 'dmMsgs']) {
    let last = null;
    for (;;) {
      let q = db.collection(col).where('vd', '==', true).where('at', '<', cut).orderBy('at').limit(200);
      if (last) q = q.startAfter(last);
      const qs = await q.get();
      if (qs.empty) break;
      last = qs.docs[qs.docs.length - 1];
      for (const d of qs.docs) {
        if (kept(d.data())) continue;
        let path = '';
        try {
          const gone = await db.runTransaction(async tx => {
            const s = await tx.get(d.ref), x = s.exists ? s.data() : null;
            if (!x || x.vd !== true || !(x.at < cut) || kept(x)) return false;
            const v = x.video || {}; path = v.path || '';
            tx.update(d.ref, {vd: false, video: {exp: true, dur: v.dur || 0, at: now}});
            return true;
          });
          if (!gone) continue;
        } catch (e) { console.warn('video expire', d.id, String(e && e.message || e).slice(0, 200)); continue; }
        if (path) await bucket.file(path).delete({ignoreNotFound: true}).catch(e => console.warn('video file', d.id, String(e && e.message || e).slice(0, 200)));
        n++;
      }
      if (qs.size < 200) break;
    }
  }
  return n;
}
module.exports = {expire, DAYS, kept};
