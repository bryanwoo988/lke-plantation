#!/usr/bin/env python3
"""Writes public/management/index.html, public/workers/index.html and the SHELL list in each sw.js
from one list of files, so both apps always load (and keep offline) the same shared files.
Run after adding a file: python3 tools/build-html.py"""
import os, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
VER = re.search(r"APP_VERSION = '([^']+)'", open(os.path.join(ROOT, 'shared/config.js')).read()).group(1)
VENDOR = ['vendor/leaflet.js', 'vendor/firebase-app-compat.js', 'vendor/firebase-auth-compat.js',
          'vendor/firebase-firestore-compat.js', 'vendor/firebase-storage-compat.js', 'vendor/firebase-messaging-compat.js']
CORE = ['config.js', 'core.js', 'ui.js', 'store.js', 'photos.js', 'logic.js', 'notif-kinds.js', 'trees.js', 'map.js', 'excel.js', 'geo.js', 'app-base.js']
PAGES = ['common', 'treetag', 'annotate', 'taskops', 'mats', 'problems', 'trees', 'tasks', 'work', 'reports', 'dash', 'people', 'ops', 'news', 'dm', 'admin', 'rain', 'home', 'exports']
MGMT_PAGES = ['rainmath.js', 'pages/weather.js', 'pages/askdata.js', 'pages/askhow.js', 'pages/askphoto.js', 'pages/ask.js']   # the 天气 page and 「问我」
WORK_PAGES = MGMT_PAGES   # the workers app has the button (ask.js); the others are fetched when 「问我」 is first used
AFTER = ['changelog.js', 'demo.js', 'push.js']
APPS = {
  'management': dict(title='LKE · Management', color='#013f30'),
  'workers': dict(title='LKE · Workers', color='#013f30'),
}
SPL = [(1320, 2868, 440, 956, 3), (1290, 2796, 430, 932, 3), (1284, 2778, 428, 926, 3), (1260, 2736, 420, 912, 3), (1242, 2688, 414, 896, 3),
       (828, 1792, 414, 896, 2), (1242, 2208, 414, 736, 3), (1206, 2622, 402, 874, 3), (1179, 2556, 393, 852, 3), (1170, 2532, 390, 844, 3),
       (1125, 2436, 375, 812, 3), (750, 1334, 375, 667, 2), (640, 1136, 320, 568, 2),
       (2048, 2732, 1024, 1366, 2), (1668, 2388, 834, 1194, 2), (1640, 2360, 820, 1180, 2), (1536, 2048, 768, 1024, 2)]
SPLASH_LINKS = '\n'.join('<link rel="apple-touch-startup-image" media="(device-width: %dpx) and (device-height: %dpx) and (-webkit-device-pixel-ratio: %d) and (orientation: portrait)" href="../shared/splash/splash-%dx%d.png">' % (dw, dh, r, w, h) for w, h, dw, dh, r in SPL)
for app, o in APPS.items():
    shared = CORE[:1] + VENDOR + CORE[1:] + ['pages/%s.js' % p for p in PAGES] + (MGMT_PAGES if app == 'management' else WORK_PAGES)
    # config.js first (Firebase settings), then vendor, then our code; app.js before app-base (it reads APP_CFG)
    # the workers app fetches exports.js when it is first used (pages/common.js); the list of versions is fetched
    # by both apps when the version page or the what's-new box needs it. Both stay in the offline store (SHELL).
    lazy = ['pages/exports.js'] + WORK_PAGES[:-1] if app == 'workers' else []
    tags = '\n'.join('<script src="../shared/%s"></script>' % f for f in shared if f not in lazy)
    html = f"""<!doctype html>
<html lang="zh-Hans">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="theme-color" content="#013f30">
<meta name="darkreader-lock">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<title>{o['title']}</title>
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" type="image/png" sizes="64x64" href="../shared/favicon-64.png">
<link rel="icon" type="image/png" sizes="32x32" href="../shared/favicon-32.png">
<link rel="apple-touch-icon" href="../shared/apple-touch-icon.png">
{SPLASH_LINKS}
<link rel="stylesheet" href="../shared/vendor/fonts/fonts.css">
<link rel="stylesheet" href="../shared/vendor/leaflet.css">
<link rel="stylesheet" href="../shared/app.css">
</head>
<body>
<script>try{{if(sessionStorage.getItem('dp.refreshed'))document.documentElement.classList.add('quick')}}catch(e){{}}</script>
<div id="root"><div class="boot"><div class="spin"></div></div></div>
<!-- Launch screen: same picture as shared/splash/*.png (iPhone start-up image); fades out when the app is ready -->
<div id="splash" aria-hidden="true">
  <div class="c"><img src="../shared/icon-512.png" alt=""><div class="ss">DURIAN&nbsp;&nbsp;PLANTATION</div><div class="dots"><i></i><i></i><i></i></div></div></div>
<script>setTimeout(function(){{var s=document.getElementById('splash');if(s)s.classList.add('out')}},8000)</script>
<script src="app.js"></script>
{tags}
{chr(10).join('<script src="../shared/%s"></script>' % f for f in AFTER if f != 'changelog.js')}
</body>
</html>
"""
    html = html.replace('{SPLASH_LINKS}', SPLASH_LINKS)
    open(os.path.join(ROOT, app, 'index.html'), 'w').write(html)
    files = ['./', 'index.html', 'app.js', 'manifest.webmanifest', '../shared/app.css', '../shared/icon-192.png', '../shared/icon-512.png',
             '../shared/favicon-32.png', '../shared/favicon-64.png', '../shared/apple-touch-icon.png', '../shared/brand/logo-tile.png',
             '../shared/vendor/leaflet.css', '../shared/vendor/fonts/fonts.css', '../shared/vendor/fonts/pjs-latin.woff2',
             '../shared/vendor/fonts/pjs-latin-ext.woff2', '../shared/vendor/fonts/pjs-vietnamese.woff2'] + ['../shared/' + f for f in shared + AFTER]
    langs = ['zh-Hans', 'zh-Hant', 'en', 'ms'] + ([] if app == 'management' else ['my', 'id', 'vi', 'th', 'km', 'bn', 'ne'])
    files += ['../shared/i18n/%s.js' % l for l in langs]
    files += ['../shared/login/p1-800.webp']  # the login photo (phone size) works offline too
    files += ['../shared/ask/%s.svg' % p for p in ('small', 'sad', 'head')]
    if app == 'management': files += ['../shared/vendor/exceljs.min.js']  # exceljs: loaded only when Excel is used
    sw = open(os.path.join(ROOT, 'shared/sw-template.js')).read()
    sw = sw.replace('__CACHE__', 'dp-%s-%s' % (app, VER)).replace('__PREFIX__', 'dp-%s-' % app).replace('__SHELL__', ',\n  '.join("'%s'" % f for f in files))
    open(os.path.join(ROOT, app, 'sw.js'), 'w').write(sw)
print('ok', VER)
