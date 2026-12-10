"""Look at gameplay footage on a budget: one contact sheet per clip, then full frames only where needed.

Usage:
  python3 footage.py sheet  <project_dir> [--clips a.mp4,b.mp4] [--max-clips 3] [--window 0-240]
                                          [--tiles 48] [--range 30-45 --fps 4] [--no-crop]
  python3 footage.py frames <project_dir> <clip> <t> [<t> ...]

sheet   reads the videos in <project_dir>/intake/ (or --clips, paths relative to intake/ or absolute), at most
        --max-clips of them (default 3; the rest are listed as skipped), each limited to --window seconds
        (default the first 240 s). Each clip becomes ONE sheet of about --tiles thumbnails spread evenly over its
        window, each labelled with its time: analysis/sheets/<clip>.jpg. To look closer at one moment, pass
        --range a-b --fps n with a single clip: analysis/sheets/<clip>_<a>-<b>.jpg. Black or letterbox bars
        (a phone filmed inside a landscape video) are found with cropdetect and cut off unless --no-crop.
frames  writes full-resolution frames at the given times (seconds), cropped the same way:
        analysis/frames/<clip>_f_<t>.png. Pull only the frames the asset map and COMPARE need (about 6 to 10).

Every run updates analysis/footage.json (clips, durations, windows, crop, sheets, frames).
Coarse first, then zoom: one sheet per clip shows the loop, the HUD and the payoff moments; a dense --range
sheet settles timing; full frames are for Scenario references only. Needs ffmpeg, ffprobe and Pillow.
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

VIDEO = {".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"}

ap = argparse.ArgumentParser()
ap.add_argument("mode", choices=["sheet", "frames"])
ap.add_argument("project")
ap.add_argument("rest", nargs="*", help="frames: <clip> <t> [<t> ...]")
ap.add_argument("--clips", help="comma-separated clips (default: every video in intake/)")
ap.add_argument("--max-clips", type=int, default=3)
ap.add_argument("--window", default="0-240", help="seconds of each clip to cover, a-b")
ap.add_argument("--tiles", type=int, default=48, help="thumbnails per sheet")
ap.add_argument("--range", help="zoom sheet on one clip: a-b seconds")
ap.add_argument("--fps", type=float, default=4, help="zoom sheet frame rate (with --range)")
ap.add_argument("--thumb", type=int, default=260, help="long side of a thumbnail, px")
ap.add_argument("--no-crop", action="store_true")
args = ap.parse_args()
root = Path(args.project).resolve()
intake = root / "intake"
out = root / "analysis"
(out / "sheets").mkdir(parents=True, exist_ok=True)
log_path = out / "footage.json"
log = json.loads(log_path.read_text()) if log_path.exists() else {"clips": {}}
for tool in ("ffmpeg", "ffprobe"):
    if not shutil.which(tool):
        sys.exit(f"footage: {tool} is not on PATH")


def resolve(name):
    p = Path(name)
    return p if p.is_absolute() else (intake / name)


def probe(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height:format=duration", "-of", "json", str(p)],
                       capture_output=True, text=True, check=True)
    j = json.loads(r.stdout)
    s = j["streams"][0]
    return float(j["format"]["duration"]), s["width"], s["height"]


def crop_of(p, dur, w, h):
    """cropdetect over a few seconds in the middle; keep it only if it removes at least 8% of the frame."""
    if args.no_crop:
        return None
    r = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(max(0, dur / 2 - 3)), "-t", "6", "-i", str(p),
                        "-vf", "cropdetect=24:2:0", "-f", "null", "-"], capture_output=True, text=True)
    found = re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", r.stderr)
    if not found:
        return None
    cw, ch, cx, cy = map(int, found[-1])
    return f"{cw}:{ch}:{cx}:{cy}" if cw * ch < 0.92 * w * h and cw > 32 and ch > 32 else None


def span(text, dur):
    a, b = (float(x) for x in text.split("-"))
    return max(0.0, a), min(dur, b)


def label_font(size):
    for f in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            continue
    return ImageFont.load_default()


def sheet(p, a, b, n, dest, crop):
    """n thumbnails evenly over [a, b], one ffmpeg seek per tile (fast on long clips), into a labelled grid."""
    times = [a + (b - a) * (i + 0.5) / n for i in range(n)]
    vf = (f"crop={crop}," if crop else "") + f"scale='if(gt(iw,ih),{args.thumb},-2)':'if(gt(iw,ih),-2,{args.thumb})'"
    tiles = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, t in enumerate(times):
            f = Path(tmp) / f"{i:03d}.png"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", str(p), "-frames:v", "1",
                            "-vf", vf, str(f)], check=True)
            if f.exists():
                tiles.append((t, Image.open(f).convert("RGB")))
    if not tiles:
        sys.exit(f"footage: no frames read from {p.name}")
    tw, th = tiles[0][1].size
    cols = 8 if tw < th else 6
    rows = -(-len(tiles) // cols)
    img = Image.new("RGB", (cols * tw, rows * th), "black")
    d, font = ImageDraw.Draw(img), label_font(max(12, tw // 11))
    for i, (t, im) in enumerate(tiles):
        x, y = (i % cols) * tw, (i // cols) * th
        img.paste(im.resize((tw, th)), (x, y))
        txt = f"{t:.1f}s"
        bx = d.textbbox((0, 0), txt, font=font)
        d.rectangle((x, y, x + bx[2] + 8, y + bx[3] + 6), fill="black")
        d.text((x + 4, y + 2), txt, fill="white", font=font)
    img.save(dest, quality=85)
    return dest


if args.mode == "sheet":
    names = args.clips.split(",") if args.clips else sorted(
        str(p.name) for p in intake.glob("*") if p.suffix.lower() in VIDEO)
    if not names:
        sys.exit(f"footage: no video in {intake}")
    if args.range and len(names) != 1:
        sys.exit("footage: --range needs exactly one clip (--clips name)")
    use, skipped = names[:args.max_clips], names[args.max_clips:]
    for name in use:
        p = resolve(name)
        dur, w, h = probe(p)
        crop = crop_of(p, dur, w, h)
        if args.range:
            a, b = span(args.range, dur)
            n = max(1, min(96, round((b - a) * args.fps)))
            dest = out / "sheets" / f"{p.stem}_{a:g}-{b:g}.jpg"
        else:
            a, b = span(args.window, dur)
            n = min(args.tiles, max(8, round((b - a) * 4)))  # a short clip needs no more than 4 a second
            dest = out / "sheets" / f"{p.stem}.jpg"
        sheet(p, a, b, n, dest, crop)
        c = log["clips"].setdefault(p.stem, {"path": str(p), "sheets": [], "frames": []})
        c.update({"duration": round(dur, 2), "size": f"{w}x{h}", "crop": crop})
        if not args.range:
            c["window"] = [a, b]
        if dest.name not in c["sheets"]:
            c["sheets"].append(dest.name)
        print(f"footage: {p.name}  {dur:.0f} s {w}x{h}{'  crop ' + crop if crop else ''}  "
              f"{n} tiles over {a:g}-{b:g} s -> {dest.relative_to(root)}")
    if skipped:
        log["skipped"] = skipped
        print(f"footage: budget is {args.max_clips} clips; not looked at: {', '.join(skipped)}")
else:
    if len(args.rest) < 2:
        sys.exit("footage: frames needs <clip> <t> [<t> ...]")
    p = resolve(args.rest[0])
    dur, w, h = probe(p)
    c = log["clips"].setdefault(p.stem, {"path": str(p), "sheets": [], "frames": []})
    crop = c.get("crop", crop_of(p, dur, w, h)) if not args.no_crop else None
    (out / "frames").mkdir(exist_ok=True)
    for t in args.rest[1:]:
        dest = out / "frames" / f"{p.stem}_f_{float(t):g}.png"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", t, "-i", str(p), "-frames:v", "1"]
                       + (["-vf", f"crop={crop}"] if crop else []) + [str(dest)], check=True)
        if dest.name not in c["frames"]:
            c["frames"].append(dest.name)
        print(f"footage: {dest.relative_to(root)}")
    if len(c["frames"]) > 12:
        print(f"footage: {len(c['frames'])} full frames from {p.name}; the asset map rarely needs more than 10")
log_path.write_text(json.dumps(log, indent=2))
