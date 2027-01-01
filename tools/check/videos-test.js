// The nightly clean-up of chat videos (functions/videos.js) with a pretend database and bucket: only test data, never real chats.
// Run: node tools/check/videos-test.js
const {expire} = require('../../functions/videos.js');
let bad = 0; const ok = (w, c) => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', w); };
const D = 864e5, NOW = Date.UTC(2027, 3, 1);
function world(msgs, {onTx} = {}) {
  const data = {taskMsgs: {}, dmMsgs: {}}, gone = [];
  for (const [col, id, x] of msgs) data[col][id] = JSON.parse(JSON.stringify(x));
  const ref = (col, id) => ({id, col, get: async () => ({exists: id in data[col], data: () => data[col][id]})});
  const db = {
    collection: col => {
      const q = {w: [], lim: 1e9, after: null,
        where(f, op, v) { this.w.push([f, op, v]); return this; }, orderBy() { return this; }, limit(n) { this.lim = n; return this; }, startAfter(d) { this.after = d; return this; },
        async get() {
          let l = Object.entries(data[col]).filter(([, x]) => this.w.every(([f, op, v]) => op === '==' ? x[f] === v : x[f] < v)).sort((a, b) => a[1].at - b[1].at || (a[0] < b[0] ? -1 : 1));
          if (this.after) { const i = l.findIndex(([id]) => id === this.after.id); l = l.slice(i + 1); }
          l = l.slice(0, this.lim);
          const docs = l.map(([id, x]) => ({id, ref: ref(col, id), data: () => x}));
          return {empty: !docs.length, size: docs.length, docs};
        }};
      return q;
    },
    runTransaction: async fn => {
      const tx = {get: async r => { if (onTx) onTx(r, data); return r.get(); }, update: (r, v) => { Object.assign(data[r.col][r.id], v); }};
      return fn(tx);
    },
  };
  const bucket = {file: p => ({delete: async () => { gone.push(p); }})};
  return {db, bucket, data, gone};
}
const vid = p => ({vd: true, video: {id: 'v', url: 'u', path: p, dur: 4}});
(async () => {
  const w = world([
    ['taskMsgs', 'old', {at: NOW - 91 * D, ...vid('videos/t/old.mp4')}],
    ['taskMsgs', 'kept', {at: NOW - 200 * D, keep: {by: 'w1', at: 1}, ...vid('videos/t/kept.mp4')}],
    ['taskMsgs', 'new', {at: NOW - 10 * D, ...vid('videos/t/new.mp4')}],
    ['dmMsgs', 'dold', {at: NOW - 95 * D, ...vid('videos/d/old.mp4')}],
    ['dmMsgs', 'dkeepOdd', {at: NOW - 95 * D, keep: 'yes', ...vid('videos/d/odd.mp4')}],
    ['taskMsgs', 'late', {at: NOW - 92 * D, ...vid('videos/t/late.mp4')}],
  ], {onTx: (r, data) => { if (r.id === 'late') data.taskMsgs.late.keep = {by: 'm1', at: 2}; }});   // kept while the clean-up runs
  const n = await expire(w.db, w.bucket, NOW);
  ok('two old videos without 保留 go', n === 2 && w.gone.sort().join() === 'videos/d/old.mp4,videos/t/old.mp4');
  ok('the message says it expired', w.data.taskMsgs.old.video.exp === true && w.data.taskMsgs.old.vd === false);
  ok('a kept video older than 90 days stays', w.data.taskMsgs.kept.vd === true && !w.gone.includes('videos/t/kept.mp4'));
  ok('a keep it cannot read as usual still counts as kept', w.data.dmMsgs.dkeepOdd.vd === true);
  ok('kept while the clean-up was running: stays', w.data.taskMsgs.late.vd === true && !w.gone.includes('videos/t/late.mp4'));
  ok('a video younger than 90 days stays', w.data.taskMsgs.new.vd === true);
  // many kept videos do not stop the clean-up from reaching the ones after them
  const many = []; for (let i = 0; i < 450; i++) many.push(['taskMsgs', 'k' + String(i).padStart(3, '0'), {at: NOW - 300 * D + i, keep: {by: 'x'}, ...vid('k' + i)}]);
  many.push(['taskMsgs', 'zlast', {at: NOW - 100 * D, ...vid('videos/t/last.mp4')}]);
  const w2 = world(many); const n2 = await expire(w2.db, w2.bucket, NOW);
  ok('450 kept videos: the one old video after them still goes, and the run ends', n2 === 1 && w2.gone.join() === 'videos/t/last.mp4');
  console.log(bad ? `${bad} problem(s)` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
