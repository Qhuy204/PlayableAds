"""Final reference texture pipeline. Run AFTER tools/prep_refs.py (which writes the
512 px cut-outs). For each view:
  1. scan the content bbox in the 512 px canvas,
  2. bleed edge colours into the transparent margin (no black fringes when projected),
  3. crop to content + 12 px, resize to 448 px tall,
  4. write refs.json with the content bbox in FINAL texture space.
The projection/fit calibration only needs the bbox: content rows [y0,y1] map onto the
sculpt's height [0,H] at runtime; columns anchor at the content centre (front/back)
or the nose (side).
"""
import json
import numpy as np
from PIL import Image

refs = {}
for cid in ['tabby', 'husky', 'penguin']:
    refs[cid] = {}
    for view in ['front', 'side', 'back']:
        path = f'src/assets/chars/{cid}-{view}.webp'
        im = Image.open(path).convert('RGBA')
        W0, H0 = im.size  # 512 tall canvas from prep_refs
        a = np.asarray(im).astype(np.float32)
        # Content bbox from the cleaned alpha (erosion eats isolated speckles that
        # would otherwise stretch the bbox to the whole canvas).
        al0 = a[:, :, 3]
        er0 = al0.copy()
        for dy, dx in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
            er0 = np.minimum(er0, np.roll(al0, (dy, dx), (0, 1)))
        alpha = er0 > 100
        ys, xs = np.where(alpha)
        bx0, bx1, by0, by1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1

        # Bleed: fill transparent pixels with the mean of already-filled neighbours.
        rgb = a[:, :, :3]
        filled = rgb.copy()
        mask = alpha.copy()
        a[:, :, 3] = np.where(alpha, a[:, :, 3], 0)
        for _ in range(48):
            if mask.all():
                break
            acc = np.zeros_like(filled)
            cnt = np.zeros(mask.shape, dtype=np.float32)
            for dy, dx in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                sm = np.roll(mask, (dy, dx), (0, 1))
                sc = np.roll(filled, (dy, dx), (0, 1))
                take = ~mask & sm
                acc[take] += sc[take]
                cnt[take] += 1
            grow = cnt > 0
            filled[grow] = acc[grow] / cnt[grow][:, None]
            mask |= grow

        # Crop to content + 12 px margin, resize to 448 px tall, save.
        # Alpha must stay the ORIGINAL cutout: the grown bleed mask would fill the whole
        # 12 px margin (48 px bleed) and turn the texture into an opaque rectangle.
        # Erode 1 px + re-feather to cut the grey fringe from the sheet's background.
        cx0 = max(0, bx0 - 12); cx1 = min(W0, bx1 + 12)
        cy0 = max(0, by0 - 12); cy1 = min(H0, by1 + 12)
        al = a[:, :, 3]
        er = al.copy()
        for dy, dx in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
            er = np.minimum(er, np.roll(al, (dy, dx), (0, 1)))
        al = np.clip((er - 40.0) * 2.2, 0, 255)  # hard-ish edge, small feather
        out = np.dstack([filled, al])[cy0:cy1, cx0:cx1]
        img = Image.fromarray(out.astype(np.uint8), 'RGBA')
        # The textures carry baked studio shading and get lit again in the scene, which
        # washes the colours out: pre-compensate with a slight contrast+saturation boost.
        import colorsys
        arr = np.asarray(img).astype(np.float32)
        rgb = arr[:, :, :3] / 255.0
        mx = rgb.max(2); mn = rgb.min(2)
        mean = rgb.mean(2, keepdims=True)
        # saturation x1.22, gentle contrast around 0.5
        rgb = np.clip(mean + (rgb - mean) * 1.22, 0, 1)
        rgb = np.clip((rgb - 0.5) * 1.07 + 0.5, 0, 1)
        arr[:, :, :3] = rgb * 255.0
        img = Image.fromarray(arr.astype(np.uint8), 'RGBA')
        k = 448 / img.height
        nw = round(img.width * k)
        img = img.resize((nw, 448), Image.LANCZOS)
        img.save(path, quality=86, method=6)

        refs[cid][view] = {
            'w': nw, 'h': 448,
            'x0': round((bx0 - cx0) * k), 'x1': round((bx1 - cx0) * k),
            'y0': round((by0 - cy0) * k), 'y1': round((by1 - cy0) * k),
        }
        print(cid, view, refs[cid][view])

json.dump(refs, open('src/assets/chars/refs.json', 'w'), indent=1)
print('refs.json written in final texture space')
