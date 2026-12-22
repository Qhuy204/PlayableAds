#!/usr/bin/env python3
"""Fetch live GeneralAi style previews and build 20 self-contained Google Ads ZIPs."""

from __future__ import annotations

import base64
import io
import json
import re
import urllib.request
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "google-variants"
HTML_OUT = OUT / "preview"
ZIP_OUT = OUT / "google"
API = "https://general-ai-api.stemlabs.site"

PICKS = [
    "Sunset Kiss", "Soulmate Blue", "Countryside Romance", "Floral Blessing", "Bloom & Glow",
    "Night Date", "Sweet Birthday", "Birthday Editorial", "Pixie Cut", "Beach Waves",
    "French Braid", "Red Horizon", "Black Elegance", "Resort Muse", "Frozen Time",
    "Petal Whisper", "Urban Motion", "Sunset beach", "Winter Ride", "Alpine Summer",
]
COPY = [
    ("A little more", "romance", "Drag to reveal a softer, sunset-lit moment."),
    ("Two souls,", "one story", "Swipe through a dreamy couple portrait style."),
    ("Make it feel", "like a memory", "Reveal a cinematic look made for your story."),
    ("Add a little", "bloom", "Drag to see the floral portrait come alive."),
    ("Your moment,", "in full color", "Slide across to reveal a brighter portrait look."),
    ("One scene,", "all the feeling", "Compare the original with a night-date style."),
    ("Make today", "a celebration", "Drag to reveal a birthday portrait look."),
    ("A birthday", "worth remembering", "Swipe to discover a polished editorial style."),
    ("A fresh look,", "your way", "Drag to reveal a new hairstyle inspiration."),
    ("Soft waves,", "new mood", "Slide to preview a beach-wave transformation."),
    ("A new look", "in one swipe", "Reveal a braided style from Lumina's style library."),
    ("Own the", "red horizon", "Drag to compare a bold, cinematic portrait look."),
    ("Step into", "elegance", "Slide to reveal a refined portrait style."),
    ("A little", "resort energy", "Swipe to reveal a sunlit getaway portrait."),
    ("Hold onto", "this moment", "Drag across to reveal a dreamy portrait treatment."),
    ("Let the", "flowers find you", "Slide to preview a delicate floral portrait style."),
    ("A portrait", "with a pulse", "Drag to reveal an urban, cinematic look."),
    ("Meet me at", "golden hour", "Swipe to reveal a warm, beachside portrait."),
    ("Find your", "winter glow", "Drag to compare a crisp, winter-inspired look."),
    ("A little", "mountain magic", "Slide to reveal an alpine summer portrait."),
]
COLORS = [
    ("#f6a76b", "#8f365c"), ("#83c9ff", "#5a57a8"), ("#f6a6bc", "#a34f6e"),
    ("#b8db91", "#547b68"), ("#f5c36b", "#98554b"),
]

PAGE = r"""<!doctype html>
<html lang="en"><head>
<script>window.__PLAYABLE_NETWORK__="google"</script>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="ad.orientation" content="portrait"><title>Lumina — STYLE</title>
<script src="https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js"></script>
<style>
:root{--a:ACCENT;--b:ACCENT2;--ink:#fff;--muted:#ffffffbf}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#080910;color:var(--ink)}
body{font-family:Georgia,"Times New Roman",serif;user-select:none}
button{font:inherit;color:inherit}
#stage{position:absolute;inset:0;margin:auto;width:min(100vw,480px);height:100vh;max-width:480px;overflow:hidden;background:#17121c}
.backdrop{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;filter:blur(18px) brightness(.48);transform:scale(1.08)}
.veil{position:absolute;inset:0;background:linear-gradient(180deg,#0a091078,transparent 40%,#09080ef0)}
.screen{position:absolute;inset:0;display:flex;flex-direction:column;padding:16px 17px 14px;z-index:1}
.top{height:32px;display:flex;align-items:center;justify-content:space-between;flex:none}
.brand{display:flex;align-items:center;gap:7px;font:700 12px/1 Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase}
.brand img{width:23px;height:23px;border-radius:7px;object-fit:cover}
.age{font:700 7px/1 Arial,sans-serif;letter-spacing:.08em;color:#ffffffbb}
.controls{display:flex;gap:6px}
.sound,.install-small{border:1px solid #ffffff58;background:#0c0a10a0;border-radius:999px;padding:7px 9px;font:700 8px/1 Arial,sans-serif;letter-spacing:.08em}
.sound{min-width:60px}
.copy{margin:12px 0 10px;text-align:center;flex:none}
.eyebrow{font:700 8px/1.2 Arial,sans-serif;letter-spacing:.2em;color:var(--a);text-transform:uppercase}
h1{font-size:clamp(25px,8vw,35px);line-height:.98;letter-spacing:-.04em;margin:8px 0 7px}
h1 span{color:var(--a);font-style:italic}
.desc{font:11px/1.4 Arial,sans-serif;color:var(--muted);margin:0 auto;max-width:280px}
.compare{position:relative;flex:1;min-height:0;max-height:420px;margin:0 auto;width:min(100%,310px);border:1px solid #ffffff88;border-radius:18px;overflow:hidden;box-shadow:0 14px 42px #0006;touch-action:none}
.photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.before{position:absolute;inset:0;width:50%;overflow:hidden;border-right:2px solid white}
.before .photo{width:var(--stagew);max-width:480px}
.shade{position:absolute;inset:0;background:linear-gradient(0deg,#08070ca8,transparent 35%,transparent 75%,#08070c38)}
.tag{position:absolute;top:10px;padding:6px 8px;border-radius:999px;background:#0a0a0e88;backdrop-filter:blur(8px);font:700 8px/1 Arial,sans-serif;letter-spacing:.12em}
.left{left:10px}.right{right:10px}
.divider{position:absolute;left:50%;top:0;bottom:0;width:2px;background:#fff;display:flex;align-items:center;justify-content:center;transform:translateX(-50%);pointer-events:none}
.knob{width:35px;height:35px;border-radius:50%;background:#fff;color:#17121c;display:grid;place-items:center;font:700 16px/1 Arial,sans-serif;box-shadow:0 4px 14px #0008}
.hint{position:absolute;left:50%;top:54%;font:24px/1 Arial,sans-serif;filter:drop-shadow(0 2px 4px #000);animation:swipe 1.5s ease-in-out infinite;pointer-events:none}
@keyframes swipe{0%,100%{transform:translateX(-24px)}50%{transform:translateX(24px)}}
.style-name{position:absolute;left:12px;right:12px;bottom:13px;text-align:center;font:italic 18px/1.1 Georgia,serif;text-shadow:0 2px 12px #000}
.footer{padding-top:10px;text-align:center;flex:none}
.tap{font:700 9px/1 Arial,sans-serif;letter-spacing:.15em;text-transform:uppercase}
.progress{height:3px;width:100%;background:#ffffff30;border-radius:4px;margin:9px 0;overflow:hidden}
.progress i{display:block;height:100%;width:0;background:var(--a);transition:width .12s linear}
.footer-note{font:9px/1.3 Arial,sans-serif;color:var(--muted)}
.result,.end{position:absolute;inset:0;z-index:2;display:none;align-items:center;justify-content:center;text-align:center}
.result{background:#090811ad;backdrop-filter:blur(4px)}.result.on{display:flex}
.result span{font-size:25px;font-style:italic;color:var(--a);animation:rise .3s ease-out}
.end{z-index:3;padding:24px 20px;background:linear-gradient(180deg,#100d16de,#0c0a12f5)}.end.on{display:flex}
.end-inner{width:100%;max-width:320px;animation:rise .4s ease-out}
@keyframes rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.end-art{width:92px;height:92px;border-radius:50%;object-fit:cover;border:2px solid var(--a);box-shadow:0 0 28px #ffffff40}
.end-kicker{margin-top:16px;color:var(--a);font:700 8px/1 Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase}
.end h2{font-size:30px;line-height:1.02;margin:9px 0 8px}
.end p{font:11px/1.5 Arial,sans-serif;color:var(--muted);max-width:260px;margin:0 auto}
.age-note{margin-top:8px;font:700 8px/1.2 Arial,sans-serif;letter-spacing:.06em;color:#ffffffa8}
.cta{display:block;width:100%;margin:20px auto 0;padding:15px 12px;border:0;border-radius:999px;background:linear-gradient(110deg,var(--a),var(--b));color:#160d17;font:800 14px/1 Arial,sans-serif;letter-spacing:.04em;box-shadow:0 8px 25px #0007}
.replay{margin-top:15px;padding:8px 12px;border:0;background:none;color:#fff;font:700 9px/1 Arial,sans-serif;letter-spacing:.15em;opacity:.84}
@media(max-height:560px){.screen{padding:9px 12px}.copy{margin:6px 0}.compare{max-height:270px}.footer{padding-top:6px}}
</style></head><body>
<main id="stage">
<img class="backdrop" src="__AFTER__" alt=""><div class="veil"></div>
<section class="screen" id="play">
 <header class="top"><div class="brand"><img src="__ICON__" alt="">Lumina <span class="age">21+ ONLY</span></div>
  <div class="controls"><button class="sound" id="sound">SOUND ON</button><button class="install-small" id="installTop">GET APP</button></div></header>
 <div class="copy"><div class="eyebrow">STYLE PREVIEW · CATEGORY</div><h1>HOOK1<br><span>HOOK2</span></h1><p class="desc">DESC</p></div>
 <div class="compare" id="compare" aria-label="Drag to compare style preview">
  <img class="photo" src="__AFTER__" alt="Style preview after">
  <div class="before" id="before"><img class="photo" src="__BEFORE__" alt="Original preview"></div>
  <div class="shade"></div><span class="tag left">BEFORE</span><span class="tag right">AFTER</span>
  <div class="divider" id="divider"><span class="knob">↔</span></div><span class="hint" id="hint">☝</span>
  <div class="style-name">STYLE</div>
 </div>
 <footer class="footer"><div class="tap" id="instruction">DRAG TO REVEAL</div>
  <div class="progress"><i id="progress"></i></div><div class="footer-note">Explore character chat and creative styles in Lumina</div></footer>
</section>
<div class="result" id="result"><span>STYLE</span></div>
<section class="end" id="end"><div class="end-inner"><img class="end-art" src="__AFTER__" alt="">
 <div class="end-kicker">YOUR NEXT STORY STARTS HERE</div><h2>Find your<br><span style="color:var(--a)">kind of connection.</span></h2>
 <p>Meet fictional AI characters, choose a vibe and start a conversation in Lumina.</p>
 <div class="age-note">ADULTS 21+ ONLY · FICTIONAL CHARACTERS</div>
 <button class="cta" id="installEnd">GET LUMINA</button><button class="replay" id="replay">REPLAY PREVIEW</button>
</div></section></main>
<script>
(()=>{"use strict";
const compare=document.getElementById("compare"),before=document.getElementById("before"),divider=document.getElementById("divider"),progress=document.getElementById("progress"),hint=document.getElementById("hint"),play=document.getElementById("play"),end=document.getElementById("end"),result=document.getElementById("result");
let phase="wait",started=true,paused=false,dragging=false,firstTouch=0,lastInput=Date.now(),idleTimer=0,capTimer=0,resultTimer=0,muted=false,audio=null,reveal=50;
const setReveal=x=>{reveal=Math.max(0,Math.min(100,x));before.style.width=reveal+"%";divider.style.left=reveal+"%";progress.style.width=reveal+"%";};
const point=e=>{const r=compare.getBoundingClientRect();setReveal((e.clientX-r.left)/r.width*100);};
const unlock=()=>{if(!audio){const C=window.AudioContext||window.webkitAudioContext;if(C)audio=new C();}if(audio&&audio.state==="suspended")audio.resume();};
const chime=()=>{if(muted||!audio)return;try{const o=audio.createOscillator(),g=audio.createGain();o.type="sine";o.frequency.value=690;g.gain.setValueAtTime(.0001,audio.currentTime);g.gain.exponentialRampToValueAtTime(.05,audio.currentTime+.025);g.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.2);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.21);}catch(_){}};
const clearClocks=()=>{clearTimeout(idleTimer);clearTimeout(capTimer);};
const finish=()=>{if(phase==="endcard")return;clearClocks();clearTimeout(resultTimer);phase="endcard";result.classList.remove("on");play.style.display="none";end.classList.add("on");};
const armIdle=()=>{clearTimeout(idleTimer);if(phase!=="endcard"&&!paused)idleTimer=setTimeout(finish,Math.max(0,10000-(Date.now()-lastInput)));};
const begin=()=>{if(!firstTouch){firstTouch=Date.now();phase="play";capTimer=setTimeout(finish,25000);}lastInput=Date.now();armIdle();};
compare.addEventListener("pointerdown",e=>{if(phase==="endcard")return;unlock();begin();dragging=true;hint.style.display="none";compare.setPointerCapture(e.pointerId);point(e);});
compare.addEventListener("pointermove",e=>{if(!dragging)return;lastInput=Date.now();point(e);armIdle();if(reveal>=96){dragging=false;phase="result";chime();document.getElementById("instruction").textContent="STYLE PREVIEW REVEALED";result.classList.add("on");resultTimer=setTimeout(finish,1500);}});
compare.addEventListener("pointerup",()=>dragging=false);compare.addEventListener("pointercancel",()=>dragging=false);
const install=()=>{try{if(window.ExitApi&&typeof ExitApi.exit==="function")ExitApi.exit();}catch(_){}};
document.getElementById("installTop").addEventListener("click",install);document.getElementById("installEnd").addEventListener("click",install);
document.getElementById("sound").addEventListener("click",e=>{unlock();muted=!muted;e.currentTarget.textContent=muted?"SOUND OFF":"SOUND ON";});
document.getElementById("replay").addEventListener("click",()=>{clearClocks();clearTimeout(resultTimer);phase="wait";firstTouch=0;lastInput=Date.now();setReveal(50);hint.style.display="";document.getElementById("instruction").textContent="DRAG TO REVEAL";result.classList.remove("on");end.classList.remove("on");play.style.display="flex";armIdle();});
document.addEventListener("visibilitychange",()=>{paused=document.hidden;if(paused){clearClocks();if(audio&&audio.state==="running")audio.suspend();}else{if(audio&&audio.state==="suspended")audio.resume();if(phase!=="endcard"){lastInput=Date.now();armIdle();if(firstTouch)capTimer=setTimeout(finish,Math.max(0,25000-(Date.now()-firstTouch)));}}});
window.__qa=()=>({started,paused,phase,progress:phase==="wait"?0:reveal/100,audio:audio?audio.state:null,cta:(()=>{const r=document.getElementById("installEnd").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})(),pill:(()=>{const r=document.getElementById("installTop").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})(),hint:(()=>{const r=hint.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()});
const fit=()=>document.documentElement.style.setProperty("--stagew",document.getElementById("stage").getBoundingClientRect().width+"px");
window.addEventListener("resize",fit);fit();setReveal(50);armIdle();
})();
</script></body></html>"""


def get_json(url: str, headers: dict[str, str] | None = None):
    request = urllib.request.Request(url, headers={"User-Agent": "LuminaPlayableBuilder/1.0", **(headers or {})})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read())


def get_bytes(url: str, token: str) -> bytes:
    request = urllib.request.Request(url, headers={"AccessKey": token, "User-Agent": "LuminaPlayableBuilder/1.0"})
    with urllib.request.urlopen(request, timeout=45) as response:
        return response.read()


def data_image(raw: bytes) -> str:
    image = Image.open(io.BytesIO(raw)).convert("RGB")
    image.thumbnail((720, 1000), Image.Resampling.LANCZOS)
    output = io.BytesIO()
    image.save(output, "JPEG", quality=82, optimize=True, progressive=True)
    return "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode("ascii")


def html_escape(value: str) -> str:
    return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    HTML_OUT.mkdir(parents=True, exist_ok=True)
    ZIP_OUT.mkdir(parents=True, exist_ok=True)
    styles = get_json(f"{API}/styles?kind=image_to_image")["styles"]
    token = get_json(f"{API}/bunny/token")["token"]
    by_name = {}
    for style in styles:
        if style.get("pictureBefore") and style.get("pictureAfter"):
            by_name.setdefault(style["name"].casefold(), style)
    icon = data_image((ROOT / "assets" / "app-icon.png").read_bytes())
    manifest = []

    for index, (name, copy) in enumerate(zip(PICKS, COPY), start=1):
        style = by_name.get(name.casefold())
        if not style or not style.get("pictureBefore") or not style.get("pictureAfter"):
            raise SystemExit(f"Missing live before/after style data for {name}")
        before = data_image(get_bytes(style["pictureBefore"], token))
        after = data_image(get_bytes(style["pictureAfter"], token))
        accent, accent2 = COLORS[(index - 1) % len(COLORS)]
        hook1, hook2, desc = copy
        replacements = {
            "STYLE": html_escape(style["name"]),
            "CATEGORY": html_escape(style["category"]),
            "HOOK1": html_escape(hook1),
            "HOOK2": html_escape(hook2),
            "DESC": html_escape(desc),
            "ACCENT2": accent2,
            "ACCENT": accent,
            "__BEFORE__": before,
            "__AFTER__": after,
            "__ICON__": icon,
        }
        page = PAGE
        for key, value in replacements.items():
            page = page.replace(key, value)

        base = f"{index:02d}-{slug(style['name'])}"
        html_path = HTML_OUT / f"{base}.html"
        zip_path = ZIP_OUT / f"{base}-google.zip"
        page_bytes = page.encode("utf-8")
        html_path.write_bytes(page_bytes)
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            info = zipfile.ZipInfo("index.html", (2026, 12, 10, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, page_bytes, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        row = {
            "zip": f"google/{zip_path.name}", "html": f"preview/{html_path.name}", "bytes": zip_path.stat().st_size,
            "styleId": style["id"], "style": style["name"], "category": style["category"],
        }
        manifest.append(row)
        print(f"{index:02d} {style['name']:<20} {row['bytes']:>8} bytes")

    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if len(manifest) != 20 or any(row["bytes"] >= 5 * 1024 * 1024 for row in manifest):
        raise SystemExit("Build failed: expected 20 Google ZIPs, each smaller than 5 MB")
    print(f"\nBuilt {len(manifest)} Google Ads ZIPs in {ZIP_OUT}")


if __name__ == "__main__":
    main()
