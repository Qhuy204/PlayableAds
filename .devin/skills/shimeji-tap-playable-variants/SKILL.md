---
name: shimeji-tap-playable-variants
description: >-
  Mass-produce Google-only HTML5 playables for the Shimeji screen-pet app (Mooshi: Shimeji Screen
  Pets): "Battery Swing (tap pop-up)" - three shimeji swing from a phone battery icon, the player picks
  one in a tray, a tap pop-up with INSTALL appears, 20 s of play, then a Get it on Google Play end
  screen. One theme-agnostic template, N cross-mixed variants (characters x backgrounds x captions x
  music), each built in parallel shards, previewed on a hub, packed into one zip. Works for any season
  or theme (Christmas, Halloween, Valentine, summer, neutral), not only Xmas. Use for: "sx hàng loạt
  playable shimeji", "50 biến thể html5", "đổi theme playable", "thêm nhạc / loading / màn cuối cho
  playable". NOT for video ads (use shimeji-video-ads) or 3D / game slices (use playable-*).
---

# Shimeji tap playable, mass variants

A self-contained project lives in `template/` (copy it, do not edit it in place). Everything
theme-specific is DATA (`tools/mix.json`, the video-ads kit art, `music/trim/`), never code.

## What the playable is

DOM + CSS + rAF only (no WebGL), a 720x1280 `#stage` fitted by height with a blurred fill layer for
wide screens (ONE continuous frame; never two stacked images). Flow:
1. Loading screen (`#load`): spinner until every `<img>` is decoded (6 s cap), THEN the game shows
   and the 20 s clock starts. Without it the hint text paints before the art.
2. Play: battery icon on a phone mockup, three characters swing on ropes, tray to pick one,
   tap pop-up with the install button (X to close). Brand card + persistent brand line.
3. After 20 s of wall-clock play (`LIMIT` in `src/main.js`): end screen `#end` with `endTitle`,
   the store app icon, the exact listing name "Mooshi: Shimeji Screen Pets", a tagline, the
   Google Play badge, falling snow-like particles. Tapping anywhere / the badge calls
   `adapter.install()`.
4. Music: one MP3 (data URL, mono 56 kbps, ~190 KB) loops. Browsers block audio before a gesture,
   so it starts on the FIRST pointerdown/touchstart anywhere (capture listeners on `window`, removed
   once `play()` resolves). Default ON, no mute button. `onPause` pauses, `onResume` resumes.

Google rules baked in: exact product name on the end card and persistent line; no store URL or
`window.open` outside adapter patterns (`src/ad/adapter.ts`: Google `ExitApi.exit()`); zip <= 5 MB
(ours ~0.6 MB); `build.mjs google` runs the static check and must print `0 errors`.

## Set up a project

```powershell
# from the workspace root, wherever it is cloned
Copy-Item -Recurse .devin/skills/shimeji-tap-playable-variants/template playables/<slug>
cd playables/<slug>; npm install      # keep esbuild pinned to 0.27.0
npx playwright install chromium       # once per machine, for QA and thumbnails
python -m pip install pillow numpy scipy    # once per machine
```
The project must sit directly under `playables/` (it resolves `../../.devin`). `tools/prep.py` reads the art kit from
the `shimeji-video-ads` skill's `kit/`, found by walking up from the project (`tools/kit.py`; set
`KIT` to use another folder): backgrounds, character PNGs
with a `fist` anchor, phone mockup, battery badges, `render_ad_diagonal.py`, `swing.py`.

## Make a new theme (the only thing that changes)

1. Art in the kit: backgrounds `assets/bg-*.png` (full-bleed, themed), transparent character PNGs
   (the app catalog gives 500x500 transparent frames; see AGENTS.md "Buddy sprites"). Generate in
   BATCHES with codex image_gen (see AGENTS.md recipe) to save quota.
2. `tools/mix.json`: array of `{id, bg, sprites:[{file, fist:[x,y]} x3], franchises:[3], caption:[line1,
   line2], endTitle}`. Rule: three characters from DIFFERENT franchises per variant, background and
   caption cycle independently so variants cross-mix. `endTitle` is the end-screen headline
   (e.g. "HAPPY HALLOWEEN!"); if absent it is "GET MOOSHI!".
3. Theme the fixed UI art, once per theme: `src/assets/card.webp` (brand card), `btn.webp` (install
   button), `icon.webp` (the store icon, 256 px, from the current listing icon URL), `gplay.webp`
   (badge). `prep.py` KEEPS those four and wipes everything else in `src/assets/`.
4. Colors/decor in `src/styles.css` (`#end`, `#endbg`, `#e1`, particles) and the tagline text in
   `src/index.html` (`#e2`, default "Your shimeji, on your screen"): change per theme. The end
   particles are plain `<i>` elements (36 of them) in `src/main.js`; restyle (leaves, hearts, stars).
5. Music: put licensed tracks in `music/`, trim to the playable length:
   `ffmpeg -stream_loop 2 -i in.mp3 -t 28 -ac 1 -ar 32000 -b:a 56k -af "afade=t=in:d=0.15,afade=t=out:st=26:d=2" music/trim/tN.mp3`.
   `prep.py` assigns `t{(n-1) % 5}.mp3` to `mix-NN`; change `% 5` if you have another count.
   Licence must allow commercial + paid advertising (Pixabay Content License ok but some tracks
   carry Content ID; Meta Sound Collection / TikTok Commercial Music Library for those networks).
   Pixabay returns 403 to curl: open the track page in a real browser, read the `cdn.pixabay.com/...mp3`
   URL from the page source, then download with a Referer header.

## Build

```powershell
python tools/prep.py mix-01        # one variant's web assets into src/assets/
node tools/build.mjs google        # dist/google/*.zip + dist/build/preview.html, prints "0 errors"
```
Mass build (4 parallel shards; each works in a private copy `playables/_bst-shard-N` with a
`node_modules` junction, so it never touches your project dir):
```bash
for i in 0 1 2 3; do nohup python tools/batch.py --shard $i --of 4 > dist/shard$i.log 2>&1 & done
nohup node tools/mix-sync.mjs --watch > dist/sync.log 2>&1 &    # adopts into dist/variants/<id>/{index.html,google/*.zip,thumb.jpg}
```
50 variants take ~12-15 min. Done when all 4 shard logs end `DONE n / n` and sync prints
`READY 50 / 50`. Do NOT edit `src/` or run `prep.py` in the project dir while shards run (edits are
copied at shard start; a rebuild afterwards is the clean way). To stop: kill only your own
processes (`qa/kill.ps1`, Windows only, run ALONE in its own call; a kill pattern matching its parent shell kills
the caller).

Pack for hand-off:
```bash
mkdir dist/_pack; for d in dist/variants/mix-*/google; do cp $d/*.zip dist/_pack/; done
powershell -c "Compress-Archive -Path dist/_pack/* -DestinationPath dist/<slug>-50-google.zip -Force"
```

## Preview hub

`tools/preview-hub.mjs` in the workspace root (port 5190, `mixEntries()` lists `dist/variants` live, so the
page `/app/mooshi-mix` updates while building). Start with `preview_start {name:"preview-hub"}`.
Public link: `cloudflared tunnel run` (named tunnel in `~/.cloudflared/config.yml`, host
`playable.qhuy204.id.vn` -> 127.0.0.1:5190). The tunnel is outward-facing: only on the user's request.
The viewer iframe needs `allow="autoplay"` for music.

## QA (Playwright from the project, GPU flags per OS in `qa/browser.mjs`)

- `qa/load.mjs`: loader present at start, gone after decode, 3 characters rendered, no page errors.
- `qa/audio.mjs`: `play()` is blocked at load, succeeds after the first tap, `currentTime` advances.
- `qa/endshot.mjs` / `qa/endmany.mjs <ids>`: shots of play and end screens at 390x844 (wait ~22 s).
  Look at them: no clipping at narrow widths, no "warning" look, correct icon and name.
- `qa/tap.mjs`, `qa/cta.mjs`: pop-up and CTA flows.
- Spot-check zips: `node .devin/skills/playable-core/scripts/check-playable.mjs <zip> --network google`.
- Always eyeball a contact sheet of ~16 variants before declaring done.

## Pitfalls we hit (do not repeat)

- Fit the stage by HEIGHT (`innerHeight / H`) and add a blurred background fill; fitting the min of
  width/height made a second, differently-cropped background show as a seam ("two images on top
  of each other").
- Red/white candy stripes and dark-red gradients read as a "warning" screen. Keep the end screen
  calm: deep color base, soft glow, gold/white text, no hazard borders. Make `#end` opaque.
- The 20 s timer must be wall-clock (`rdt = min(t - last0, .25)`), not the clamped game `dt`
  (slow headless rendering made the end screen never appear). Count only after the loader is gone.
- Use the real store icon (user supplies the Play URL; request `=s256-rw`), no hand-drawn SVG decor
  on top of it. Text must fit 390 px wide phones: `white-space:nowrap`, max-width ~540 in stage
  units, name 42 px.
- Files written by the file tool are CRLF: normalise before string-matching edits in Python
  (`newline=''`). Single shell commands are cut near 8,000 characters; write long files in parts.
- Concurrent shards plus a build in the project dir collided (`_bst-shard-N` FileExistsError): clean
  `_bst-shard-*` dirs first.
- Keep image generation batched; keep secrets out of files and chat.
