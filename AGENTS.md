# PlayableAds

Workspace for producing HTML5 playable ads (2D; utility-app demos and game slices).

## Layout

- `.devin/skills/playable-core/`: network adapter, packaging contract, QA, size budget, compliance.
- `.devin/skills/playable-utility/`: app-demo playables (DOM first, PixiJS effects, GSAP).
- `.devin/skills/playable-game/`: game-slice playables (PixiJS by default, Phaser when needed).
- `.devin/skills/playable-3d/`: real-time 3D in a playable (three.js only; benchmarked alternatives
  do not fit the size budget).
- `playables/<slug>/`: one playable each. `playables/pet-fusion/` is the reference: copy its
  structure (`src/spec.ts`, `src/sim.ts`, `tools/build.mjs`, `tools/play.mjs`, `qa/run.mjs`).
- `benchmark-runtime-size/`: measured minified and gzip sizes of the engines (`node measure.mjs`).
- `skill-research/`: clones of third-party skill repositories, for reference only. Not part of
  the product; their own `AGENTS.md` files do not apply to this workspace.

## Verification

- Adapter: `node .devin/skills/playable-core/scripts/selftest-adapter.mjs` (Node 22.18+). Must print `0 failed`.
- A built deliverable: `node .devin/skills/playable-core/scripts/check-playable.mjs <file> --network <name>`.
- A playable, from its folder: `npm run all` (type check, simulation, build, export, browser QA).
  Browser QA needs Playwright's Chromium (`npx playwright install chromium`, already installed here).
- **Browser QA can use this machine's real GPU.** Launch Chromium with
  `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist` (headless works): ~60 fps on the AMD
  Radeon, against ~2 fps with SwiftShader (`--use-angle=swiftshader`), which made high-quality 3D
  screenshots time out. See `playables/shimeji-mystery-egg/qa/browser.mjs` (`GPU=0` forces
  SwiftShader). Frame rates measured this way are desktop-GPU numbers, not phone numbers.
- On this machine `esbuild@0.28.2` failed to start after install (`spawnSync ... UNKNOWN`);
  `esbuild@0.27.0` works. Keep the pinned version.

## Conventions

- Skill files use LF line endings. On this Windows machine a single shell command is cut off near
  8,000 characters: write long files in parts or with the file-writing tool.
- Network rules in `playable-core/references/networks.md` carry a status mark. Update the mark and
  the review date when a rule is re-read or tested in a network's own tool.
- `playables/shimeji-mystery-egg/`: premium three.js playable, built milestone by milestone
  (`design/brief.md` has the status table). Review views: `?view=tools`, `?ui=<preset>`.
- `playables/star-sprint/`: validated 3D pilot (three.js lane runner, 117/117 browser QA, concept
  only — not for a real game). `playables/pet-fusion/` is the production 2D fusion playable.
- `templates/egg-reveal/`: canonical unified egg-reveal template supporting both `mode: 'shimeji'`
  and `mode: 'video'` (1 or 3 green-screen MP4s) via a single `src/config/creative.ts`.
  - Sync shared engine changes to all 5 egg projects: `node tools/sync-egg-core.mjs`
  - Scaffold a new Shimeji creative: `node tools/new-egg-creative.mjs <slug> --shimeji [--tabby <dir> --husky <dir> --penguin <dir>] [--names "A,B,C"] [--hint hammer|wand|feather]`
  - Scaffold a new Video creative (auto-crops & auto-sizes): `node tools/new-egg-creative.mjs <slug> --video <clip.mp4> [--title "..."] [--subtitle "..."] [--hint hammer|wand|feather]`
- `templates/gps-locator/`: 2D vector GPS/family-locator template (DOM + SVG, zero WebGL, offline city map, themes `emerald` / `radar` / `blueprint`, Google `ExitApi.exit()`). One variant = one entry in `tools/theme-variants.json` with a `concept` and a `theme`:
  - `locate`: enter an 8-char code, see family on the map, zone alert (`src/ui/app.ts`, `src/core/sim.ts`).
  - `zone`: drag a zone radius, save, the member walks in and the arrival alert fires (`src/concepts/zone.ts`, `src/core/zoneSim.ts`).
  - `pair`: two phones; paste a code on yours, the member turns sharing on from hers (`src/concepts/pair.ts`).
  - `home`: evening check, tap each person: latest place, route history, live arrival (`src/concepts/home.ts`).
  - `history` (drag through a day), `nearby` (places around a shared location), `zoom` (swipe city -> street), `hero` (photo + phone + one big button; photo key via `"hero"`). Competitor research: `playables/ovelo-family-map/design/competitors/notes.md`.
  - `place` (centered card -> tap the map to place a zone -> arrival), theme `capsule` (white + teal). Variant copy overrides: `cardTitle`, `cardSubtitle`, `connectCta`, `defaultMemberId`.
  - QA every variant in parallel: `node tools/qa-all.mjs --jobs 6` (30 variants in about 5 min; sequential took about 30).
  - Never advertise "enter a phone number to find their location": Ovelo works with an 8-character code and consent (Google Misrepresentation).
  - New concepts reuse `src/concepts/shell.ts` (HUD, toast, end card, hint, adapter) and `CityMapView.setPin/setCamera/setOverlay`. Concept state machines are DOM-free and tested in `tools/play.mjs`.
  - Claims must match the Play listing: no battery %, updates arrive within minutes, each person turns sharing on from their own phone, zones alert on arrive and leave, route history exists.
- `playables/shimeji-buddy-protect/`: "Don't Touch My Shimeji" game slice (Canvas 2D + DOM, zero WebGL by choice — avoids the mobile GPU tearing). Swipe/drag falling objects away from a sleeping buddy; 3 waves, 3 hearts, giant teddy boss (2 swipes, too heavy to drag), success/fail, one retry. Google + AppLovin. Sim is pure TS (`src/sim.ts`) tuned by Node bots (`tools/play.mjs`); browser QA `qa/run.mjs` (55 checks), eye shots `qa/endshot.mjs`.
  - Buddy sprites come from the real app catalog, not AI: `https://bblcdn.b-cdn.net/Application/ShimejiData/v2/catalog.json` (561 characters). Each character zip `source-api/{id}/{id}.zip` has 16 transparent 500x500 PNG frames (sleeping, hugging-pillow sad, puffed cheeks, smile, walk, stand). `tools/prep-buddy.mjs` converts a character to 16 webp in `src/assets/buddy/` (~270 KB). Current buddy: Hatsune Miku (id 271). Other human characters from the catalog work for the V2-V6 variants in `design/brief.md`.
  - Per-network store links: copy the patched adapter from `templates/gps-locator` and put store URLs inside the `__PLAYABLE_BUILD__` esbuild-define branches, so `check-playable` passes on Google builds (no `window.open`/store URLs).
  - Landscape runs pillarboxed: lock DOM HUD/overlay width to the canvas stage band via `fx.stageRect()` + the `narrow` CSS class, not full viewport width. The room itself is drawn full-bleed in `fx.ts` (flat-color pillarbox margins get a Google *Image quality* rejection).
- **Google Ads rejects creatives that never name the product** (*Unidentified business*): every playable must show the exact store listing name (e.g. "Mooshi: Shimeji Screen Pets") on the end card and as a small persistent brand line. The egg-reveal template carries it as `.brand` in `Hud.ts` (top center, clear of the tray); re-sync with `node tools/sync-egg-core.mjs` after template edits. Note: `tools/build.mjs` writes `dist/build/*.html`; the zip export is a separate step (`npm run export` or `build:pets` which self-exports).
  - Files written by the file tool on this machine are CRLF: script edits must normalise line endings before matching.
  - Avatars: GeneralAi characters (`src/assets/avatars.ts`, crops of `design/characters/*.png`). Intro: muted AI clip, tap to skip, DOM captions (`src/ui/intro.ts`, `playables/ovelo-family-map/tools/gen-intro-video.mjs`, script in `design/intro/script.md`).
  - Pacing: several real rounds of the same gesture (zone 2 zones, pair 2 people, locate 4 actions), cap 55 s after the first touch. Never pad with fake loading.
  - Sync shared GPS engine changes to projects: `node tools/sync-gps-core.mjs`
  - Production Ovelo playable (3 Google Ads theme variants): `playables/ovelo-family-map/` (`npm run all` or `node tools/build.mjs --variants google`).

## Generating images with the machine's ChatGPT subscription (codex image_gen)

Proven recipe on this machine (Windows), after a chain of failures:

- Spawn `C:/Users/Qhuy/AppData/Local/Programs/OpenAI/Codex/bin/codex.exe` directly with
  `execFile`. Do NOT use `cmd.exe /c` (it opens an interactive prompt) and do not pass the
  prompt as an argument (quoting/length breakage): pass `-` as the prompt and write the prompt
  to `child.stdin.end(prompt)`.
- ALWAYS pass `-m gpt-6-luna` (or another model the account can access). The user's
  `~/.codex/config.toml` may name a model their ChatGPT account cannot use
  (`model_not_in_accessible_catalog`); the failure is silent without reading stderr.
- Set `maxBuffer` big (64 MB): codex is verbose on stderr and the default 1 MB buffer kills
  the process with `ERR_CHILD_PROCESS_STDIO_MAXBUFFER` even when generation succeeds.
- Each image takes 1.5-4 min. 4 concurrent sessions work. Reference images go in the prompt
  as absolute paths; the built-in image_gen tool reads them.
- Working example: `playables/pet-fusion/tools/genpets.mjs`.

## Local video editing

- **Cleanup is part of delivery for every video skill and custom render.** Use the
  post-export checklist in `video-ads/core/README.md`. Do not leave decoded
  frames, duplicate staging trees or unpacked verification jobs in `dist/`.
  Keep originals, deliverables, review dependencies and reproducible project files.
  Do not purge older jobs or shared caches without separate explicit approval.
- For a YouTube gameplay link plus a Google Play app link, use `arcade-promo` in `.agents/skills/arcade-promo/` to produce the V3 arcade versions. The agent selects the highlights, edits plan.json and checks both MP4s. On this machine the newer yt-dlp in `video-ads/bitboy-youtube-promo/.deps` works with Node. Set PYTHONPATH to its absolute path for the prepare command if present.
- To download source or reference video from a channel or a single link, use `video-ads/core/channel_dl.py` (`--mode list` first, then `--mode video --yes`); see `video-ads/core/README.md`.
- For a long video to a short promo, use the workspace `code2video` skill and `video-ads/code2video/README.md`. Run its CLI from the workspace root.
- Herk Edit Kit is installed at `video-ads/herk-edit-kit/`. For its skills, run commands from that directory so relative paths resolve. Use `short-form-edit` for a reviewed narrative edit and HyperFrames for custom graphics.
- Keep source footage and renders local. Paid transcription and generation are optional.
