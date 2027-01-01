// The 「问我」 talk that stays 30 days on the device: reopened, too old, someone else signs in, switched off, cleared, Excel from an old answer.
// Demo gardens, the AI is a stand-in:  AI=fake node tools/check/ask-keep.mjs [folder for pictures]
process.env.LIB = '1'; process.env.AI = 'fake';
const {person, put, b, srv} = await import('./ask-faq.mjs'); const dir = process.argv[2]; let bad = 0; const w = ms => new Promise(r => setTimeout(r, ms));
const is = (n, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', n, ok ? '' : JSON.stringify(a) + ' wanted ' + JSON.stringify(e)); };
const back = async (p, uid) => { if (uid) await p.evaluate(u => DP.ls.set('dp.demo.session', u), uid); await p.reload(); await p.waitForFunction(() => window.App && App.user && document.querySelector('[data-me]'), {timeout: 40000}); await w(1200); await p.addStyleTag({content: '.demo-note,.demobar,.demo-strip,dialog.version{display:none!important}'}); };
const see = p => p.evaluate(() => { if (!document.querySelector('.qa-b')) DPAskUI.open(); return {q: [...document.querySelectorAll('.qa-u')].map(x => x.textContent), days: document.querySelectorAll('.qa-day').length, cards: document.querySelectorAll('.qa-c').length, keep: document.querySelector('.qa-keep').textContent.trim(), clear: !document.querySelector('.qa-h .clr').hidden}; });
const db = (p, f, ...a) => p.evaluate(async (f, ...a) => { const d = await new Promise(r => { const o = indexedDB.open('dp-ask', 1); o.onsuccess = () => r(o.result); }), s = d.transaction('talk', 'readwrite').objectStore('talk'), get = q => new Promise(r => { q.onsuccess = () => r(q.result); }), out = await (new Function('s', 'get', 'a', 'return (async()=>{' + f + '})()'))(s, get, a); await w0(); d.close(); return out; function w0() { return new Promise(r => setTimeout(r, 150)); } }, f, ...a);
const shot = async (p, n) => { if (dir) { await w(600); await p.screenshot({path: `${dir}/${n}.png`}); } };
const age = (p, i, days) => db(p, "const l=(await get(s.getAll())).sort((x,y)=>x.at-y.at),m=l[a[0]];await get(s.delete(m.id));m.at-=a[1]*864e5;m.id=m.uid+'|'+m.at;await get(s.put(m))", i, days);

const p = await person('', {w: 390, h: 844}); const Q = ['过去一个月有几天下雨？', 'DA 12 是什么品种？几时种的？', '明天会下雨吗？', '示范园 B 所有树的坐标和品种，给我 Excel'];
const me = await p.evaluate(() => App.user.uid); for (const q of Q) await put(p, q);
is('four kept', await db(p, 'return (await get(s.getAll())).length'), 4);
is('no Excel rows and no coordinates kept', await db(p, "return /\\d{1,3}\\.\\d{5,}|latitude/.test(JSON.stringify(await get(s.getAll())))"), false);
await back(p); let r = await see(p); is('still there after reopening', r.q, Q); is('cards too', r.cards >= 4, true); is('the line', r.keep, '聊天记录只保存 30 天，过后自动删除，只存在现在这个装置。');
await age(p, 0, 29); await age(p, 1, 1); await back(p); r = await see(p); is('29 days old stays, dates', [r.q.length, r.days], [4, 3]); await shot(p, 'dates');
const xl = await p.evaluate(async () => { let got = null; HTMLAnchorElement.prototype.click = function () { got = this.download; }; [...document.querySelectorAll('.qa-dl')].pop().click(); for (let i = 0; i < 60 && !got; i++) await new Promise(r => setTimeout(r, 200)); return got; });
is('Excel from an old answer', /\.xlsx$/.test(xl || ''), true); console.log('     ', xl);
await age(p, 0, 2); await back(p); r = await see(p); is('31 days old is gone', r.q, Q.slice(1)); is('and deleted', await db(p, 'return (await get(s.getAll())).length'), 3);
await back(p, 'u_demo_mg'); r = await see(p); is('someone else sees nothing', [r.q, r.clear], [[], false]); await put(p, '现在几度？');
await back(p, me); r = await see(p); is('back to the first person', r.q, Q.slice(1));
// switched off: no button, nothing to see; on again: the talk is there
await p.evaluate(() => { window.__f = App.feat; App.feat = k => k === 'askMe' ? false : window.__f(k); dispatchEvent(new Event('dp-access')); }); await w(200);
is('switched off: no button, closed', await p.evaluate(() => [!!document.querySelector('.qa-pill'), !!document.querySelector('.qa-b')]), [false, false]);
await p.evaluate(() => { App.feat = window.__f; dispatchEvent(new Event('dp-access')); }); await w(200);
await p.evaluate(() => { window.__f = App.feat; App.feat = k => k === 'askData' ? false : window.__f(k); }); await p.evaluate(() => { if (!document.querySelector('.qa-b')) DPAskUI.open(); else DPAskUI.draw(); }); is('拿资料 off: no download in old answers', await p.evaluate(() => document.querySelectorAll('.qa-dl').length), 0); await p.evaluate(() => { App.feat = window.__f; DPAskUI.draw(); });
// a question on several lines: shown with its lines, also after reopening; the AI gets one line; <b> stays text
await p.evaluate(() => { window.DPAskCall = async d => { window.__q = d.q; return {calls: [{name: 'cannot', args: {why: 'hello', say: '好'}}]}; }; }); const two = '明天会下雨吗？\n\n<b>后天</b>\n呢？'; console.log('     ', JSON.stringify((await put(p, two)).st));
is('one line for the AI', await p.evaluate(() => window.__q), '明天会下雨吗？ <b>后天</b> 呢？'); await back(p); r = await see(p); is('lines kept after reopening', r.q.slice(-1), [two]); is('four lines high, no tag', await p.evaluate(() => { const u = [...document.querySelectorAll('.qa-u')].pop(), c = getComputedStyle(u); return [Math.round((u.clientHeight - 20) / parseFloat(c.lineHeight)), u.querySelectorAll('b').length]; }), [4, 0]);
await db(p, "const l=(await get(s.getAll())).filter(x=>x.uid===a[0]).sort((x,y)=>x.at-y.at);await get(s.delete(l.pop().id))", me); await back(p); await see(p);
// clear: ask, cancel, then all
const ok = s => p.evaluate(s => { const e = [...document.querySelectorAll(`dialog ${s}`)].pop(); e.click(); }, s);
await p.evaluate(() => document.querySelector('.qa-h .clr').click()); await shot(p, 'ask'); await ok('[data-no]'); await w(400); is('cancel keeps all', (await see(p)).q.length, 3);
await p.evaluate(() => document.querySelector('.qa-h .clr').click()); await w(400); await ok('[data-ok]'); await w(500); r = await see(p); is('cleared', [r.q, r.clear], [[], false]); await shot(p, 'cleared');
await back(p); is('still empty after reopening', (await see(p)).q, []); is("the other person's stay", await db(p, 'return (await get(s.getAll())).map(x=>x.uid)'), ['u_demo_mg']);
// a long talk: the last 30, then more on a tap
await db(p, "for(let i=0;i<70;i++){const at=Date.now()-(70-i)*36e5*5;await get(s.put({id:a[0]+'|'+at,uid:a[0],app:'management',at,q:'q'+i,text:'t'+i,calls:[],did:'',res:[]}))}", me); await back(p); is('last 30 of 70', (await see(p)).q.length, 30); await p.evaluate(() => { document.querySelector('.qa-b').scrollTop = 0; }); await shot(p, 'earlier');
await p.evaluate(() => document.querySelector('[data-old]').click()); is('60', (await see(p)).q.length, 60); await p.evaluate(() => document.querySelector('[data-old]').click()); r = await see(p); is('70, no more button', [r.q.length, await p.evaluate(() => !!document.querySelector('[data-old]'))], [70, false]);
await p.close(); await b.close(); srv.close(); console.log(bad ? bad + ' bad' : 'keep ok'); process.exit(bad ? 1 : 0);
