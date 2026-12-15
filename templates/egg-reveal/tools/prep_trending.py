"""Trim + resize trending character thumbs for the mystery egg rotation.

Input: tmp-catalog/trending/<id>.png (BunnyCDN thumbs, 500px).
Output: src/assets/trending/<name>.webp, uniform 200px tall, content-trimmed.
Silhouettes render in pure black via CSS, so alpha edges matter, color barely does.
"""
import os
import sys
from PIL import Image

SRC = os.path.join(os.path.dirname(__file__), '..', '..', '..', 'tmp-catalog', 'trending')
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'trending')
H = 200
CHARS = [
    (131, 'goku'),
    (517, 'chiikawa'),
    (509, 'stickman'),
    (85, 'zenitsu'),
    (473, 'luffy'),
]

os.makedirs(OUT, exist_ok=True)
total = 0
for cid, name in CHARS:
    im = Image.open(os.path.join(SRC, f'{cid}.png'))
    if im.mode == 'P':
        im = im.convert('RGBA')
    elif im.mode != 'RGBA':
        im = im.convert('RGBA')
    # Trim to content with a small margin.
    bbox = im.getchannel('A').getbbox()
    if bbox:
        mx = int(im.width * 0.02)
        bbox = (max(0, bbox[0] - mx), max(0, bbox[1] - mx), min(im.width, bbox[2] + mx), min(im.height, bbox[3] + mx))
        im = im.crop(bbox)
    w, h = im.size
    nw = max(1, round(w * H / h))
    im = im.resize((nw, H), Image.LANCZOS)
    out = os.path.join(OUT, f'{name}.webp')
    # Shown only as black silhouettes (CSS brightness(0)): flatten RGB so webp encodes alpha only.
    black = Image.new('RGBA', im.size, (0, 0, 0, 255))
    black.putalpha(im.getchannel('A'))
    black.save(out, 'WEBP', quality=90, method=6)
    kb = os.path.getsize(out) / 1024
    total += kb
    print(f'{name}: {nw}x{H} {kb:.1f} KB')
print(f'total: {total:.1f} KB')
