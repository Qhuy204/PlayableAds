"""Run: python -B video-ads/core/test_highlights.py  (needs FFmpeg, about 10 s)"""
import importlib.util
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

import highlights as h

ROOT = Path(__file__).resolve().parents[2]
SECONDS, RATE = 120, 8000
HITS, SCENES, BUSY, MENU = [21., 52., 97.], [12., 33., 78.], (60, 68), (84, 88)


def clip(path):
    """Scrolling footage. Hits are brief bursts with sound; the rest are decoys."""
    rng = np.random.default_rng(5)
    noise = rng.normal(0, .03, SECONDS*RATE)
    for t in HITS:
        n, i = RATE, int(t*RATE)
        noise[i:i+n] += rng.normal(0, .5, n)*np.exp(-np.arange(n)/RATE*3)
    with wave.open(str(path)+".wav", "wb") as f:
        f.setparams((1, 2, RATE, 0, "NONE", ""))
        f.writeframes((np.clip(noise, -1, 1)*32000).astype("<i2").tobytes())
    proc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", "192x108",
                             "-r", "8", "-i", "-", "-i", str(path)+".wav", "-c:v", "libx264", "-preset", "ultrafast",
                             "-pix_fmt", "yuv420p", str(path)], stdin=subprocess.PIPE)
    scenes = [np.kron(rng.uniform(20, 150, (6, 24)), np.ones((18, 16))) for _ in range(4)]
    y, x = np.mgrid[:108, :192]
    shift = 0
    for f in range(SECONDS*8):
        t = f/8
        shift += 8 if BUSY[0] <= t < BUSY[1] else 1
        frame = np.roll(scenes[sum(t >= c for c in SCENES)], -shift, 1)[:, :192].copy()
        if MENU[0] <= t < MENU[1]:
            frame = np.full((108, 192), 35.)
            frame[30:80, 50:140] = 180
        for e in HITS:
            if e <= t < e+1:
                d = np.hypot(y-70, x-140)
                frame[(d < 15+50*(t-e)) & (d > 40*(t-e))] = 255
        proc.stdin.write(frame.astype(np.uint8).tobytes())
    proc.stdin.close()
    assert proc.wait() == 0


def near(value, times):
    return min(abs(value-t) for t in times) < .8


with tempfile.TemporaryDirectory() as tmp:
    src = Path(tmp)/"clip.mp4"
    clip(src)
    data = h.scan(src, Path(tmp)/"out", seconds=12, count=3)
    top = data["moments"][:3]
    assert all(near(v["peak"], HITS) for v in top), top
    assert all(v["start"] <= v["peak"]-.5 and v["end"] >= v["peak"]+.6 for v in top)
    assert len(data["cuts"]) == 3 and all(near(c["peak"], HITS) for c in data["cuts"])
    assert all(any(abs(c-s) < .3 for s in data["sceneChanges"]) for c in SCENES)
    assert (Path(tmp)/"out/moments.jpg").exists() and (Path(tmp)/"out/overview.jpg").exists()

    # A plan that leaves on the hit, or misses it, is reported. A complete one is not.
    p = top[0]["peak"]
    assert not h.check(dict(segments=[dict(start=p-2, duration=4)]), data)
    assert "cut off" in h.check(dict(segments=[dict(start=p-2, duration=2.1)]), data)[0]
    assert "just misses" in h.check(dict(segments=[dict(start=p-3, duration=2)]), data)[0]

    # The arcade preset keeps hits whole, on the beat, and never overlaps source ranges.
    spec = importlib.util.spec_from_file_location("media", ROOT/".agents/skills/arcade-promo/scripts/media.py")
    media = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(media)
    cases = [(data["moments"], 120.), ([], 120.), ([], 20.5), (top, 25.), (data["moments"], 40.),
             ([dict(peak=5.*i+.1, score=1/(i+1)) for i in range(24)], 121.)]
    for found, total in cases:
        found = [v for v in found if v["peak"] < total]
        cuts = media.arrange(found, total)
        assert [c["beats"] for c in cuts] == media.BEATS
        ordered = sorted(cuts, key=lambda c: c["start"])
        for a, b in zip(ordered, ordered[1:]):
            assert a["start"]+a["beats"]*.4 <= b["start"]+.002, (total, a, b)
        assert ordered[0]["start"] >= 0 and ordered[-1]["start"]+ordered[-1]["beats"]*.4 <= total+.002
        for c in cuts:
            assert c["peak"] is None or c["start"] <= c["peak"] <= c["start"]+c["beats"]*.4-.3
        frames = media.impacts(cuts, found)
        assert all(type(f) is int and 0 <= f < 600 for f in frames)
    json.dumps(cuts)
print("Highlight tests passed")
