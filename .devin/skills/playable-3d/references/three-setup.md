# three.js setup for a playable

Versioned for three r187 (pin `0.187.0`). Much tutorial code online predates r155 and assumes
legacy lighting and linear output: check the lighting and color sections before copying anything.

## Boot

```ts
import { WebGLRenderer, Scene, PerspectiveCamera, ACESFilmicToneMapping } from 'three';

export function createStage(container: HTMLElement) {
  // Probe first: the WebGLRenderer constructor console.errors when context creation fails,
  // and a playable must fail silently (zero console errors is a QA gate).
  // Release the probe's context at once: browsers cap live WebGL contexts (rule 9).
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
  if (!gl) return null;
  gl.getExtension('WEBGL_lose_context')?.loseContext();

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  let renderer: WebGLRenderer | null = null;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;                         // caller shows the no-WebGL fallback
  }
  container.appendChild(canvas);         // only once it renders: no dead canvas on the fallback path
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.1, 200);

  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer!.setSize(w, h, false);      // false: CSS already sizes the canvas
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);   // the ad slot can change size at runtime

  return { renderer, scene, camera, resize };
}
```

Notes:

- **`antialias: true` is fine** (MSAA in WebGL2) once the pixel ratio is capped. If a device test
  shows fill-rate trouble, drop the cap to 1.5 before dropping MSAA.
- `powerPreference: 'high-performance'` is a hint; ad webviews run on the only GPU the phone has.
  It costs nothing to ask.
- If the canvas overlays DOM (the effects-layer shape), create it with `alpha: true` and keep the
  clear alpha at 0. Composition over DOM costs fill-rate: another reason to prefer one full-screen
  canvas or none.
- **Do not set `width`/`height` attributes by hand** and do not use `setSize(w, h, true)` with
  inline styles fighting your CSS. Pick one owner of the canvas box: CSS.

## Color space and tone mapping (r152+ defaults, still worth stating)

- `renderer.outputColorSpace` defaults to `SRGBColorSpace`. Leave it.
- Colors given as hex literals are sRGB and converted automatically since r152
  (`ColorManagement` is enabled by default).
- `renderer.toneMapping = ACESFilmicToneMapping` with `toneMappingExposure` around 1.0-1.2 gives
  the saturated hypercasual look for free. Optional; decide once per project, not per material.
- For textures used as color (albedo, sprites): `texture.colorSpace = SRGBColorSpace`. Data
  textures (normal maps) stay linear. GLTFLoader sets these correctly by itself.

## Lights under physical units (r155+)

Legacy mode is gone. Intensities from pre-r155 tutorials are wrong by large factors.

- The cheap hypercasual rig: one `HemisphereLight` (sky/ground, intensity 0.9-1.5) plus one
  `DirectionalLight` (intensity 1.5-3) angled for readable shapes. Two lights, no shadows.
- `AmbientLight` flattens; hemisphere gives the same fill with more shape.
- `PointLight`/`SpotLight` intensity is now in candela: small values light nothing. Prefer not to
  use them at all in a playable.
- More lights = more shader cost per pixel on every material. Two or three total is the budget.

## The loop, the pause, the clock

```ts
const STEP = 1 / 60;
let acc = 0;
let last = 0;
let running = false;

function frame(tms: number) {
  const t = tms / 1000;
  let dt = t - last;
  last = t;
  if (dt > 0.1) dt = 0.1;              // clamp tab-switch jumps
  acc += dt;
  while (acc >= STEP) {
    step(sim);                         // advances exactly STEP, as in playable-game sim-and-bot.md
    acc -= STEP;
  }
  render(sim, acc / STEP);             // positions may interpolate; usually unnecessary in ads
  renderer.render(scene, camera);
}

function start() { if (!running) { running = true; last = 0; renderer.setAnimationLoop(frame); } }
function stop()  { running = false; renderer.setAnimationLoop(null); }
```

- Use `renderer.setAnimationLoop`, not `requestAnimationFrame`: it is the supported pause-able
  loop and the only correct path if anything ever composes the context differently.
- Reset `last` on resume (the `last = 0` above makes the first `dt` huge, then the clamp eats it -
  one harmless 0.1 s step) or store wall time explicitly. Never let a 30-second pause step the
  simulation 1,800 times.
- Wire `start`/`stop` to the adapter's `whenReady`, `onPause`, `onResume`. Nothing moves before
  the container's signal, as with 2D.

## Camera habits

- One `PerspectiveCamera` (fov 50-70) for gameplay; fov 30-40 flatters a showcase turntable.
- Gameplay cameras are rigs, not free cameras: fixed offset from the runner, fixed yaw. Move the
  rig, never let input touch the camera unless the verb *is* the camera.
- Keep the horizon and the verb targets inside the safe area at both extreme aspects. The layout
  rule is the same as 2D: portrait first, usable in landscape. Test 9:16 and 16:9 in QA.

## Dispose, replay, context loss

```ts
function disposeObject(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
      m.dispose();
    }
  });
}
```

- On replay, either reset positions (preferred: nothing to dispose) or tear the scene down with
  the helper above and rebuild. Pick one; leaking neither objects nor GPU memory is the goal.
- Context loss:

```ts
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
canvas.addEventListener('webglcontextrestored', () => { /* re-create GL-dependent resources, then start() */ });
```

  In practice a restore path that rebuilds the whole scene is rarely worth it in a 30-second ad:
  stopping cleanly and showing the end card is acceptable. What is not acceptable is a frozen
  black rectangle with no explanation and no exit. Decide, implement, test with
  `WEBGL_lose_context` extension (`ext.loseContext()`) in browser QA.

## The no-WebGL fallback

```ts
const stage = createStage(container);
if (!stage) {
  showFallback(container);   // a still image or CSS scene, the hook line, the install button
} else {
  boot3d(stage);
}
```

- The fallback is not a apology screen. It is a compressed version of the ad: the key visual, the
  one line of copy, the install button wired to `adapter.install()`.
- Test it in QA with `--disable-webgl` (Chromium) and require: no console errors, CTA reachable,
  install call correct per network.

## Picking and input

- Default: input stays in screen space. A lane runner reads `pointerdown` x-delta; a showcase
  reads drag velocity. No raycast at all.
- When tapping objects is the verb: one `Raycaster` per tap (not per frame), against a small
  picking set (invisible proxy boxes are cheaper and more forgiving than the art meshes).
- `canvas` needs `touch-action: none` (already in the boot CSS) or drags scroll the page in some
  webviews.
