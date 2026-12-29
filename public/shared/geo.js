// Map files: reads KML, KMZ (zipped KML, as Google Earth saves it), GPX and GeoJSON; writes KML.
// Reading gives {points: [{name, lat, lng, alt, data}], polys: [{name, poly: [[lat, lng], ...], data}]}.
// Points are trees (named like "AB 12", or just "12" with the garden picked on screen); outlines are blocks.
(function () {
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : null; };
  const okLL = (lat, lng) => lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

  // ---------- zip (KMZ): the first .kml file inside ----------
  async function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('KMZ');
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function kmlFromZip(buf) {
    const b = new Uint8Array(buf), v = new DataView(buf);
    // the central directory lists every file with its real sizes (the local headers may leave them out)
    let end = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('zip');
    const count = v.getUint16(end + 10, true); let p = v.getUint32(end + 16, true);
    const files = [];
    for (let k = 0; k < count && v.getUint32(p, true) === 0x02014b50; k++) {
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      files.push({name, method, size, off}); p += 46 + nl + xl + cl;
    }
    const f = files.find(x => /(^|\/)doc\.kml$/i.test(x.name)) || files.find(x => /\.kml$/i.test(x.name));
    if (!f) throw new Error('zip');
    const lh = f.off, data = b.subarray(lh + 30 + v.getUint16(lh + 26, true) + v.getUint16(lh + 28, true), lh + 30 + v.getUint16(lh + 26, true) + v.getUint16(lh + 28, true) + f.size);
    const out = f.method === 0 ? data : f.method === 8 ? await inflate(data) : null;
    if (!out) throw new Error('zip');
    return new TextDecoder().decode(out);
  }

  // ---------- KML ----------
  const kids = (el, tag) => [...el.getElementsByTagNameNS('*', tag)];
  const text = (el, tag) => { const x = el && kids(el, tag)[0]; return x ? x.textContent.trim() : ''; };
  const coords = s => String(s || '').trim().split(/\s+/).map(c => c.split(',').map(Number)).filter(c => c.length >= 2 && isFinite(c[0]) && isFinite(c[1]));
  function readKml(str) {
    const doc = new DOMParser().parseFromString(str, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('KML');
    const points = [], polys = [];
    for (const pm of kids(doc, 'Placemark')) {
      const name = text(pm, 'name'), data = {};
      for (const d of kids(pm, 'Data')) data[d.getAttribute('name')] = text(d, 'value');
      for (const d of kids(pm, 'SimpleData')) data[d.getAttribute('name')] = d.textContent.trim();
      for (const pt of kids(pm, 'Point')) { const c = coords(text(pt, 'coordinates'))[0]; if (c && okLL(c[1], c[0])) points.push({name, lat: c[1], lng: c[0], alt: c.length > 2 && c[2] ? c[2] : null, data}); }
      for (const pg of kids(pm, 'Polygon')) {
        const ring = kids(pg, 'outerBoundaryIs')[0] || pg, c = coords(text(ring, 'coordinates'));
        const poly = c.filter(x => okLL(x[1], x[0])).map(x => [x[1], x[0]]);
        if (poly.length > 3 && poly[0][0] === poly[poly.length - 1][0] && poly[0][1] === poly[poly.length - 1][1]) poly.pop();   // KML closes the ring; the app does not
        if (poly.length > 2) polys.push({name, poly, data});
      }
    }
    return {points, polys};
  }

  // ---------- GPX: waypoints ----------
  function readGpx(str) {
    const doc = new DOMParser().parseFromString(str, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('GPX');
    const points = [];
    for (const w of kids(doc, 'wpt')) {
      const lat = num(w.getAttribute('lat')), lng = num(w.getAttribute('lon'));
      if (okLL(lat, lng)) points.push({name: text(w, 'name'), lat, lng, alt: num(text(w, 'ele')), data: {}});
    }
    return {points, polys: []};
  }

  // ---------- GeoJSON ----------
  function readGeoJson(str) {
    const j = JSON.parse(str), points = [], polys = [];
    const feats = j.type === 'FeatureCollection' ? j.features || [] : j.type === 'Feature' ? [j] : [{type: 'Feature', geometry: j, properties: {}}];
    for (const f of feats) {
      const g = f && f.geometry, pr = (f && f.properties) || {}, name = String(pr.name ?? pr.Name ?? pr.title ?? pr.id ?? '').trim(), data = {};
      for (const [k, v] of Object.entries(pr)) if (v != null && typeof v !== 'object') data[k] = String(v);
      if (!g) continue;
      const pts = g.type === 'Point' ? [g.coordinates] : g.type === 'MultiPoint' ? g.coordinates : [];
      for (const c of pts) if (c && okLL(c[1], c[0])) points.push({name, lat: c[1], lng: c[0], alt: c[2] ?? null, data});
      const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : [];
      for (const r of rings) {
        const poly = (r || []).filter(c => okLL(c[1], c[0])).map(c => [c[1], c[0]]);
        if (poly.length > 3 && poly[0][0] === poly[poly.length - 1][0] && poly[0][1] === poly[poly.length - 1][1]) poly.pop();
        if (poly.length > 2) polys.push({name, poly, data});
      }
    }
    return {points, polys};
  }

  const KINDS = /\.(kml|kmz|gpx|geojson|json)$/i;
  const isMapFile = f => KINDS.test(f.name || '');
  async function read(file) {
    const ext = (file.name.match(KINDS) || [])[1].toLowerCase();
    if (ext === 'kmz') return readKml(await kmlFromZip(await file.arrayBuffer()));
    const str = await file.text();
    if (ext === 'kml') return readKml(str);
    if (ext === 'gpx') return readGpx(str);
    return readGeoJson(str);
  }

  // ---------- writing KML ----------
  // hidden control letters (pasted into a note) are not allowed in this kind of file: Google Earth would refuse it
  const x = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[<>&'"]/g, c => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'})[c]);
  const fix = n => Math.round(n * 1e7) / 1e7;
  // #rrggbb -> KML aabbggrr
  const kcol = (hex, a = 'ff') => { const h = /^#?([0-9a-f]{6})$/i.exec(hex || '') ? hex.replace('#', '') : '2fae6f'; return a + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2); };
  const DOT = 'https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png';
  // folders: [{name, points: [{name, lat, lng, alt, style, desc, data}], polys: [{name, poly, color, desc, data}], folders}]
  // styles: {id: '#rrggbb'} for points
  function kml(title, folders, styles = {}) {
    const ext = data => data && Object.keys(data).length ? `<ExtendedData>${Object.entries(data).filter(([, v]) => v != null && v !== '').map(([k, v]) => `<Data name="${x(k)}"><value>${x(v)}</value></Data>`).join('')}</ExtendedData>` : '';
    const pt = p => `<Placemark><name>${x(p.name)}</name>${p.desc ? `<description>${x(p.desc)}</description>` : ''}${p.style ? `<styleUrl>#${x(p.style)}</styleUrl>` : ''}${ext(p.data)}<Point><coordinates>${fix(p.lng)},${fix(p.lat)}${p.alt != null && p.alt !== '' ? ',' + p.alt : ''}</coordinates></Point></Placemark>`;
    const pg = b => { const ring = [...b.poly, b.poly[0]].map(c => `${fix(c[1])},${fix(c[0])}`).join(' ');
      return `<Placemark><name>${x(b.name)}</name>${b.desc ? `<description>${x(b.desc)}</description>` : ''}<Style><LineStyle><color>${kcol(b.color)}</color><width>2.5</width></LineStyle><PolyStyle><color>${kcol(b.color, '33')}</color></PolyStyle></Style>${ext(b.data)}<Polygon><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`; };
    const folder = f => `<Folder><name>${x(f.name)}</name>${(f.polys || []).filter(b => b.poly && b.poly.length > 2).map(pg).join('')}${(f.points || []).map(pt).join('')}${(f.folders || []).map(folder).join('')}</Folder>`;
    const st = Object.entries(styles).map(([id, c]) => `<Style id="${x(id)}"><IconStyle><color>${kcol(c)}</color><scale>0.8</scale><Icon><href>${DOT}</href></Icon></IconStyle><LabelStyle><scale>0.7</scale></LabelStyle></Style>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(title)}</name>${st}${folders.map(folder).join('')}</Document></kml>\n`;
  }
  function download(name, str) {
    const url = URL.createObjectURL(new Blob([str], {type: 'application/vnd.google-earth.kml+xml'}));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 300000);   // kept a while: the iPhone asks first, and the file is only read after the answer
  }

  window.DPGeo = {read, isMapFile, readKml, readGpx, readGeoJson, kmlFromZip, kml, download, ACCEPT: '.kml,.kmz,.gpx,.geojson,.json'};
})();
