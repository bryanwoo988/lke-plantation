#!/usr/bin/env python3
"""Makes every icon and iPhone/iPad launch picture from the LKE GROUP logo (public/shared/brand/lke-logo-source.png).
Run after changing the logo: python3 tools/make-icons.py"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'shared')
SRC = Image.open(os.path.join(ROOT, 'brand', 'lke-logo-source.png')).convert('RGB')
GREEN = (1, 63, 48)
FONT = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'

def save(im, name, **kw):
    p = os.path.join(ROOT, name); im.save(p, optimize=True, **kw); return p

def rounded(im, r):
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), r, fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.paste(im, (0, 0), m); return out

# square icons (the logo already has its green background)
for s in (512, 192):
    save(SRC.resize((s, s), Image.LANCZOS), 'icon-%d.png' % s)
save(SRC.resize((180, 180), Image.LANCZOS), 'apple-touch-icon.png')
for s in (32, 64):
    save(rounded(SRC.resize((s, s), Image.LANCZOS), s // 5), 'favicon-%d.png' % s)
# logo tile used inside the apps (rounded corners, transparent outside)
save(rounded(SRC.resize((256, 256), Image.LANCZOS), 60), 'brand/logo-tile.png')
# maskable: phones may cut the icon to a circle, so keep the words inside the middle 80%
for s in (512, 192):
    c = Image.new('RGB', (s, s), GREEN); k = int(s * .84); o = (s - k) // 2
    c.paste(SRC.resize((k, k), Image.LANCZOS), (o, o)); save(c, 'icon-maskable-%d.png' % s)

# launch pictures: same look as #splash in index.html
SIZES = [(1320, 2868, 3), (1290, 2796, 3), (1284, 2778, 3), (1260, 2736, 3), (1242, 2688, 3), (828, 1792, 2), (1242, 2208, 3),
         (1206, 2622, 3), (1179, 2556, 3), (1170, 2532, 3), (1125, 2436, 3), (750, 1334, 2), (640, 1136, 2),
         (2048, 2732, 2), (1668, 2388, 2), (1640, 2360, 2), (1536, 2048, 2)]
def launch(w, h, d):
    cx, cy = w / 2, h * .42
    # radial gradient (lighter green in the middle)
    g = Image.new('L', (256, 256)); px = g.load()
    for y in range(256):
        for x in range(256):
            dx, dy = (x - 128) / 128, (y - 108) / 150
            px[x, y] = min(255, int(255 * (dx * dx + dy * dy) ** .5 / 1.35))
    g = g.resize((w, h), Image.BICUBIC)
    inner, outer = Image.new('RGB', (w, h), (12, 90, 68)), Image.new('RGB', (w, h), (0, 40, 30))
    im = Image.composite(outer, inner, g)
    dr = ImageDraw.Draw(im, 'RGBA')
    for r in (110, 170, 235, 310):
        R = r * d; dr.ellipse((cx - R, cy - R, cx + R, cy + R), outline=(255, 255, 255, 26), width=max(2, int(1.5 * d)))
    t = int(112 * d); tile = rounded(SRC.resize((t, t), Image.LANCZOS), int(28 * d))
    sh = Image.new('RGBA', (w, h), (0, 0, 0, 0)); sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle((cx - t / 2, cy - t / 2 + 16 * d, cx + t / 2, cy + t / 2 + 16 * d), int(28 * d), fill=(0, 0, 0, 110))
    sh = sh.filter(ImageFilter.GaussianBlur(20 * d)); im = Image.alpha_composite(im.convert('RGBA'), sh)
    im.alpha_composite(tile, (int(cx - t / 2), int(cy - t / 2)))
    dr = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT, int(13 * d)); txt = 'DURIAN  PLANTATION'; sp = 4.4 * d
    ws = [dr.textlength(c, font=f) for c in txt]; tw = sum(ws) + sp * (len(txt) - 1); x = cx - tw / 2; y = cy + t / 2 + 26 * d
    for c, cw in zip(txt, ws): dr.text((x, y), c, font=f, fill=(255, 255, 255, 215)); x += cw + sp
    return im.convert('RGB')
for w, h, d in SIZES:
    save(launch(w, h, d), 'splash/splash-%dx%d.png' % (w, h))
print('ok')
