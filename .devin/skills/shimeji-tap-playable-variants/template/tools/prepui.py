"""Chroma-keys the Codex UI sheet (gen/ui/sheet-ui.png) into card.webp (real store icon baked in) and btn.webp."""
import os, sys, numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from kit import find_kit
KIT = find_kit()
for need in ("gen/ui/sheet-ui.png", "gen/ui/icon-store.png"):
    if not (KIT / need).is_file(): sys.exit(f"Missing {KIT / need}: generate the UI sheet first, or keep the ready card.webp and btn.webp.")
OUT = Path(__file__).resolve().parent.parent / "src" / "assets"
sh = Image.open(KIT / "gen/ui/sheet-ui.png").convert("RGB")
a = np.asarray(sh).astype(np.int32); r, g, b = a[..., 0], a[..., 1], a[..., 2]
d = g - np.maximum(r, b)
al = np.clip((90 - d) / 70.0, 0, 1)
g2 = np.where(d > 0, np.maximum(r, b) + np.maximum(d, 0) * 0.15, g)
rgba = np.dstack([r, np.minimum(g, g2), b, al * 255]).astype(np.uint8)
im = Image.fromarray(rgba, "RGBA")
H = im.height
# the sheet has two plates: split at the widest empty band between them
rows = (np.asarray(im.getchannel("A")) > 20).sum(1); cut = int(np.argmin(rows[H // 3: 2 * H // 3]) + H // 3)
card, btn = im.crop((0, 0, im.width, cut)), im.crop((0, cut, im.width, H))
# real store icon into the empty slot (coordinates measured on the sheet)
ic = Image.open(KIT / "gen/ui/icon-store.png").convert("RGBA").resize((166, 166), Image.Resampling.LANCZOS)
m = Image.new("L", ic.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, 165, 165), 34, fill=255); ic.putalpha(m)
card.alpha_composite(ic, (80, 394))
def trim(x, w):
    bb = x.getchannel("A").point(lambda p: 255 if p > 24 else 0).getbbox(); x = x.crop(bb)
    return x.resize((w, round(x.height * w / x.width)), Image.Resampling.LANCZOS)
c = trim(card, 1000); bt = trim(btn, 760)
c.save(OUT / "card.webp", quality=90, method=6); bt.save(OUT / "btn.webp", quality=90, method=6)
print("card", c.size, os.path.getsize(OUT / "card.webp") // 1024, "KB; btn", bt.size, os.path.getsize(OUT / "btn.webp") // 1024, "KB")
