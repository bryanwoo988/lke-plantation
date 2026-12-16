// Read-only: today's block-work sessions and whether each start/finish has a location, plus whether those people's
// logins had a location. No places, names or phone numbers printed: ids are cut to 6 characters.
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'lke-plantation'});
const db = getFirestore();
const ts = v => !v ? '' : new Date(v + 8 * 3600e3).toISOString().slice(5, 16).replace('T', ' ');
const br = ua => !ua ? '?' : (/Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : 'other') + '/' + (/SamsungBrowser/.test(ua) ? 'Samsung' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'other') + (/wv\)|; wv/.test(ua) ? '/webview' : '');
(async () => {
  const since = Date.now() - 2 * 86400e3, who = new Set();
  const tasks = await db.collection('tasks').where('date', '>=', new Date(since + 8 * 3600e3).toISOString().slice(0, 10)).get();
  const blocks = (await db.collection('blocks').get()).docs.map(d => d.data()).filter(b => !b.deleted);
  tasks.forEach(d => { const x = d.data(); const ss = Object.values(x.sessions || {}); if (!ss.length) return;
    const outl = blocks.filter(b => b.site === x.site && (b.poly || b.ring || b.coords || b.points || b.geo)).length;
    console.log('task', d.id.slice(0, 6), x.type, x.site, 'block=' + (x.block ? 'yes' : 'whole site'), 'outlines in site=' + outl, 'status=' + x.status);
    ss.sort((a, b) => a.startAt - b.startAt).forEach(s => { who.add(s.by); console.log('  session by', String(s.by).slice(0, 6), ts(s.startAt), '-', s.endAt ? ts(s.endAt) : 'open', 'startGps=' + (s.startGps ? 'yes acc ' + s.startGps.acc + 'm' : 'NO'), 'endGps=' + (s.endAt ? (s.endGps ? 'yes acc ' + s.endGps.acc + 'm' : 'NO') : '-'), 'startBlock=' + (s.startBlock || '-')); });
  });
  for (const u of who) {
    const us = (await db.doc('users/' + u).get()).data() || {};
    const l = await db.collection('logins').where('uid', '==', u).get();
    const rows = l.docs.map(d => d.data()).sort((a, b) => b.at - a.at).slice(0, 5);
    console.log('user', String(u).slice(0, 6), 'role=' + us.role, 'logins (newest 5):', rows.map(r => ts(r.at) + ' ' + r.app + ' gps=' + (r.acc != null ? 'yes ' + r.acc + 'm' : 'NO') + ' ' + br(r.ua)).join(' | ') || 'none');
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
