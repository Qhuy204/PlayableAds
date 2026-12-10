"""Check packed rigged characters in headless Chromium (SwiftShader WebGL), with zero network requests.

Usage (RIG is this folder, $SKILL/scripts/rig3d; build vendor/three.rig.min.js first, see references/rigged-3d.md):
  python3 "$RIG/check.py" rig/runner_rig.js rig/imp_rig.js ... --out check/
      [--cell 200] [--perf 30] [--frames 60]

Inlines vendor/three.rig.min.js, rig3d.js and every given <name>_rig.js into test.html, loads it with set_content
(no file or http request at all), then for each character writes <out>/<name>_poses.png: the rest pose plus one row
per clip with 4 poses, front three-quarter and side views, a floor cross at the origin to spot drift or sliding.
Then it runs <--perf> animated instances (all characters mixed) in a 720 x 1280 buffer and measures the frame time.
Writes <out>/rig3d_check.json: console errors, network requests, clips and durations, frame times.
Exit code 1 on a console error or a network request.
"""
import argparse
import base64
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL_SCRIPTS = HERE.parent  # the skill's scripts/ (browser.py)

ap = argparse.ArgumentParser()
ap.add_argument("rigs", nargs="+")
ap.add_argument("--out", required=True)
ap.add_argument("--cell", type=int, default=200)
ap.add_argument("--perf", type=int, default=30)
ap.add_argument("--frames", type=int, default=60)
a = ap.parse_args()

out = Path(a.out)
out.mkdir(parents=True, exist_ok=True)
incs = [HERE / "vendor" / "three.rig.min.js", HERE / "rig3d.js"] + [Path(r) for r in a.rigs]
scripts = "\n".join(f"<script>\n{p.read_text(encoding='utf-8')}\n</script>" for p in incs)
html = (HERE / "test.html").read_text(encoding="utf-8").replace("<!-- rig3d:includes -->", scripts)

from playwright.sync_api import sync_playwright  # noqa: E402

sys.path.insert(0, str(SKILL_SCRIPTS))
try:
    from browser import chromium  # the skill's launcher with the headless-shell fallback
except Exception:
    chromium = None

report = {"rigs": [str(r) for r in a.rigs], "errors": [], "requests": [], "characters": {}, "perf": None}
t_start = time.time()
with sync_playwright() as pw:
    args = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
    b = chromium(pw, args=args) if chromium else pw.chromium.launch(args=args)
    page = b.new_page(viewport={"width": 900, "height": 900}, device_scale_factor=1)
    page.on("console", lambda m: report["errors"].append(f"{m.type}: {m.text}")
            if m.type in ("error", "warning") and "GPU stall due to ReadPixels" not in m.text else None)
    page.on("pageerror", lambda e: report["errors"].append(f"pageerror: {e}"))
    page.on("request", lambda r: report["requests"].append(r.url) if not r.url.startswith(("data:", "blob:", "about:")) else None)
    page.set_content(html, wait_until="load")
    names = page.evaluate("TEST.ready()")
    report["gl"] = page.evaluate("""(() => { const c = document.createElement('canvas').getContext('webgl2');
        const e = c && c.getExtension('WEBGL_debug_renderer_info');
        return c ? (e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'webgl2') : 'no webgl2'; })()""")
    for n in names:
        t0 = time.time()
        r = page.evaluate("n => TEST.sheet(n, %d)" % a.cell, n)
        png = out / f"{n}_poses.png"
        png.write_bytes(base64.b64decode(r.pop("png").split(",", 1)[1]))
        r["sheet"] = str(png)
        r["smoke"] = page.evaluate("n => TEST.smoke(n)", n)
        r["seconds"] = round(time.time() - t0, 1)
        report["characters"][n] = r
        print(f"{n}: {r['tris']} tris, {r['bones']} bones, clips " +
              ", ".join(f"{k} {v['duration']:.2f}s {'loop' if v['loop'] else 'once'}" for k, v in r["clips"].items()) +
              f"  -> {png}")
    if a.perf:
        report["perf"] = []
        for count, aa in ((0, False), (a.perf, False), (a.perf, True)):
            p = page.evaluate(f"TEST.perf({count}, {a.frames}, {'true' if aa else 'false'})")
            shot = out / "perf_crowd.jpg"
            s = p.pop("shot")
            if count and not aa:
                shot.write_bytes(base64.b64decode(s.split(",", 1)[1]))
                p["shot"] = str(shot)
            report["perf"].append(p)
            print(f"perf: {p['instances']:2d} skinned instances, antialias {str(aa):5s}: {p['ms_per_frame']:6.1f} ms/frame "
                  f"(update + render, SwiftShader 720x1280), {p['ms_update_only']} ms mixers only, "
                  f"{p['draw_calls']} draw calls, {p['triangles']} triangles")
    report["errors"] += page.evaluate("TEST.errors()")
    b.close()
report["seconds"] = round(time.time() - t_start, 1)
(out / "rig3d_check.json").write_text(json.dumps(report, indent=1))
print(f"console errors/warnings: {len(report['errors'])}, network requests: {len(report['requests'])}, {report['seconds']} s")
for e in report["errors"][:10]:
    print("  ", e)
sys.exit(1 if report["requests"] or any(not e.startswith("warning") for e in report["errors"]) else 0)
