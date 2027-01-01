// Words the workers app can show must exist in all 7 worker languages (tools/i18n/worker-<lang>*.tsv),
// otherwise a Burmese or Khmer phone shows English. Pages only the management system opens
// (Excel exports, Super Admin settings, the dashboard) are left out, and so are the few
// management-only words listed in MGMT_ONLY below.
// Fails when a key used in a workers-app file has no text in one of the worker languages.
// Run: node tools/check/worker-words-check.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..'), dir = path.join(root, 'tools/i18n');
const LANGS = ['my', 'id', 'vi', 'th', 'km', 'bn', 'ne'];
// files the workers app never opens a page from
const SKIP = new Set(['exports.js', 'admin.js', 'dash.js', 'changelog.js', 'demo.js', 'weather.js']);
// words in shared files that only management or Super Admin can see
const MGMT_ONLY = new Set([
  'x_plan', 'x_work',                     // tasks: Excel export menu (management only)
  'smsLow',                               // Super Admin: Twilio balance notice
  'personPerms', 'personPermsHint', 'po_default', 'po_on', 'po_off',   // people: per-person permissions (Super Admin)
  'liLead', 'smsBalance', 'smsLowHint', 'liCodes', 'liRecent', 'liNone', 'liDemo', 'liNoBal', 'liCheckStep', 'liNote',   // login problems page (Super Admin)
  'how_findWord', 'how_toggleRole', 'ask_q_howAcc', 'how_workerPerm', 'how_pickExport', 'how_rowAny', 'how_plusMinus', 'how_row', 'how_workerApp', 'ask_max', 'ask_swAsk', 'ask_swData', 'set_treeTag',   // 问我 teaches: topics only the management system has
]);
const tsvKeys = re => {
  const ks = new Set();
  for (const f of fs.readdirSync(dir).filter(f => re.test(f)))
    for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) if (line && !line.startsWith('#')) ks.add(line.split('\t')[0].trim());
  return ks;
};
const master = tsvKeys(/^master.*\.tsv$/);
const have = Object.fromEntries(LANGS.map(l => [l, tsvKeys(new RegExp(`^worker-${l}(-\\d+)?\\.tsv$`))]));
const files = [];
const walk = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (n === 'vendor' || n === 'i18n') continue; if (fs.statSync(p).isDirectory()) walk(p); else if (/\.js$/.test(n) && !/^sw/.test(n) && !SKIP.has(n)) files.push(p); } };
walk(path.join(root, 'public/shared')); walk(path.join(root, 'public/workers'));
const bad = new Map();
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  // any quoted word that is a dictionary key (t('k'), title: 'k', short: 'k', ...)
  for (const m of src.matchAll(/(['"`])([A-Za-z][A-Za-z0-9_]*)\1/g)) {
    const k = m[2]; if (!master.has(k) || MGMT_ONLY.has(k)) continue;
    const miss = LANGS.filter(l => !have[l].has(k)); if (!miss.length) continue;
    if (!bad.has(k)) bad.set(k, {miss, at: path.relative(root, f) + ':' + src.slice(0, m.index).split('\n').length});
  }
}
if (bad.size) {
  console.log(`WORKER WORDS MISSING ${bad.size} (these show in English in the workers app):`);
  for (const [k, v] of bad) console.log(`  ${k}  [${v.miss.join(' ')}]  ← ${v.at}`);
  process.exit(1);
}
console.log(`worker words ok: every word the workers app uses is in all ${LANGS.length} worker languages`);
