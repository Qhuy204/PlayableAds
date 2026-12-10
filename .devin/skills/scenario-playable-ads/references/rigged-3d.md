# Rigged and animated 3D characters

Read this when a 3D playable needs characters that move: a crowd that runs, units that attack and fall, a boss
that slams. `scripts/pack_glb.py` packs one static mesh; `scripts/rig3d/` packs a rigged GLB with its animation
clips and plays it with a `THREE.SkinnedMesh`, a `Skeleton` and an `AnimationMixer`. No loader, no `fetch`, no
`XMLHttpRequest`, no storage: it passes `build.py` and `qa.py`'s `zero_network_requests`. Read `3d-games.md` first
(three.js inside the runtime's 2D canvas, the warm-up for gated containers).

| File in `scripts/rig3d/` | What it is |
| --- | --- |
| `pack_rigged_glb.py` | the packer (numpy and Pillow; it parses the GLB itself) |
| `rig3d.js` | the runtime, 13 KB unminified (`window.RIG3D`) |
| `vendor/entry.js`, `vendor/package.json` | the three.js bundle for rigged playables: the `3d-games.md` class list plus skinning and animation (pinned three 0.170.0, esbuild 0.24.0) |
| `test.html`, `check.py` | headless check: pose contact sheets per character, console errors, network requests, frame time |

## 1. Make the character on Scenario

1. **An approved picture**: one character, full body, front three-quarter, arms slightly away from the body, plain
   mid-grey background (pick the image model with `recommend`).
2. **Image to 3D**, low poly: about 5,000 to 6,000 faces for a character, one base-colour texture, no PBR maps (the
   material is unlit). Pick the model with `recommend` and read its schema with `model_schema_get`.
3. **Rig and clips**: an auto-rigging model, then one animation clip per action (run, attack, hit, death, cheer). A
   text-to-motion model that rigs the mesh and makes each clip from a short description, in place and loopable,
   is the shortest path: every clip GLB then carries its own copy of the mesh and skeleton. Ask for 3 to 4 s per
   clip. Check every clip on the contact sheet (step 4) before packing it into the game.

## 2. Pack it

```bash
RIG="$SKILL/scripts/rig3d"
python3 "$RIG/pack_rigged_glb.py" --base assets/raw/runner_run.glb --name runner --out src/runner_rig.js \
  --clip run=assets/raw/runner_run.glb --clip attack=assets/raw/runner_attack.glb \
  --clip death=assets/raw/runner_death.glb --clip cheer=assets/raw/runner_cheer.glb \
  --height 1.0 --tex 256 --influences 3
```

Options: `--height` (bind-pose height in scene units), `--yaw` (degrees about +Y), `--tex` (texture px, default
256), `--jpeg-q` (82), `--fps` (resample rate, default 15), `--in-place all|none|run,attack` (strips the hips'
horizontal travel, keeps bob and sway), `--trim run=0.5:1.3` (keep part of a clip, seconds), `--loop run,idle`
(which clips loop; default: every clip whose name has no attack, death, hit, slam or fall word), `--rename
old=new`, `--base-clips` (also pack animations stored in the base GLB), `--influences 1..4` (bone influences per
vertex, default 4; 2 saves about 13 KB per 4,000 vertices), `--normals` (about 16 KB per 4,000 vertices; without it
the runtime computes them when you ask for rim or toon light).

Clean-up done by default, each printed per clip:

- `--skip-rest-frame auto`: text-to-motion clips often store the bind pose as key 0 and the motion from key 1; that
  key is dropped, or every `play()` would pop through a T-pose frame.
- `--cycle auto` (`--cycle-tol 8`): a loop clip is cut to its cleanest loop inside the take; a 4 s run becomes a
  1.2 to 1.4 s cycle. A clip that already loops end to start is kept whole.
- `--hold-trim 0.25`: a once clip ending in a long still hold keeps 0.25 s of it.
- Skin weights to a far bone (an auto-rig defect that draws thin spikes) are dropped and the rest renormalised;
  `--keep-weights` turns this off.

**The base GLB.** Any rigged GLB: the rigging model's output or one of the clip GLBs. Clips map to the base
skeleton by bone name; if two rigs name their bones differently, they map by skeleton structure with a
world-space rest-delta retarget. Simplest: use the character's first clip as `--base`.

## 3. Build the three.js bundle and include it

The rig bundle replaces the static bundle of `3d-games.md`; do not include both. From the project:

```bash
mkdir -p vendor && cp "$RIG/vendor/entry.js" "$RIG/vendor/package.json" vendor/ && npm install --prefix vendor
ESB=$(ls vendor/node_modules/@esbuild/*/bin/esbuild | head -1)
"$ESB" vendor/entry.js --bundle --minify --format=iife --target=es2019 --legal-comments=none --outfile=src/three.rig.min.js
! grep -q "fetch(\|XMLHttpRequest\|localStorage\|</script" src/three.rig.min.js # must print nothing
cp src/three.rig.min.js "$RIG/vendor/" && cp "$RIG/rig3d.js" src/   # check.py reads the bundle from vendor/
```

Add a one-line MIT header to `three.rig.min.js` (about 503 KB). Then in `src/index.src.html`, after the runtime and
before the game:

```html
<!-- include: src/three.rig.min.js -->
<!-- include: src/rig3d.js -->
<!-- include: src/runner_rig.js -->
```

## 4. Check the characters

```bash
python3 "$RIG/check.py" src/runner_rig.js src/imp_rig.js --out analysis/rig/
```

Writes `<name>_poses.png` (the rest pose plus 4 poses per clip, front three-quarter and side views, a floor cross
at the origin to spot drift, sliding or a flipped facing), `perf_crowd.jpg` and `rig3d_check.json` (console errors,
network requests, frame times). Exit 1 on an error or a request. Read every contact sheet before building: reject
a clip with broken anatomy, a wrong facing or a pose that sinks through the floor.

## 5. Spawn, animate, clone

```js
const R = RIG3D.load("runner", { rim: 0.3, toon: 0.5 }); // once per character: shared geometry, material, clips
R.onReady(() => {/* the texture is decoded (data URI, async): start, or keep the hook frame */});
const a = R.clone();                    // own bones, skeleton and mixer; shares geometry, material, clips
scene.add(a.root);                      // a.root is a Group: move, rotate, scale it
a.root.add(RIG3D.blobShadow(0.32));     // soft round shadow (shared texture)
a.play("run", { t: Math.random() });    // loop clips loop; t desyncs a crowd
a.play("attack", { fade: 0.1, loop: true });
a.play("death", { fade: 0.08, once: true, onEnd: () => a.dispose() });
a.update(dt);                           // every frame, in seconds
const pose = R.bakePose("run", 0.2);    // a static BufferGeometry for InstancedMesh stand-ins past the skinned cap
const far = new THREE.InstancedMesh(pose, R.material, 60);
```

`play()` cross-fades from the current clip (`fade`, default 0.15 s); `once` clamps on the last frame; `speed` sets
the time scale; `restart` replays the clip already playing. The material is `MeshBasicMaterial` with the baked
texture, plus an optional rim (`rim` 0 to 1, `rimPower`, `rimColor`) and a toon band (`toon` 0 to 1).

## Sizes (one crowd runner, `--tex 256 --influences 3 --fps 15`)

| Part | Size |
| --- | --- |
| `three.rig.min.js` | about 503 KB (the static bundle of `3d-games.md` is 473 KB) |
| `rig3d.js` | 13.6 KB |
| one character, about 5,000 triangles and 31 bones, four clips | 180 to 260 KB |
| per clip | 5 KB (a cut run cycle) to 24 KB (a 4 s, 48-bone collapse) |

The `_rig.js` files hold base64 text: their size is what they add to an inlined HTML. Three characters fit the Meta
2 MB budget with a canyon backdrop, sound and the runtime. Frame time in headless Chromium (software GL), 720 x
1280 buffer, `antialias: false`: 30 skinned runners at about 22 to 25 ms a frame.

## Caveats

- **Antialias off** while QA runs: software GL's MSAA costs 4 to 15 times more. Keep the buffer at 720 px wide,
  pixel ratio 1, about 30 skinned characters on screen; draw the rest as `bakePose` instances.
- **Facing.** glTF convention: +Y up, the character faces +Z. A chase camera behind the crowd looks down -Z: turn
  the runners with `a.root.rotation.y = Math.PI` or pack with `--yaw 180`. Check the side view.
- **Centimetre rigs and scaled armatures** are baked away: bones carry no scale, `--height` sets the size.
- **flipY.** glTF UVs: the runtime sets `texture.flipY = false`; keep it if you swap the texture.
- **The texture decodes asynchronously.** Wait for `R.onReady()` before the first QA hook frame, or it renders
  black characters.
- **Culling.** Instances share a bounding sphere around the rest pose scaled by 1.6 (`cullScale`): a clip that
  throws the body far can pop at the screen edge; raise `cullScale` or set `a.mesh.frustumCulled = false`.
- **In place.** `--in-place` removes the hips' drift from the first to the last frame; move `a.root` yourself for a
  tumble off an edge.
- **One texture per character.** Several textured materials pack only the first (the tool warns).
