# Engines for a game playable

Sizes are from `benchmark-runtime-size/` (esbuild, minified, 30 November 2026). The full table is
in playable-core `references/size-budget.md`.

## PixiJS + GSAP (default)

PixiJS draws and handles pointers. GSAP moves things. The game's rules are your own module
([sim-and-bot.md](sim-and-bot.md)). That is enough for boards, lanes, simple spawners and
particles.

- Setup, resize, asset loading and the WebGL fallback are the same as in playable-utility
  `references/dom-pixi.md`. In a game the canvas takes the input: `eventMode = 'static'` on the
  stage with `hitArea = app.screen`, and DOM only for the end card, the install pill and the mute
  button.
- **Loop.** Step the simulation at a fixed 60 Hz from `app.ticker`, with an accumulator, and
  render once per frame. `ticker.deltaMS` is milliseconds; clamp it to 100.
- **Pool** sprites and particles. Do not create objects inside the update. Use
  `ParticleContainer` for many identical particles from one atlas.
- **Draw order** by containers (background, board, pieces, effects, HUD), not `zIndex` everywhere.
- **Text that changes every frame** (score, timer) is `BitmapText` or DOM, not `Text`.
- **Physics.** For one mechanic, write it: falling pieces on a grid, a ball on rails, a crowd in
  slots. Reach for a physics library only for free rigid bodies.

## Phaser (when the slice needs it)

Phaser brings scenes, a loader, input, tweens, cameras, Arcade and Matter physics, particles and
tilemaps. It costs 1,188 KB (3.90) or 1,363 KB (4.2.1) minified whether you use one feature or
all, because it does not tree-shake.

**Version.** Pin the exact version in `package.json`.

- 4.2.1 is the current line: a new WebGL renderer, filters instead of FX and masks, the Canvas
  renderer deprecated. Much of the learning material online is still for 3.x.
- 3.90 is the current 3.x release and 175 KB smaller. Choose it when bytes matter more than the
  new renderer. Do not mix examples from one line into the other.
- Phaser Compressor, a paid Phaser Studio tool, builds smaller custom bundles. Raise it with the
  user as an option; do not assume it.

**Config for an ad.**

```ts
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'stage',
  backgroundColor: '#000000',
  banner: false,
  disableContextMenu: true,
  scale: { mode: Phaser.Scale.RESIZE },          // fill the container; lay out in a resize handler
  physics: { default: 'arcade', arcade: { fixedStep: true } },
  scene: [PlayScene],
});
```

- `Phaser.Scale.RESIZE` gives the scene the real viewport, so one layout function serves portrait
  and landscape. `Phaser.Scale.FIT` with a fixed design size is simpler and letterboxes: paint the
  bars, never leave them black.
- **Loading without requests.** The loader fetches files by URL. In a playable every asset is
  inlined, so:
  - images: `this.load.image(key, dataUri)`, which decodes a data URI through an image element
    (Phaser 3.80 and later), or `this.textures.addBase64(key, dataUri)` and wait for the texture
    manager's `addtexture` event;
  - atlases and JSON: import the JSON as a module and add it to the texture manager or the cache
    directly, instead of loading it by URL;
  - sound: `this.sound.decodeAudio(key, base64)` instead of `this.load.audio`.
- `check-playable.mjs` still warns about `XMLHttpRequest` and `localStorage` inside Phaser's own
  code. The browser QA check `zero_requests` is what proves the build is clean.
- **Pause.** `game.pause()` and `game.resume()` from the adapter's `onPause` and `onResume`
  (Phaser 3.60 and later). Check that music stops too.
- **Audio unlock.** Phaser unlocks Web Audio on the first input by itself. Do not start music in
  `create()`; start it from the first-touch handler.
- **Input.** One pointer is enough for an ad. Act on `pointerdown`.
- **Keep the rules outside the scene where you can.** A scene that owns the rules cannot be played
  by a bot in Node. When Arcade or Matter physics decides outcomes, the bots run in browser QA
  instead.

## Not for this pipeline

- **Cocos Creator 3.x:** an empty web build is about 2.5 MB compressed, over Meta's limit before
  any content.
- **Godot web export:** several megabytes for an empty project.
- **Unity:** a standard WebGL export is far too large. Unity games have their own route (Unity
  Playworks), outside this skill.
- **Construct 3** has an experimental playable export and **GDevelop**'s team says it is not
  suited to ads. Both are visual tools, outside a code-first, automated pipeline.
## three.js for a 3D slice

When the slice truly needs 3D - the camera moves through space, objects rotate freely, or the game
itself is 3D and must be advertised faithfully - three.js r187 (522 KB, or 635 KB with GLTFLoader
and the meshopt decoder) is the only engine that fits the budget. Babylon.js (1,610 KB selective)
and PlayCanvas (1,138 KB selective) do not. Load the `playable-3d` skill for setup, assets and QA;
the rules of this skill still apply: the simulation stays pure TypeScript so bots can play it in
Node, and three.js only draws. A fixed or side camera is usually faked in 2D for a fraction of the
cost, so write down why the slice needs real 3D in the brief.
