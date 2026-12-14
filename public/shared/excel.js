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
    if (v && typeof v === 'object') v = v.result ?? v.text ?? (v.richText ? v.richText.map(r => r.text).join('') : null);
    return v;
  };
  const num = v => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(String(v).trim()); return isFinite(n) ? n : NaN; };

  // Returns {sites: [{prefix, name, trees: [{code, num, lat, lng, alt}]}], problems: [text]}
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
        for (let r = tt.r + 1; r <= tt.r + 5; r++) if (String(val(ws.getCell(r, tt.c)) ?? '').trim() === '编号') { hr = r; break; }
        if (!hr) { problems.push(`${ws.name}: ${tt.name} 下面找不到「编号」那一行`); continue; }
        const trees = [];
        for (let r = hr + 1; r <= ws.rowCount; r++) {
          const code = val(ws.getCell(r, tt.c));
          if (code === null || code === undefined || String(code).trim() === '') break;
          const s = String(code).trim().toUpperCase();
          const m = s.match(/^([A-Z]+)\s*(\d+)$/);
          if (!m || m[1] !== tt.prefix) { problems.push(`${ws.name} 第 ${r} 行：树号「${s}」跟代号 ${tt.prefix} 对不上，跳过`); continue; }
          let lat = num(val(ws.getCell(r, tt.c + 1))), lng = num(val(ws.getCell(r, tt.c + 2))), alt = num(val(ws.getCell(r, tt.c + 3)));
          if (Number.isNaN(lat) || Number.isNaN(lng) || (lat != null && Math.abs(lat) > 90) || (lng != null && Math.abs(lng) > 180)) {
            problems.push(`${tt.prefix} ${+m[2]}：经纬度看不懂，当作没有位置`); lat = lng = null;
          }
          if (Number.isNaN(alt)) alt = null;
          trees.push({code: `${tt.prefix} ${+m[2]}`, num: +m[2], lat, lng, alt});
        }
        const seen = new Set();
        for (const t of trees) { if (seen.has(t.code)) problems.push(`${t.code} 重复了`); seen.add(t.code); }
        sites.push({prefix: tt.prefix, name: tt.name, sheet: ws.name, trees});
      }
    });
    return {sites, problems};
  }

  window.DPExcel = {readTreeWorkbook, lib};
})();
