#!/usr/bin/env python3
"""Builds public/shared/i18n/<lang>.js from tools/i18n/*.tsv.
master*.tsv: key, en, zh-Hans, ms  (zh-Hant is made from zh-Hans with OpenCC, Malaysia/Taiwan wording)
worker-<lang>.tsv: key, text for my/id/vi/th/km/bn/ne (worker-facing words; anything missing falls back to English)
"""
import glob, json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'tools', 'i18n'); OUT = os.path.join(ROOT, 'public', 'shared', 'i18n')
def rows(pattern, ncols):
    out = {}
    for f in sorted(glob.glob(os.path.join(SRC, pattern))):
        for i, line in enumerate(open(f, encoding='utf-8')):
            line = line.rstrip('\n')
            if not line.strip() or line.startswith('#'): continue
            p = line.split('\t')
            if len(p) != ncols: sys.exit(f'{f}:{i+1}: expected {ncols} columns, got {len(p)}: {line[:80]}')
            if p[0] in out: sys.exit(f'{f}:{i+1}: duplicate key {p[0]}')
            out[p[0]] = p[1:]
    return out
master = rows('master*.tsv', 4)
langs = {'en': {}, 'zh-Hans': {}, 'ms': {}}
for k, (en, zh, ms) in master.items():
    langs['en'][k] = en; langs['zh-Hans'][k] = zh; langs['ms'][k] = ms
import opencc
cc = opencc.OpenCC('s2t')
langs['zh-Hant'] = {k: cc.convert(v).replace('纔', '才') for k, v in langs['zh-Hans'].items()}
WL = ['my', 'id', 'vi', 'th', 'km', 'bn', 'ne']
for l in WL:
    langs[l] = {}
    for k, (v,) in rows(f'worker-{l}*.tsv', 2).items():
        if k not in master: sys.exit(f'worker-{l}: key {k} not in master')
        if v: langs[l][k] = v
# placeholders must match English
import re
bad = 0
for l, d in langs.items():
    for k, v in d.items():
        a = sorted(set(re.findall(r'\{\w+\}', langs['en'][k]))); b = sorted(set(re.findall(r'\{\w+\}', v)))
        if a != b: print(f'placeholder mismatch {l}.{k}: {a} vs {b}'); bad += 1
if bad: sys.exit(1)
os.makedirs(OUT, exist_ok=True)
for l, d in langs.items():
    with open(os.path.join(OUT, l + '.js'), 'w', encoding='utf-8') as f:
        f.write('// Made by tools/gen-i18n.py. Edit tools/i18n/*.tsv, not this file.\n')
        f.write(f'DP.words({json.dumps(l)}, {json.dumps(d, ensure_ascii=False, indent=0, sort_keys=True)});\n')
print({l: len(d) for l, d in langs.items()})
# phone-notification texts for the server (functions/notif-text.json): nf_* and the app name, per language
# with the built-in task types, problem kinds and announcement presets, so the server writes them in each person's language
fn = {l: {k: v for k, v in d.items() if k.startswith(('nf_', 'tt_', 'pk_', 'np_', 'chg_')) or k in ('brand', 'chatPhotoMsg', 'chatVoiceMsg', 'chatVideoMsg')} for l, d in langs.items()}
with open(os.path.join(os.path.dirname(OUT.rstrip('/')), '..', '..', 'functions', 'notif-text.json'), 'w', encoding='utf-8') as f:
    json.dump(fn, f, ensure_ascii=False, indent=1, sort_keys=True)
