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
  // Returns {sites: [{prefix, name, trees: [{code, id, num, lat, lng, alt, variety, planted}]}], problems: [{k, v}]}
  async function readTreeWorkbook(arrayBuffer) {
    const ExcelJS = await lib();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);
    const sites = [], problems = [];
    wb.eachSheet(ws => {
      const titles = [];
      ws.eachRow({includeEmpty: false}, (row, r) => row.eachCell((cell, c) => {
        if (cell.isMerged && cell.master && cell.master.address !== cell.address) return;   // merged title: only the first cell
        const v = val(cell); const m = typeof v === 'string' && v.match(TITLE);
        if (m) titles.push({r, c, name: m[1].trim(), prefix: m[2].toUpperCase()});
      }));
      for (const tt of titles) {
        let hr = null;
        for (let r = tt.r + 1; r <= tt.r + 5; r++) if (/^(编号|編號|树号|樹號|no\.?|tree)$/i.test(String(val(ws.getCell(r, tt.c)) ?? '').trim())) { hr = r; break; }
        if (!hr) { problems.push({k: 'xNoHeader', v: {sheet: ws.name, name: tt.name}}); continue; }
        // which column holds what (stops at the first empty header cell); fallback: 编号, 纬度, 经度, 海拔
        const col = {lat: tt.c + 1, lng: tt.c + 2, alt: tt.c + 3, variety: null, planted: null};
        for (let c = tt.c + 1; c <= tt.c + 8; c++) {
          const h = String(val(ws.getCell(hr, c)) ?? '').trim(); if (!h) break;
          for (const k in HEAD) if (HEAD[k].test(h)) col[k] = c;
        }
        const trees = [];
        for (let r = hr + 1; r <= ws.rowCount; r++) {
          const code = val(ws.getCell(r, tt.c));
          if (code === null || code === undefined || String(code).trim() === '') {
            // a few empty rows inside a list: carry on when the next filled row is another tree of this garden
            let nx = 0; for (let k = r + 1; k <= Math.min(ws.rowCount, r + 5); k++) { const v2 = String(val(ws.getCell(k, tt.c)) ?? '').trim(); if (v2) { nx = k; break; } }
            const m2 = nx && String(val(ws.getCell(nx, tt.c))).trim().toUpperCase().match(/^([A-Z]+)\s*(\d+)$/);
            if (m2 && m2[1] === tt.prefix) { r = nx - 1; continue; }
            break;
          }
          const s = String(code).trim().toUpperCase();
          const m = s.match(/^([A-Z]+)\s*(\d+)$/);
          if (!m || m[1] !== tt.prefix) { problems.push({k: 'xBadCode', v: {sheet: ws.name, row: r, code: s, prefix: tt.prefix}}); continue; }
          let lat = num(val(ws.getCell(r, col.lat))), lng = num(val(ws.getCell(r, col.lng))), alt = num(val(ws.getCell(r, col.alt)));
          if (Number.isNaN(lat) || Number.isNaN(lng) || (lat != null && Math.abs(lat) > 90) || (lng != null && Math.abs(lng) > 180)) {
            problems.push({k: 'xBadLatLng', v: {code: `${tt.prefix} ${+m[2]}`}}); lat = lng = null;
          }
          if (lat == null || lng == null) lat = lng = null;
          if (Number.isNaN(alt)) alt = null;
          const variety = col.variety ? String(val(ws.getCell(r, col.variety)) ?? '').trim() || null : null;
          const planted = col.planted ? dateOf(val(ws.getCell(r, col.planted))) : null;
          trees.push({code: `${tt.prefix} ${+m[2]}`, id: DPLogic.treeKey(`${tt.prefix} ${m[2]}`), num: +m[2], lat, lng, alt, variety, planted});
        }
        const seen = new Set();
        for (const t of trees) { if (seen.has(t.id)) problems.push({k: 'xDup', v: {code: t.code}}); seen.add(t.id); }
        sites.push({prefix: tt.prefix, name: tt.name, sheet: ws.name, trees});
      }
    });
    return {sites, problems};
  }

  // Writes an Excel file from sheets [{name, rows: [[...]], widths}] and downloads it.
  async function download(filename, sheets) {
    const ExcelJS = await lib();
    const wb = new ExcelJS.Workbook();
    for (const sh of sheets) {
      const ws = wb.addWorksheet(String(sh.name).slice(0, 31));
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
    setTimeout(() => URL.revokeObjectURL(url), 4000);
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

  window.DPExcel = {readTreeWorkbook, readRows, download, lib};
})();
