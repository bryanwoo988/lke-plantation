// Reads the tree GPS Excel in the company's own layout:
// a title cell "Name (代号: XX)", a header row starting with 编号 below it, then one tree per row
// (编号, 纬度, 经度, 海拔). Several gardens can sit side by side on one sheet. Coordinates may be text.
(function () {
  // vendor folder next to this file, wherever the app is served from
  const BASE = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src || '').replace(/excel\.js(\?.*)?$/, '');
  let loading = null;
  const lib = () => loading || (loading = new Promise((ok, no) => {
    if (window.ExcelJS) return ok(window.ExcelJS);
    const s = document.createElement('script');
    s.src = BASE + 'vendor/exceljs.min.js'; s.onload = () => ok(window.ExcelJS); s.onerror = no;
    document.head.appendChild(s);
  }));

  const TITLE = /^\s*(.+?)\s*[(（]\s*代号\s*[:：]\s*([A-Za-z]+)\s*[)）]/;
  const val = c => {
    let v = c && c.value;
    if (v instanceof Date) return v;   // a date typed into Excel
    if (v && typeof v === 'object') v = v.result ?? v.text ?? (v.richText ? v.richText.map(r => r.text).join('') : null);
    return v;
  };
  const num = v => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(String(v).trim()); return isFinite(n) ? n : NaN; };

  const HEAD = {lat: /纬度|緯度|lat/i, lng: /经度|經度|lon|lng/i, alt: /海拔|alt|elev/i, variety: /品种|品種|variet/i, planted: /种植|種植|plant/i};
  const dateOf = v => {
    if (v instanceof Date && !isNaN(v)) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}-${String(v.getUTCDate()).padStart(2, '0')}`;   // Excel dates are read as UTC midnight
    const s = String(v ?? '').trim(); if (!s) return null;
    if (/^\d{4}$/.test(s)) return s + '-01-01';
    const real = (y, mo, d) => { const r = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const t0 = new Date(r + 'T00:00:00Z'); return !isNaN(t0) && t0.toISOString().slice(0, 10) === r ? r : null; };
    const m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?$/); if (m) return real(m[1], m[2], m[3] || 1);
    const m2 = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if (m2) return +m2[2] > 12 && +m2[1] <= 12 ? real(m2[3], m2[1], m2[2]) : real(m2[3], m2[2], m2[1]);
    return null;
  };
  // One sheet as a grid g[r][c] (counted from 1, as in Excel); a merged cell only keeps its value in the first cell.
  const gridOf = ws => {
    const g = [];
    ws.eachRow({includeEmpty: false}, (row, r) => row.eachCell((cell, c) => {
      if (cell.isMerged && cell.master && cell.master.address !== cell.address) return;
      (g[r] = g[r] || [])[c] = val(cell);
    }));
    return g;
  };
  // CSV rows (arrays, counted from 0) as the same kind of grid
  const gridOfRows = rows => { const g = []; rows.forEach((r, i) => { g[i + 1] = []; r.forEach((v, c) => { g[i + 1][c + 1] = v; }); }); return g; };
  const CODE_HEAD = /^(编号|編號|树号|樹號|树编号|樹編號|no\.?|tree|tree ?no\.?|tree number|nombor pokok|pokok)$/i;
  const SITE_HEAD = /^(园地|園地|园|園|site|garden|tapak|kebun|ladang)$/i;
  const siteFor = v => {
    const s = String(v ?? '').trim().toLowerCase(); if (!s || !window.App || !App.sites) return null;
    const f = App.sites.find(x => x.id.toLowerCase() === s || String(x.name || '').trim().toLowerCase() === s); return f ? f.id : null;
  };
  // Reads the grids of a workbook or a CSV. Two layouts:
  // 1. the company layout: a title "Name (代号: XX)", the header row starting with 编号 below it, one tree per row;
  // 2. a plain table: one header row with tree number, latitude and longitude (and maybe garden, variety, planted),
  //    as the app's own CSV export writes it. Tree numbers there are "AB 12", or "12" with the garden in its own column.
  // Returns {sites: [{prefix, name, trees: [{code, id, num, lat, lng, alt, variety, planted}]}], problems: [{k, v}]}
  function readGrids(grids) {
    const sites = [], problems = [], bySite = new Map();
    const siteOf = (prefix, name, sheet) => { let s = bySite.get(prefix); if (!s) { s = {prefix, name, sheet, trees: []}; bySite.set(prefix, s); sites.push(s); } return s; };
    const point = (cellAt, r, col, code) => {
      let lat = num(cellAt(r, col.lat)), lng = num(cellAt(r, col.lng)), alt = col.alt ? num(cellAt(r, col.alt)) : null;
      if (Number.isNaN(lat) || Number.isNaN(lng) || (lat != null && Math.abs(lat) > 90) || (lng != null && Math.abs(lng) > 180)) {
        problems.push({k: 'xBadLatLng', v: {code}}); lat = lng = null;
      }
      if (lat == null || lng == null) lat = lng = null;
      if (Number.isNaN(alt)) alt = null;
      const variety = col.variety ? String(cellAt(r, col.variety) ?? '').trim() || null : null;
      const planted = col.planted ? dateOf(cellAt(r, col.planted)) : null;
      return {lat, lng, alt, variety, planted};
    };
    for (const {name: sheet, g} of grids) {
      const cellAt = (r, c) => (g[r] || [])[c];
      const rowCount = g.length - 1;
      const titles = [];
      g.forEach((row, r) => row && row.forEach((v, c) => { const m = typeof v === 'string' && v.match(TITLE); if (m) titles.push({r, c, name: m[1].trim(), prefix: m[2].toUpperCase()}); }));
      for (const tt of titles) {
        let hr = null;
        for (let r = tt.r + 1; r <= tt.r + 5; r++) if (/^(编号|編號|树号|樹號|no\.?|tree)$/i.test(String(cellAt(r, tt.c) ?? '').trim())) { hr = r; break; }
        if (!hr) { problems.push({k: 'xNoHeader', v: {sheet, name: tt.name}}); continue; }
        // which column holds what (stops at the first empty header cell); fallback: 编号, 纬度, 经度, 海拔
        const col = {lat: tt.c + 1, lng: tt.c + 2, alt: tt.c + 3, variety: null, planted: null};
        for (let c = tt.c + 1; c <= tt.c + 8; c++) {
          const h = String(cellAt(hr, c) ?? '').trim(); if (!h) break;
          for (const k in HEAD) if (HEAD[k].test(h)) col[k] = c;
        }
        const site = siteOf(tt.prefix, tt.name, sheet);
        for (let r = hr + 1; r <= rowCount; r++) {
          const code = cellAt(r, tt.c);
          if (code === null || code === undefined || String(code).trim() === '') {
            // a few empty rows inside a list: carry on when the next filled row is another tree of this garden
            let nx = 0; for (let k = r + 1; k <= Math.min(rowCount, r + 5); k++) { const v2 = String(cellAt(k, tt.c) ?? '').trim(); if (v2) { nx = k; break; } }
            const m2 = nx && String(cellAt(nx, tt.c)).trim().toUpperCase().match(/^([A-Z]+)\s*(\d+)$/);
            if (m2 && m2[1] === tt.prefix) { r = nx - 1; continue; }
            break;
          }
          const s = String(code).trim().toUpperCase();
          const m = s.match(/^([A-Z]+)\s*(\d+)$/);
          if (!m || m[1] !== tt.prefix) { problems.push({k: 'xBadCode', v: {sheet, row: r, code: s, prefix: tt.prefix}}); continue; }
          const c2 = `${tt.prefix} ${+m[2]}`;
          site.trees.push({code: c2, id: DPLogic.treeKey(`${tt.prefix} ${m[2]}`), num: +m[2], ...point(cellAt, r, col, c2)});
        }
      }
      if (titles.length) continue;
      // plain table: the first row (of the top 15) that names the tree number, latitude and longitude
      let hr = null, col = null;
      for (let r = 1; r <= Math.min(rowCount, 15) && !hr; r++) {
        const row = g[r] || [], c0 = {code: null, site: null, lat: null, lng: null, alt: null, variety: null, planted: null};
        row.forEach((v, c) => { const h = String(v ?? '').trim(); if (!h) return;
          if (c0.code == null && CODE_HEAD.test(h)) c0.code = c; else if (c0.site == null && SITE_HEAD.test(h)) c0.site = c;
          else for (const k in HEAD) if (c0[k] == null && HEAD[k].test(h)) { c0[k] = c; break; } });
        if (c0.code != null && c0.lat != null && c0.lng != null) { hr = r; col = c0; }
      }
      if (!hr) { problems.push({k: 'xNoHeader', v: {sheet, name: sheet}}); continue; }
      for (let r = hr + 1; r <= rowCount; r++) {
        const raw = String(cellAt(r, col.code) ?? '').trim().toUpperCase(); if (!raw) continue;
        let m = raw.match(/^([A-Z]+)\s*-?\s*(\d+)$/), prefix = m && m[1], n = m && m[2];
        if (!m && /^\d+$/.test(raw) && col.site != null) { prefix = siteFor(cellAt(r, col.site)); n = raw; }
        if (!prefix) { problems.push({k: 'xNotTree', v: {sheet, row: r, code: raw}}); continue; }
        const known = window.App && App.sites && App.sites.find(x => x.id === prefix);
        const site = siteOf(prefix, known ? known.name : (col.site != null && String(cellAt(r, col.site) ?? '').trim()) || prefix, sheet);
        const c2 = `${prefix} ${+n}`;
        site.trees.push({code: c2, id: DPLogic.treeKey(`${prefix} ${n}`), num: +n, ...point(cellAt, r, col, c2)});
      }
    }
    for (const s of sites) { const seen = new Set(); for (const t of s.trees) { if (seen.has(t.id)) problems.push({k: 'xDup', v: {code: t.code}}); seen.add(t.id); } }
    return {sites: sites.filter(s => s.trees.length), problems};
  }
  async function readTreeWorkbook(arrayBuffer) {
    const ExcelJS = await lib();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);
    const grids = []; wb.eachSheet(ws => grids.push({name: ws.name, g: gridOf(ws)}));
    return readGrids(grids);
  }
  const readTreeRows = (rows, name = 'CSV') => readGrids([{name, g: gridOfRows(rows)}]);

  // A sheet's name as Excel takes it: no * ? : / \\ [ ], no quote at the ends, 31 letters at most, each name once in a file
  // (a garden called "A/B", or two gardens with the same name, made the whole export fail)
  const sheetName = (wb, v) => {
    const base = String(v ?? '').replace(/[*?:/\\[\]\u0000-\u001f]+/g, '-').trim().slice(0, 31).replace(/^'+|'+$/g, '').trim() || 'Sheet';
    const used = new Set(wb.worksheets.map(w => w.name.toLowerCase()));
    const free = n => !used.has(n.toLowerCase()) && n.toLowerCase() !== 'history';   // Excel keeps "History" for itself
    let n = base; for (let i = 2; !free(n); i++) n = base.slice(0, 31 - String(i).length - 3) + ` (${i})`;
    return n;
  };

  // Writes an Excel file from sheets [{name, rows: [[...]], widths}] and downloads it.
  async function download(filename, sheets) {
    const ExcelJS = await lib();
    const wb = new ExcelJS.Workbook();
    for (const sh of sheets) {
      const ws = wb.addWorksheet(sheetName(wb, sh.name));
      const hr = sh.headRow || 0;
      sh.rows.forEach((r, i) => {
        const row = ws.addRow(r);
        if (i < hr) row.font = {bold: true, size: 13};
        if (i === hr) { row.font = {bold: true}; row.eachCell(c => { c.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFE1F1EA'}}; }); }
      });
      // text columns: what is typed or pasted stays as written (2019-06 stays 2019-06, not a date)
      for (const c of sh.textCols || []) ws.getColumn(c + 1).numFmt = '@';
      for (const [r, c] of sh.red || []) { const cell = ws.getCell(r + 1, c + 1); cell.font = {bold: true, color: {argb: 'FFD92D33'}}; }
      ws.columns.forEach((c, i) => { c.width = (sh.widths && sh.widths[i]) || 14; });
      if (sh.rows.length > hr + 1) ws.views = [{state: 'frozen', ySplit: hr + 1}];
    }
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 300000);   // kept a while: the iPhone asks first, and the file is only read after the answer
  }

  // A workbook drawn by the caller (fills, merges, notes...): fill(wb, ExcelJS) adds the sheets, then it downloads.
  async function build(filename, fill) {
    const ExcelJS = await lib();
    const wb = new ExcelJS.Workbook(); wb.creator = 'LKE'; wb.created = new Date();
    await fill(wb, ExcelJS);
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 300000);   // kept a while: the iPhone asks first, and the file is only read after the answer
  }

  // first sheet as plain rows: [[cell, ...], ...] (empty rows dropped, dates stay Date objects)
  async function readRows(arrayBuffer) {
    const ExcelJS = await lib();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);
    const ws = wb.worksheets[0]; if (!ws) return [];
    const out = [];
    ws.eachRow({includeEmpty: false}, row => {
      const r = []; for (let c = 1; c <= row.cellCount; c++) { const v = val(row.getCell(c)); r.push(v == null ? '' : v); }
      if (r.some(v => String(v).trim() !== '')) out.push(r);
    });
    return out;
  }

  window.DPExcel = {readTreeWorkbook, readTreeRows, readRows, download, build, lib};
})();
