// Read-only: how many soil readings there are (counts only, nothing else printed), and whether 用语与翻译 has its own text
// for the words being renamed from 测量 to 土壤 (key names only). Writes nothing.
const {initializeApp, cert} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({credential: cert(require(process.env.GOOGLE_APPLICATION_CREDENTIALS))});
const db = getFirestore();
(async () => {
  const snap = await db.collection('measurements').get();
  const live = snap.docs.map(d => d.data()).filter(x => !x.deleted);
  const sites = new Set(live.map(x => x.site)), blocks = new Set(live.map(x => x.block));
  const items = {}; live.forEach(x => Object.keys(x.values || {}).forEach(k => { items[k] = (items[k] || 0) + 1; }));
  const months = new Set(live.map(x => String(x.date || '').slice(0, 7)));
  const now = Date.now(), age = live.map(x => (now - Date.parse(x.date)) / 864e5).filter(isFinite);
  console.log(`soil readings: ${live.length} (deleted ${snap.size - live.length}); gardens with readings: ${sites.size}; blocks with readings: ${blocks.size}; different months: ${months.size}`);
  console.log(`readings per item: ${Object.values(items).join(', ') || 'none'} (${Object.keys(items).length} items)`);
  console.log(`readings in the last 365 days: ${age.filter(a => a <= 365).length}; older: ${age.filter(a => a > 365).length}`);
  const s = (await db.doc('settings/app').get()).data() || {};
  console.log(`soil items set up in settings: ${(s.measureItems || []).length}`);
  const keys = ['nav_measure', 'w_measure', 'perm_measure', 'permd_measure', 'set_measure', 'setd_measure', 'measureLead', 'addMeasureItem', 'deleteMeasureAsk', 'noDashMeasure', 'noMeasureItems', 'noReadings', 'a_measure', 'x_measure', 'ask_xMeas', 'ms_all', 'nk_measureOut', 'x_measureImport', 'x_mTpl', 'x_mNoHead', 'x_mAsk', 'x_mDone', 'a_measureImport'];
  const w = s.words || {}, own = [];
  for (const [l, m] of Object.entries(w)) for (const k of keys) if (m && typeof m[k] === 'string' && m[k].trim()) own.push(`${k} (${l})`);
  console.log(`own 用语与翻译 text for these words: ${own.length ? own.join(', ') : 'none'}`);
})().catch(e => { console.log('failed', e.code || e.message); process.exit(1); });
