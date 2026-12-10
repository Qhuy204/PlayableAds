# DOM first, PixiJS for effects

Patterns for the page of a utility playable. API facts were checked against pixi.js 8.23 and
gsap 3.15. The snippets are patterns to adapt, not a tested template: run the project's QA.

## Page skeleton

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <script>window.__PLAYABLE_NETWORK__="preview"</script>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
  <style>/* all CSS inline */</style>
</head>
<body>
  <div id="stage">
    <canvas id="fx"></canvas>          <!-- optional PixiJS layer -->
    <main id="ui"></main>              <!-- the app's screens, in DOM -->
    <button id="mute" aria-label="Mute"></button>
    <button id="pill" class="cta">Install</button>
    <section id="endcard" hidden></section>
  </div>
  <script>/* bundled JS inline */</script>
</body>
</html>
```

The exporter rewrites the network tag per build (playable-core `references/export.md`).

## One unit for every size

Design on a 360 x 640 board and express every length in `--u`, one board pixel. The layout then
scales as a whole on any screen, with no per-device rules.

```css
:root { --u: min(calc(100vw / 360), calc(100vh / 640)); }
@media (orientation: landscape) { :root { --u: min(calc(100vw / 640), calc(100vh / 360)); } }

html, body { height: 100%; margin: 0; overflow: hidden; background: #000; }
body {
  touch-action: none;                 /* no scroll, no pinch, no double-tap zoom */
  overscroll-behavior: none;
  user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  font: calc(16 * var(--u)) / 1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
#stage {
  position: fixed; top: 0; right: 0; bottom: 0; left: 0;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
}
#fx { position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; }
.cta { min-width: calc(120 * var(--u)); min-height: calc(44 * var(--u)); font-size: calc(18 * var(--u)); }
```

- Write `top/right/bottom/left`, not `inset`: `inset` needs iOS 14.5.
- Landscape is a second arrangement of the same parts (phone mock on one side, copy and install
  button on the other), set in the media query. Nothing is cropped and nothing is letterboxed away.
- Keep the top corners free of controls: a network may draw its own close button there.
- Touch targets are at least `44 * var(--u)` in both directions.

## Input

Pointer events cover touch and mouse in one code path.

```ts
el.addEventListener('pointerdown', (e) => {
  el.setPointerCapture(e.pointerId);     // keep the drag when the finger leaves the element
  ad.interaction();                      // gameplay touches only, never mute or install
  onFirstTouch();                        // unlock audio, release the held clock
  startDrag(e.clientX, e.clientY);       // act on down: a fast tap can end before the next frame
});
el.addEventListener('pointermove', (e) => drag(e.clientX, e.clientY));
el.addEventListener('pointerup', endDrag);
el.addEventListener('pointercancel', endDrag);
window.addEventListener('contextmenu', (e) => e.preventDefault());
```

Clear any held drag in `onPause`, or the element stays stuck to a finger that is gone.

## One clock

Everything that advances the experience hangs off one loop that the adapter can stop.

```ts
let running = false, last = 0, clock = 0;
function frame(now: number) {
  if (!running) return;
  const dt = Math.min((now - last) / 1000, 0.1);   // a stall must not jump the timeline
  last = now;
  if (state.touched) clock += dt;                  // held until the first touch
  update(dt, clock);
  requestAnimationFrame(frame);
}
export function resume() { if (running) return; running = true; last = performance.now(); gsap.globalTimeline.resume(); fx?.start(); audio?.resume(); requestAnimationFrame(frame); }
export function pause()  { running = false; gsap.globalTimeline.pause(); fx?.stop(); audio?.suspend(); }
```

- No `setTimeout` or `setInterval` for anything the viewer can see: they keep running while the ad
  is hidden. Use the clock, or `gsap.delayedCall`, which the global timeline pauses.
- The idle timeout, the time cap and the hint delay all read `clock` or a counter fed by `dt`.

## Sound

```ts
let audio: AudioContext | null = null;
function onFirstTouch() {
  if (audio) return;
  audio = new AudioContext();            // created inside the gesture, never before
  decodeAll(audio);
}
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
// buffers[name] = await audio.decodeAudioData(bytes(SOUNDS[name]));
```

- Sounds ship as base64 strings in the bundle and are decoded with `atob`, not `fetch`.
- `window.__qa().audio` reports `audio ? audio.state : null`, which is how QA proves silence
  before the first touch.
- The mute button sets a master `GainNode` to 0. It does not count as an interaction.
- No sound repeats faster than about three times a second. Play one sound for a burst of events.

## The PixiJS layer

Add it only when the brief needs sprites in bulk, filters or particles. It draws; the DOM keeps
the interface and, by default, the input (`#fx` has `pointer-events: none`).

```ts
import { Application, Assets } from 'pixi.js';

export async function createFx(canvas: HTMLCanvasElement, host: HTMLElement) {
  // Decode images on the main thread with Image elements: no worker, no fetch.
  Assets.setPreferences({ preferWorkers: false, preferCreateImageBitmap: false });
  const app = new Application();
  try {
    await app.init({
      canvas,
      resizeTo: host,
      backgroundAlpha: 0,
      antialias: false,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),   // 3x screens cost fill rate, not looks
      preference: 'webgl',
      autoStart: false,                                         // the adapter starts it
    });
  } catch {
    return null;                         // no WebGL: the DOM layer must carry the ad alone
  }
  new ResizeObserver(() => app.queueResize()).observe(host);   // needed for an element target
  canvas.addEventListener('webglcontextlost', () => { canvas.hidden = true; });
  app.renderer.on('resize', (w: number, h: number) => layoutFx(w, h));
  return app;
}
```

- **Options go to `app.init()`,** which is async. Constructor options are ignored in v8. Wrap the
  call in an async function: top-level `await` breaks some production builds.
- **Fallback.** AppLovin requires a fallback when WebGL is missing or the context is lost. Design
  the DOM layer so the ad still makes sense with the canvas hidden: a still image where the effect
  would be.
- **Loading inlined art.** Import images as data URIs and `await Assets.load(uri)` before making
  sprites; `Texture.from(uri)` only reads the cache in v8. If a load resolves to `null`, pass
  `{ src: uri, parser: 'texture' }`.
- **Input on the canvas** (dragging a sprite): set `pointer-events: auto` on `#fx`, give the
  object `eventMode = 'static'`, drag with `globalpointermove`, and end on both `pointerup` and
  `pointerupoutside`. Then make the DOM layer above it `pointer-events: none` except its buttons.
- **Per-frame text** (a counter) belongs in the DOM or in `BitmapText`, not `Text`.
- **Size.** The default `Application` costs 576 KB minified; importing `WebGLRenderer` directly
  with `manageImports: false` and only the extensions used costs 482 KB. The measured entry is
  `benchmark-runtime-size/src/pixi-optimized.js`. Do this once the ad works, not before.
- **Strict containers.** PixiJS generates code with `new Function`. If a container's content
  policy blocks it, add `import 'pixi.js/unsafe-eval'`. `check-playable.mjs` warns about it.
- **Teardown on Replay:** reset state, do not rebuild the `Application`.

For anything beyond this, read the official `pixijs` skill if it is installed.

## Motion with GSAP

```ts
import { gsap } from 'gsap';

const hint = gsap.timeline({ repeat: -1, repeatDelay: 0.6 })
  .fromTo(hand, { x: fromX, y: fromY, autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 })
  .to(hand, { x: toX, y: toY, duration: 0.7, ease: 'power2.inOut' })
  .to(hand, { autoAlpha: 0, duration: 0.2 });
// first touch: hint.pause(0); after 2.5 s without input: hint.restart();
```

- One timeline per beat, built once and restarted: Replay calls `timeline.restart()`, it does not
  create new tweens on top of old ones.
- Animate transforms and opacity (`x`, `y`, `scale`, `rotation`, `autoAlpha`), not `top`, `left`,
  `width` or `height`: the first group does not trigger layout.
- GSAP animates plain objects too, so the same timeline can drive a PixiJS sprite's `x` or `alpha`.
- `gsap.globalTimeline.pause()` and `.resume()` stop and continue every tween and `delayedCall`.

## Inlining

Every asset ends up inside the one HTML file.

- Images and fonts: data URIs (with Vite, import with the `?inline` suffix). Sounds: base64
  strings in a module.
- No `<img src="file.png">`, no CSS `url(file.png)`, no `@import`, no font or script from a URL.
  `check-playable.mjs` reports each one.
- Never write `</script>` inside inlined JS strings; it ends the script block.

## QA hook

Expose `window.__qa()` as described in playable-core `references/qa.md`. For a utility playable,
`progress` is the count of completed interactions, 0 until the first touch, and `hint` is the
client position the hand points at.
