# Pet Fusion v2 - handover

A production-intent playable for **Mooshi: Shimeji Screen Pets** - a "real-er" rebuild of the
user's reference `shimeji.tinibuds.store/playable-fuse/`. See `design/brief.md` for the concept,
the honesty basis and the user decisions (8-pet roster, bespoke hybrids only for featured pairs,
2D with ChatGPT-generated art locked to the real app's style).

## Status: art-complete, QA green

| Network | Deliverable | Size | Static check | Fake-container QA | Network's own tool |
| ------- | ----------- | ---- | ------------ | ----------------- | ------------------ |
| preview | dist/index.html | 309 KB | - | pass | n/a |
| meta | dist/meta/pet-fusion-meta.zip | ~224 KB | OK | pass (73/73 total) | not run |
| google | dist/google/pet-fusion-google.zip | ~224 KB | OK | pass | not run |
| tiktok | dist/tiktok/pet-fusion-tiktok.zip | ~224 KB | OK | pass | not run |

- Simulation bots: 20/20 in Node.
- Browser QA: **73 passed, 0 failed** across all four containers + landscape, WITH FINAL ART
  (`qa/out/qa.log`, `report.json`, screenshots + `final-contact.jpg`).
- Landscape layout is side-by-side (home screen left, lab right) and passes.

## The art pipeline (all 17 assets final)

All sprites generated with the machine's ChatGPT subscription via `codex exec` + the built-in
image_gen tool, style-locked to the app's store renders. Reviewed visually, all accepted:
8 roster pets, 4 hybrids (foxcat, huskipom, wizardberry, santabee), 3 wild (bunny, capybara,
panda), the egg, and a generated app icon. One reject happened along the way: the first husky
read as a pomeranian; regenerated with stronger grey/mask language.

**The spawn recipe is documented in `D:/PlayableAds/AGENTS.md`** - direct exe path, stdin prompt,
`-m gpt-6-luna` override (the config.toml default may be inaccessible to the account), 64 MB
maxBuffer. Failures in the overnight batch were all spawn/quoting/buffer issues, not generation
quality. `tools/genpets.mjs` is the reusable implementation.

Pipeline: `genpets.mjs` -> `assets-gen/*.png` -> `optimize-assets.py` (trim, 256px, webp q82)
-> `src/assets/pets/*.webp` (8-13 KiB each, 211 KiB total) -> `petimages.ts` data URLs.

## What the ad does

Home screen alive with a wandering cat. Pick 2 of 8 pets (slots fill, FUSE ignites), tap FUSE:
magic ring + rune sparks + converging speed lines, pets spiral into each other, whiteout flash,
spotted egg drops with a squash and screen shake. Tap the egg 5 times: procedural cracks grow,
light leaks, knocks rise in pitch. Reveal: radial beams + expanding halos + rotating starburst +
confetti, "It's Foxcat!" banner. The new pet hops onto the home screen and wanders with the cat
("it lives on your screen" - the app's actual promise). Endcard shows the viewer's own pet, the
generated app icon, install + replay.

## Honesty check

- Real features advertised: pet fusion (user-confirmed), pets living on the home screen, multiple
  pets, pet variety. Fusion results in the ad are curated/compressed (seconds, featured hybrids);
  the real app's fusion table and timing differ - standard ad compression, noted for review.
- Art is original generation in the app's style, not copied store art. No third-party characters.
- Open question for the user: exact in-app fusion UI/names may differ. If the user supplies real
  fusion screenshots, adjust `FUSION_TABLE`/names in `src/spec.ts`.

## Not verified

- No network's own preview/validator tool has been run (Meta playable preview, Google HTML5
  validator, TikTok preview). Required before trusting those rows.
- No real-device test (touch feel of the egg hit area, performance).
- Static checker warnings: none observed in the final export output.

## Tunables and variants

`src/spec.ts`: roster, fusion table, copy, timings. `src/fx.ts`: the spectacle (swirl, ring,
flash, egg, reveal). Regenerating a pet: fix its prompt in `tools/genpets.mjs`, run
`node tools/genpets.mjs --only <name>`, then `python tools/optimize-assets.py` and `npm run all`.

## If QA shows failures

The runner taps real DOM elements with `{ force: true }` (the FUSE button pulses forever, so it
is never "stable" for Playwright). One flake seen under heavy machine load: `hint visible at
start` timed out once while 4 generation sessions hogged the CPU; passes consistently otherwise.
