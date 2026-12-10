# 3D assets for a playable

## The cost ladder

Cheapest first. Stop as low on the ladder as the brief allows.

| Approach                                   | Asset bytes | Runtime cost                  | Use for                                   |
| ------------------------------------------ | ----------: | ----------------------------: | ----------------------------------------- |
| Procedural geometry, flat/vertex colors    |          0  | 0                             | hypercasual worlds, props, obstacles      |
| Procedural geometry, simple texture        | low         | 0                             | ground, sky gradient, branded surfaces    |
| Pre-rendered sprite sequence of a 3D model | medium      | 0 (but no real 3D)            | rotations that do not need input          |
| GLB, uncompressed                          | high        | GLTFLoader (+87 KB over base) | real game characters and props            |
| GLB, meshopt-compressed                    | medium      | +26 KB decoder over GLTFLoader| anything above ~100 KB of mesh            |

Measured decoder costs, esbuild-minified, 1 December 2026 (`benchmark-runtime-size/`):
GLTFLoader adds 87 KB minified over the three.js base scene; the meshopt decoder adds 26 KB over
that. **Draco's wasm decoder is 192-285 KB plus a 58 KB wrapper before base64 inflation, and the
KTX2/Basis transcoder 527 KB wasm plus 57 KB JS: both are banned inside playables** - they cost
more than the compression saves at playable asset sizes. Compress with meshopt or not at all.

## Procedural patterns

- Build props from `BoxGeometry`, `SphereGeometry`, `CapsuleGeometry`, `CylinderGeometry`,
  `ExtrudeGeometry`, `LatheGeometry`. Segments low: 8-16 sides read as round at ad size.
- `MeshStandardMaterial` with roughness 0.6-1.0 is the default look. `MeshBasicMaterial` (unlit)
  is cheaper and right for sky, ground gradients and anything glowing. Do not use
  `MeshPhongMaterial`/`MeshLambertMaterial` in new work.
- Vertex colors: one geometry, many tints, one material (`vertexColors: true`) - the cheapest way
  to variety and it merges well.
- Reuse geometries and materials across meshes. Two meshes sharing one geometry cost one upload.
- Fake volume with sprites: blob shadows, glows and dust are additive `Sprite`s or planes, never
  lights or postprocessing.
- Character charm without skinning: squash and stretch on scale, bob on position, tilt into
  motion, a blink by scaling the eye meshes. This is most of what hypercasual characters do.

## When a real model ships: the glTF pipeline

1. **Source.** The game's own exported model, or one modeled for the ad. Confirm ownership in the
   brief like any other asset.
2. **Convert offline to GLB.** Blender export or `gltf-transform` - never ship FBX/OBJ loaders.
3. **Optimize with `@gltf-transform/cli`:**

   ```sh
   npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress false
   ```

   Then inspect: `npx @gltf-transform/cli inspect out.glb`. Check triangle counts, texture sizes
   and animation clips against the budget. (Pin the CLI version in devDependencies for
   reproducibility rather than using npx latest.)
4. **Textures inside the GLB:** PNG or JPEG only, 512-1024 px. WebP textures in glTF
   (`EXT_texture_webp`) work in every modern browser but not on iOS 13, which Unity asks you to
   support - prefer PNG/JPEG unless the network list says otherwise.
5. **Embed** the final GLB as base64 in a TS module (`export const STAR_GLB_B64 = '...'`), decode
   to `ArrayBuffer` at boot, `GLTFLoader.parse(buffer, '', onload, onerror)`. Never `load()` a
   URL: there is no server inside the ad.
6. **Author small meshes programmatically** with `@gltf-transform/core` in a Node script when the
   shape is simple and parametric (a star, a gem, a coin). It writes correct binary glTF without a
   DCC roundtrip and the script is repeatable in the build.

## Animation in glTF

- `AnimationMixer` plays clips from the GLB; the mixer cost is negligible, the clip bytes are not.
  Keep clips few and short, keyframes sparse.
- A skinned character is justified when the game is literally about that character. Otherwise
  procedural motion on a rigid hierarchy carries further per byte.
- Never blend shapes / morph targets for a playable unless the payoff depends on it: they multiply
  mesh memory.

## Budgets that fit under 2 MB

Write the numbers into `design/brief.md` before art starts. With three.js + GLTFLoader + meshopt
at 635 KB minified, a Meta-compatible build has roughly 1,300 KB of raw HTML left for code, CSS,
UI text, audio and assets - and base64 inflates binary assets by a third. A sane split:

| Item                                    | Budget (binary, before base64) |
| --------------------------------------- | -----------------------------: |
| All geometry (after meshopt)            |                    under 300 KB |
| All textures                            |                    under 400 KB |
| Audio (mono MP3 or synthesized)         |                    under 150 KB |
| Fonts                                   |                     under 40 KB |
| Project code + UI                       |                    under 150 KB |

Visible triangles under 30k, draw calls under 50, bones under 30 if skinned. These are starting
points to verify on a low-end device, not guarantees.

## Verify on a real device

SwiftShader numbers in CI prove correctness, not speed. Before handover, run the build once on a
low-to-mid Android over USB or a network preview tool and check: first frame under about 2 s on
4G-class hardware, no visible hitches on lane switches and payoffs, no thermal throttling collapse
after 60 s. If the device cannot be had, say so in the handover instead of claiming performance.
