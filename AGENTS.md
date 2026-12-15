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
