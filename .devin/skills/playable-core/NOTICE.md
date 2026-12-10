# Sources and licenses

These four skills (`playable-core`, `playable-utility`, `playable-game`, and `playable-3d`, added
on 1 December 2026) were written for this repository on 30 November 2026. The text and the code in them are original. The ideas below were
learned from other projects, and are credited here.

| Source | License | What was learned from it |
| ------ | ------- | ------------------------ |
| [scenario-labs/skills](https://github.com/scenario-labs/skills), `scenario-playable-ads` | MIT, Copyright (c) 2026 Scenario Inc. | One adapter for all networks, fake-container QA, the first-tap hold, the waiting screen, honest result text, the genre and archetype approach |
| [paean-ai/8x-skills](https://github.com/paean-ai/8x-skills), `paean-convert-to-ad` | MIT, Copyright (c) 2026 Paean | Testing on a fresh profile, opening straight into play, timing the end card from real play |
| [smoudjs/playable-sdk](https://github.com/smoudjs/playable-sdk) | MIT | Per-network call names, including Mintegral's `mintGameStart` spelling |
| [debuffjp/2d-web-game-skills](https://github.com/debuffjp/2d-web-game-skills) | MIT | Loop, input and lifecycle rules for 2D web games |
| [pixijs/pixijs-skills](https://github.com/pixijs/pixijs-skills), [greensock/gsap-skills](https://github.com/greensock/gsap-skills), [phaserjs/phaser](https://github.com/phaserjs/phaser/tree/master/skills) | MIT | Engine pitfalls. Install these official skills for API work |

Not used: `blyth-ai/playable-kit` is under the PolyForm Shield license, which has a noncompete
clause. Nothing in these skills is taken from it. Do not copy from it into this repository.

Network rules come from each network's public documentation, read in November 2026. Each rule in
`playable-core/references/networks.md` is marked with how it was confirmed.
