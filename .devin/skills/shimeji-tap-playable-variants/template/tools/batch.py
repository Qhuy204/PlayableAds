"""Mass-produce cross-mixed Google variants (3 characters from different franchises x 8 themes).
  python tools/batch.py --shard 0 --of 4     -> builds mix-XX where index % 4 == 0 in a private copy (parallel safe)
Output: dist/variants/<id>-google.zip (google package) and <id>.html (preview build)."""
import json, subprocess, sys, shutil, os, argparse
from pathlib import Path
ap = argparse.ArgumentParser(); ap.add_argument("--shard", type=int, default=0); ap.add_argument("--of", type=int, default=1); a = ap.parse_args()
root = Path(__file__).resolve().parent.parent
mix = [m["id"] for m in json.load(open(root / "tools/mix.json", encoding="utf-8"))]
mine = [v for i, v in enumerate(mix) if i % a.of == a.shard]
work = root.parent / f"_bst-shard-{a.shard}"  # sibling of the project so ../../.devin resolves
if work.exists(): shutil.rmtree(work, ignore_errors=True)
shutil.copytree(root, work, ignore=shutil.ignore_patterns("node_modules", "dist", "qa"))
link = work / "node_modules"
if os.name == "nt": subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(root / "node_modules")], check=True, capture_output=True)
else: link.symlink_to(root / "node_modules", target_is_directory=True)
out = root / "dist/variants"; out.mkdir(parents=True, exist_ok=True); ok = []
for i, v in enumerate(mine, 1):
    try:
        subprocess.run([sys.executable, str(work / "tools/prep.py"), v], check=True, capture_output=True)
        r = subprocess.run(["node", str(work / "tools/build.mjs"), "google"], cwd=work, check=True, capture_output=True, text=True)
        if "0 errors" not in r.stdout: raise RuntimeError("static check: " + r.stdout[-300:])
        shutil.copy(work / "dist/google/mooshi-battery-swing-tap-google.zip", out / f"{v}-google.zip")
        shutil.copy(work / "dist/build/preview.html", out / f"{v}.html")
        ok.append(v); print(i, "OK", v, flush=True)
    except Exception as e:
        print(i, "FAIL", v, str(getattr(e, "stderr", b"") or e)[-300:], flush=True)
(os.rmdir if os.name == "nt" else os.unlink)(link)  # remove the link only, never the target
shutil.rmtree(work, ignore_errors=True)
print("DONE", len(ok), "/", len(mine))
