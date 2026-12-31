// The server puts the link of an uploaded photo or video onto its rain gauge reading (functions/rainphotos.js), with a pretend database and storage.
const mk = require('../../functions/rainphotos.js');
let bad = 0; const ok = (n, c) => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', n); };
const recs = {}, files = new Set(); let writes = 0, waits = 0, onWait = () => {}, clash = null;
const put = (o, k, v) => { const p = k.split('.'); let x = o; while (p.length > 1) x = x[p.shift()]; x[p[0]] = v; };
const snap = id => ({id, data: () => recs[id] && JSON.parse(JSON.stringify(recs[id]))});
const db = {doc: p => ({id: p.slice(6), get: async () => snap(p.slice(6))}),
  collection: () => ({where: (f, op, v) => ({get: async () => ({docs: Object.keys(recs).filter(i => recs[i][f] >= v).map(snap)})})}),
  runTransaction: async f => { if (clash) { clash(); clash = null; } return f({get: r => r.get(), update: (r, u) => { writes++; for (const k in u) put(recs[r.id], k, u[k]); }}); }};
const bucket = {file: path => ({path, exists: async () => [files.has(path)]})};
const P = mk({db, bucket, urlOf: async f => 'https://x/' + f.path, wait: async () => { waits++; onWait(); }});
const ph = (id, n, o = {}) => ({url: '', path: `photos/2026/rains/${id}/${n}.jpg`, at: 1, by: 'w', ...o});
(async () => {
  recs.a = {d: '2026-12-31', mm: 5, photos: {p1: ph('a', 'p1')}, video: {id: 'v1', url: '', path: 'videos/2026/rains/a/v1.mp4'}};
  onWait = () => { if (waits === 2) files.add('photos/2026/rains/a/p1.jpg'); if (waits === 4) files.add('videos/2026/rains/a/v1.mp4'); };
  ok('both links go in when the files arrive', await P.onWrite('a', null, recs.a) === 2 && /p1\.jpg$/.test(recs.a.photos.p1.url) && /v1\.mp4$/.test(recs.a.video.url) && recs.a.mm === 5 && recs.a.photos.p1.by === 'w');
  ok('it stops looking then', waits === 4);
  onWait = () => {}; waits = 0;
  ok('nothing to do for a reading without photos', await P.onWrite('b', null, {mm: 1}) === 0 && waits === 0);
  recs.c = {d: '2026-12-31', photos: {p1: ph('c', 'p1')}};
  ok('a later change of the same reading does not start it again', await P.onWrite('c', recs.c, {...recs.c, emptied: true}) === 0 && waits === 0);
  ok('a file that does not come: gives up, writes nothing', await P.onWrite('c', null, recs.c) === 0 && waits === 8 && recs.c.photos.p1.url === '');
  files.add('photos/2026/rains/c/p1.jpg'); clash = () => { recs.c.photos.p1.url = 'phone'; }; writes = 0;
  await P.link('c'); ok('the phone was first: its link stays', recs.c.photos.p1.url === 'phone' && writes === 0);
  recs.d = {d: '2026-12-31', photos: {p1: ph('d', 'p1')}}; files.add('photos/2026/rains/d/p1.jpg'); clash = () => { delete recs.d.photos.p1; };
  await P.link('d'); ok('a photo taken away meanwhile does not come back', !recs.d.photos.p1);
  ok('a path of another record is left alone', mk.waiting('e', {photos: {p: ph('a', 'p1'), q: {url: '', path: 'photos/2026/tasks/e/q.jpg'}}}).length === 0);
  recs.f = {d: '2026-12-30', photos: {p1: ph('f', 'p1')}}; recs.g = {d: '2026-12-01', photos: {p1: ph('g', 'p1')}}; recs.h = {d: '2026-12-31', deleted: true, photos: {p1: ph('h', 'p1')}};
  for (const i of 'fgh') files.add(`photos/2026/rains/${i}/p1.jpg`);
  ok('every hour: the last 14 days, not deleted ones', await P.sweep(Date.parse('2026-12-31T10:00:00Z')) === 1 && recs.f.photos.p1.url && !recs.g.photos.p1.url && !recs.h.photos.p1.url);
  console.log(bad ? bad + ' FAILED' : 'rain photos ok'); process.exit(bad ? 1 : 0);
})();
