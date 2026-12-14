#!/usr/bin/env python3
"""Writes public/management/index.html, public/workers/index.html and the SHELL list in each sw.js
from one list of files, so both apps always load (and keep offline) the same shared files.
Run after adding a file: python3 tools/build-html.py"""
import os, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
VER = re.search(r"APP_VERSION = '([^']+)'", open(os.path.join(ROOT, 'shared/config.js')).read()).group(1)
VENDOR = ['vendor/leaflet.js', 'vendor/firebase-app-compat.js', 'vendor/firebase-auth-compat.js',
          'vendor/firebase-firestore-compat.js', 'vendor/firebase-storage-compat.js', 'vendor/firebase-messaging-compat.js']
CORE = ['config.js', 'core.js', 'ui.js', 'store.js', 'photos.js', 'logic.js', 'trees.js', 'map.js', 'excel.js', 'app-base.js']
PAGES = ['common', 'taskops', 'problems', 'trees', 'tasks', 'work', 'reports', 'dash', 'people', 'ops', 'news', 'admin', 'home']
AFTER = ['changelog.js', 'demo.js', 'push.js']
APPS = {
  'management': dict(title='LKE · Management', color='#2b7a5f'),
  'workers': dict(title='LKE · Workers', color='#2b7a5f'),
}
for app, o in APPS.items():
    shared = CORE[:1] + VENDOR + CORE[1:] + ['pages/%s.js' % p for p in PAGES]
    # config.js first (Firebase settings), then vendor, then our code; app.js before app-base (it reads APP_CFG)
    tags = '\n'.join('<script src="../shared/%s"></script>' % f for f in shared)
    html = f"""<!doctype html>
<html lang="zh-Hans">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f3f6f4">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<title>{o['title']}</title>
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="../shared/icon.svg">
<link rel="apple-touch-icon" href="../shared/icon-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="../shared/vendor/leaflet.css">
<link rel="stylesheet" href="../shared/app.css">
</head>
<body>
<div id="root"><div class="boot"><div class="spin"></div></div></div>
<script src="app.js"></script>
{tags}
{chr(10).join('<script src="../shared/%s"></script>' % f for f in AFTER)}
</body>
</html>
"""
    open(os.path.join(ROOT, app, 'index.html'), 'w').write(html)
    files = ['./', 'index.html', 'app.js', 'manifest.webmanifest', '../shared/app.css', '../shared/icon.svg', '../shared/icon-192.png', '../shared/icon-512.png',
             '../shared/vendor/leaflet.css'] + ['../shared/' + f for f in shared + AFTER]
    langs = ['zh-Hans', 'zh-Hant', 'en', 'ms'] + ([] if app == 'management' else ['my', 'id', 'vi', 'th', 'km', 'bn', 'ne'])
    files += ['../shared/i18n/%s.js' % l for l in langs]
    if app == 'management': files.append('../shared/vendor/exceljs.min.js')  # loaded only when Excel is used
    sw = open(os.path.join(ROOT, 'shared/sw-template.js')).read()
    sw = sw.replace('__CACHE__', 'dp-%s-%s' % (app, VER)).replace('__PREFIX__', 'dp-%s-' % app).replace('__SHELL__', ',\n  '.join("'%s'" % f for f in files))
    open(os.path.join(ROOT, app, 'sw.js'), 'w').write(sw)
print('ok', VER)
