// A small stand-in for the Firestore admin database, for tests of the server code. Nothing here reaches a real database.
module.exports = () => {
  const data = {};
  const col = c => (data[c] = data[c] || {});
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const deep = (a, b) => { const o = isObj(a) ? {...a} : {}; for (const k in b) o[k] = isObj(b[k]) && Object.keys(b[k]).length ? deep(o[k], b[k]) : b[k]; return o; };
  const doc = p => { const [c, id] = p.split('/'); return {id,
    async get() { const d = col(c)[id]; return {id, exists: !!d, data: () => d && JSON.parse(JSON.stringify(d))}; },
    async set(v, o = {}) { v = JSON.parse(JSON.stringify(v)); const cur = col(c)[id];
      if (o.merge) col(c)[id] = deep(cur, v);
      else if (o.mergeFields) { const n = {...(cur || {})}; for (const k of o.mergeFields) { if (!(k in v)) throw new Error('mergeFields ' + k); n[k] = v[k]; } col(c)[id] = n; }
      else col(c)[id] = v; },
    async create(v) { if (col(c)[id]) throw Object.assign(new Error('already exists'), {code: 6}); col(c)[id] = JSON.parse(JSON.stringify(v)); },
    async update(v) { if (!col(c)[id]) throw new Error('no document'); col(c)[id] = {...col(c)[id], ...JSON.parse(JSON.stringify(v))}; }}; };
  const query = (c, fs = []) => ({where: (f, op, v) => query(c, [...fs, d => op === '==' ? d[f] === v : false]), select: () => query(c, fs),
    async get() { const docs = Object.entries(col(c)).filter(([, d]) => fs.every(f => f(d))).map(([id, d]) => ({id, data: () => JSON.parse(JSON.stringify(d))})); return {docs, size: docs.length}; }});
  return {data, doc, collection: c => ({...query(c), doc: id => doc(c + '/' + (id || 'x' + Math.random().toString(36).slice(2)))})};
};
