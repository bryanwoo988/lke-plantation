// Runs after each deploy: copies each task's tree rows out of the task into their own records (taskEntries),
// one record per row. Nothing is removed: the row inside the task stays as it was and is only marked
// "moved" once its own record has been written AND read back with the same content. Safe to run again.
// Prints counts only (no names, trees or numbers).
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldPath} = require('firebase-admin/firestore');
initializeApp({projectId: process.env.MOVE_PROJECT || 'lke-plantation'});
const db = getFirestore();
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' && !(v.toDate) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v && v.toDate ? v.toMillis() : v;
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const rowOf = (tk, id, eid, e) => ({...e, task: id, eid, site: tk.site || null, type: tk.type || null});
const bare = r => { const {updatedAt, updatedBy, ...x} = r || {}; return x; };
async function one(d, c) {
  const tk = d.data(), ents = tk.entries || {};
  const todo = Object.entries(ents).filter(([, e]) => e && typeof e === 'object' && !e.moved);
  c.already += Object.values(ents).filter(e => e && e.moved).length;
  if (!todo.length) return;
  c.withRows++; c.rows += todo.length;
  // 1. copy: a row that already has its own record (written by the new app) keeps that record
  const have = new Map((await db.collection('taskEntries').where('task', '==', d.id).get()).docs.map(x => [x.id, x.data()]));
  for (let i = 0; i < todo.length; i += 400) {
    const b = db.batch(); let n = 0;
    for (const [eid, e] of todo.slice(i, i + 400)) {
      if (have.has(`${d.id}_${eid}`)) continue;
      b.create(db.doc(`taskEntries/${d.id}_${eid}`), rowOf(tk, d.id, eid, e)); n++;
    }
    if (n) { await b.commit(); c.copied += n; }
  }
  // 2. check: read every record back; a row is marked moved only when its own record holds exactly the same row
  const back = new Map((await db.collection('taskEntries').where('task', '==', d.id).get()).docs.map(x => [x.id, x.data()]));
  const ok = new Map();
  for (const [eid, e] of todo) {
    const r = back.get(`${d.id}_${eid}`);
    if (!r) { c.notMatched++; continue; }
    if (!same(bare(r), rowOf(tk, d.id, eid, e))) { if (have.has(`${d.id}_${eid}`)) c.differs++; else c.notMatched++; continue; }
    ok.set(eid, e);
  }
  if (!ok.size) return;
  // 3. mark, in one step that reads the task again: a row changed or added meanwhile is left for the next run
  let m = 0;
  await db.runTransaction(async t => {
    const cur = (await t.get(d.ref)).data() || {}, args = ['entSub', true];
    for (const [eid, e] of ok) { const x = cur.entries && cur.entries[eid]; if (x && !x.moved && same(x, e)) args.push(new FieldPath('entries', eid, 'moved'), true); }
    t.update(d.ref, ...args);
    m = args.length / 2 - 1;
  });
  c.marked += m;
}
(async () => {
  const tasks = await db.collection('tasks').get();
  const c = {withRows: 0, rows: 0, copied: 0, marked: 0, notMatched: 0, differs: 0, already: 0, failedTasks: 0};
  // one task that can't be done now (too big to mark, or changed while copying) never stops the others
  for (const d of tasks.docs) { try { await one(d, c); } catch (e) { c.failedTasks++; console.log('task left for the next run:', e.code || '', String(e.message).slice(0, 120)); } }
  const total = (await db.collection('taskEntries').count().get()).data().count;
  console.log('tasks', tasks.size, 'tasks with rows to copy', c.withRows, 'rows', c.rows, 'copied', c.copied,
    'marked moved', c.marked, 'NOT matched (left as they were)', c.notMatched, 'own record differs (record is used, old row kept)', c.differs,
    'tasks left for next run', c.failedTasks, 'moved earlier', c.already, 'row records now', total);
  if (c.notMatched || c.failedTasks) process.exitCode = 2;
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
