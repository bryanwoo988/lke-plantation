// UI kit shared by both apps: icons, toasts, sheets, menus, app shell (side menu / bottom bar), login screen.
(function () {
  const {$, $$, esc, t} = DP;
  const P = {
    askme: '<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/><path d="M10.600 10a2.400 2.400 0 1 1 3.400 2.200c-.7.300-1 .8-1 1.500"/><path d="M13 16.600v.01"/>',
    sendUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
    dash: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
    map: '<path d="m9 4-6 2.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4z"/><path d="M9 4v13M15 6.5v13"/>',
    tree: '<path d="M12 22v-6"/><path d="M8 22h8"/><path d="M12 16c-4.4 0-7-2.6-7-6a5 5 0 0 1 3.1-4.6A4.5 4.5 0 0 1 12 2a4.5 4.5 0 0 1 3.9 3.4A5 5 0 0 1 19 10c0 3.4-2.6 6-7 6z"/>',
    pin: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
    share: '<path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
    file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    tasks: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="m9 12 2 2 4-4M9 17h6"/>',
    review: '<path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z"/><path d="m8 12 3 3 5-6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.4 3.3-5.5 6.5-5.5s5.9 2.1 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c1.9.7 3.2 2.6 3.5 5.4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6.5 8-6.5s7.2 2.5 8 6.5"/>',
    box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4-6"/><path d="M4 18h16"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8h.2a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1.1z"/>',
    info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5v.01"/>',
    globe: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5s1.3-6.7 3.9-9.5z"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 20.5l1.6-5A8.4 8.4 0 1 1 21 11.5z"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    filter: '<path d="M3 5h18l-7 8.5V20l-4-2v-4.5z"/>',
    chevR: '<path d="m9 6 6 6-6 6"/>', chevL: '<path d="m15 6-6 6 6 6"/>', chevD: '<path d="m6 9 6 6 6-6"/>', chevU: '<path d="m6 15 6-6 6 6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    mic: '<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/>',
        check2: '<path d="m1.5 12.5 4.5 4.5L15.5 7.5"/><path d="m11 16.5.5.5L21 7.5"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3z"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5L5 20"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>', flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 7v5l3 2"/>',
    // one icon per state, the same everywhere (Bryan 12-19: workers who read little go by the shape)
    stTodo: '<circle cx="12" cy="12" r="8"/>',
    hourglass: '<path d="M6 3h12M6 21h12"/><path d="M7.5 3v1.5a4.5 4.5 0 0 0 9 0V3M7.5 21v-1.5a4.5 4.5 0 0 1 9 0V21M12 9v6"/>',
    alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4.5M12 16.8v.01M3.5 5.5 6.5 3M20.5 5.5 17.5 3"/>',
    calCheck: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15.5l2 2 4-4"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    drop: '<path d="M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12z"/>',
    leaf: '<path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15z"/><path d="M5 19 13 11"/>',
    // 土壤 (soil readings): a sprout over two layers of ground
    soil: '<path d="M3 20h18"/><path d="M6 16.5h12"/><path d="M12 16.5V10"/><path d="M12 11c0-3-2-5-5.5-5 0 3 2 5 5.5 5zM12 10c0-2.6 2-4.6 5-4.6 0 2.6-2 4.6-5 4.6z"/>',
    sprout: '<path d="M12 21v-9"/><path d="M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 10c0-3.5 2.5-6 7-6 0 3.5-2.5 6-7 6z"/>',
    scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/>',
    spray: '<path d="M8 10h7v11H8z"/><path d="M10 10V7h3v3M13 7h3M18 4v.01M20 6v.01M18 8v.01M21 3v.01"/>',
    bug: '<rect x="8" y="7" width="8" height="13" rx="4"/><path d="M12 7V4M9 4l1.5 2M15 4l-1.5 2M3 11h5M16 11h5M3 17h5M16 17h5"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L3 9M4 13a8 8 0 0 0 14.6 4.5L21 15"/><path d="M3 4v5h5M21 20v-5h-5"/>',
    cloud: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18z"/>',
    cloudOff: '<path d="M3 3l18 18M8.5 8.2A5 5 0 0 0 7 18h11M20.8 16.5A4 4 0 0 0 19.5 10a6 6 0 0 0-8.7-4.3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
    resize: '<path d="M21 15v6h-6"/><path d="M21 21l-7-7"/><path d="M9 3H3v6"/><path d="M3 3l7 7"/>',
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18M10.6 5.1A9.9 9.9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.9 3.7M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    gantt: '<path d="M3 4v16M6 7h8M9 12h11M6 17h6"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15v3M12 10v8M17 6v12"/>',
    pie: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
    bars: '<path d="M5 20v-8M12 20V5M19 20v-5"/>',
    trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    fruit: '<path d="M12 21c-4.4 0-7-3-7-7.5S8 5 12 5s7 4 7 8.5S16.4 21 12 21z"/><path d="M12 5V2.5M9 9l-1-1M15 9l1-1M7 13H5.5M18.5 13H17M9 17l-1 1M15 17l1 1M12 19.5V21"/>',
    tie: '<path d="M7 4c3 2 7 2 10 0M8 4l4 17 4-17"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    pen: '<path d="M3 21c3-1 5-4 8-7l6-6a2.1 2.1 0 0 0-3-3l-6 6c-3 3-6 5-7 8z"/><path d="m13 7 4 4"/>',
    ellipse: '<ellipse cx="12" cy="12" rx="9" ry="6.5"/>',
    square: '<rect x="4" y="5" width="16" height="14" rx="1.5"/>',
    arrow: '<path d="M5 19 19 5"/><path d="M10 5h9v9"/>',
    sortD: '<path d="M7 4v16M3 16l4 4 4-4"/><path d="M14 6h7M14 11h5M14 16h3"/>',
    sortU: '<path d="M7 20V4M3 8l4-4 4 4"/><path d="M14 6h3M14 11h5M14 16h7"/>',
    text: '<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>',
    move: '<path d="M12 3v18M3 12h18"/><path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    polygon: '<path d="m12 3 8 6-3 11H7L4 9z"/><circle cx="12" cy="3" r="1.3"/><circle cx="20" cy="9" r="1.3"/><circle cx="17" cy="20" r="1.3"/><circle cx="7" cy="20" r="1.3"/><circle cx="4" cy="9" r="1.3"/>',
    crosshair: '<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5"/>',
    nav: '<path d="M3 11 21 3l-8 18-2-8z"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    megaphone: '<path d="M3 11v3a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    rain: '<path d="M7 14.5a4.5 4.5 0 1 1 .9-8.9A5.6 5.6 0 0 1 18.6 7.6 3.6 3.6 0 0 1 17.5 14.5z"/><path d="M8 18l-1 2.5M12.5 18l-1 2.5M17 18l-1 2.5"/>',
    raingauge: '<path d="M6 3h12l-1.5 3H7.5z"/><path d="M8 6v13.5A1.5 1.5 0 0 0 9.5 21h5a1.5 1.5 0 0 0 1.5-1.5V6"/><path d="M8 13h8M13 9.5h3M13 16.5h3"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 7h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>',
    backspace: '<path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z"/><path d="m12 9.5 5 5M17 9.5l-5 5"/>',
    wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5v.01"/>',
  };
  const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || P.info}</svg>`;
  // The LKE GROUP logo (a picture next to this file, so the path works wherever the app is served from)
  const LOGO_SRC = new URL('brand/logo-tile.png', (document.currentScript && document.currentScript.src) || location.href).href;
  const LOGO = `<img src="${LOGO_SRC}" alt="LKE GROUP">`;

  // ---------- small helpers ----------
  const INTL = {'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', en: 'en-MY', ms: 'ms-MY', my: 'my-MM', id: 'id-ID', vi: 'vi-VN', th: 'th-TH', km: 'km-KH', bn: 'bn-BD', ne: 'ne-NP'};
  const loc = () => INTL[DP.lang] || 'en';
  DP.locale = loc;
  const asDate = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(v + 'T12:00:00') : new Date(DP.toMs(v));
  // making a date or number formatter is slow (a list of 200 rows made 200 of them), so each one is made once per
  // language and kept
  const fmts = new Map();
  const IF = (kind, o) => { const k = kind + loc() + JSON.stringify(o); let f = fmts.get(k); if (!f) { f = new Intl[kind](loc(), o); fmts.set(k, f); } return f; };
  DP.intl = IF;
  const DF = o => IF('DateTimeFormat', o);
  const fmt = {
    date: v => v ? DF({year: 'numeric', month: 'short', day: 'numeric'}).format(asDate(v)) : '',
    month: m => m ? DF({year: 'numeric', month: 'long'}).format(asDate(m.slice(0, 7) + '-15')) : '',
    day: v => v ? DF({month: 'short', day: 'numeric', weekday: 'short'}).format(asDate(v)) : '',
    time: v => v ? DF({hour: '2-digit', minute: '2-digit'}).format(asDate(v)) : '',
    dt: v => v ? DF({month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'}).format(asDate(v)) : '',
    // release time of a version: shown in Malaysia time, 24-hour, so it reads the same on every phone
    release: c => !c ? '' : c.at ? DF({year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kuala_Lumpur'}).format(new Date(c.at)) : fmt.date(c.date),
    n: (v, d = 0) => v == null || isNaN(v) ? '—' : IF('NumberFormat', {maximumFractionDigits: d}).format(Number(v)),
    ago(v) {
      const ms = DP.toMs(v); if (!ms) return '';
      const s = (Date.now() - ms) / 1000, rtf = IF('RelativeTimeFormat', {numeric: 'auto'});
      if (s < 60) return rtf.format(0, 'second'); if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
      if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour'); if (s < 86400 * 30) return rtf.format(-Math.round(s / 86400), 'day');
      return fmt.date(ms);
    },
  };
  const hash = s => [...String(s || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const initials = n => { n = String(n || '').trim(); const w = n.split(/\s+/); return /^[㐀-鿿]/.test(n) ? n[0] : (w.length > 1 ? w[0][0] + w[w.length - 1][0] : n.slice(0, 2)).toUpperCase(); };
  // no own name yet (empty, or still "Super Admin" from the first login): a person icon instead of letters
  const noName = n => { n = String(n || '').trim(); return !n || n === '超级管理员' || n === t('superAdminName'); };
  // a profile picture is a small data: picture or an https link; anything else (a quote could break out of url()) is ignored
  const okPic = p => typeof p === 'string' && /^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/[^'"()\\\s]+)$/.test(p);
  const av = (u, cls = '') => u && okPic(u.photo) ? `<span class="av ${cls}" style="background-image:url('${esc(u.photo)}')"></span>`
    : `<span class="av c${hash(u && (u.uid || u.id || u.name)) % 6 + 1} ${cls}${noName(u && u.name) ? ' noname' : ''}">${noName(u && u.name) ? icon('user') : esc(initials(u && u.name))}</span>`;
  const roleName = r => t('role_' + r);
  const pill = (txt, c = '') => `<span class="pill ${c}">${esc(txt)}</span>`;
  const empty = (ic, title, text = '', act = '') => `<div class="empty"><div class="e-ic">${icon(ic)}</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${act}</div>`;

  // toast(msg) = done (green tick), toast(msg, true) = error (red), toast(msg, 'warn') = heads-up (amber); a tap closes it
  function toast(msg, bad) {
    $$('.toast').forEach(x => x.remove());
    const warn = bad === 'warn';
    const d = document.createElement('div'); d.className = 'toast' + (warn ? ' warn' : bad ? ' bad' : '');
    d.innerHTML = icon(warn ? 'info' : bad ? 'alert' : 'check') + `<span>${esc(msg)}</span>`;
    d.onclick = () => d.remove();
    document.body.appendChild(d); setTimeout(() => d.remove(), msg.length > 40 ? 3200 : 2600);
    // a page with a bar at the bottom (新工作): the message sits above the bar, so it covers neither the words nor the button
    const sb = $$('.sendbar').find(x => x.offsetParent);
    if (sb) { const top = sb.getBoundingClientRect().top; if (top > 0 && top < innerHeight) d.style.bottom = Math.round(innerHeight - top + 12) + 'px'; }
  }

  // A required field left empty: short red toast, the field scrolled into view, outlined red with the message under it, and the cursor put in it.
  // target = the input/select/box (or a selector); returns undefined so callers can `return miss(...)`.
  function miss(target, msg) {
    toast(msg, true);
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el || !el.isConnected) return;
    const f = el.closest('.field, .fieldrow, .matsbox') || (el.matches('button,input,select,textarea') ? null : el);
    if (!f) return;
    $$('.miss').forEach(x => { x.classList.remove('miss'); const m = x.querySelector(':scope > .misstext'); if (m) m.remove(); });
    f.classList.add('miss');
    const m = document.createElement('small'); m.className = 'misstext'; m.textContent = msg; f.appendChild(m);
    try { f.scrollIntoView({behavior: 'smooth', block: 'center'}); } catch (e) { f.scrollIntoView(); }
    const inp = el.matches('input,select,textarea') ? el : f.querySelector('input:not([type=hidden]):not([type=checkbox]),textarea,select');
    if (inp) setTimeout(() => { try { inp.focus({preventScroll: true}); } catch (e) { /* old browsers */ } }, 380);
    const clear = () => { f.classList.remove('miss'); m.remove(); f.removeEventListener('input', clear); f.removeEventListener('change', clear); f.removeEventListener('click', clear); };
    f.addEventListener('input', clear); f.addEventListener('change', clear); setTimeout(() => f.addEventListener('click', clear), 450);
  }

  // Chips that can be put in order: hold a chip (finger) or press and move it (mouse), then drag it to its new place.
  // done(order) gets the chips' data-tr numbers in their new order; nothing is saved here.
  function sortChips(box, done) {
    const chips = () => [...box.children].filter(c => c.classList.contains('chip'));
    if (chips().length < 2) return;
    box.classList.add('sortable');
    const num = c => +((c.querySelector('[data-tr]') || {dataset: {}}).dataset.tr);
    let drag = null, cand = null, timer = null, sx = 0, sy = 0, moved = false, swallow = false, pid = null;
    const start = c => { drag = c; cand = null; c.classList.add('dragging'); box.classList.add('sorting'); try { box.setPointerCapture(pid); } catch (e) { /* not captured: moves still come while over the list */ } try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* no vibration */ } };
    const stop = () => { clearTimeout(timer); timer = null; cand = null; if (!drag) return; const c = drag; drag = null;
      c.classList.remove('dragging'); box.classList.remove('sorting'); swallow = true; setTimeout(() => { swallow = false; }, 400);
      if (moved) { moved = false; done(chips().map(num)); } };
    box.addEventListener('pointerdown', e => {
      const c = e.target.closest('.chip'); if (!c || c.parentNode !== box || e.target.closest('.x') || (e.pointerType === 'mouse' && e.button !== 0)) return;
      sx = e.clientX; sy = e.clientY; moved = false; cand = c; pid = e.pointerId; clearTimeout(timer);
      if (e.pointerType !== 'mouse') timer = setTimeout(() => { if (cand === c) start(c); }, 350);
    });
    box.addEventListener('pointermove', e => {
      if (!drag) {
        if (!cand || Math.hypot(e.clientX - sx, e.clientY - sy) < 7) return;
        if (e.pointerType === 'mouse') start(cand); else { clearTimeout(timer); cand = null; return; }   // a finger that moves before the hold is a scroll
      }
      e.preventDefault();
      const over = document.elementFromPoint ? document.elementFromPoint(e.clientX, e.clientY) : null, tg = over && over.closest('.chip');
      if (!tg || tg === drag || tg.parentNode !== box) return;
      const l = chips(), a = l.indexOf(drag), b = l.indexOf(tg);
      // swap only once the pointer is past the middle of the other chip (on the same line), so chips of different widths don't jump back and forth
      const r = tg.getBoundingClientRect(), rd = drag.getBoundingClientRect();
      if (r.width && Math.abs(r.top - rd.top) < r.height / 2 && (a < b ? e.clientX < r.left + r.width / 2 : e.clientX > r.left + r.width / 2)) return;
      box.insertBefore(drag, a < b ? tg.nextSibling : tg); moved = true;
    });
    box.addEventListener('pointerup', stop); box.addEventListener('pointercancel', stop);
    box.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, {passive: false});
    box.addEventListener('contextmenu', e => { if (drag || timer) e.preventDefault(); });
    box.addEventListener('click', e => { if (swallow || drag) { e.preventDefault(); e.stopPropagation(); } }, true);
  }

  // A row of chips that scrolls sideways and can be put in order (the map's gardens):
  // finger: hold a chip still for a moment, then drag; a finger that moves first just scrolls the row.
  // mouse: press a chip and move it. The chip follows the pointer, the others slide out of the way,
  // and the row scrolls by itself when the chip is held near either end. A plain tap still picks the chip.
  // done(keys) gets the chips' keys in their new order, only when the order changed; nothing is saved here.
  function dragRow(box, {key = c => c.dataset.s, done, skip = c => !c.dataset.s} = {}) {
    const chips = () => [...box.children].filter(c => c.classList.contains('chip'));
    const movable = () => chips().filter(c => !skip(c));
    if (movable().length < 2) return;
    box.classList.add('sortable', 'rowsort');
    let drag = null, cand = null, timer = null, sx = 0, sy = 0, px = 0, grab = 0, pid = null, raf = 0, before = '', swallow = false;
    const keys = () => movable().map(key);
    const place = () => {   // keep the dragged chip under the pointer
      if (!drag) return;
      const br = box.getBoundingClientRect(), x = px - br.left + box.scrollLeft - grab;
      drag.style.setProperty('--tx', (x - drag.offsetLeft) + 'px');
    };
    const reorder = () => {
      if (!drag) return;
      const br = box.getBoundingClientRect(), cx = px - br.left + box.scrollLeft - grab + drag.offsetWidth / 2;
      const others = movable().filter(c => c !== drag);
      let at = others.findIndex(c => cx < c.offsetLeft + c.offsetWidth / 2);
      const target = at < 0 ? null : others[at];
      const nowNext = (() => { let n = drag.nextElementSibling; while (n && (!n.classList.contains('chip') || skip(n))) n = n.nextElementSibling; return n; })();
      if (target === nowNext) return;
      if (!target) { const last = others[others.length - 1]; if (last && last.nextElementSibling === drag) return; }
      // slide the others smoothly (they move in the page at once, then glide from where they were)
      const was = new Map(others.map(c => [c, c.offsetLeft]));
      if (target) box.insertBefore(drag, target); else { const last = others[others.length - 1]; box.insertBefore(drag, last.nextSibling); }
      others.forEach(c => {
        const d = was.get(c) - c.offsetLeft; if (!d) return;
        c.style.transition = 'none'; c.style.transform = `translateX(${d}px)`;
        c.getBoundingClientRect();   // apply before gliding
        c.style.transition = ''; c.style.transform = '';
      });
      place();
      try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) { /* no vibration */ }
    };
    const loop = () => {   // near either end the row scrolls by itself
      if (!drag) return;
      const br = box.getBoundingClientRect(), edge = Math.min(56, br.width / 5);
      let v = 0;
      if (px < br.left + edge) v = -Math.ceil(14 * (1 - (px - br.left) / edge));
      else if (px > br.right - edge) v = Math.ceil(14 * (1 - (br.right - px) / edge));
      if (v) { const s0 = box.scrollLeft; box.scrollLeft = Math.max(0, Math.min(box.scrollWidth - box.clientWidth, s0 + v)); if (box.scrollLeft !== s0) { reorder(); place(); } }
      raf = requestAnimationFrame(loop);
    };
    const start = c => {
      drag = c; cand = null; before = keys().join('|');
      grab = px - c.getBoundingClientRect().left;
      c.style.setProperty('--tx', '0px'); c.classList.add('dragging'); box.classList.add('sorting');
      try { box.setPointerCapture(pid); } catch (e) { /* not captured: moves still come while over the row */ }
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* no vibration */ }
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      clearTimeout(timer); timer = null; cand = null; cancelAnimationFrame(raf);
      if (!drag) return;
      const c = drag; drag = null;
      // glide the chip into its place, then tidy up
      c.classList.add('settle'); c.style.setProperty('--tx', '0px');
      setTimeout(() => { c.classList.remove('dragging', 'settle'); c.style.removeProperty('--tx'); }, 180);
      box.classList.remove('sorting'); swallow = true; setTimeout(() => { swallow = false; }, 400);
      try { box.releasePointerCapture(pid); } catch (e) { /* already released */ }
      const now = keys();
      if (now.join('|') !== before && done) done(now);
    };
    box.addEventListener('pointerdown', e => {
      const c = e.target.closest('.chip');
      if (drag || !c || c.parentNode !== box || skip(c) || (e.pointerType === 'mouse' && e.button !== 0)) return;
      sx = px = e.clientX; sy = e.clientY; cand = c; pid = e.pointerId; clearTimeout(timer);
      if (e.pointerType !== 'mouse') timer = setTimeout(() => { if (cand === c) start(c); }, 380);
    });
    box.addEventListener('pointermove', e => {
      if (e.pointerId !== pid) return;
      px = e.clientX;
      if (!drag) {
        if (!cand || Math.hypot(e.clientX - sx, e.clientY - sy) < 8) return;
        if (e.pointerType === 'mouse') start(cand); else { clearTimeout(timer); cand = null; return; }   // a finger that moves before the hold is a scroll
      }
      e.preventDefault(); reorder(); place();
    });
    box.addEventListener('pointerup', e => { if (e.pointerId === pid) stop(); });
    box.addEventListener('pointercancel', e => { if (e.pointerId === pid) stop(); });
    box.addEventListener('lostpointercapture', e => { if (drag && e.pointerId === pid) stop(); });
    box.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, {passive: false});
    box.addEventListener('contextmenu', e => { if (drag || timer) e.preventDefault(); });
    box.addEventListener('dragstart', e => e.preventDefault());
    box.addEventListener('click', e => { if (swallow || drag) { e.preventDefault(); e.stopPropagation(); } }, true);
    return {busy: () => !!drag || !!timer};
  }

  // Bottom sheet on phones, centred dialog on larger screens. Returns {el, close, q}.
  function sheet({title, sub = '', body = '', foot = '', wide = false, onClose}) {
    const d = document.createElement('dialog'); d.className = 'sheet' + (wide ? ' wide' : '');
    d.innerHTML = `<div class="sh-h"><h2>${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</h2><button class="btn ghost ico sm" data-x aria-label="${esc(t('close'))}">${icon('x')}</button></div>
      <div class="sh-b">${body}</div>${foot ? `<div class="sh-f">${foot}</div>` : ''}`;
    document.body.appendChild(d);
    const close = () => { if (d.open) d.close(); };
    d.addEventListener('close', () => { onClose && onClose(); d.remove(); });
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) close(); });
    d.showModal();
    return {el: d, close, q: s => $(s, d)};
  }
  // Our own yes/no box (window.confirm is blocked in some places)
  function ask(msg, {ok = t('ok'), cancel = t('cancel'), danger = false, title = ''} = {}) {
    return new Promise(res => {
      let ans = false;
      const s = sheet({title: title || msg, body: title ? `<p class="sub">${esc(msg)}</p>` : '',
        foot: `<button class="btn ghost" data-no>${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button>`,
        onClose: () => res(ans)});
      s.q('[data-no]').onclick = () => s.close();
      s.q('[data-ok]').onclick = () => { ans = true; s.close(); };
    });
  }
  // Popover menu next to a button. items: [{id, icon, label, on, danger}] or {sep:true} or {html}
  // A second tap on the same button closes the menu; a tap anywhere else closes it; only one menu at a time.
  function menu(anchor, items, onPick) {
    if (anchor && anchor._menuShut && Date.now() - anchor._menuShut < 600) { anchor._menuShut = 0; return null; }
    let wasOpen = false;
    $$('.menu').forEach(x => { if (x._anchor === anchor) wasOpen = true; if (x._shut) x._shut(); else x.remove(); });
    if (wasOpen) return null;
    const m = document.createElement('div'); m.className = 'menu'; m._anchor = anchor;
    m.innerHTML = items.map(x => x.sep ? '<hr>' : x.html ? x.html : `<button data-id="${esc(x.id)}" class="${x.on ? 'on' : ''} ${x.danger ? 'danger' : ''}">${x.icon ? icon(x.icon) : ''}<span style="flex:1">${esc(x.label)}</span>${x.on ? icon('check') : ''}</button>`).join('');
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    let left = Math.min(Math.max(8, r.right - w), innerWidth - w - 8), top = r.bottom + 8;
    if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 8);
    m.style.left = left + 'px'; m.style.top = top + 'px';
    const shut = () => { m.remove(); document.removeEventListener('pointerdown', off, true); };
    m._shut = shut;
    // tap outside: close; if that tap is on the menu's own button, remember it so the click that follows doesn't open it again
    const off = e => { if (m.contains(e.target)) return; if (anchor && anchor.contains(e.target)) anchor._menuShut = Date.now(); shut(); };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    m.onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; shut(); onPick(b.dataset.id); };
    return m;
  }
  function langMenu(anchor, langs) {
    menu(anchor, DP.LANGS.filter(l => langs.includes(l.id)).map(l => ({id: l.id, label: DP.langBoth(l.id), on: l.id === DP.lang})), id => DP.setLang(id));
  }

  // ---------- login screen ----------
  // One farm photo (shared/login/p1: the LKE GROUP building from the air, Bryan 12-17), with a slow zoom.
  // The green shows at once; the photo fades in when it has loaded. (The code can still turn through more
  // photos if more names are put in PHOTOS and more tiles in the page.)
  const PHOTOS = ['p1'];
  const PHOTO_DIR = new URL('login/', (document.currentScript && document.currentScript.src) || location.href).href;
  let photoTimer = null, photoResize = null;
  function loginPhotos(media) {
    clearInterval(photoTimer); if (photoResize) removeEventListener('resize', photoResize);
    if (!media) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lead = 0;
    const tiles = () => [...media.querySelectorAll('.ph')].filter(x => x.offsetWidth > 0);
    const put = (tile, k, big) => {
      const want = PHOTO_DIR + PHOTOS[k] + (big && innerWidth >= 600 ? '-1400' : '-800') + '.webp';
      if (tile.dataset.src === want) return;
      tile.dataset.src = want;
      const img = new Image(); img.alt = ''; img.decoding = 'async';
      img.onload = () => {
        if (tile.dataset.src !== want) return;
        tile.appendChild(img);
        requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add('on')));
        setTimeout(() => { const all = tile.querySelectorAll('img'); for (let i = 0; i < all.length - 1; i++) all[i].parentNode.removeChild(all[i]); }, 1800);
      };
      img.src = want;
    };
    const show = stagger => tiles().forEach((tile, i) => { const go = () => put(tile, (lead + i) % PHOTOS.length, i === 0); stagger ? setTimeout(go, i * 260) : go(); });
    show(false);
    let rt = null; photoResize = () => { clearTimeout(rt); rt = setTimeout(() => show(false), 250); };
    addEventListener('resize', photoResize);
    if (still || PHOTOS.length < 2) return;
    photoTimer = setInterval(() => {
      if (!document.body.contains(media)) { clearInterval(photoTimer); removeEventListener('resize', photoResize); return; }
      if (document.hidden) return;
      lead = (lead + 1) % PHOTOS.length; show(true);
    }, 6500);
  }
  // Phone and upright iPad: the photos grow down to the logo, and the logo and name sit right on top of
  // the sign-in card, so the middle of the screen has no empty green (Bryan 12-16). The height is kept
  // while the keyboard is open, so the photos don't jump.
  let fitOff = null;
  function loginFit(L) {
    if (fitOff) fitOff();
    let w = 0, h = 0, ro = null;
    const fit = () => {
      if (!document.body.contains(L)) return fitOff && fitOff();
      const media = L.querySelector('.lmedia'), hero = L.querySelector('.lhero'), card = L.querySelector('.wcard'), copy = L.querySelector('.copy');
      L.style.removeProperty('--ph');
      const ms = getComputedStyle(media);
      if (ms.position !== 'absolute' || +ms.opacity < 1) return;
      const H = innerWidth === w ? Math.max(h, innerHeight) : innerHeight; w = innerWidth; h = H;
      const ph0 = media.offsetHeight, pt = parseFloat(getComputedStyle(hero).paddingTop) || 0;
      const copyH = copy && copy.offsetHeight ? copy.offsetHeight + (parseFloat(getComputedStyle(copy).marginTop) || 0) : 0;
      const room = H - (parseFloat(getComputedStyle(L).paddingBottom) || 0) - card.offsetHeight - copyH - (hero.offsetHeight - pt);
      // grow the photo into spare room, or shrink it so the whole page fits the screen: the sign-in screen does not
      // scroll (Bryan 12-17). It never gets shorter than 170px, so on a tiny screen with big text it can still scroll.
      const ph = Math.round(Math.min(Math.max(room + (ph0 - pt), Math.min(ph0, 170)), H * 0.74));
      if (ph !== ph0) L.style.setProperty('--ph', ph + 'px');
    };
    let tm = null; const later = () => { clearTimeout(tm); tm = setTimeout(fit, 60); };
    addEventListener('resize', later);
    if (window.ResizeObserver) { ro = new ResizeObserver(later); ro.observe(L.querySelector('.wcard')); }
    fitOff = () => { removeEventListener('resize', later); if (ro) ro.disconnect(); clearTimeout(tm); fitOff = null; };
    fit();
  }
  function loginScreen(root, o) {
    const langs = o.langs;
    let phone = null, cc = DP.ls.get('dp.cc') || '+60', timer = null;
    const html = () => {
      const lname = (DP.LANGS.find(l => l.id === DP.lang) || {}).name || '';
      return `<div class="login">
        <div class="lmedia" aria-hidden="true"><div class="lphotos"><div class="ph ph0"></div></div><div class="lshade"></div></div>
        <button class="wlang" data-langmenu aria-label="${esc(t('language'))}">${icon('globe')}<span>${esc(lname)}</span>${icon('chevD')}</button>
        <div class="lside">
        <section class="lhero">
          <span class="llogo">${LOGO}</span>
          <div class="tt">${esc(t('brand'))}</div><div class="ss">${esc(o.sub)}</div>
          <div class="feats">${o.feats.map(([ic, s]) => `<span>${icon(ic)}${esc(s)}</span>`).join('')}</div>
        </section>
        <section class="wcard"><div class="lform"></div><p class="lfoot">${esc(t('loginHelp'))}</p></section>
        <p class="copy">© ${new Date().getFullYear()} LKE GROUP · v${esc(window.APP_VERSION)}</p></div></div>`;
    };
    // first time on this phone: one full page of the languages, each written in its own script, the phone's own first
    // (most workers find their language by its letters, not by a word in another language)
    let picking = !DP.langChosen;
    const pickHtml = () => {
      const order = [DP.lang, ...langs.filter(id => id !== DP.lang)].filter(id => langs.includes(id));
      return `<div class="lpick">
        <span class="llogo">${LOGO}</span>
        <h1 class="lp-h">${icon('globe')}<span>${esc(t('pickLang'))}</span></h1>
        <div class="lp-list">${order.map(id => { const l = DP.LANGS.find(x => x.id === id); return `<button type="button" class="lp-b${id === DP.lang ? ' on' : ''}" data-pick="${esc(id)}" lang="${esc(id)}"><b>${esc(l.name)}</b>${id === DP.lang ? icon('check') : ''}</button>`; }).join('')}</div></div>`;
    };
    const picker = () => {
      root.innerHTML = pickHtml();
      DP.loginLook(true);
      root.onclick = async e => {
        const b = e.target.closest('[data-pick]'); if (!b || !picking) return;
        picking = false;
        await DP.setLang(b.dataset.pick);   // saved: not asked again on this phone
        if ($('.lpick', root)) { shell(); stepPhone(); }
      };
    };
    const shell = () => {
      if (picking) return picker();
      root.innerHTML = html();
      DP.loginLook(true);
      loginPhotos($('.lmedia', root));
      loginFit($('.login', root));
      root.onclick = e => {
        const b = e.target.closest('[data-lang]'); if (b) DP.setLang(b.dataset.lang);
        const m = e.target.closest('[data-langmenu]'); if (m) langMenu(m, langs);
      };
    };
    // say the real reason; "no network" only when the phone really could not reach the server
    const errText = (c, ref) => ({'not-registered': t('notRegistered'), 'bad-phone': t('badPhone'), 'bad-code': t('badCode'), 'too-many': t('tooMany'),
      net: navigator.onLine === false ? t('offlineNow') : t('netErr'), sms: t('smsErr') + (ref ? ' ' + t('errCode', {c: ref}) : '')}[c] || t('serverErr', {code: String(c || '?').replace(/^auth\//, '').slice(0, 30)}));
    const msg = (s, bad) => { const m = $('.lmsg', root); if (m) { m.textContent = s || ''; m.classList.toggle('bad', !!bad); } };
    const demoNote = () => DP.demo ? `<div class="note">${icon('info')}<span>${esc(t('demoLoginNote', {code: DP.DEMO_CODE}))}</span></div>` : '';
    function stepPhone() {
      clearInterval(timer);
      $('.lform', root).innerHTML = `<div><h2>${esc(t('welcome'))}</h2></div><p class="lead">${esc(t('loginLead'))}</p>
        <form class="stack" novalidate>
          <label class="field"><span>${esc(t('phone'))}</span>
            <div class="phone"><select name="cc" aria-label="${esc(t('countryCode'))}">${DP.COUNTRIES.map(([c, n]) => `<option value="${c}"${c === cc ? ' selected' : ''}>${n} ${c}</option>`).join('')}</select>
            <input name="p" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="12-345 6789" value="${esc(phone ? phone.replace(cc, '') : '')}" required></div></label>
          <button class="btn primary brand lg block">${esc(t('sendCode'))}${icon('chevR')}</button>
          <p class="lmsg"></p>${demoNote()}</form>`;
      const f = $('form', root); setTimeout(() => f.elements.p.focus(), 50);
      f.onsubmit = async e => {
        e.preventDefault();
        cc = f.elements.cc.value; DP.ls.set('dp.cc', cc);
        phone = DP.normPhone(f.elements.p.value, cc);
        if (!phone) return msg(t('badPhone'), true);
        const b = $('button.primary', f); b.disabled = true; msg(t('sending'));
        try { await DP.login.send(phone); stepCode(); }
        catch (err) { msg(errText(err.code, err.ref), true); b.disabled = false; }
      };
    }
    function stepCode() {
      $('.lform', root).innerHTML = `<div><h2>${esc(t('enterCode'))}</h2></div><p class="lead">${esc(t('codeSent', {p: DP.showPhone(phone)}))}</p>
        <form class="stack" novalidate>
          <div class="otp">${[0, 1, 2, 3, 4, 5].map(i => `<input inputmode="numeric" autocomplete="${i ? 'off' : 'one-time-code'}" maxlength="${i ? 1 : 6}" aria-label="${i + 1}">`).join('')}</div>
          <button class="btn primary brand lg block">${esc(t('login'))}</button>
          <p class="lmsg"></p>
          <div class="row between"><button type="button" class="linkbtn" data-back>${icon('chevL')} ${esc(t('changeNumber'))}</button><button type="button" class="linkbtn" data-resend></button></div>
          ${demoNote()}</form>`;
      const f = $('form', root), ins = $$('.otp input', f);
      const code = () => ins.map(i => i.value).join('');
      const fill = s => { s = s.replace(/\D/g, '').slice(0, 6); ins.forEach((x, i) => { x.value = s[i] || ''; }); (ins[Math.min(s.length, 5)]).focus(); if (s.length === 6) f.requestSubmit(); };
      ins.forEach((x, i) => {
        x.oninput = () => { if (x.value.length > 1) return fill(x.value); x.value = x.value.replace(/\D/g, ''); if (x.value && i < 5) ins[i + 1].focus(); if (code().length === 6) f.requestSubmit(); };
        x.onkeydown = e => { if (e.key === 'Backspace' && !x.value && i) { ins[i - 1].focus(); ins[i - 1].value = ''; } };
        x.onpaste = e => { e.preventDefault(); fill((e.clipboardData || window.clipboardData).getData('text')); };
      });
      ins[0].focus();
      $('[data-back]', f).onclick = stepPhone;
      const rs = $('[data-resend]', f); let left = 60;
      const tick = () => { rs.disabled = left > 0; rs.textContent = left > 0 ? t('resendIn', {s: left}) : t('resend'); left--; };
      clearInterval(timer); tick(); timer = setInterval(tick, 1000);
      rs.onclick = async () => { if (left > 0) return; msg(t('sending')); try { await DP.login.send(phone); left = 60; msg(t('codeSentAgain')); } catch (err) { msg(errText(err.code, err.ref), true); } };
      let busy = false;
      f.onsubmit = async e => {
        e.preventDefault(); if (busy) return;
        if (code().length < 6) return msg(t('enterSix'), true);
        busy = true; const b = $('button.primary', f); b.disabled = true; msg(t('checking'));
        try { await DP.login.verify(phone, code()); clearInterval(timer); }
        catch (err) { msg(errText(err.code, err.ref), true); b.disabled = false; busy = false; ins.forEach(x => { x.value = ''; }); ins[0].focus(); }
      };
    }
    shell(); if (!picking) stepPhone();
    // another language: only the words change. The photo, its slow zoom and the page stay where they are (building
    // the whole page again made the photo vanish and fade back and the logo pop in again), and a typed number stays.
    const redraw = () => {
      if (picking) return picker();
      const L0 = $('.login', root), typed = ($('.lform input[name=p]', root) || {}).value || '';
      if (!L0 || !$('.lmedia', L0)) { const p = phone; shell(); phone = p; stepPhone(); return; }
      const tmp = document.createElement('div'); tmp.innerHTML = html();
      $('.wlang', L0).replaceWith($('.wlang', tmp)); $('.lside', L0).replaceWith($('.lside', tmp));
      L0.classList.add('again');
      const p = phone; phone = p; stepPhone();
      const inp = $('.lform input[name=p]', root); if (inp && typed && !inp.value) inp.value = typed;
      loginFit(L0);
    };
    return {redraw};
  }

  // ---------- app shell ----------
  // o = {sub, nav:[{id, icon, label, group}], dock:[ids], fab:{id, icon}, langs, user, onNav, onMenu}
  function shell(root, o) {
    const groups = [...new Set(o.nav.map(n => n.group || ''))];
    const navBtn = n => `<button class="nav-i" data-nav="${n.id}">${icon(n.icon)}<span>${esc(n.label)}</span><b class="badge" data-badge="${n.id}"></b></button>`;
    const u = o.user;
    root.innerHTML = `<div class="app">
      <aside class="side">
        <div class="brand"><span class="logo">${LOGO}</span><div><b>${esc(t('brand'))}</b><small>${esc(o.sub)}</small></div></div>
        <nav>${groups.map(g => (g ? `<div class="grp">${esc(g)}</div>` : '') + o.nav.filter(n => (n.group || '') === g && !n.hideSide).map(navBtn).join('')).join('')}</nav>
        <div class="foot"><span class="sync" data-sync></span><span style="flex:1"></span><span>v${esc(window.APP_VERSION)}</span></div>
      </aside>
      <div class="main">
        <header class="top">
          <div class="brand"><span class="logo">${LOGO}</span><div><b>${esc(t('brand'))}</b><small>${esc(o.sub)}</small></div></div>
          <div class="t-title"><h1 data-title></h1><small data-subtitle></small></div>
          <div class="top-act">
            <span class="sync m" data-sync></span>
            <button class="iconbtn langbtn" data-langmenu title="${esc(t('language'))}" aria-label="${esc(t('language'))}">${icon('globe')}</button>
            <button class="iconbtn" data-msgs title="${esc(t('nav_msgs'))}" aria-label="${esc(t('nav_msgs'))}">${icon('chat')}<b class="badge" data-badge="msgs"></b></button>
            <button class="iconbtn" data-bell title="${esc(t('notifications'))}">${icon('bell')}<b class="badge" data-badge="bell"></b></button>
            <button class="me" data-me>${av(u)}<span class="nm">${esc(DP.uname(u.name))}<small>${esc(roleName(u.role))}</small></span></button>
          </div>
        </header>
        <button class="upbar" data-upbar hidden>${icon('refresh')}<span>${esc(t('updateReady'))}</span></button>
        <div class="offbar" data-offbar role="status" ${navigator.onLine === false ? '' : 'hidden'}>${icon('cloudOff')}<span><b>${esc(t('offlineBarT'))}</b><small>${esc(t('offlineBarS'))}</small></span></div>
        ${DP.demo ? `<div class="demo-strip">${icon('info')}<span>${esc(t('demoStrip'))}</span></div>` : ''}
        <div class="content" id="content"></div>
      </div>
      <nav class="dock">${o.dock.map(id => { if (o.fab && id === o.fab.id) return `<button class="fab" data-nav="${id}" aria-label="${esc(o.fab.label)}"><span class="plus">${icon(o.fab.icon)}</span></button>`;
        const n = o.nav.find(x => x.id === id); if (!n) return ''; return `<button data-nav="${id}">${icon(n.icon)}<span>${esc(n.short || n.label)}</span><b class="badge" data-badge="${id}"></b></button>`; }).join('')}</nav>
    </div>`;
    const content = $('#content', root);
    root.onclick = e => {
      const nb = e.target.closest('[data-nav]'); if (nb) return o.onNav(nb.dataset.nav);
      const lb = e.target.closest('[data-lang]'); if (lb) return DP.setLang(lb.dataset.lang);
      const lm = e.target.closest('[data-langmenu]'); if (lm) return langMenu(lm, o.langs);
      const me = e.target.closest('[data-me]'); if (me) return o.onMe(me);
      const bell = e.target.closest('[data-bell]'); if (bell) return o.onBell && o.onBell(bell);
      if (e.target.closest('[data-msgs]')) return o.onMsgs && o.onMsgs();
      if (e.target.closest('[data-refresh],[data-upbar]')) return o.onRefresh && o.onRefresh();
      if (e.target.closest('[data-sync]')) return o.onSync && o.onSync();
    };
    const top = $('.top', root);
    addEventListener('scroll', () => top.classList.toggle('scrolled', scrollY > 4), {passive: true});
    const api = {
      content,
      active(id, title, sub = '') {
        $$('[data-nav]', root).forEach(b => b.classList.toggle('on', b.dataset.nav === id || (o.alias && o.alias[id] === b.dataset.nav)));
        $('[data-title]', root).textContent = title; $('[data-subtitle]', root).textContent = sub;
        document.title = title + ' · LKE';
      },
      badge(id, n) { $$(`[data-badge="${id}"]`, root).forEach(b => { b.textContent = n ? (n > 99 ? '99+' : n) : ''; }); },
      sync(n, online = navigator.onLine) {
        const ob = $('[data-offbar]', root); if (ob) ob.hidden = online;
        $$('[data-sync]', root).forEach(s => {
          s.className = 'sync' + (s.classList.contains('m') ? ' m' : '') + (n || !online ? ' pend' : '');
          s.innerHTML = !online ? icon('cloudOff') + `<span>${esc(t('offline'))}</span>` : n ? icon('upload') + `<span>${esc(t('pendingN', {n}))}</span>` : icon('cloud') + `<span>${esc(t('synced'))}</span>`;
        });
      },
      full(on) { content.classList.toggle('full', !!on); },
      updateBar(on) { $('[data-upbar]', root).hidden = !on; },
      spinning(on) { $$('[data-refresh],[data-upbar]', root).forEach(b => b.classList.toggle('spin', !!on)); },
    };
    return api;
  }
  // Mobile page title (desktop shows it in the top bar)
  const refreshBtn = () => `<button class="iconbtn rbtn" data-refresh title="${esc(t('refresh'))}" aria-label="${esc(t('refresh'))}">${icon('refresh')}</button>`;
  const mtitle = (title, sub = '') => `<div class="mtitle"><h1>${esc(title)}</h1>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;

  // Appearance: light / dark / follow the phone, and a look for each side (company look first)
  function themePicker() {
    const looks = side => DP.LOOKS[side].map(n => { const [bg, sf, ac] = DP.LOOK_COLOURS[n], on = DP.lookOf(side) === n;
      return `<button type="button" class="look${on ? ' on' : ''}" data-side="${side}" data-look="${n}" aria-pressed="${on}"><span class="look-prev" style="background:${bg}"><span class="look-card" style="background:${sf}"><i style="background:${ac}"></i><b></b></span></span><span class="look-name">${esc(t('look_' + n))}</span></button>`; }).join('');
    return `<div class="stack" data-themepick><div class="seg full" data-mode>${['auto', 'light', 'dark'].map(k => `<button type="button" data-v="${k}" class="${DP.themeOf() === k ? 'on' : ''}">${esc(t('theme_' + k))}</button>`).join('')}</div>
      <p class="muted sm">${esc(t('themeAutoHint'))}</p>
      <div><div class="looks-l">${esc(t('lightLooks'))}</div><div class="looks">${looks('light')}</div></div>
      <div><div class="looks-l">${esc(t('darkLooks'))}</div><div class="looks">${looks('dark')}</div></div></div>`;
  }
  function bindThemePicker(root, redraw) {
    const box = $('[data-themepick]', root); if (!box) return;
    box.onclick = e => {
      const m = e.target.closest('[data-mode] [data-v]'); if (m) DP.setTheme(m.dataset.v);
      const l = e.target.closest('[data-look]'); if (l) DP.setLook(l.dataset.side, l.dataset.look);
      if (m || l) { if (redraw) redraw(); else { box.outerHTML = themePicker(); bindThemePicker(root); } }
    };
  }
  function themeSheet() { const s = sheet({title: t('appearance'), body: themePicker()}); bindThemePicker(s.el); return s; }
  window.DPUI = {themePicker, bindThemePicker, themeSheet, icon, LOGO, fmt, av, roleName, pill, empty, toast, miss, sortChips, dragRow, sheet, ask, menu, langMenu, loginScreen, shell, mtitle, refreshBtn, hash};
})();
