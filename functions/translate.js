// Talk translation (Bryan 12-18): Google Cloud Translation (v2), called with the functions' own Google account.
// The project needs the "Cloud Translation API" switched on once in Google Cloud; until then nothing is translated
// and everything else works as before. Free up to 500,000 characters a month, then USD 20 per million.
const {applicationDefault} = require('firebase-admin/app');
const G = {'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW'};                       // our language codes → Google's
const back = c => ({'zh-CN': 'zh-Hans', zh: 'zh-Hans', 'zh-TW': 'zh-Hant'}[c] || String(c || '').split('-')[0]);
const LANGS = ['zh-Hans', 'zh-Hant', 'en', 'ms', 'my', 'id', 'vi', 'th', 'km', 'bn', 'ne'];
let cred = null;
// the same words into the same language are asked for once per running copy (a reminder sent again, one message
// read by several people): kept for 6 hours, at most 600 of them
const MEMO = new Map(), MEMO_MS = 6 * 3600e3;
async function one(text, target) {
  const k = target + '\u0000' + text, hit = MEMO.get(k);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.r;
  const r = await one0(text, target);
  if (MEMO.size >= 600) MEMO.delete(MEMO.keys().next().value);
  MEMO.set(k, {r, at: Date.now()});
  return r;
}
async function one0(text, target) {
  if (process.env.SIM_TRANSLATE) return {t: `[${target}] ${text}`, src: /[\u4e00-\u9fff]/.test(text) ? 'zh-Hans' : 'ms'};   // test copy only
  cred = cred || applicationDefault();
  const {access_token: tok} = await cred.getAccessToken();
  const r = await fetch('https://translation.googleapis.com/language/translate/v2', {method: 'POST',
    headers: {Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json'},
    body: JSON.stringify({q: [text], target: G[target] || target, format: 'text'})});
  if (!r.ok) throw new Error('translate ' + r.status + ' ' + (await r.text()).slice(0, 300));
  const x = (await r.json()).data.translations[0];
  return {t: String(x.translatedText || ''), src: back(x.detectedSourceLanguage)};
}
// text into each of langs: {tr: {lang: text}, src}; the writer's own language and copies that come back unchanged are left out
async function many(text, langs) {
  langs = [...new Set(langs.filter(l => LANGS.includes(l)))];
  text = String(text || '').trim();
  if (!text || !langs.length) return {tr: {}, src: ''};
  const tr = {}, put = (l, r, src) => { if (l !== src && r.t && r.t.trim() !== text) tr[l] = r.t; };
  const first = await one(text, langs[0]), src = first.src;   // the first answer also says which language it was written in
  put(langs[0], first, src);
  const rest = await Promise.all(langs.slice(1).filter(l => l !== src).map(l => one(text, l).then(r => [l, r])));
  for (const [l, r] of rest) put(l, r, src);
  return {tr, src};
}
module.exports = {many, one, LANGS};
