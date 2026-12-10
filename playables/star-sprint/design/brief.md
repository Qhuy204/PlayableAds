# Star Sprint - brief

A concept pilot for the 3D game track, built to validate the `playable-3d` pipeline end to end
(three.js setup, procedural art, one embedded GLB, sim/bot discipline, export and QA). It is not
cut from a real game: there is no store link and no gameplay recording. Per `playable-game`, it
hands over **as a concept**, and any real use means reskinning it to a real game first.

## The seven decisions

1. **The verb:** swipe left or right to switch lanes. One swipe, one lane. The character runs
   forward by itself once play starts, as the genre dictates.
2. **The payoff:** collecting the 10th star - a burst, a chord, a slow-motion beat, then the
   result. Target second: 15-22 s of play for a good player.
3. **The archetype:** lane runner (crowd runner without the crowd). Camera low behind the
   character, world scrolling past, obstacles to dodge, pickups to grab.
4. **Depth:** hypercasual. The verb only - no upgrade card, no meta beat.
5. **How it ends:**
   - good player: 10 stars collected -> payoff -> result line -> end card;
   - careless player: time cap at 30 s of play -> end card with their real star count;
   - untouched: about 10 s with no input -> end card with no stats at all.
   - hitting a barrier never ends the run: a stumble (slow + shake + thud) that costs time,
     which is how a careless player falls short of 10.
6. **The tease:** none beyond the genre itself. No invented mechanics. (A real reskin would use
   the real game's next unlock.)
7. **The engine:** three.js r187 + GLTFLoader, no meshopt for this pilot (the only GLB is tiny).
   Budget: engine 609 KB minified, target total under 750 KB raw HTML - fits every network
   including Meta's 2 MB single file.

## Why real 3D (the playable-3d test)

The camera moves through space behind a running character and the world has depth - the two
things parallax cannot honestly sell. This is the canonical case for the skill. If this ad were
for a real 2D game, it would not exist.

## Beat sheet (times from the first swipe)

| When       | Beat                                                                                  |
| ---------- | ------------------------------------------------------------------------------------- |
| wait       | Character idles at the start line, breathing bob; stars spin; the world is still. One line of copy, the hand loops a horizontal drag |
| 0-1 s      | The run starts with a whoosh; the first lane switch lands with a squash               |
| 1-10 s     | The verb loop: lane switches, stars ding and burst, counter ticks up; speed rises gently |
| 10-22 s    | Barriers come denser; a good player threads them and chain-collects                   |
| payoff     | 10th star: half-second slow motion, radial burst, chord, "STAR RUSH!" banner          |
| result     | ~1.5 s result line, computed: "10/10 - unstoppable!" or "7/10 stars"                  |
| endcard    | Logo placeholder, computed stats line, Install button (adapter), small Replay         |

## Rules of play (from playable-game, restated for this slice)

- Clock held during wait: no forward motion, no spawns consumed, no timers. Scene stays alive:
  idle bob, spinning stars, drifting clouds.
- The ad never plays for the viewer. Lane choices are always the player's.
- The hint only points: hand drag loop in wait; in play, after 2.5 s without input, an arrow
  nudges toward the best lane (nearest safe star lane).
- Barriers never kill: stumble = 1 s slow, camera shake, thud. Cost is time, not a life.
- Three endings all built. Replay resets the sim and the scene, waits for input again.
- Sound calm: at most one effect per event group; mute always visible; audio from the first
  pointerdown only.

## Art and assets

All procedural except one GLB, deliberately exercising both pipeline paths:

| Asset      | Source                                                                        | Owner |
| ---------- | ----------------------------------------------------------------------------- | ----- |
| Character  | procedural: capsule body, sphere eyes, squash-stretch, blob shadow             | us    |
| Track/sky  | procedural: box segments in alternating shades, fog-matched sky, cloud blobs   | us    |
| Barriers   | procedural: striped box + posts                                              | us    |
| **Star**   | **GLB authored by `tools/genassets.mjs` with `@gltf-transform/core`, embedded base64, parsed with GLTFLoader** | us |
| Pickup fx  | additive sprite quads, scaling out                                           | us    |
| UI text    | DOM, system font stack (no font bytes)                                       | us    |
| Audio      | WebAudio synth: whoosh, ding, thud, chord                                    | us    |

Honesty note: the art is a placeholder style. Before any real use, the slice must be reskinned
with the real game's art and the honesty check redone.

## Config

Everything tunable in `src/spec.ts`: speeds, spawn density, star goal, timings, colors, copy.
A variant is a config change.

## Success criteria for the pilot (pipeline, not the ad)

1. Sim + bots pass in Node (good bot reaches 10 stars in 15-25 s across seeds; idle and
   touch-once viewers reach their honest endings).
2. `dist/index.html` builds under 750 KB raw; exports pass static checks for meta, google,
   tiktok, plus the single-HTML networks.
3. Browser QA passes in fake containers including the 3D-specific checks: non-black varied
   pixels on the canvas, no-WebGL fallback shows a working end card, replay leaves no leaked
   scene.
4. Screenshots reviewed by a human: the scene reads as a runner in both orientations.
