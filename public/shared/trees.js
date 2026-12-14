// Small helpers about trees, shared by both apps.
(function () {
  const treeId = code => String(code).trim().toUpperCase().replace(/\s+/g, '-');           // "LP 222" -> "LP-222"
  const siteOf = code => String(code).trim().toUpperCase().match(/^[A-Z]+/)?.[0] || '';
  const hasLoc = t => typeof t.lat === 'number' && typeof t.lng === 'number';

  function ageYears(planted) {
    if (!planted) return null;
    const d = new Date(planted); if (isNaN(d)) return null;
    return Math.max(0, (Date.now() - d) / (365.25 * 864e5));
  }

  // Trees whose location needs a look: none at all, or several trees on exactly the same point.
  // Returns Map(id -> {kind: 'missing'|'shared', with: [codes of the other trees on that point]})
  function locationIssues(trees) {
    const out = new Map(), at = new Map();
    for (const t of trees) {
      if (t.status === 'dead') continue;
      if (!hasLoc(t)) { out.set(t.id, {kind: 'missing'}); continue; }
      const k = t.lat.toFixed(7) + ',' + t.lng.toFixed(7);
      (at.get(k) || at.set(k, []).get(k)).push(t);
    }
    for (const list of at.values()) if (list.length > 1)
      for (const t of list) out.set(t.id, {kind: 'shared', with: list.filter(x => x !== t).map(x => x.code)});
    return out;
  }

  // Distance in metres between two points (for "new GPS reading is far from the saved one").
  function metres(a, b) {
    const R = 6371000, r = x => x * Math.PI / 180;
    const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  // Phone's GPS, best reading within a few seconds. Resolves {lat, lng, alt, acc}.
  function readGps(maxWaitMs = 12000) {
    return new Promise((ok, no) => {
      if (!navigator.geolocation) return no(new Error('noGps'));
      let best = null, done = false;
      const finish = () => { if (done) return; done = true; navigator.geolocation.clearWatch(w); best ? ok(best) : no(new Error('noGps')); };
      const w = navigator.geolocation.watchPosition(p => {
        const c = p.coords, r = {lat: c.latitude, lng: c.longitude, alt: c.altitude, acc: c.accuracy};
        if (!best || r.acc < best.acc) best = r;
        if (best.acc <= 5) finish();
      }, e => { if (!best) { done = true; navigator.geolocation.clearWatch(w); no(e); } }, {enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs});
      setTimeout(finish, maxWaitMs);
    });
  }

  window.DPTrees = {treeId, siteOf, hasLoc, ageYears, locationIssues, metres, readGps};
})();
