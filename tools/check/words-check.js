// Every built-in word the app shows must be in the 用语与翻译 dictionary (tools/i18n/master*.tsv),
// so it can be changed per language in Settings and goes out with its export / import.
// Fails when the code uses t('key') / t("key") for a key the dictionary does not have.
// Run: node tools/check/words-check.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const keys = new Set();
for (const f of fs.readdirSync(path.join(root, 'tools/i18n')).filter(f => /^master.*\.tsv$/.test(f)))
  for (const line of fs.readFileSync(path.join(root, 'tools/i18n', f), 'utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    keys.add(line.split('\t')[0].trim());
  }
const files = [];
const walk = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (n === 'vendor' || n === 'i18n') continue; const s = fs.statSync(p); if (s.isDirectory()) walk(p); else if (/\.js$/.test(n) && !/\.min\.js$/.test(n) && !/^sw/.test(n)) files.push(p); } };
['public/shared', 'public/management', 'public/workers'].forEach(d => fs.existsSync(path.join(root, d)) && walk(path.join(root, d)));
const miss = new Map();
const re = /(?<![\w.$])t\(\s*(['"])([A-Za-z][A-Za-z0-9_]*)\1\s*[,)]/g;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  // also t(cond ? 'a' : 'b')
  const re2 = /(?<![\w.$])t\([^()'"]*?\?\s*(['"])([A-Za-z][A-Za-z0-9_]*)\1\s*:\s*(['"])([A-Za-z][A-Za-z0-9_]*)\3\s*[,)]/g;
  let m2; while ((m2 = re2.exec(src))) for (const k of [m2[2], m2[4]]) { if (keys.has(k)) continue; const line = src.slice(0, m2.index).split('\n').length; if (!miss.has(k)) miss.set(k, []); miss.get(k).push(path.relative(root, f) + ':' + line); }
  // the change log shows each App.audit('action') as the word a_action
  const re3 = /App\.audit\(\s*(['"])([A-Za-z][A-Za-z0-9_]*)\1/g;
  let m3; while ((m3 = re3.exec(src))) { const k = 'a_' + m3[2]; if (keys.has(k)) continue; const line = src.slice(0, m3.index).split('\n').length; if (!miss.has(k)) miss.set(k, []); miss.get(k).push(path.relative(root, f) + ':' + line); }
  let m; while ((m = re.exec(src))) {
    if (keys.has(m[2])) continue;
    const line = src.slice(0, m.index).split('\n').length;
    if (!miss.has(m[2])) miss.set(m[2], []);
    miss.get(m[2]).push(path.relative(root, f) + ':' + line);
  }
}
if (miss.size) {
  console.log(`MISSING ${miss.size} word(s) in the dictionary (tools/i18n/master*.tsv):`);
  for (const [k, w] of miss) console.log(`  ${k}  ← ${w.slice(0, 3).join(', ')}`);
  process.exit(1);
}
console.log(`words ok: every t('…') key used in the app is in the dictionary (${keys.size} words)`);
