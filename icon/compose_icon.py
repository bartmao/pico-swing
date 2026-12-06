# Composites the Blender render into the launcher icon set.
# Canvas is 108 units (adaptive-icon full size); the visible 72-unit centre is what legacy icons show.
# Usage: python3 compose_icon.py render.png render.json android/res preview.png
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops

render_png, render_json, res_dir, preview_png = sys.argv[1:5]
S = 1536                     # 108 units
VIS = S * 72 // 108          # 1024: visible area
OFF = (S - VIS) // 2
meta = json.load(open(render_json))
SCALE, DY = 0.84, 40           # shrink the ride a little so the loop trail wraps around it

def grad_bg():
    # deep navy sky with the game's sunset glow rising from the bottom
    bg = Image.new('RGB', (S, S))
    px = bg.load()
    top, mid, low = (17, 22, 66), (58, 52, 128), (232, 140, 112)
    for y in range(S):
        t = y / (S - 1)
        if t < 0.62:
            k = t / 0.62; c = [int(top[i] + (mid[i] - top[i]) * k) for i in range(3)]
        else:
            k = (t - 0.62) / 0.38; k = k * k; c = [int(mid[i] + (low[i] - mid[i]) * k) for i in range(3)]
        for x in range(S): px[x, y] = tuple(c)
    # soft radial light behind the hub
    glow = Image.new('L', (S, S), 0)
    cx, cy = to_canvas(meta['pivot'])
    ImageDraw.Draw(glow).ellipse([cx - 520, cy - 520, cx + 520, cy + 520], fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(220))
    bg = Image.composite(Image.new('RGB', (S, S), (120, 110, 220)), bg, glow)
    return bg.convert('RGBA')

def to_canvas(p):
    return S / 2 + (p[0] - 0.5) * VIS * SCALE, S / 2 + (p[1] - 0.5) * VIS * SCALE + DY

def trail():
    # comet-style loop trail: fades in from behind and is brightest at the gondola
    pts = [to_canvas(p) for p in meta['circle']]          # t = 0..360°, 2° per point, t = 0 is the bottom
    head = 208                                          # gondola sits at t = -135° = 225°; stop just behind it
    span = 280
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    n = span // 2
    for k in range(n):
        a0 = (head - span + 2 * k) % 360; a1 = (a0 + 2) % 360
        p0, p1 = pts[a0 // 2], pts[a1 // 2]
        f = k / n
        w = int(30 + 80 * f)
        col = (255, int(170 + 60 * f), int(40 + 40 * f), int(30 + 225 * f ** 1.4))
        d.line([p0, p1], fill=col, width=w)
        d.ellipse([p1[0] - w / 2, p1[1] - w / 2, p1[0] + w / 2, p1[1] + w / 2], fill=col)
    glow = layer.filter(ImageFilter.GaussianBlur(38))
    core = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    dc = ImageDraw.Draw(core)
    for k in range(n // 3, n):
        a0 = (head - span + 2 * k) % 360; a1 = (a0 + 2) % 360
        f = k / n
        dc.line([pts[a0 // 2], pts[a1 // 2]], fill=(255, 250, 220, int(200 * f ** 2)), width=int(10 + 18 * f))
    out = Image.alpha_composite(glow, glow)
    out = Image.alpha_composite(out, layer)
    return Image.alpha_composite(out, core)

def sparkles(img):
    d = ImageDraw.Draw(img)
    for x, y, r in [(400, 420, 9), (1150, 470, 7), (1190, 860, 5), (1060, 330, 4), (520, 340, 4)]:
        d.polygon([(x, y - r * 4), (x + r, y), (x, y + r * 4), (x - r, y)], fill=(255, 240, 200, 230))
        d.polygon([(x - r * 4, y), (x, y - r), (x + r * 4, y), (x, y + r)], fill=(255, 240, 200, 230))

def swing_layer():
    n = int(VIS * SCALE)
    sw = Image.open(render_png).convert('RGBA').resize((n, n), Image.LANCZOS)
    lay = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    lay.paste(sw, ((S - n) // 2, (S - n) // 2 + DY))
    # fade the legs out toward the bottom so the render never shows a hard cut
    a = lay.getchannel('A')
    fade = Image.new('L', (S, S), 255)
    fd = ImageDraw.Draw(fade)
    y0, y1 = OFF + int(VIS * 0.60), OFF + int(VIS * 0.92)
    for y in range(y0, S):
        fd.line([(0, y), (S, y)], fill=max(0, int(255 * (1 - (y - y0) / (y1 - y0)))))
    lay.putalpha(ImageChops.multiply(a, fade))
    # dark rim so the silhouette reads at 48px
    rim = Image.new('RGBA', (S, S), (10, 14, 48, 0))
    rim.putalpha(lay.getchannel('A').filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(6)).point(lambda v: v * 0.8))
    return Image.alpha_composite(rim, lay)

bg = grad_bg()
bg = Image.alpha_composite(bg, trail())
sparkles(bg)
fg = swing_layer()
full = Image.alpha_composite(bg, fg)

def save(img, path, size):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.resize((size, size), Image.LANCZOS).save(path, optimize=True)

def mask(size, kind):
    m = Image.new('L', (size * 4, size * 4), 0)
    d = ImageDraw.Draw(m)
    if kind == 'round': d.ellipse([0, 0, size * 4 - 1, size * 4 - 1], fill=255)
    else: d.rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=int(size * 4 * 0.23), fill=255)
    return m.resize((size, size), Image.LANCZOS)

vis = full.crop((OFF, OFF, OFF + VIS, OFF + VIS))
for dpi, k in [('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)]:
    d = f'{res_dir}/mipmap-{dpi}'
    n = int(48 * k)
    for name, kind in [('ic_launcher', 'square'), ('ic_launcher_round', 'round')]:
        ic = vis.resize((n, n), Image.LANCZOS); ic.putalpha(mask(n, kind)); os.makedirs(d, exist_ok=True); ic.save(f'{d}/{name}.png', optimize=True)
    a = int(108 * k)
    save(bg, f'{d}/ic_launcher_bg.png', a)
    save(fg, f'{d}/ic_launcher_fg.png', a)
os.makedirs(f'{res_dir}/mipmap-anydpi-v26', exist_ok=True)
for name in ('ic_launcher', 'ic_launcher_round'):
    open(f'{res_dir}/mipmap-anydpi-v26/{name}.xml', 'w').write(
        '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '  <background android:drawable="@mipmap/ic_launcher_bg"/>\n  <foreground android:drawable="@mipmap/ic_launcher_fg"/>\n</adaptive-icon>\n')

# preview sheet: large icon + launcher-size samples in square / circle masks on a light and dark strip
sheet = Image.new('RGB', (1400, 760), (238, 238, 244))
big = vis.resize((640, 640), Image.LANCZOS); big.putalpha(mask(640, 'square'))
sheet.paste(big, (60, 60), big)
dk = ImageDraw.Draw(sheet); dk.rectangle([760, 400, 1400, 760], fill=(30, 32, 40))
for i, (n, kind) in enumerate([(192, 'square'), (192, 'round'), (96, 'square'), (48, 'square')]):
    ic = vis.resize((n, n), Image.LANCZOS); ic.putalpha(mask(n, kind))
    sheet.paste(ic, (780 + [0, 220, 430, 550][i], 120 + (192 - n) // 2), ic)
    sheet.paste(ic, (780 + [0, 220, 430, 550][i], 480 + (192 - n) // 2), ic)
full.resize((1024, 1024), Image.LANCZOS).save(preview_png.replace('.png', '_full.png'))
vis.save(preview_png.replace('.png', '_1024.png'))
sheet.save(preview_png)
print('composed')
