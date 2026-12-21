// Stock on hand per item, kept by the server (stockBal/{item}: {item, total, sites: {site: n, _: n}}), so the store
// page and the dashboard read one small record per item instead of every stock record ever written (Bryan 12-21).
// Every stock record that is written, changed or removed (or marked deleted) moves the balance of its item; the same
// change delivered twice by Firebase is counted once (the last event ids are kept on the record).
// rebuild() works every balance out again from the records (once, when this starts; the app asks for it while
// settings/stockBal is missing), and the app reads all records the old way until then.
module.exports = ({db, FieldValue}) => {
  const eff = m => !m || m.deleted ? 0 : (m.dir === 'in' ? 1 : -1) * Number(m.qty || 0);
  const siteKey = m => (m && typeof m.site === 'string' && m.site && !/[.\/]/.test(m.site) ? m.site : '_');
  const r6 = n => Math.round(n * 1e6) / 1e6;   // 0.1 + 0.2 kept as 0.3
  const parts = (b, a) => {   // {item: {site: change}}
    const o = {};
    const add = (m, k) => { const v = eff(m); if (!m || !m.item || !v) return; const x = o[m.item] = o[m.item] || {}; const s = siteKey(m); x[s] = (x[s] || 0) + k * v; };
    add(b, -1); add(a, 1);
    return o;
  };
  async function onMove(evId, b, a) {
    const ch = parts(b, a);
    for (const [item, by] of Object.entries(ch)) {
      const ref = db.doc(`stockBal/${item}`);
      await db.runTransaction(async tx => {
        const s = await tx.get(ref), d = s.exists ? s.data() : {}, seen = Array.isArray(d.ev) ? d.ev : [];
        if (evId && seen.includes(evId)) return;
        const sites = {...(d.sites || {})};
        let total = Number(d.total) || 0;
        for (const [k, v] of Object.entries(by)) { sites[k] = r6((Number(sites[k]) || 0) + v); total += v; }
        tx.set(ref, {item, total: r6(total), sites, at: Date.now(), ev: [...seen, evId].filter(Boolean).slice(-30)});
      });
    }
  }
  async function rebuild() {
    const moves = await db.collection('stockMoves').get(), by = {};
    moves.forEach(s => { const m = s.data(), v = eff(m); if (!m.item) return; const x = by[m.item] = by[m.item] || {total: 0, sites: {}}; const k = siteKey(m); x.sites[k] = (x.sites[k] || 0) + v; x.total += v; });
    const old = await db.collection('stockBal').get();
    let b = db.batch(), n = 0;
    const flush = async () => { if (n) { await b.commit(); b = db.batch(); n = 0; } };
    for (const s of old.docs) if (!by[s.id]) { b.delete(s.ref); if (++n >= 400) await flush(); }
    for (const [item, x] of Object.entries(by)) {
      const sites = Object.fromEntries(Object.entries(x.sites).map(([k, v]) => [k, r6(v)]));
      b.set(db.doc(`stockBal/${item}`), {item, total: r6(x.total), sites, at: Date.now(), ev: []}); if (++n >= 400) await flush();
    }
    await flush();
    await db.doc('settings/stockBal').set({v: 1, at: Date.now(), items: Object.keys(by).length, moves: moves.size});
    return {items: Object.keys(by).length, moves: moves.size};
  }
  return {onMove, rebuild, eff};
};
