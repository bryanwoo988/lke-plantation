// The photo or video of a rain gauge reading: the phone sends the file, and the server puts its link onto the reading (Bryan 12-31:
// a photo had arrived in 18 seconds but kept showing "uploading", because the app on that phone was closed before it wrote the link).
// The phone still writes the link when it can; whoever is first wins, and a link that is there is never changed here.
const PATH = /^(photos|videos)\/\d{4}\/rains\/([\w-]+)\/[\w~-]+\.(jpg|mp4|mov|webm)$/;
// files a reading still waits for: [{key: 'photos.<id>' | 'video', path}]. Only files that belong to this very reading
function waiting(id, d) {
  if (!d || d.deleted) return [];
  const ok = x => { const m = x && !x.url && PATH.exec(String(x.path || '')); return !!m && m[2] === id; };
  return Object.entries(d.photos || {}).filter(([k, p]) => /^[\w-]+$/.test(k) && ok(p)).map(([k, p]) => ({key: 'photos.' + k, path: p.path})).concat(ok(d.video) ? [{key: 'video', path: d.video.path}] : []);
}
module.exports = ({db, bucket, urlOf, wait = ms => new Promise(r => setTimeout(r, ms)), steps = [3, 5, 8, 15, 30, 45, 60, 60]}) => {
  const at = (d, key) => key === 'video' ? d.video : (d.photos || {})[key.slice(7)];
  // puts in the links of the files that are up; answers {done, left}
  async function link(id) {
    const ref = db.doc('rains/' + id), l = waiting(id, (await ref.get()).data()), out = {done: 0, left: 0};
    for (const w of l) {
      const f = bucket.file(w.path), [up] = await f.exists();
      if (!up) { out.left++; continue; }
      const url = await urlOf(f).catch(e => { console.warn('rain photo link', String(e && e.message || e).slice(0, 200)); return ''; });
      if (!url) { out.left++; continue; }
      // read again just before writing: the photo may have been taken away, or the phone may have written the link itself
      if (await db.runTransaction(async tx => { const d = (await tx.get(ref)).data(), x = d && at(d, w.key); if (!x || x.url || x.path !== w.path) return false; tx.update(ref, {[w.key + '.url']: url}); return true; })) out.done++;
    }
    return out;
  }
  return {
    waiting, link,
    // a reading was saved with a new photo: look for the file for about 4 minutes (what comes later is found by sweep)
    async onWrite(id, b, a) {
      const old = new Set(waiting(id, b).map(x => x.key)); if (!waiting(id, a).some(x => !old.has(x.key))) return 0;
      let n = 0;
      for (const s of steps) { await wait(s * 1000); const r = await link(id); n += r.done; if (!r.left) break; }
      return n;
    },
    // every hour: the readings of the last 14 days that still wait
    async sweep(now = Date.now()) {
      const from = new Date(now + 8 * 36e5 - 14 * 864e5).toISOString().slice(0, 10); let n = 0;
      for (const d of (await db.collection('rains').where('d', '>=', from).get()).docs) if (waiting(d.id, d.data()).length) n += (await link(d.id).catch(e => { console.warn('rain photo', String(e && e.message || e).slice(0, 200)); return {done: 0}; })).done;
      return n;
    },
  };
};
module.exports.waiting = waiting;
