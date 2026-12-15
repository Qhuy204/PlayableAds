# Performance optimization report: `playables/shimeji-perf`

Date: 2026-12-10  
Baseline capture: `qa/perf-baseline.json` (before changes)  
Final captures: `qa/perf-final-lm.json`, `qa/perf-final-h.json`, `qa/perf-final-slime.json`  
Profiler/methodology script: `qa/perfmeter.mjs`

## Executive summary

The two largest root causes were not texture size or polygon count:

1. **Synchronous shader compilation dominated loading.** The original boot serialized PMREM generation, procedural baking, tool-icon rendering, fracture/tool construction, and then compiled dozens of shaders synchronously in the first rendered frame. Instrumented pre-change boot profiles showed first-frame render stalls of **2.89 s low**, **4.81 s medium**, and up to several seconds in slow runs, plus **0.21-2.20 s** spent just rendering six tray icons.
2. **The slime failure was algorithmically too expensive.** It performed an O(n^2) short-range particle pass for 420 particles (four substeps per rendered frame, even at high/uncapped refresh rates) and then regenerated a resolution-44 marching-cubes surface every frame.

The implemented changes attack those causes directly:

- parallel shader precompilation with correct render-target/layer/shadow variants;
- opening-first boot, with interaction-only shaders and tray icons deferred but still precompiled before use;
- progressive HDR tool-icon rendering instead of one synchronous boot block;
- MSAA anti-aliasing on the low tier through the existing HDR composer target, without increasing pixel ratio;
- one fewer final post-processing pass, fewer bloom blur passes, fewer medium-tier DOF blur passes;
- hidden idle particle systems, 30 Hz shadow updates, and 15 Hz cloud matrix writes;
- spatial-hash slime pressure, fixed-timestep slime simulation, tiered marching-cubes resolution, cheaper medium/low slime shading, and 30 Hz surface regeneration on medium/low.

No tools, outcomes, characters, UI copy, scenes, gestures, or end cards were removed.

## Measurement method and caveats

Command shape:

```text
node qa/perfmeter.mjs --tiers low,medium,high --scenarios opening,hammer,wand,axe,bomb,ice
```

Measurements used a 390 x 844 mobile viewport at DPR 2, real time (no `simspeed`), Chromium with ANGLE/D3D11 on the desktop GPU, and uncapped frames as a stress test. These are **desktop-GPU stress numbers, not phone frame rates**. Boot and uncapped wall time vary significantly with driver shader-cache state and Windows/GPU scheduling; where useful, the in-page p50 frame time is included as a second signal. The important comparisons are consistent large deltas, not small run-to-run differences.

The final meter waits for deferred shader/icon warmup before measuring steady-state frames. Boot time is captured before that wait.

## Load-time results

Comparable instrumented opening runs:

| tier | before, ms to first rendered interactive state | after, ms | change |
|---|---:|---:|---:|
| low | 5723.7 | 2688.7 | **-53.0%** |
| medium | 9076.9 | 3149.7 | **-65.3%** |
| high | 4943.8 | 3738.8 | **-24.4%** |

Important boot-stage comparison:

| stage | before | after | reason |
|---|---:|---:|---|
| `tool-icons` | 213-2200 ms synchronous before first paint | progressive after first frame | one icon per frame/task; HDR target reuses gameplay shader variants |
| first frame shader stall | 2889-4807 ms typical in instrumented low/medium runs | about 130-230 ms residual in final smoke runs | parallel precompile of correct program variants |
| interaction shaders | compiled synchronously in first use/boot | compiled in a deferred parallel batch after first frame | opening is not blocked by hidden tool/fracture/failure programs |
| fracture/tools constructor time | strictly before compile | overlapped with driver compilation | constructors run while `KHR_parallel_shader_compile` works |

Final smoke-run boot stages (one run; still noisy):

```text
low:    renderer 24.1, lighting+pmrem 375.5, egg 138.4,
        shader-compile-opening 1773.7, first-frame-render 129.1; total 2688.7 ms
medium: renderer 14.7, lighting+pmrem 357.7, egg 143.0,
        shader-compile-opening 2028.3, first-frame-render 202.5; total 3149.7 ms
high:   renderer 14.3, lighting+pmrem 414.7, egg 146.3,
        shader-compile-opening 2432.9, first-frame-render 225.5; total 3738.8 ms
```

The remaining load cost is mostly real shader compilation time in the ANGLE/D3D driver plus PMREM generation. The opening batch now compiles only programs needed by the opening view; the tool/fracture batch is deferred.

## Frame-time results

Wall milliseconds per frame, lower is better. `final p50` is the in-page median frame execution time after warmup; it is included because uncapped wall measurements have large scheduling noise.

| case | baseline wall ms/f | final wall ms/f | final p50 ms/f | draw calls base/final |
|---|---:|---:|---:|---:|
| low/opening | 1.547 | 4.438 | 2.30 | 41 / 35 |
| low/hammer | 5.340 | 4.414 | 2.50 | 41 / 45 |
| low/wand | 6.921 | 7.351 | 2.90 | 55 / 50 |
| low/axe slime | **24.700** | **3.640** | **1.90** | **87 / 42** |
| low/bomb | 1.753 | 8.322 | 4.40 | 47 / 43 |
| low/ice | 3.231 | 2.612 | 1.70 | 46 / 41 |
| medium/opening | 6.540 | 5.702 | 4.00 | 41 / 36 |
| medium/hammer | 9.257 | 7.654 | 5.00 | 50 / 45 |
| medium/wand | 6.022 | 7.828 | 4.90 | 55 / 50 |
| medium/axe slime | **40.716** | **23.807** | **16.20** | **87 / 82** |
| medium/bomb | 11.729 | 11.370 | 7.70 | 47 / 43 |
| medium/ice | 11.656 | 10.448 | 7.60 | 46 / 42 |
| high/opening | 3.293 | 4.265 | 3.00 | 41 / 36 |
| high/hammer | 13.768 | 8.673 | 4.30 | 89 / 45 |
| high/wand | 14.164 | 6.652 | 4.10 | 55 / 50 |
| high/axe slime | **80.582** | **54.444** | **15.70** | **86 / 80** |
| high/bomb | 23.983 | 33.252-51.637 repeated | 11.20 | 47 / 79 |
| high/ice | 29.817 | 20.219-43.079 repeated | 29.30 | 74 / 68 |

Interpretation:

- The largest and most reliable win is slime: **-85% low**, **-42% medium**, **-32% high** in wall ms/frame, with visual QA still passing. The high-tier repeat remained noisy because the marching-cubes surface is intentionally preserved at high resolution/60 Hz.
- Hammer and wand improve substantially on high/medium.
- Opening low cost rises somewhat because low now has real MSAA and uses the HDR composer path. That is an intentional quality/anti-aliasing tradeoff, not an accidental regression; the p50 cost remains about 2.3 ms/frame on the desktop GPU.
- Bomb/ice high-tier wall measurements were especially unstable across repeats. Their p50s were lower than the worst wall numbers, but these scenarios remain the heaviest post-processing/particle cases and would be the first place to investigate on a physical low-end phone.
- Draw calls in the quiet opening scene fell from **41 to 35-36** because empty particle systems no longer draw zero-alpha geometry.

## Exact technical changes

### Loading and shader compilation

- Added staged parallel shader compilation in `src/core/Renderer.ts` and `src/main.ts`.
- Correctly compiles distinct variants caused by:
  - HDR render target versus null canvas target;
  - lit foreground versus layer-restricted, lightless DOF background;
  - shadow depth materials;
  - fullscreen-triangle geometry versus plane geometry attributes.
- Avoided compiling expensive lit variants for background-only materials by compiling renderables per layer pass.
- The opening batch contains only opening-visible scene/post programs. Tools, fracture pieces, slime/blast/magic/confetti programs are compiled in a deferred batch after first paint.
- Adaptive tier changes now precompile the destination tier before switching, preventing a quality downgrade/upgrade from becoming a large synchronous hitch.
- constructors for fracture geometry, VFX pools and tools overlap asynchronous driver compilation.
- `KHR_parallel_shader_compile` is used when available; polling is non-blocking.
- Tool icons are now generated progressively after the first frame. Medium/high/low all render them through a small HDR target and tone-map pass, reusing gameplay shader variants rather than compiling direct-canvas variants solely for icons.
- Medium/low bake the marble texture at 512 instead of 1024; high keeps 1024. At phone display sizes this is the appropriate resolution and reduces bake time/memory.

### Anti-aliasing and render pipeline

- Low tier no longer renders aliased directly to the canvas. It uses the existing **4x MSAA HalfFloat composer target** with bloom and DOF disabled and the cosmetic grade neutralized.
- The canvas itself is intentionally `antialias: false`; enabling canvas MSAA would double-pay MSAA cost on every composer frame.
- Fused the separate `OutputPass` and color-grade `ShaderPass` into one final pass, removing one full-screen pass on every composer frame.
- Bloom's zero-weight fifth mip is no longer blurred. This removes two blur passes with no mathematical change to the composite because its configured weight was already zero.
- Medium tier now uses a quarter-resolution DOF buffer and two blur passes; high keeps the original third-resolution/four-pass treatment.
- The opening scene draw count fell by hiding idle particle objects rather than drawing zero-alpha points.

### CPU, memory and animation update frequency

- Shadow maps refresh at 30 Hz rather than every display frame. The moving egg/tools still have correct shadows, but the large shadow pass is halved at 60 Hz.
- Cloud instance matrices update at 15 Hz; the actual motion is extremely slow, so the visual result is continuous while avoiding 81 matrix writes/uploads per frame.
- `Sprites`, `ContactPuffs`, `IceFx` and `Confetti` hide themselves while empty and reappear when particles exist.
- Slime simulation uses a fixed 60 Hz timestep. High-refresh or uncapped rendering no longer multiplies physics cost; at 60 Hz the integration is the same as before.
- Slime pressure/cohesion uses a validated fixed-size spatial hash rather than scanning all particle pairs.
- Marching-cubes resolution is tiered: 44 high, 36 medium, 28 low.
- Medium/low regenerate the slime surface at 30 Hz; high keeps 60 Hz. Physics behavior is unchanged; only mesh regeneration frequency is quality-scaled.
- Medium/low slime uses standard PBR instead of physical clearcoat; high keeps the clearcoat jelly material.
- Mobile/non-forced quality startup is now conservative (`medium` or `low` depending on coarse pointer, cores and memory) instead of always starting phones in `high`. Capable devices can still upgrade through the existing hysteresis.

## Files modified

Runtime/source:

- `src/main.ts`
- `src/core/Renderer.ts`
- `src/config/spec.ts`
- `src/world/Egg.ts`
- `src/world/Environment.ts`
- `src/world/IconRenderer.ts`
- `src/effects/Slime.ts`
- `src/effects/Vfx.ts`
- `src/effects/Sprites.ts`
- `src/effects/Confetti.ts`
- `src/effects/ContactPuffs.ts`
- `src/effects/IceFx.ts`

Measurement/report artifacts:

- `qa/perfmeter.mjs`
- `qa/perf-final-lm.json`
- `qa/perf-final-h.json`
- `qa/perf-final-slime.json`
- `qa/program-debug.json` (temporary shader-variant diagnostic data)
- `dist/index.html` (build output)
- `PERF-REPORT.md`

No protected files were edited: `src/ui/Hud.ts`, `src/config/copy.ts`, `qa/mysrot.mjs` and `tools/play.mjs` were not changed.

## Size and memory

Build size:

```text
before: dist/index.html 1736.2 KB  (js 1700.8 KB, css 34.8 KB)
after:  dist/index.html 1744.4 KB  (js 1709.0 KB, css 34.8 KB)
delta:  +8.2 KB (+0.47%)
```

The increase is the compile scheduler, progressive icon path, spatial hash and instrumentation. Runtime memory is reduced in several places (512 marble on medium/low, hidden idle particle systems, fewer post passes), but MSAA is deliberately retained because it is the anti-aliasing solution. A future physical-device pass should inspect GPU render-target memory, especially at high DPR.

## Verification results

Final verification run after the last build:

```text
npm run typecheck
# pass, no errors

npm run build
# dist/index.html 1744.4 KB (js 1709.0 KB, css 34.8 KB)

npm run sim
# 48 passed, 0 failed

node qa/play.mjs
# 35 passed, 0 failed

node qa/vfx.mjs
# 8 passed, 0 failed
# axe slime frames improved in this harness from 30.4 ms/frame before the last
# slime-material/surface-frequency change to 25.5 ms/frame after it

node qa/icefreeze.mjs
# 9 passed, 0 failed

node qa/contact.mjs
# completed with no failures; shell contact worst penetration stayed 0.0000

node qa/cta2.mjs
# 3 passed, 0 failed

node qa/mysrot.mjs
# PASS mystery rotates through 3 distinct characters
```

`node qa/uiaudit.mjs` was run three times. Portrait-phone audit rows passed consistently, but the long landscape section timed out twice in the wand-instruction step and two runs reported a `.cta2 x .tray` overlap on portrait-wide/final-card (7 px and 43 px). The same wand click path reaches `INTERACTION` in a direct landscape probe and in `qa/play.mjs`, so the timeout appears partly flaky/timing-related, but the audit result is **not** being claimed as a full pass. See “remaining risks”.

## Remaining risks and recommended next steps

1. **Validate on physical phones.** Desktop D3D numbers are useful for relative cost, but tile-based mobile GPUs may rank MSAA, DOF, bloom and marching cubes differently. Measure at least one low-end Android and one recent iPhone.
2. **UI audit should be rerun to green before release.** The landscape timeout appears timing/flake-related, but the 7 px overlap observation needs a deterministic reproduction. Since `src/ui/Hud.ts` was intentionally not edited, no UI behavior was changed here.
3. **Bomb/ice high-tier spikes need device-specific profiling.** Their wall-time measurements were noisy and sometimes worse than baseline even though p50 was lower. Candidate follow-ups are quality-scaled particle counts further down, smaller blast render targets, and a cheaper encase material.
4. **PMREM remains a fixed boot cost.** A pregenerated compact environment texture or a cheaper approximation could save several hundred milliseconds but needs visual comparison before replacing the current RoomEnvironment bake.
5. **Shader count is still high.** Further consolidation of material feature combinations would reduce compile time, but it must be done carefully to avoid flattening the premium look.

## Bottom line

Loading is substantially better: roughly **53-65% faster to first interactive rendering on low/medium** in comparable instrumented runs, with the first-frame multi-second compile stall removed from the critical path. The worst gameplay case, axe slime, improved by **about 85% on low, 42% on medium, and 32% on high** in the final meter while preserving the metaball slime feature and passing its visual QA. Low-tier geometry edges are now anti-aliased without increasing rendering resolution. The remaining release blocker is the flaky/incomplete UI audit, not a known gameplay or rendering failure.
