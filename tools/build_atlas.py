#!/usr/bin/env python3
"""build_atlas.py - pack atlas.json frames into assets/atlas.png (+ atlas.json for the engine).
Frames come from tools/segment.py output (clean RGBA, un-premultiplied edges). Scaling is done premultiplied so
no light/dark fringe appears; the result is palette-quantised WITH alpha to keep the file small."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageOps
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
import importlib.util
spec = json.load(open('atlas.json')); PAD = 4; MAX_W = 1024; COLORS = int(os.environ.get('COLORS', 224))

def split(im, part):
    a = np.array(im)[:, :, 3] > 0; rows = a.any(1)
    if part[0] == 'r':
        segs = []; y = 0
        while y < len(rows):
            if rows[y]:
                y0 = y
                while y < len(rows) and rows[y]: y += 1
                if y - y0 >= 25: segs.append((y0, y))
            else: y += 1
        y0, y1 = segs[int(part[1:])]; c = im.crop((0, y0, im.width, y1)); return c.crop(c.getbbox())
    H = len(rows); best = None; run = 0
    for y in range(int(H * .25), int(H * .75)):
        if not rows[y]:
            run += 1
            if best is None or run > best[1]: best = (y - run + 1, run)
        else: run = 0
    y0, n = best
    c = im.crop((0, 0, im.width, y0)) if part == 't' else im.crop((0, y0 + n, im.width, im.height))
    return c.crop(c.getbbox())

def resize_pm(im, scale):
    w, h = max(1, round(im.width * scale)), max(1, round(im.height * scale))
    a = np.array(im).astype(np.float32); al = a[..., 3:4] / 255
    pm = np.dstack([a[..., :3] * al, a[..., 3:4]])
    t = Image.fromarray(pm.clip(0, 255).astype(np.uint8), 'RGBA')
    # Lanczos on premultiplied channels
    ch = [np.array(Image.fromarray(pm[..., i].clip(0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), dtype=np.float32) for i in range(4)]
    A = ch[3] / 255; rgb = np.stack(ch[:3], -1) / np.maximum(A[..., None], 1e-3)
    A = np.where(A < 0.1, 0, A)
    return Image.fromarray(np.dstack([rgb.clip(0, 255), A * 255]).astype(np.uint8), 'RGBA')

# keep only frames that animations or the engine actually reference (the sheets hold many spare poses)
import re
_used = set()
for _k, _v in json.load(open('src/animations.json')).items():
    if _k != '_help': _used.update(_v['frames'])
_src = open('src/template.js').read()
_used.update(n for n in spec['frames'] if re.search(r"['\"]" + re.escape(n) + r"['\"]", _src))
items = []
for name, e in spec['frames'].items():
    if name not in _used: continue
    im = Image.open(f"frames/{e['sheet']}/{e['idx']:03d}.png").convert('RGBA')
    if e.get('part'): im = split(im, e['part'])
    if e.get('flip'): im = ImageOps.mirror(im)
    if e.get('clean') == 'gray_left':           # clear pale gray blob (not the shoes on the right, not the bag)
        arr = np.array(im).astype(int); H, W = arr.shape[:2]
        sat = arr[..., :3].max(2) - arr[..., :3].min(2); lum = arr[..., :3].mean(2)
        xx = np.arange(W)[None, :].repeat(H, 0)
        yy = np.arange(H)[:, None].repeat(W, 1)
        kill = ((sat < 38) & (lum > 95) & (xx < W * 0.78)) | ((sat < 40) & (lum > 30) & (yy < H * 0.42) & (xx < W * 0.8))
        from scipy import ndimage as ndi
        arr[..., 3] = np.where(kill, 0, arr[..., 3])
        solid = arr[..., 3] > 40; lab, n = ndi.label(ndi.binary_dilation(solid, iterations=1))
        if n > 1:
            sz = ndi.sum(solid, lab, range(1, n + 1)); arr[..., 3] *= np.isin(lab, np.nonzero(sz >= 0.1 * sz.max())[0] + 1)
        im = Image.fromarray(arr.astype(np.uint8), 'RGBA'); im = im.crop(im.getbbox())
    im = resize_pm(im, e['scale']); bb = im.getbbox(); im = im.crop(bb)
    a = np.array(im)[..., 3].astype(np.float32); h = im.height; lo = a[int(h * .3):]
    if e.get('anchor') == 'upper': lo = a[int(h * .06):int(h * .62)]      # runners: pin the head/torso so only the legs and arms swing
    xs = np.arange(im.width)[None, :]; ax = float((lo * xs).sum() / max(lo.sum(), 1))
    items.append((name, im, ax))
items.sort(key=lambda t: -t[1].height)
x = y = 0; rowh = 0; pos = {}
for name, im, ax in items:
    if x + im.width + PAD > MAX_W: x = 0; y += rowh + PAD; rowh = 0
    pos[name] = (x, y); x += im.width + PAD; rowh = max(rowh, im.height)
H = y + rowh + PAD
atlas = Image.new('RGBA', (MAX_W, H), (0, 0, 0, 0)); fr = {}
for name, im, ax in items:
    atlas.paste(im, pos[name]); fr[name] = dict(x=pos[name][0], y=pos[name][1], w=im.width, h=im.height, ax=round(ax, 1), ay=im.height)
# palette-quantise WITH alpha (fast octree keeps partial-alpha edge colours) so the PNG stays small
q = atlas.quantize(COLORS, method=Image.FASTOCTREE, dither=Image.NONE)
q.save('assets/atlas.png', optimize=True)
json.dump(dict(target_h=spec['target_h'], w=MAX_W, h=H, frames=fr), open('assets/atlas.json', 'w'))
print(len(fr), 'frames ->', 'assets/atlas.png', MAX_W, H, os.path.getsize('assets/atlas.png') // 1024, 'KB')
