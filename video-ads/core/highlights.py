"""Find candidate highlights in long footage, with evidence an editor can look at.

    python -B video-ads/core/highlights.py scan VIDEO OUTDIR [--seconds 21 --count 5] [--srt F | --speech]
    python -B video-ads/core/highlights.py look VIDEO OUT.jpg START END [--every 0.2]
    python -B video-ads/core/highlights.py check PLAN.json MOMENTS.json

The whole source is read, never a sample of it. A moment is a surge above its own
surroundings in picture and sound, not a busy average. Scene changes do not count
as action. Every moment carries setup (start), hit (peak) and result (end).
Signals cannot know what a moment means: look at moments.jpg and overview.jpg.
"""
import argparse
import json
import re
import subprocess
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter

FPS = 8
W, H = 96, 54


def probe(src):
    info = json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(src)]))
    video = next(s for s in info["streams"] if s["codec_type"] == "video")
    return (float(video.get("duration") or info["format"]["duration"]),
            any(s["codec_type"] == "audio" for s in info["streams"]))


def span(offset, length):
    return ["-ss", str(offset)] + (["-t", str(length)] if length else [])


def picture(src, offset=0, length=None):
    """Motion per frame plus tiny thumbnails; streams, so long sources fit in RAM."""
    cmd = ["ffmpeg", "-v", "error", "-nostdin", *span(offset, length), "-i", str(src), "-an", "-sn",
           "-vf", f"fps={FPS},scale={W}:{H}:flags=area,format=gray", "-f", "rawvideo", "-"]
    motion, thumbs, last = [], [], None
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
        while True:
            raw = proc.stdout.read(W*H*256)
            x = np.frombuffer(raw[:len(raw)//(W*H)*W*H], np.uint8).reshape(-1, H, W).astype(np.float32)
            if not len(x):
                break
            thumbs.append(x.reshape(-1, H//3, 3, W//3, 3).mean((2, 4)))
            # Removing the mean keeps fades and exposure shifts from looking like action.
            flat = x-x.mean((1, 2), keepdims=True)
            before = np.concatenate([flat[:1] if last is None else last, flat[:-1]])
            motion.append(np.minimum(np.abs(flat-before), 60).mean((1, 2)))
            last = flat[-1:]
        if proc.wait():
            raise RuntimeError("ffmpeg could not decode the source")
    if not motion:
        raise ValueError("No decodable video frames")
    return np.concatenate(motion), np.concatenate(thumbs)


def loudness(src, n, offset=0, length=None):
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-nostdin", *span(offset, length), "-i", str(src),
                                   "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"])
    x = np.frombuffer(raw, "<i2").astype(np.float32)/32768
    step = 8000//FPS
    x = x[:len(x)//step*step].reshape(-1, step)
    db = np.maximum(10*np.log10((x**2).mean(1)+1e-9), -60)
    out = np.full(n, -60., dtype=np.float32)
    out[:min(n, len(db))] = db[:n]
    return out


def scene_cuts(motion, thumbs):
    """A cut replaces the picture and it stays replaced. A flash or explosion returns."""
    flat = thumbs-thumbs.mean((1, 2), keepdims=True)
    norm = np.sqrt((flat**2).sum((1, 2)))+1e-3
    n, cuts = len(motion), []
    for i in np.flatnonzero(motion > 6):
        if i < 1:
            continue
        around = np.r_[motion[max(1, i-5):max(1, i-1)], motion[i+2:i+6]]
        j = min(n-1, i+2)
        same = float((flat[i-1]*flat[j]).sum()/(norm[i-1]*norm[j]))
        if same < .55 and motion[i] > 2.5*(np.median(around) if len(around) else 0)+2:
            if not cuts or i-cuts[-1] > 2:
                cuts.append(int(i))
    return cuts


def surge(x, least):
    """How far a signal rises above its surroundings, plus a little of its level.

    Compared with +/-20 s (is this stretch special?) and +/-5 s (is this instant special?).
    A long uniformly busy stretch passes the first test only.
    """
    def above(seconds):
        size = min(len(x), 2*seconds*FPS) | 1
        return np.clip((x-median_filter(x, size=size, mode="nearest"))/scale, 0, 2)
    mid = float(np.median(x))
    scale = max(float(np.percentile(x, 97))-mid, least)
    return .3*above(20)+.7*above(5)+.2*np.clip((x-mid)/scale, 0, 1.5)


def signals(src, offset=0, length=None, audio=True):
    motion, thumbs = picture(src, offset, length)
    cuts = scene_cuts(motion, thumbs)
    clean = motion.copy()
    for i in cuts:
        around = np.r_[motion[max(0, i-6):max(0, i-1)], motion[i+2:i+7]]
        clean[max(0, i-1):i+2] = np.minimum(clean[max(0, i-1):i+2], np.median(around) if len(around) else 0)
    m = gaussian_filter1d(surge(clean, 1.), 2)
    a = gaussian_filter1d(surge(loudness(src, len(motion), offset, length), 5.), 2) if audio else np.zeros(len(m))
    total = .55*m+.45*a+.35*np.minimum(m, a) if audio else m
    # Menus, title cards and loading screens: something appears, then nothing moves.
    still = np.convolve(clean < .35, np.ones(2*FPS)/(2*FPS), "same")
    total = total*np.where(still > .6, .4, 1)
    return dict(motion=m, audio=a, total=total, cuts=cuts, raw=motion)


def moments(sig, gap=4., limit=24, lines=()):
    total, cuts = sig["total"], [c/FPS for c in sig["cuts"]]
    n, left, found = len(total), sig["total"].copy(), []
    while len(found) < limit:
        k = int(left.argmax())
        if left[k] < .3:
            break
        left[max(0, k-round(gap*FPS)):k+round(gap*FPS)+1] = 0
        floor = .4*total[k]
        # Setup: back to where the action began. Result: on until it has settled.
        a = k
        while a > max(0, k-4*FPS) and total[a] > floor:
            a -= 1
        b = k
        while b < min(n-1, k+4*FPS) and total[b] > floor:
            b += 1
        peak = k/FPS
        start, end = min(a/FPS-.3, peak-1.), max(b/FPS+.5, peak+1.)
        # Stay in the shot, unless the shot is too short to understand the hit.
        prior = [c for c in cuts if start < c <= peak-.6]
        after = [c for c in cuts if peak+.6 <= c < end]
        start, end = max(0, prior[-1] if prior else start), min(n/FPS, after[0]-.1 if after else end)
        words = [l for l in lines if l["end"] > start and l["start"] < end]
        for line in words:
            if line["start"] < start and start-line["start"] < 3:
                start = max(0, line["start"]-.1)
            if line["end"] > end and line["end"]-end < 3:
                end = min(n/FPS, line["end"]+.1)
        react = sig["audio"][k+FPS//2:k+4*FPS]
        react = float(react.mean()) if len(react) else 0.
        found.append(dict(start=round(start, 2), peak=round(peak, 2), end=round(end, 2),
                          score=round(float(total[k])+.25*react, 3), motion=round(float(sig["motion"][k]), 2),
                          audio=round(float(sig["audio"][k]), 2), reaction=round(react, 2),
                          text=" ".join(l["text"] for l in words)))
    found.sort(key=lambda v: -v["score"])
    return [dict(rank=i+1, **v) for i, v in enumerate(found)]


def fit(found, seconds, count, total):
    """Best moments that fill a running time, in source order, hit and result kept."""
    chosen = []
    each = seconds/max(1, count)
    for v in found:
        if len(chosen) == count:
            break
        size = min(each, total)
        a, b = v["start"], v["end"]
        if b-a > size:
            # Too long: trim the setup first. The result is the reason to watch.
            tail = min(b-v["peak"], .55*size)
            b = v["peak"]+tail
            a = b-size
        else:
            extra = size-(b-a)
            a, b = a-extra*.5, b+extra*.5
        a = min(max(0, a), max(0, total-size))
        b = min(total, a+size)
        if all(b <= c["start"] or a >= c["start"]+c["duration"] for c in chosen):
            chosen.append(dict(start=round(a, 3), duration=round(b-a-.0005, 3), peak=v["peak"], rank=v["rank"]))
    return sorted(chosen, key=lambda c: c["start"])


def transcript(src, offset=0, length=None, model="small", language=None):
    from faster_whisper import WhisperModel
    raw = subprocess.check_output(["ffmpeg", "-v", "error", *span(offset, length), "-i", str(src), "-vn",
                                   "-ac", "1", "-ar", "16000", "-f", "f32le", "-"])
    engine = WhisperModel(model, device="cpu", compute_type="int8", local_files_only=True)
    rows, _ = engine.transcribe(np.frombuffer(raw, "<f4"), language=language, vad_filter=True)
    return [dict(start=float(r.start), end=float(r.end), text=r.text.strip()) for r in rows]


def subtitles(path):
    rows = []
    stamp = r"(\d+):(\d+):(\d+)[,.](\d+)"
    for block in re.split(r"\n\s*\n", Path(path).read_text(encoding="utf-8-sig").replace("\r", "").strip()):
        m = re.search(stamp+r"\s*-->\s*"+stamp+r"[^\n]*\n(.+)", block, re.S)
        if m:
            h, mi, s, ms, h2, mi2, s2, ms2 = map(int, m.groups()[:8])
            rows.append(dict(start=3600*h+60*mi+s+ms/1000, end=3600*h2+60*mi2+s2+ms2/1000,
                             text=" ".join(m[9].split())))
    return rows


def still(src, t, size=(240, 180)):
    import io
    from PIL import Image
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{max(0, t):.3f}", "-i", str(src),
                                   "-frames:v", "1", "-vf",
                                   f"scale={size[0]}:{size[1]}:force_original_aspect_ratio=decrease",
                                   "-f", "image2pipe", "-c:v", "png", "-"])
    return Image.open(io.BytesIO(raw)).convert("RGB") if raw else Image.new("RGB", size)


def sheet(src, cells, path, cols):
    """cells: (seconds, label, highlighted)."""
    from concurrent.futures import ThreadPoolExecutor
    from PIL import Image, ImageDraw
    with ThreadPoolExecutor(4) as pool:
        images = list(pool.map(lambda c: still(src, c[0]), cells))
    w, h = max(i.width for i in images)+6, max(i.height for i in images)+20
    page = Image.new("RGB", (cols*w, -(-len(cells)//cols)*h), "#101014")
    draw = ImageDraw.Draw(page)
    for j, ((_, label, hot), im) in enumerate(zip(cells, images)):
        x, y = j % cols*w, j//cols*h
        if hot:
            draw.rectangle((x, y, x+w-1, y+h-1), fill="#a03010")
        page.paste(im, (x+(w-im.width)//2, y+2))
        draw.text((x+5, y+h-16), label, fill="white")
    page.save(path, quality=90)


def scan(src, out, seconds=None, count=5, lines=(), sheets=True):
    total, audio = probe(src)
    sig = signals(src, audio=audio)
    found = moments(sig, lines=lines)
    data = dict(source=str(Path(src).resolve()), duration=total, audio=audio,
                sceneChanges=[c/FPS for c in sig["cuts"]], moments=found)
    if seconds:
        data["cuts"] = fit(found, seconds, count, total)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    (out/"moments.json").write_text(json.dumps(data, indent=1, ensure_ascii=False)+"\n", encoding="utf-8")
    if sheets:
        cells = []
        for v in found[:12]:
            a, p, b = v["start"], v["peak"], v["end"]
            for t, name in [(a, "start"), ((a+p)/2, "setup"), (p-.15, "before"), (p, "HIT"),
                            ((p+b)/2, "result"), (b-.1, "end")]:
                cells.append((min(t, total-.1), f"#{v['rank']} {name} {t:.2f}s", name == "HIT"))
        if cells:
            sheet(src, cells, out/"moments.jpg", 6)
        # Even coverage: wins, reveals and jokes can be quiet, so signals miss them.
        n = int(min(60, max(12, total/5)))
        sheet(src, [((i+.5)*total/n, f"{(i+.5)*total/n:.1f}s", False) for i in range(n)], out/"overview.jpg", 10)
    return data


def plan_cuts(plan):
    if "segments" in plan:
        return [(s["start"], s["duration"]) for s in plan["segments"]]
    if "shots" in plan:
        return [(s.get("start", 0), s["seconds"]) for s in plan["shots"]]
    return [(c["start"], c["beats"]*.4) for c in plan["cuts"]]


def check(plan, data):
    """Warnings for cuts that miss the hit or leave before its result."""
    notes = []
    for i, (a, size) in enumerate(plan_cuts(plan), 1):
        b = a+size
        inside = [v for v in data["moments"] if a <= v["peak"] <= b]
        near = [v for v in data["moments"] if v not in inside and a-1.5 <= v["peak"] <= b+1.5]
        if inside:
            best = min(inside, key=lambda v: v["rank"])
            if b-best["peak"] < .35:
                notes.append(f"cut {i}: ends {b-best['peak']:.2f}s after hit #{best['rank']}; result is cut off")
            elif best["peak"]-a < .25:
                notes.append(f"cut {i}: starts {best['peak']-a:.2f}s before hit #{best['rank']}; no setup")
        elif near:
            notes.append(f"cut {i}: {a:.2f}-{b:.2f}s just misses hit #{near[0]['rank']} at {near[0]['peak']}s")
        else:
            notes.append(f"cut {i}: {a:.2f}-{b:.2f}s has no detected hit; keep only if you saw why it matters")
    return notes


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cmds = cli.add_subparsers(dest="cmd", required=True)
    s = cmds.add_parser("scan")
    s.add_argument("video", type=Path)
    s.add_argument("out", type=Path)
    s.add_argument("--seconds", type=float)
    s.add_argument("--count", type=int, default=5)
    s.add_argument("--srt", type=Path)
    s.add_argument("--speech", action="store_true", help="local faster-whisper, model already cached")
    s.add_argument("--language")
    s.add_argument("--no-sheets", action="store_true")
    k = cmds.add_parser("look")
    k.add_argument("video", type=Path)
    k.add_argument("out", type=Path)
    k.add_argument("start", type=float)
    k.add_argument("end", type=float)
    k.add_argument("--every", type=float, default=.2)
    c = cmds.add_parser("check")
    c.add_argument("plan", type=Path)
    c.add_argument("moments", type=Path)
    o = cli.parse_args()
    if o.cmd == "scan":
        lines = subtitles(o.srt) if o.srt else transcript(o.video, language=o.language) if o.speech else []
        data = scan(o.video, o.out, o.seconds, o.count, lines, not o.no_sheets)
        if lines:
            (o.out/"transcript.json").write_text(json.dumps(lines, indent=1, ensure_ascii=False), encoding="utf-8")
        for v in data["moments"][:12]:
            print(f"#{v['rank']} {v['start']}-{v['end']}s hit {v['peak']}s score {v['score']} "
                  f"motion {v['motion']} audio {v['audio']} {v['text'][:70]}")
        print(f"{len(data['moments'])} candidates in {data['duration']:.1f}s -> {o.out}")
    elif o.cmd == "look":
        if not 0 <= o.start < o.end or o.every <= 0 or (o.end-o.start)/o.every > 120:
            cli.error("Check the range; at most 120 frames")
        times = np.arange(o.start, o.end, o.every)
        sheet(o.video, [(float(t), f"{t:.2f}s", False) for t in times], o.out, 6)
        print(o.out)
    else:
        notes = check(json.loads(o.plan.read_text(encoding="utf-8-sig")),
                      json.loads(o.moments.read_text(encoding="utf-8")))
        print("\n".join(notes) or "Every cut holds a hit and its result")


if __name__ == "__main__":
    main()
