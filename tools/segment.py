#!/usr/bin/env python3
"""segment.py - cut a sprite sheet into transparent RGBA frames (proper matting, no halo).
   python3 tools/segment.py sheets/sheet01.png [--gap 3] [--min-h 28]
   -> frames/<sheet>/NNN.png, _contact.png, _index.json"""
import argparse, json, os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

LO, HI = 34.0, 72.0      # colour distance ramp (0 = background, 1 = sprite)

def sheet_bg(rgb):
    q = (rgb // 8).reshape(-1, 3)
    k, c = np.unique(q, axis=0, return_counts=True)
    return k[c.argmax()] * 8 + 4

PEEL = False; SHADOW = None; SHADOW_ALL = False
def matte(crop_rgb, bg):
    """crop_rgb: HxWx3 uint8 incl. a margin of background. returns HxWx4 uint8"""
    p = crop_rgb.astype(np.float32)
    ring = np.concatenate([p[0], p[-1], p[:, 0], p[:, -1]])
    b = np.median(ring, axis=0)
    if np.abs(b - bg).sum() > 60: b = bg.astype(np.float32)
    d = np.sqrt(((p - b) ** 2).sum(2))
    a = np.clip((d - LO) / (HI - LO), 0, 1)
    if SHADOW is not None:                           # soft ground-shadow blob painted under some sprites
        H0 = a.shape[0]; ds = np.sqrt(((p - np.array(SHADOW, np.float32)) ** 2).sum(2))
        low = np.zeros_like(a, bool); low[int(H0 * (0.0 if SHADOW_ALL else 0.68)):] = True
        a = np.where((ds < 26) & low, 0, a)
    # small enclosed holes (shoe highlights, eye whites) are sprite, large ones (ladder gaps) stay clear
    clear = a < 0.5
    lab, n = ndi.label(clear)
    if n:
        edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
        sizes = ndi.sum(clear, lab, range(1, n + 1)); objs = ndi.find_objects(lab)
        for i in range(1, n + 1):
            if i in edge or sizes[i - 1] >= 60: continue
            sy, sx = objs[i - 1]; hh, ww = sy.stop - sy.start, sx.stop - sx.start
            if max(hh, ww) / max(1, min(hh, ww)) > 3.2: continue      # thin gap (between legs): keep clear
            a[lab == i] = 1
    # remove stray specks that are not near the main body
    solid = a > 0.5
    l2, n2 = ndi.label(ndi.binary_dilation(solid, iterations=1))
    if n2 > 1:
        sz = ndi.sum(solid, l2, range(1, n2 + 1)); keep = sz >= max(0.12 * sz.max(), 12)
        m = np.isin(l2, np.nonzero(keep)[0] + 1)
        a = a * m
    # edge pixels take the colour of the nearest solid pixel (the sprite's own dark outline) instead of a
    # beige-contaminated blend, so there is no light fringe on dark pages
    core = a >= 0.92
    for _ in range(2 if PEEL else 0):               # peel a pale 1px outline baked into some sheets
        inner = ndi.binary_erosion(core, iterations=3)
        if not inner.any(): break
        band = core & ~ndi.binary_erosion(core, iterations=2)
        _, (jy, jx) = ndi.distance_transform_edt(~inner, return_indices=True)
        lum = p @ np.array([0.3, 0.59, 0.11]); lin = lum[jy, jx]
        peel = band & (lum > 120) & (lum - lin > 45)
        if not peel.any(): break
        core = core & ~peel; a = np.where(peel, 0, a)
    if core.any():
        _, (iy, ix) = ndi.distance_transform_edt(~core, return_indices=True)
        fg = np.where(core[..., None], p, p[iy, ix])
    else:
        fg = p
    a = np.where(a < 0.15, 0, a)
    out = np.dstack([fg, a * 255]).astype(np.uint8)
    return out

def segment(path, gap=3, min_h=28, min_area=120, thr=45):
    img = Image.open(path).convert("RGB"); rgb = np.array(img)
    bg = sheet_bg(rgb)
    mask = np.abs(rgb.astype(int) - bg.astype(int)).sum(2) > thr
    mask = ndi.binary_opening(mask, iterations=1)
    merged = ndi.binary_dilation(mask, structure=np.ones((3, 3)), iterations=gap)
    lab, n = ndi.label(merged)
    objs = ndi.find_objects(lab)
    out = []
    for i, sl in enumerate(objs, 1):
        ys, xs = sl
        m = (lab[sl] == i) & mask[sl]
        if m.sum() < min_area or (ys.stop - ys.start) < min_h: continue
        out.append((ys.start, xs.start, ys.stop, xs.stop))
    # reading order: rows by y-centre bands, then x
    out.sort(key=lambda b: (round((b[0] + b[2]) / 2 / 70), b[1]))
    return img, rgb, bg, out

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("sheet"); ap.add_argument("--gap", type=int, default=3)
    ap.add_argument("--min-h", type=int, default=28); ap.add_argument("--blank", default=""); ap.add_argument("--peel", action="store_true"); ap.add_argument("--shadow", default=""); ap.add_argument("--shadow-all", action="store_true"); a = ap.parse_args()
    global PEEL, SHADOW, SHADOW_ALL; SHADOW_ALL = a.shadow_all; PEEL = a.peel; SHADOW = tuple(int(v) for v in a.shadow.split(",")) if a.shadow else None
    name = os.path.splitext(os.path.basename(a.sheet))[0]
    src = a.sheet
    if a.blank:   # paint over caption bands (y0:y1,...) before cutting
        im0 = Image.open(a.sheet).convert("RGB"); b0 = tuple(int(v) for v in sheet_bg(np.array(im0)))
        dd = ImageDraw.Draw(im0)
        for band in a.blank.split(","):
            y0, y1 = band.split(":"); dd.rectangle([0, int(y0), im0.width, int(y1)], fill=b0)
        src = "/tmp/_blanked.png"; im0.save(src)
    img, rgb, bg, boxes = segment(src, a.gap, a.min_h)
    d = os.path.join("frames", name); os.makedirs(d, exist_ok=True)
    for f in os.listdir(d): os.remove(os.path.join(d, f))
    idx = []; M = 6
    H, W = rgb.shape[:2]
    for k, (y0, x0, y1, x1) in enumerate(boxes):
        yy0, xx0, yy1, xx1 = max(0, y0 - M), max(0, x0 - M), min(H, y1 + M), min(W, x1 + M)
        rgba = matte(rgb[yy0:yy1, xx0:xx1], bg)
        im = Image.fromarray(rgba, "RGBA"); bb = im.getbbox()
        if not bb: continue
        im = im.crop(bb); im.save(os.path.join(d, f"{k:03d}.png"))
        idx.append({"id": k, "w": im.width, "h": im.height, "bbox": [xx0 + bb[0], yy0 + bb[1], xx0 + bb[2], yy0 + bb[3]]})
    # contact sheet on dark bg
    s = 2; C = Image.new("RGBA", (W * s, H * s), (40, 44, 56, 255)); dr = ImageDraw.Draw(C)
    for e in idx:
        im = Image.open(os.path.join(d, f"{e['id']:03d}.png")).resize((e['w'] * s, e['h'] * s), Image.NEAREST)
        C.alpha_composite(im, (e['bbox'][0] * s, e['bbox'][1] * s)); dr.rectangle([e['bbox'][0]*s, e['bbox'][1]*s, e['bbox'][0]*s+26, e['bbox'][1]*s+16], fill=(0, 90, 200))
        dr.text((e['bbox'][0]*s+2, e['bbox'][1]*s+2), str(e['id']), fill="white")
    C.save(os.path.join(d, "_contact.png"))
    json.dump({"sheet": os.path.basename(a.sheet), "frames": idx}, open(os.path.join(d, "_index.json"), "w"))
    print(name, len(idx), "frames")

if __name__ == "__main__": main()
