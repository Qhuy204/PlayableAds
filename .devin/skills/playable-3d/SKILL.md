---
name: playable-3d
description: >-
  Add real-time 3D to a playable ad with three.js - a 3D gameplay slice (runner, hypercasual,
  camera in space), a 3D character or product showcase (rotating pet, turntable), or 3D effects
  inside a 2D interface. Covers when 3D is worth its cost, renderer setup for ad slots, the glTF
  and meshopt asset pipeline, size and performance budgets, context loss and fallback. Use for any
  playable with WebGL or 3D graphics, including Vietnamese requests such as "playable 3D", "thêm
  3D", "gameplay 3D", "nhân vật 3D". Always load playable-core with it, plus playable-game or
  playable-utility for the experience itself.
allowed-tools:
  - read
  - grep
  - glob
---

# Playable 3D

three.js in an ad slot: what it costs, how to set it up, and how to feed it assets small enough to
ship. This skill covers only the 3D part. The beat sheet, endings and honesty rules are in
`playable-game` (the ad is a game slice) or `playable-utility` (the ad demos an app feature);
network wiring, packaging and QA are in `playable-core`. Load the matching pair with this one.

## When 3D is worth it

3D is the most expensive thing you can put in a playable: about 522 KB of engine before one
triangle of content, GPU load on the cheapest devices in the inventory, and an asset pipeline
that inflates fast. Most "3D-looking" ads are faked in 2D for a fraction of the cost. Use real 3D
only when one of these is true:

- **The camera moves through space** (a runner, a chase, a flythrough) and parallax layers cannot
  sell it.
- **Objects rotate freely** and the rotation is the payoff (a turntable showcase, a character you
  spin).
- **Lighting and depth are the product** (a flashlight effect, a room, a material).
- **The game itself is 3D** and honesty requires the ad to look like it.

If none holds, fake it in 2D (PixiJS, scale-and-skew tweens, pre-rendered sprite sequences) and
say so in the brief. A pre-rendered spin of a 3D model as a sprite sheet is often 10x cheaper
than the engine.

## Engine: three.js, pinned

Measured 1 December 2026, esbuild minified, minimal scene. Full table: playable-core
`references/size-budget.md`, method in `benchmark-runtime-size/`.

| Runtime                              | Minified | gzip   | Verdict                                   |
| ------------------------------------ | -------: | -----: | ----------------------------------------- |
| three.js r187, basic scene           |   522 KB | 131 KB | **default**                               |
| + GLTFLoader                         |   609 KB | 155 KB | default when a real model ships           |
| + meshopt decoder                    |   635 KB | 162 KB | the compression route, see assets-3d      |
| Babylon.js 9.37, minimal selective   | 1,610 KB | 386 KB | too heavy for any 2 MB target             |
| PlayCanvas 2.24, minimal selective   | 1,138 KB | 301 KB | too heavy; editor-centric workflow        |

- **Pin the exact three.js version** in `package.json` (`0.187.0` at time of writing) and import
  from `'three'` plus `'three/examples/jsm/...'` paths. Tree-shaking does not shrink the renderer
  much - a hello-world scene already costs most of the library - so do not bother with custom
  builds.
- **GSAP still earns its 71 KB** for camera moves, UI tweens and payoff timing.
- **No Babylon, no PlayCanvas, no Unity WebGL export, no Needle.** The numbers above are why.
  Unity-made games have their own commercial route (Unity Playworks), outside this pipeline.

## The three shapes

1. **Gameplay slice** (with `playable-game`). The camera follows the action; the verb is real
   input. Default camera: low behind-the-shoulder or top-down at a fixed offset, never free.
   Simulate the rules in pure TypeScript (positions, lanes, collisions) so the bots still run in
   Node; three.js only draws.
2. **Showcase** (with `playable-utility`). One character or object on a turntable, the viewer
   spins or prods it, it reacts. The scene can be one mesh and a light rig. Watch honesty: do not
   advertise a 2D app with a 3D model of its mascot unless the app really shows that model.
3. **Effects layer in a 2D interface.** Rarely justified: the engine tax is the same 522 KB.
   Use only when the 3D effect is itself the payoff (a card that flips in space, a scene inside a
   phone mock). One small canvas behind the DOM, never the whole interface.

## Budget the raw bytes first

Under Meta's 2 MB single-HTML limit, three.js + GLTFLoader + meshopt leaves **about 1.3 MB of raw
HTML** for the playable's own code, CSS, UI and every asset - and every binary asset costs 4/3 of
its size as base64. Write the asset budget into the brief before any model is made. Rules of
thumb that fit:

- Visible triangles: **under 30k** for hypercasual, 100k hard ceiling.
- Draw calls: **under 50**; merge static geometry, share materials.
- Textures: 512x512 or 1024x1024 each, PNG or JPEG inside the GLB; total texture bytes dominate
  the budget faster than geometry does.
- Audio, fonts and UI come out of the same envelope as in 2D.

## Runtime rules (each one is a real failure mode)

1. **Cap the pixel ratio**: `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`, and consider
   1.5 for heavy scenes. Fill-rate is the number one mobile 3D performance killer, and ad slots
   are small.
2. **Cap the frame rate to the simulation**, not the other way round: fixed-step the sim at 60 Hz
   from `renderer.setAnimationLoop` with an accumulator and a clamped delta, exactly as in 2D.
3. **No shadow maps.** Use blob shadows (a dark disc under each moving object). If a shadow map is
   truly needed: one directional light, 512-1024 map, tight frustum.
4. **Be cautious with postprocessing.** Avoid bloom/EffectComposer by default. If a hero PBR scene
   truly needs `UnrealBloomPass`, harden every custom shader against Apple Metal `NaN` propagation
   (see `references/three-setup.md` -> *Apple Metal shader & bloom safety*) and never let a second
   WebGL context run alongside it. MSAA (`antialias: true`) is the one cheap luxury; keep it.
5. **Pause means pause.** On the adapter's `onPause`, stop the animation loop and mute; on
   `onResume`, restart. three.js never pauses itself.
6. **Dispose on replay.** Every `geometry.dispose()`, `material.dispose()`, `texture.dispose()`.
   A replayed ad that skips this leaks GPU memory and crashes the webview after loops.
7. **Handle context loss.** Listen for `webglcontextlost` on the canvas, `preventDefault()`, stop
   the loop; re-init on `webglcontextrestored`. Rare, real, and silent without the handler.
8. **No WebGL, no crash.** If context creation fails, fall back to a still image plus the end
   card. Some inventory really lacks WebGL; the ad must still sell.
9. **One canvas, one context.** Browsers — especially iOS Safari/WKWebView — drop frames or tear
   when two WebGL contexts run concurrently. Release any boot-probe context immediately, and draw
   any overlay video (`VideoTexture` chroma-key quad) inside the main `WebGLRenderer` (`autoClear = false`)
   rather than creating a second WebGL canvas.
10. **Input in screen space.** Prefer mapping drags and taps to 2D logic (lane left/right, spin
    velocity). Raycast into the scene only when the viewer truly picks objects.
11. **Keep reveals in the same 3D lighting language.** Do not slap flat 2D radial circles, 4-point
    stars, or spinning fan spokes over a PBR 3D scene — they look cheap and clash with tone mapping.
    Build hero reveals with low-poly 3D volumetric light columns (open flared cylinder + view-angle
    Fresnel edge fade + HDR emissive), 3D perspective ground ripples, subtle camera lean-in/pull-back,
    and sparse 3D light motes.
12. **Do not resize or drop quality mid-gesture.** Changing renderer pixel ratio or canvas size
    during an active hold clears the backbuffer unless re-rendered in the same frame, exposing the
    page background as flashes.

Setup code, resize, color space and lighting details: [references/three-setup.md](references/three-setup.md).

## Assets: procedural first, glTF when real

- **Procedural geometry is the default.** Boxes, spheres, extrusions and lathes with flat or
  vertex-colored materials build the whole hypercasual look at zero asset bytes and zero decode
  time.
- **glTF (binary GLB) when a real model ships.** Embed it as base64, decode to an `ArrayBuffer`,
  `GLTFLoader.parse()` - never `load()` a URL. Compress with **meshopt** (`gltf-transform`), whose
  decoder costs 26 KB. **Never Draco** (decoder is about 250-450 KB inlined) **and never KTX2 /
  Basis textures** (transcoder about 580 KB) - inside a playable they cost more than they save.
- **Convert offline, never at runtime.** No FBX, OBJ or Collada loaders in the bundle. Blender or
  `gltf-transform` produces the GLB before the build.
- Pipeline, budgets, embedding patterns and tooling: [references/assets-3d.md](references/assets-3d.md).

## QA notes for 3D

- Headless Chromium can run either SwiftShader (CPU, 10-100x slower than a phone; screenshots valid
  but frame-rate numbers are not) or the desktop machine's real GPU (e.g. Windows D3D11 with
  `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`) for fast visual/filmstrip QA. Neither
  replaces a real iPhone test: Windows D3D11 hides Apple Metal GLSL `pow()` `NaN` bugs and iOS
  multi-context glitches.
- Add pixel checks to the browser QA: sample the canvas (or the screenshot) and require varied,
  non-black, non-transparent pixels in the scene area. A broken pipeline renders black without
  throwing.
- Capture a 5-6 frame filmstrip of timed reveals (charge -> burst -> emerge -> hero) and review by
  eye. Automated checks pass even when effects look tacky or poorly timed.
- Test the fallback: run once with WebGL disabled (`--disable-webgl` in Chromium) and require the
  still-image end card path.
- Everything else - bots, endings, idle timeout, fake containers, per-network export - is
  unchanged from `playable-core` and `playable-game`.

## Common mistakes

- Reaching for 3D because the reference ad "looks 3D", when the look is a pre-rendered sprite
  sheet or a 2D skew tween.
- Copying tutorial code with legacy light intensities or linear color space assumptions; r187
  defaults to physically correct lights and sRGB output. Details in three-setup.md.
- `renderer.setSize` with `devicePixelRatio` uncapped on a 3x phone: the GPU fills 9x the pixels
  for a slot a quarter of the screen.
- Draco or KTX2 because a compression article recommended them: those articles are not written
  for a 2 MB single file.
- Loading the GLB by URL. In a playable there is no server: embed and `parse()`.
- Raycasting every frame for input that a screen-space lane index answers for free.
- Skinned characters for everything. Procedural squash, bob and tilt carry hypercasual charm at a
  fraction of the cost; skinning is for when the model truly needs it.
- Measuring performance in headless CI. It measures correctness only.
- Collision and pickup widths copied from lane spacing: with 1.4-wide lanes, pickups at 0.85 and
  hazards at 0.55 let a mid-switch runner thread between adjacent hazards - verified by bot tuning
  in the star-sprint pilot. Equal widths make mid-transit unfairly deadly.
- Exposing nothing for the QA bot. Browser bots need the entity list in `window.__qa()`; the in-ad
  hint can stay simpler than the bot.
- Shipping the pilot look. Procedural geometry is a style, but the art still has to match the
  real game before the ad ships.

## Files

- [references/three-setup.md](references/three-setup.md): renderer, camera, resize, color space, lights, loop, pause, dispose, context loss, fallback - with code.
- [references/assets-3d.md](references/assets-3d.md): procedural patterns, the glTF/meshopt pipeline, embedding, texture and poly budgets, tooling.

For three.js API details beyond what these references cover, read the installed module's type
definitions and examples; do not copy from tutorials written before r155 without checking the
lighting and color space sections here.
