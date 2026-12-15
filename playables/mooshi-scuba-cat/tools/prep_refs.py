"""Split each turnaround sheet into front / side / back cut-outs on one shared scale.
   python tools/prep_refs.py   -> src/assets/chars/<id>-{front,side,back}.webp + refs.json

The sheets have 4 views in order: front, side, back, 3/4. We use the first three.
Noise-robust pipeline: distance-to-background mask -> opening -> keep large blobs ->
fill holes. All views share one scale (front view height = 512 px) and one ground line.
"""
import json
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

GROUND_PAD = 6  # px of sheet pixels kept below the feet so the resize never clips toes

out = {}
for cid in ['tabby', 'husky', 'penguin']:
    im = Image.open(f'art-gen/{cid}-sheet.png').convert('RGB')
    a = np.asarray(im).astype(np.float32)
    h, w, _ = a.shape

    # Background colour: median of the four corners.
    corners = np.concatenate([
        a[:20, :20].reshape(-1, 3), a[:20, -20:].reshape(-1, 3),
        a[-20:, :20].reshape(-1, 3), a[-20:, -20:].reshape(-1, 3)])
    bg = np.median(corners, axis=0)
    d = np.sqrt(((a - bg) ** 2).sum(2))

    fg = d > 30
    fg = ndimage.binary_opening(fg, iterations=2)
    lab, n = ndimage.label(fg)
    sizes = ndimage.sum(fg, lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz > 2000])
    fg = ndimage.binary_fill_holes(keep)
    # Contact shadows survive the colour threshold because they connect to the
    # feet. But in any single pixel column a shadow is a SHORT vertical run,
    # while the character is a long one: keep only substantial runs per column.
    def column_filter(mask):
        outm = np.zeros_like(mask)
        for x in range(mask.shape[1]):
            ys = np.where(mask[:, x])[0]
            if len(ys) == 0:
                continue
            groups = np.split(ys, np.where(np.diff(ys) > 1)[0] + 1)
            best = max(len(g) for g in groups)
            for g in groups:
                if len(g) >= 30 or len(g) >= best * 0.4:
                    outm[g, x] = True
        return outm
    fg = column_filter(fg)

    # Views: runs of columns that contain foreground, separated by empty gaps.
    cols = fg.sum(0) > 4
    runs, start = [], None
    for x in range(w):
        if cols[x] and start is None:
            start = x
        if not cols[x] and start is not None:
            if x - start > 60:
                runs.append((start, x))
            start = None
    if start is not None and w - start > 60:
        runs.append((start, w))
    assert len(runs) >= 3, (cid, runs)
    runs = runs[:3]

    def bbox(s, e):
        ys, xs = np.where(fg[:, s:e])
        return ys.min(), ys.max() + 1, xs.min(), xs.max() + 1

    boxes = [bbox(s, e) for s, e in runs]
    ground = max(b[1] for b in boxes) + GROUND_PAD
    # One scale for all views, derived from the TALLEST crop (a curled tail can
    # reach higher than the ears in the side view), so nothing ever overflows.
    tallest = max(ground - max(0, b[0] - 4) for b in boxes)
    k = 512 / tallest

    views = {}
    for name, (s, e), (y0, y1, x0, x1) in zip(['front', 'side', 'back'], runs, boxes):
        top = max(0, y0 - 4)
        crop = im.crop((s + x0 - 2, top, s + x1 + 2, ground))
        alpha = Image.fromarray((fg[top:ground, s + x0 - 2:s + x1 + 2] * 255).astype(np.uint8))
        alpha = alpha.filter(ImageFilter.GaussianBlur(0.8))
        crop = crop.convert('RGBA')
        crop.putalpha(alpha)
        nw = max(1, round(crop.width * k))
        nh = max(1, round(crop.height * k))
        crop = crop.resize((nw, nh), Image.LANCZOS)
        canvas = Image.new('RGBA', (nw, 512), (0, 0, 0, 0))
        canvas.alpha_composite(crop, (0, max(0, 512 - nh)))  # feet on the bottom edge
        canvas.save(f'src/assets/chars/{cid}-{name}.webp', quality=88, method=6)
        views[name] = {'w': nw, 'h': 512, 'srcH': nh}
    out[cid] = views
    print(cid, views)

json.dump(out, open('src/assets/chars/refs.json', 'w'), indent=1)
print('done')
