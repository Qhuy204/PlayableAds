# Mooshi Pet Fusion v2 - brief

A production playable for **Mooshi: Shimeji Screen Pets**, referencing the user's existing
`playable-fuse` and rebuilding it "real-er": spectacular fusion animation and pet art that matches
the real app. User decisions (1 December 2026):

- "Real-er" means: **spectacular fusion animation** and **closer to the real app** (not a full
  hybrid matrix).
- The app really has fusion: the concept is honest advertising.
- Keep the **8-pet roster** of the original: Fox, Wizard, Husky, Santa, Pom, Berry, Cat, Bee.
  Bespoke generated hybrids for chosen pairs only; other pairs get curated results.
- **2D with real art**: DOM/PixiJS + sprites generated with the machine's ChatGPT subscription
  (codex `image_gen`), style-locked to the real app's pet renders from the Play Store shots.

## Honesty basis

- The app has fusion (user-confirmed). The store listing shows pets living on the home screen,
  which is exactly what the ad shows after hatching: the new pet joins the home screen.
- Pet art is regenerated in the app's own style, using the store renders as style references.
  Where the ad simplifies (a fusion in the ad takes seconds; results are curated), that is
  standard ad compression of a real feature - note it in handover.
- Open question for handover: exact in-app fusion UI/flow may differ. If the user supplies real
  fusion screenshots, adjust.

## The one feature, the one gesture

Fuse two pets into a new one. The gestures: **tap two pets, tap FUSE, then tap the egg to hatch.**
(The original used the same gestures; the upgrade is in what the player sees and feels, and in
the honest payoff: the hatched pet moves onto the home screen, which is what the app sells.)

## Beat sheet (target 20-25 s of interaction)

| When | Beat |
| ---- | ---- |
| wait | Home screen alive with one pet wandering. Fusion Lab panel open, one pet card glowing, hint hand loops "pick two pets". Copy: "Pick 2 pets to FUSE a new one!" |
| pick | Each tap: card pops with a bounce, pet flies into its fusion slot with a trail sparkle. Slots filled -> FUSE button ignites (pulse, glow) |
| fuse | THE payoff sequence (~2.5 s): both pets leap into a magic ring, swirl into each other with particles, flash of light, the egg materializes with a thump and a glow. Sound: rising whoosh -> chime |
| hatch | "Tap the egg!" - 5 taps, each one: egg squash, crack lines grow, light leaks out, shards fly. Tap counter. Sound: knock knock, then crack |
| reveal | Egg bursts in a flash + radial beams + confetti; the new pet bounces in with squash-stretch, sparkle burst, name banner ("It's Foxcat!" style) |
| reward | The pet hops OUT of the panel onto the phone home screen and wanders with the first pet - the app's promise, shown. Copy: "It lives on your screen!" |
| endcard | The viewer's hatched pet big, app icon, "Mooshi: Shimeji Pets", computed line, Install, small Replay |

Three endings, all built: goal (fusion completed), time cap 30 s, idle ~10 s untouched (bare end
card). If the viewer picks slowly the flow still completes inside the cap - the fusion sequence
itself is short.

## Fusion results

- Featured pairs (curated, each gets a generated hybrid sprite): Fox+Cat, Husky+Pom,
  Wizard+Berry, Santa+Bee, and the reverse orders. Names like "Foxcat".
- All other pairs: result drawn from a small set of "wild" pets from the real app's roster
  (Bunny, Capybara, Panda) - species the app actually has, so every fusion is honest and
  rewarding even without bespoke art.
- The result table is data in `src/spec.ts`; a variant is a config change.

## Assets (generation plan)

Style lock: soft rounded chibi, small black oval eyes, thin dark outlines, soft cel shading, pink
blush, sticker look - from store renders (`design/store-app/`). Transparent background, single
character, centered.

| Asset | Source |
| ----- | ------ |
| 8 roster pets (Fox, Wizard-hamster, Husky, Santa-hamster, Pom, Berry-hamster, Cat, Bee-hamster) | regenerate in app style, original sprites + style refs as inputs |
| 4 hybrids (Foxcat, Huskipom, Wizardberry, Santabee - working names) | generate with both parents as reference inputs |
| 3 wild pets (Bunny, Capybara, Panda) | generate with style refs |
| Egg (whole) | generate; cracks/leaks/burst are procedural or sprite overlays |
| App icon | reuse from real store assets |
| FX (magic ring, sparkles, beams, confetti) | procedural PixiJS - no generation needed |
| Audio | WebAudio synth (no files) |

Generation pipeline: `codex exec` driving the built-in `image_gen` tool with reference images,
outputs copied into `src/assets/pets/`, then optimized (resize to ~256px, quantized WebP/PNG)
by `tools/optimize-assets.mjs`. Every sprite reviewed visually before acceptance - reject drift.

## Layers

- **DOM**: fusion panel, pet cards, buttons, copy, endcard - exact tap targets and localization.
- **PixiJS** one canvas behind/above the home-screen area: pets wandering, fusion swirl,
  particles, egg sequence, reveal burst. This is the effects-heavy core, so Pixi earns its size.
- **GSAP** for card/slot/panel tweens and the celebration timeline.

Engine budget: PixiJS selective + GSAP ~550 KB raw, leaves ~1.4 MB raw for art under Meta's 2 MB.
Sprites ~10-25 KB each after optimization x ~16 = 250-400 KB. Comfortable.

## Build order

1. This brief + asset extraction/reference prep.
2. Generate and review sprites (the long pole - parallelize codex exec sessions).
3. Sim + bots in Node: pick/fuse/hatch/reveal flow, three endings, tuning.
4. Scene: home screen + panel + cards in DOM/CSS; pets + effects in PixiJS.
5. The fusion sequence (the core craft - spend the time here).
6. Endcard/mute/install through the adapter; export; QA; handover.

## Success criteria

- The fusion sequence reads as magic in screenshots: swirl, flash, egg, cracks, reveal.
- Pets visibly match the app's soft chibi style (side-by-side with store renders).
- QA green as usual; hatch counter, result naming and endcard stats all computed honestly.
