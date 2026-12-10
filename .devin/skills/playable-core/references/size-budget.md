# Size budget

## What the limit counts

- **Single-HTML networks** (AppLovin, Unity, Moloco, generic MRAID, Meta's HTML limit) count the
  file on disk. Gzip does not help. Every inlined binary asset costs 4/3 of its size as base64.
- **ZIP networks** (Meta, Google, TikTok) count the ZIP. Deflate takes back most of the base64
  overhead of an already-compressed image, so a ZIP of one inlined HTML lands near 70 to 75% of
  that HTML (one published set of nine builds: HTML 1.90 MB, ZIP 1.36 MB).
- Plan against the tightest target you ship to. With Meta in the list that is **2 MB of HTML**
  (2,048 KB).

## Engine cost, measured

Measured with esbuild 0.27.0 (`bundle`, `minify`, IIFE, ES2018) on a minimal
hello-world entry per library (2D rows 30 November 2026, 3D rows 1 December 2026). Method and raw
numbers: `benchmark-runtime-size/` at the repo root
(`measure.mjs`, `runtime-size-results.json`, entries in `src/`). Re-measure after a library upgrade.

| Runtime                                            | Minified | gzip   | Left of 2,048 KB | Binary assets that fit (x 3/4) |
| -------------------------------------------------- | -------: | -----: | ---------------: | -----------------------------: |
| DOM + CSS only                                     |     0 KB |   0 KB |         2,048 KB |                       1,536 KB |
| GSAP 3.15                                          |    71 KB |  28 KB |         1,977 KB |                       1,483 KB |
| PixiJS 8.23, selective imports                     |   482 KB | 142 KB |         1,566 KB |                       1,175 KB |
| PixiJS 8.23, selective imports + GSAP              |   552 KB | 169 KB |         1,496 KB |                       1,122 KB |
| PixiJS 8.23, default `Application` + Sprite + Text |   576 KB | 169 KB |         1,472 KB |                       1,104 KB |
| three.js r187, basic scene                         |   522 KB | 131 KB |         1,526 KB |                       1,145 KB |
| three.js r187 + GLTFLoader                         |   609 KB | 155 KB |         1,439 KB |                       1,079 KB |
| three.js r187 + GLTFLoader + meshopt decoder       |   635 KB | 162 KB |         1,413 KB |                       1,060 KB |
| Phaser 3.90, full build                            | 1,188 KB | 324 KB |           860 KB |                         645 KB |
| Phaser 4.2.1, full build                           | 1,363 KB | 363 KB |           685 KB |                         514 KB |
| lottie-web 5.13                                    |   302 KB |  77 KB |                - |                              - |
| the adapter                                        |     3 KB |      - |                - |                              - |

The last column is an upper bound: the playable's own code, HTML, CSS and fonts come out of it too.

What the numbers mean:

- **Phaser does not tree-shake.** Importing one helper costs the full build. Under Meta's 2 MB it
  leaves about half a megabyte for all art and sound. Use it only when its physics, scenes and
  input system replace code you would otherwise write and test.
- **PixiJS tree-shakes.** The selective entry (`manageImports: false`, `WebGLRenderer` only, the
  extensions you import by hand) saves about 95 KB over the default `Application`.
- **GSAP is cheap.** Do not hand-roll tweens to save 71 KB.
- **Lottie, Spine and Rive are not defaults.** Each adds a runtime. A short sprite sequence or a
  GSAP timeline is usually smaller than the runtime alone.
- **For 3D, three.js is the only engine that fits.** Babylon.js 9.37 measures 1,610 KB minified
  and PlayCanvas 2.24 1,138 KB even with selective imports (measured 1 December 2026): neither
  leaves room for content under 2 MB. 3D glTF decoders have their own cost - meshopt +26 KB is
  the only compression worth its bytes; Draco (~250-450 KB inlined) and KTX2/Basis (~580 KB) cost
  more than they save at playable asset sizes. Details: `playable-3d` skill.

## Asset rules

- **Atlas, not files.** One sprite sheet per scene. Trim transparent padding.
- **Size art for the screen.** A sprite shown 200 px wide needs about 400 px of source. A full
  background needs about 720 x 1280.
- **Format.** PNG for flat art and sprites with alpha (quantize to 8-bit), JPEG for photos and
  painted backgrounds. WebP is smaller than both but needs iOS 14 or later; Unity asks for iOS 13
  support, so ship WebP there only with a PNG or JPEG fallback.
- **No video inside the playable.** Use a sprite sequence or tweened layers. The lead-in or
  companion video is a separate upload.
- **Audio.** MP3, mono, 64 to 96 kbps. Effects under 2 seconds; one music loop of 15 to 30
  seconds, or none. Sound is the first thing to cut when over budget.
- **Fonts.** One family, WOFF2, subset to the characters the ad shows. A full Latin font is 15 to
  40 KB; a CJK or Vietnamese-complete font is far larger, so subset to the exact strings.
- **Text stays text.** Render copy with the DOM or the engine, never as images, so localization
  costs bytes of strings and not a second atlas.

## When a build is over

Cut in this order: unused atlas frames, audio length and bitrate, background resolution, a second
font, optional runtimes (Lottie, Spine), then the engine choice. Report the size before and after.
