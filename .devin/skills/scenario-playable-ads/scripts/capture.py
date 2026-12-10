"""Record the built playable as video: the good player's win and the careless player's near-fail, with sound.

Usage: python3 capture.py <project_dir> [--runs active,fail] [--width 1080] [--fps 30] [--tail 2.5]
                          [--outro end.png --outro-sec 2.5 --outro-bg "#111111"]

Plays dist/web/index.html with the project's qa_bot.py (the same active and fail policies qa.py uses) in
headless Chromium on a stepped clock: the page only moves when the script advances it by one frame, so the
video is a smooth --fps whatever the machine does, and slow screenshots never cost the bot time.
Writes capture/<run>.mp4 (H.264, width x width*16/9, AAC), capture/<run>_poster.jpg (the frame at the first
'payoff' event, else the middle frame) and capture/capture.json (result, end-card time, sounds, length).

Sound is rebuilt, not recorded: every PA.audio.play, the music start and each music gain change (ducking)
are logged in game time, then mixed in the page with an OfflineAudioContext from the same decoded clips.
The video opens on the waiting hook (never on a blank frame) and stops --tail s after the end card.
--outro appends a still (an end card such as a studio or tool logo card) with the music fading out; a
transparent or non-portrait image is centred on --outro-bg.

Do not write a capture tool per game: run this after qa.py passes. Needs Playwright for Python with Chromium,
Pillow and ffmpeg.
"""
import argparse
import base64
import importlib.util
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("project")
ap.add_argument("--runs", default="active,fail", help="qa_bot policies to record: active, fail")
ap.add_argument("--net", default="web", help="which dist/<net>/index.html to play (default web)")
ap.add_argument("--width", type=int, default=1080, help="video width; height is width * 16 / 9")
ap.add_argument("--fps", type=int, default=30)
ap.add_argument("--tail", type=float, default=2.5, help="seconds kept after the end card appears")
ap.add_argument("--max", type=float, default=75, help="max game seconds per run")
ap.add_argument("--outro", help="still image appended at the end")
ap.add_argument("--outro-sec", type=float, default=2.5)
ap.add_argument("--outro-bg", default="#111111", help="colour behind a transparent or smaller --outro image")
args = ap.parse_args()
root = Path(args.project).resolve()
page_file = root / "dist" / args.net / "index.html"
if not page_file.exists():
    sys.exit(f"capture: {page_file} is missing; run build.py first")
if not shutil.which("ffmpeg"):
    sys.exit("capture: ffmpeg is not on PATH")
spec = importlib.util.spec_from_file_location("qa_bot", root / "qa_bot.py")
bot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bot)
out_dir = root / "capture"
out_dir.mkdir(exist_ok=True)
W = args.width - args.width % 4
H = round(W * 16 / 9 / 2) * 2
VIEW = {"width": W // 2, "height": H // 2}  # rendered at device scale 2, as the canvas caps its dpr at 2

# fake CTA containers, as in qa.py's web preview: the CTA is never clicked here, but the game may probe them
FAKES = ("window.__QA = { speed: 1 }; window.__cta = []; window.__fake = {};"
         "window.FbPlayableAd = { onCTAClick: function () { window.__cta.push('FbPlayableAd.onCTAClick'); } };"
         "window.__fakeExit = function () {};")

# log every sound in game time (PA.realTime), with the runtime's own repeat gap, and every music gain change
AUDIO_LOG = """() => {
  const A = PA.audio, log = (window.__audioLog = []), last = {};
  A.play = function (name, vol, rate, minGap) {
    const t = PA.realTime;
    const gap = Math.max(minGap || 0, PA.cfg.soundGap == null ? 0.3 : PA.cfg.soundGap);
    if (gap && last[name] != null && t - last[name] < gap) return;
    last[name] = t;
    log.push({ k: 'sfx', name: name, t: t, vol: vol == null ? 1 : vol, rate: rate || 1 });
  };
  const start = A.startMusic.bind(A), to = A.musicTo.bind(A);
  A.startMusic = function () {
    if (!log.some(e => e.k === 'music')) log.push({ k: 'music', t: PA.realTime });
    start();
  };
  A.musicTo = function (v, sec) {
    log.push({ k: 'gain', t: PA.realTime, v: v, sec: sec || 0.3 });
    to(v, sec);
  };
}"""

# mix the log offline from the clips the page decoded; returns a 16-bit stereo WAV as base64
AUDIO_MIX = """async ([t0, dur, fadeFrom]) => {
  const A = PA.audio, log = window.__audioLog || [], sr = 44100;
  for (let i = 0; i < 100 && A.ctx && Object.keys(A.bufs).length < Object.keys(PA.cfg.sounds || {}).length; i++)
    await new Promise(r => setTimeout(r, 50));
  const oc = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  const out = oc.createGain();
  out.connect(oc.destination);
  if (fadeFrom < dur) {
    out.gain.setValueAtTime(1, fadeFrom);
    out.gain.linearRampToValueAtTime(0, dur);
  }
  const at = t => Math.max(0, t - t0);
  const m = log.find(e => e.k === 'music'), mb = A.bufs[PA.cfg.music];
  if (m && mb) {
    const src = oc.createBufferSource(), g = oc.createGain();
    src.buffer = mb; src.loop = true;
    // replay each ramp from the value the gain had at that moment, as the live musicTo does
    let from = PA.cfg.musicVolume || 0.4, v = from, t1 = 0, t2 = 0;
    const valueAt = t => t >= t2 ? v : from + (v - from) * (t - t1) / (t2 - t1);
    g.gain.setValueAtTime(v, 0);
    for (const e of log.filter(e => e.k === 'gain' && e.t >= m.t)) {
      const t = at(e.t), now = valueAt(t);
      g.gain.setValueAtTime(now, t);
      g.gain.linearRampToValueAtTime(e.v, t + e.sec);
      from = now; v = e.v; t1 = t; t2 = t + e.sec;
    }
    src.connect(g); g.connect(out);
    src.start(at(m.t));
  }
  let n = 0;
  for (const e of log.filter(e => e.k === 'sfx')) {
    const b = A.bufs[e.name];
    if (!b) continue;
    const src = oc.createBufferSource(), g = oc.createGain();
    src.buffer = b; src.playbackRate.value = e.rate; g.gain.value = e.vol;
    src.connect(g); g.connect(out);
    src.start(at(e.t)); n++;
  }
  const buf = await oc.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1), len = buf.length;
  const wav = new DataView(new ArrayBuffer(44 + len * 4));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) wav.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); wav.setUint32(4, 36 + len * 4, true); str(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 2, true);
  wav.setUint32(24, sr, true); wav.setUint32(28, sr * 4, true); wav.setUint16(32, 4, true);
  wav.setUint16(34, 16, true); str(36, 'data'); wav.setUint32(40, len * 4, true);
  for (let i = 0, o = 44; i < len; i++, o += 4) {
    wav.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true);
    wav.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true);
  }
  const bytes = new Uint8Array(wav.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { wav: btoa(s), sounds: n, music: !!(m && mb) };
}"""


def chromium(pw):
    # same fallback as qa.py: any installed headless shell when Playwright's pinned build is missing
    try:
        return pw.chromium.launch()
    except Exception:
        import glob
        caches = [Path.home() / "Library/Caches/ms-playwright", Path.home() / ".cache/ms-playwright"]
        exe = sorted(p for c in caches for p in glob.glob(str(c / "chromium_headless_shell-*/*/chrome-headless-shell")))
        if not exe:
            raise
        return pw.chromium.launch(executable_path=exe[-1])


def act(page, a, state, snap):
    """Play one qa_bot action, exactly as qa.py does."""
    vw, vh = VIEW["width"], VIEW["height"]
    origin = (vw * 0.5, vh * 0.78)
    if a and "move" not in a and state["pressed"]:
        page.mouse.up(); state["pressed"] = False
    if a and "click" in a:
        page.mouse.click(*a["click"])
    elif a and "drag" in a:
        (x1, y1), (x2, y2) = a["drag"]
        page.mouse.move(x1, y1); page.mouse.down()
        page.mouse.move(x2, y2, steps=12)
        page.mouse.up()
    elif a and "tap_rel" in a:
        page.mouse.click(vw * a["tap_rel"][0], vh * a["tap_rel"][1])
    elif a and "move" in a:
        dx, dy = a["move"]
        r = 70 * snap.get("scale", 0.5625)
        if not state["pressed"]:
            page.mouse.move(*origin); page.mouse.down(); state["pressed"] = True
        page.mouse.move(origin[0] + dx * r, origin[1] + dy * r)
    elif state["pressed"]:
        page.mouse.up(); state["pressed"] = False


def record(browser, mode):
    policy = getattr(bot, mode, None)
    if policy is None:
        print(f"capture: qa_bot.py has no {mode}(); skipped")
        return None
    frames = out_dir / f"_frames_{mode}"
    shutil.rmtree(frames, ignore_errors=True)
    frames.mkdir()
    ctx = browser.new_context(viewport=VIEW, device_scale_factor=2)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.clock.install()
    page.add_init_script(FAKES)
    page.goto(page_file.as_uri())
    # images and fonts load on real time; the game clock only moves when we step it
    deadline = time.time() + 30
    while not page.evaluate("typeof window.__qa === 'function'"):
        if time.time() > deadline:
            sys.exit("capture: the game never booted (window.__qa missing after 30 s)")
        page.clock.run_for(50)
        time.sleep(0.05)
    # clock.install() leaves the fake clock flowing with wall time, so real time leaked into the game between
    # steps (1 to 3 ms a frame, more on a busy machine: a near-fail take ran 3 s ahead of its rebuilt sound).
    # Freeze it once the page has booted: from here on only run_for moves the game.
    page.clock.pause_at(page.evaluate("Date.now()") + 1000)
    page.evaluate(AUDIO_LOG)
    page.clock.run_for(100)  # first frames drawn: the video opens on the live waiting hook
    t0 = page.evaluate("PA.realTime")
    state, step_ms, i, end_t = {"pressed": False}, 1000 / args.fps, 0, None
    while True:
        # a screenshot and mouse input tick the stepped clock by themselves; the runtime's QA pause keeps
        # that time out of the game, so only run_for below moves it
        page.evaluate("window.__QA.pause = true")
        page.screenshot(path=str(frames / f"{i:05d}.jpg"), type="jpeg", quality=90)
        t = page.evaluate("PA.realTime")
        if end_t is None:
            end_t = page.evaluate("(window.__events.find(e => e.name === 'endcard') || {}).t ?? null")
        if (end_t is not None and t - end_t >= args.tail) or t - t0 > args.max:
            page.evaluate("window.__QA.pause = false")
            break
        snap = page.evaluate("window.__qa()")
        act(page, policy(snap, t), state, snap)
        page.evaluate("window.__QA.pause = false")
        i += 1
        # the fake clock fires frames every 16 ms, not 16.7: step on until the game reaches this frame's time
        target = t0 + i / args.fps
        page.clock.run_for(round(i * step_ms) - round((i - 1) * step_ms))
        while page.evaluate("PA.realTime") < target - 0.008:
            page.clock.run_for(8)
    if state["pressed"]:
        page.mouse.up()
    n = i + 1
    evs = page.evaluate("window.__events")
    outro = []
    if args.outro:
        im = Image.open(args.outro).convert("RGBA")
        # a portrait card (within 10% of 9:16) fills the frame; anything wider, such as a logo, sits at 60% width
        if im.width * H <= im.height * W * 1.1:
            im = im.resize((round(im.width * min(W / im.width, H / im.height)),
                            round(im.height * min(W / im.width, H / im.height))), Image.LANCZOS)
        else:
            im.thumbnail((W * 0.6, H))
        card = Image.new("RGB", (W, H), args.outro_bg)
        card.paste(im, ((W - im.width) // 2, (H - im.height) // 2), im)
        for k in range(round(args.outro_sec * args.fps)):
            card.save(frames / f"{n + k:05d}.jpg", quality=92)
        outro = range(round(args.outro_sec * args.fps))
    dur = (n + len(outro)) / args.fps
    mix = page.evaluate(AUDIO_MIX, [t0, dur, n / args.fps - (0 if outro else 0.6)])
    ctx.close()
    wav = frames / "sound.wav"
    wav.write_bytes(base64.b64decode(mix["wav"]))
    mp4 = out_dir / f"{mode}.mp4"
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps), "-i", str(frames / "%05d.jpg"),
           "-i", str(wav), "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
           "-vf", f"scale={W}:{H}", "-af", "alimiter=limit=0.9:level=disabled", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(mp4)]
    subprocess.run(cmd, check=True)
    payoff = next((e["t"] for e in evs if e["name"] == "payoff"), None)
    pf = round((payoff + 0.3 - t0) * args.fps) if payoff is not None else n // 2
    shutil.copy(frames / f"{min(max(pf, 0), n - 1):05d}.jpg", out_dir / f"{mode}_poster.jpg")
    first = ImageStat.Stat(Image.open(frames / "00000.jpg").convert("L")).stddev[0]
    shutil.rmtree(frames)
    res = next((e["data"] for e in evs if e["name"] == "result"), None) or {}
    info = {"video": mp4.name, "result": res.get("result"), "endcard_at": end_t and round(end_t - t0, 2),
            "seconds": round(dur, 2), "frames": n + len(outro), "sounds": mix["sounds"], "music": mix["music"],
            "first_frame_flat": first < 6, "page_errors": errors}
    print(f"capture: {mode}: {info['result']} -> {mp4} ({info['seconds']} s, {info['sounds']} sounds"
          f"{', music' if info['music'] else ', NO MUSIC'}){'  WARNING: first frame is flat' if first < 6 else ''}")
    return info


report = {}
with sync_playwright() as pw:
    browser = chromium(pw)
    for mode in args.runs.split(","):
        r = record(browser, mode.strip())
        if r:
            report[mode.strip()] = r
    browser.close()
(out_dir / "capture.json").write_text(json.dumps(report, indent=2))
