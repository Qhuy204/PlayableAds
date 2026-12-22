"""Builds the web assets from the video kit. usage: python tools/prep.py <variant>   (default xm-naruto-x1a)"""
import os, sys, json, math
from pathlib import Path
sys.dont_write_bytecode = True  # keep the shared kit clean
from kit import find_kit
KIT = find_kit()
V = sys.argv[1] if len(sys.argv) > 1 else "xm-naruto-x1a"
MIX = next((m for m in json.load(open(Path(__file__).resolve().parent / "mix.json", encoding="utf-8")) if m["id"] == V), None) if V.startswith("mix-") else None
os.environ["VARIANT"] = "xm-naruto-x1a" if MIX else V; sys.path.insert(0, str(KIT)); os.chdir(KIT)
import render_ad_diagonal as R, swing
if MIX: R.VCFG = MIX; R.BACKGROUND = KIT / MIX["bg"]
from PIL import Image
OUT = Path(__file__).resolve().parent.parent / "src" / "assets"; OUT.mkdir(parents=True, exist_ok=True)
for f in OUT.glob("*"):
    if f.name not in ("card.webp", "btn.webp", "gplay.webp", "icon.webp"): f.unlink()
badges = R.load_battery_badges()
probe, pi = R.phone_composite((0, 0), height=R.PHONE_HEIGHT, angle=R.PHONE_ANGLE, battery_index=0, battery_badges=badges)
center = (round(R.ICON_TARGET[0] - pi[0]), round(R.ICON_TARGET[1] - pi[1]))
layer, icon = R.phone_composite(center, height=R.PHONE_HEIGHT, angle=R.PHONE_ANGLE, battery_index=0, battery_badges=badges)
canvas = Image.new("RGBA", (R.W, R.H), (0, 0, 0, 0))
canvas.alpha_composite(layer.crop((max(0, -(center[0] - layer.width // 2)), max(0, -(center[1] - layer.height // 2)), layer.width, layer.height)), (max(0, center[0] - layer.width // 2), max(0, center[1] - layer.height // 2))) if False else None
canvas.paste(layer, (center[0] - layer.width // 2, center[1] - layer.height // 2), layer)
canvas.save(OUT / "phone.webp", quality=82, method=6)
R.fit_bg().convert("RGB").save(OUT / "bg.webp", quality=80, method=6)
import json as _j
allv = _j.load(open(KIT / "gen/v/variants.json", encoding="utf-8"))
pool = list(R.VCFG["sprites"][:3])  # one franchise per ad
sprites = []
for i, sp in enumerate(pool):
    im = Image.open(KIT / sp["file"]).convert("RGBA")
    box = im.getchannel("A").getbbox(); k = 300 / (box[3] - box[1])
    a = im.getchannel("A").point(lambda p: 255 if p > 128 else 0); px = a.load(); sx = sy = n = 0
    for y in range(0, im.height, 6):
        for x in range(0, im.width, 6):
            if px[x, y]: sx += x; sy += y; n += 1
    fx, fy = sp["fist"]; beta = math.atan2(sx / n - fx, sy / n - fy)
    c = im.crop(box); c = c.resize((round(c.width * k), round(c.height * k)), Image.Resampling.LANCZOS)
    c.save(OUT / f"c{i}.webp", quality=82, method=6)
    # Picker thumbnail: the app's own default art when DEFAULTS/<i>.png exists, else the swinging sprite.
    dp = Path(os.environ.get("DEFAULTS", "")) / f"{i}.png"
    if dp.is_file():
        d = Image.open(dp).convert("RGBA"); db = d.getchannel("A").getbbox(); d = d.crop(db); d.thumbnail((160, 160), Image.Resampling.LANCZOS)
        d.save(OUT / f"d{i}.webp", quality=84, method=6)
    sprites.append({"src": f"c{i}.webp", "fist": [(fx - box[0]) * k / 2, (fy - box[1]) * k / 2], "thumb": (f"d{i}.webp" if dp.is_file() else f"c{i}.webp"), "w": c.width / 2, "h": c.height / 2, "beta": beta})
logo = Image.open(KIT / "assets/mooshi-play-icon.png").convert("RGBA").resize((160, 160), Image.Resampling.LANCZOS)
logo.save(OUT / "logo.webp", quality=88, method=6)
json.dump({"icon": [icon[0], icon[1]], "sprites": sprites, "caption": R.VCFG["caption"], "endTitle": (MIX or {}).get("endTitle")}, open(OUT / "config.json", "w"), indent=1)
print(len(sprites), {f.name: f.stat().st_size // 1024 for f in OUT.iterdir()})
ds = [x["thumb"] for x in sprites if x["thumb"].startswith("d")]
open(OUT.parent / "thumbs.js", "w").write("".join(f"import {n[:-5]} from './assets/{n}';\n" for n in ds) + "export default {" + ",".join(f"'{n}':{n[:-5]}" for n in ds) + "};\n")
# background Christmas music (Pixabay Content License tracks, trimmed to 28 s): one of 5 per variant
import shutil as _sh
_n = int(V.split("-")[-1]) - 1 if V.startswith("mix-") else 0
_sh.copy(Path(__file__).resolve().parent.parent / "music" / "trim" / f"t{_n % 5}.mp3", OUT / "music.mp3")
