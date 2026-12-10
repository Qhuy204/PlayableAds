# Star Sprint - handover

A **concept pilot** for the 3D game track, built to validate the `playable-3d` pipeline end to
end. It does not advertise a real game: no store links, no gameplay recording, placeholder
procedural art. Before any real use it must be reskinned to a real game and the honesty check
redone. See `design/brief.md`.

## What it is

A 3-lane runner slice in three.js r187: swipe to switch lanes, collect 10 stars for the payoff
(slow motion + burst + banner), barriers cause a stumble that costs time but never ends the run.
Three endings: goal (16-22 s for good play), 30 s time cap, ~10 s idle untouched. The only GLB
(the star, 3.6 KB) is authored by `tools/genassets.mjs` with `@gltf-transform/core`, embedded
base64, parsed with `GLTFLoader.parse()`. Everything else is procedural geometry.

## Verification status

| Network | Deliverable | Size | Static check | Fake-container QA | Network's own tool |
| ------- | ----------- | ---- | ------------ | ----------------- | ------------------ |
| preview | dist/index.html | 646 KB | OK, 2 warnings | pass (24/24) | n/a |
| meta | dist/meta/star-sprint-meta.zip | 166 KB | OK, 2 warnings | pass | not run |
| google | dist/google/star-sprint-google.zip | 166 KB | OK, 2 warnings | pass | not run |
| tiktok | dist/tiktok/star-sprint-tiktok.zip | 166 KB | OK, 2 warnings | pass | not run |

Browser QA: **117 passed, 0 failed** (`qa/out/report.json`), including per-network fake containers
and 5 layout viewports. Simulation bots pass in Node across seeds 1/2/3/7/42: good player reaches
the goal in 17-21.5 s with at most one stumble; a no-steering viewer ends at the cap 3-5 stars
short; an untouched viewer gets the bare end card at 10 s.

### Warnings accepted

- `[suspect-js] fetch()` — inside three.js's own `FileLoader`. The build never calls it: the GLB
  is embedded and parsed from memory. Proven by the `zero_requests` browser check.
- `[url-in-js] example.com` — the placeholder store URL of a concept pilot. Never fetched; only
  passed to the install call. Replace with real store links in any real use.

### Not verified

- **No network's own preview/validator tool has been run.** Run Meta's playable preview, Google's
  HTML5 validator and TikTok's preview before trusting those rows.
- **No real-device performance test.** QA ran in SwiftShader (software WebGL), which validates
  correctness, not frame rate. Test on a low-to-mid Android before shipping anything like this.
- The Mintegral single-HTML-vs-ZIP conflict documented in playable-core is unchanged.

## 3D-specific QA evidence

- `canvas_alive`: 127-134 distinct color buckets in the scene area, 0% black — the pipeline
  renders in every container.
- `fallback`: with `--disable-webgl` the CSS fallback shows and its install button calls the right
  network API, with zero console errors (three.js is never constructed without a probe).
- `replay_no_gpu_leak`: `renderer.info.memory.geometries` identical before and after a replayed
  run (43 = 43).

## Lessons folded back into the skills

1. Probe WebGL with a throwaway canvas **before** `new WebGLRenderer()` — the constructor
   console.errors on failure, and a playable must fail silently. Now in playable-3d
   `references/three-setup.md`.
2. Collision width vs lane width: pickups generous (0.85), hazards strict (0.55) with 1.4 lane
   spacing, so a mid-switch runner can thread between adjacent hazards. Genre-standard mercy.
3. Tuning loop that worked: measure goal time across 5 seeds with the good bot, adjust segment
   spacing, repeat. `minPlaySec` should be a floor, not the usual terminator.
4. The in-browser QA bot needs entities exposed in `window.__qa()`; the in-ad hint is simpler
   than the bot on purpose.
5. `@gltf-transform/core` authors correct binary glTF in Node with no DCC roundtrip — right tool
   for parametric meshes (stars, gems, coins).

## If you pick this up

- `npm run all` re-validates everything (typecheck, sim, build, export, QA).
- Tunables live in `src/spec.ts`; the course generator in `src/sim.ts`; the scene in `src/view3d.ts`.
- Art direction before real use: the procedural look is a style floor, not a shipped look.
