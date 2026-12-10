# Tower defense preset

Tap a pad to build or upgrade; towers fire on their own; a boss settles it. A new tower defense playable is built by
filling `config.json` and making the assets in `slots.md`, not by writing a new `game.js`. Ported from the
`tests/09` build (the archetype guide's source): `config.example.json` is that level.

## Start a project

```bash
SKILL=<path to the skill>; P=<project dir>
cp -Rn "$SKILL/assets/presets/tower-defense/." "$P/"; cp -n "$P/config.example.json" "$P/config.json"
mkdir -p "$P/runtime" && cp "$SKILL/assets/runtime/runtime.js" "$P/runtime/"
python3 "$SKILL/scripts/preset_placeholders.py" "$P" --font "$SKILL/assets/fonts/fredoka/Fredoka-Bold.woff2"  # until the real assets exist
python3 "$SKILL/scripts/preset_overlay.py" "$P"   # qa/overlay.jpg: trace paths and pads, then check them
python3 "$SKILL/scripts/prep_assets.py" "$P"
python3 "$SKILL/scripts/tune.py" "$P"            # writes difficulty.good / careless into config.json
python3 "$SKILL/scripts/build.py" "$P" --networks all --draft   # --draft while placeholders remain; drop it for delivery
python3 "$SKILL/scripts/qa.py" "$P" --speed 2
```

`build.py` inlines `config.json` as `window.PRESET_CONFIG`, and the `{{asset}}` tokens inside it, so adding a unit
type or a tower needs no edit to `index.src.html`. Store links, font and colours stay in `src/index.src.html`.

## What the recording must show

Check this against the recording before writing any config (SKILL.md, "Only what the recording shows"). A **core** element the recording does not show means this preset is not the game: pick the right genre, give the preset a part whose logic works without it, or build from the template. Never fake it. An **optional** element the recording does not show stays out of `config.json`; the preset works without it (and the engine also leaves out any optional element whose art is missing, with a console warning). Everything kept gets a slot made from its frame, named in the manifest entry's `"from"`.

- **Core:** a map with a path enemies walk; build pads the player taps; a tower type for every pad; the goal they walk to; waves of enemies; and, for the `bossOrHearts` ending, the boss.
- **Optional:** each enemy type beyond one (runners, armoured, flyers, splitters), the helper at the goal, a second path, preplaced units, tower upgrades.

## What the config controls

Anything left out takes the `DEFAULTS` at the top of `src/game.js`; objects merge, arrays replace.

| Key | What it sets |
| --- | --- |
| `world` | plate name and size (720 x 1280 units), `cropY` (which part stays in view on tall screens), `ellipse` (ranges are ellipses to match the camera) |
| `rules` | `timeCap` (cap after the first touch), `startCoins`, `hearts`, `reward` per kill, `upgradeCost`, `hitRadius`, `endHold`, `bossSlowAt` (slow motion near the goal) |
| `difficulty` | `waveHp`, `speed`; `good` and `careless`: boss HP = max(`boss.minHp`, simulated damage) x `good` for a player with at least `goodMoves` taps that matched the hint, else x `careless`. `tune.py` writes these two |
| `paths` | one or several: `{id, points}` traced on the plate; first point = entry, last = goal. Flyers cross straight from entry to goal |
| `pads` | any count: `{x, y, tower, prebuilt}`; one tower type per pad, shown as a ghost with its price |
| `towers` | id -> `cost`, `upgrade`, `attack` (`single` with `targets`, `splash` with `splash` / `splashDmg`, `slow` with `slow` / `slowT`, `chain` with `jumps` / `jumpRange` / `falloff`, `beam`: `dmg` x `rate` per second), `air: false` (cannot hit flyers), `levels[]` (`range`, `rate`, `dmg`, ...), `sprite` (`images`, `h`, optional `up` views and `muzzle` points, `flip`, `tint`), `shot` (`color`, `size`, `dur`, `arc`, `pitch`, `vol`) |
| `enemies` | id -> `hp`, `speed`, `size`, `armour` (flat, at least 20% gets through), `flying`, `splits: {into, count}`, `boss`, `reward`, `damage` (hearts per leak), `sprite` |
| `sprite` (units) | `{image}` (one still), `{images: [a, b]}` (two stills), or `{sheet}` (a prep_assets sheet, optional); `faces` (`r` mirrors for left, `d` toward the camera), `tint`, `anchor`, `motion` (`step`, `bob`, `tilt`, `squash`, `fps`, any `PA.actor` option) |
| `preplaced` | units on the path at frame 0, marching in place while the game waits: `{enemy, count, from, spacing, hp, path}`. `from` is the front unit's distance along the path in px; the others queue behind it, `spacing` apart, toward the entry (a `from` below `(count - 1) x spacing` stacks them at the entry). Leave `from` out to start the queue at the entry |
| `waves` | `{at, enemy, count, gap, hp, path, wave}`; `path` = an id, `alternate` or `all`; entries with the same `wave` number mix types in one wave |
| `boss` | `{enemy, at, path, minHp}`; HP is set when it spawns from a walk past the towers that exist (honest by construction) |
| `bestOrder` | `[["build", pad], ["up", pad], ...]`: the hint's order and the good bot's. Without it the engine orders pads by how much of the late path they cover |
| `goal`, `helper` | the objective `{x, y, h, image}`; an optional defender at the goal `{x, y, h, image, imageSad, attack, shot}` (`null` for none). `attack: null` is a helper that only stands there and reacts (happy at the win, sad at a loss) |
| `ground` | a neutral world point the careless bot taps |
| waiting screen | `qa.py` wants at least 3% of the pixels to change in the first 1.5 s with no touch. The preplaced units marching in place do most of it: with large, detailed real art and a calm plate, raise `preplaced[].count` (8 to 12) or the units' `motion.bob` until `hook_moves_without_input` passes |
| `text`, `colors`, `hud`, `endcard` | every line shown (hook, banners, result lines, stat labels), panel colours, HUD icons, end-card logo and hero |
| `images`, `sounds` | slot name -> `{{file}}` token |
| `tune` | `tune.py`'s knobs: `{path, bot, lo, hi, target: [lo, hi] margin}` |

## Parts you can swap

The engine is five parts; `config.parts` names one of each. To swap one, register it in `src/parts.js` (included
before `game.js`) and name it in the config: the rest of the engine is untouched. Each part gets `api` (`api.G` is
the live state; `api.CFG`, `api.at`, `api.place`, `api.addEnemy`, `api.damage`, `api.act`, `api.finish`,
`api.bestAction`, `api.toView`, `api.fx`).

| Part | Default | Contract | Other built-in |
| --- | --- | --- | --- |
| `input` | `tapPads` | `{down(x, y, api), hint(api) -> {x, y} or null}` | |
| `move` | `followPath` | `(enemy, dt, api)`: advance `e.d`, call `api.place(e)`, set `e.vx`, `e.vy` | |
| `spawn` | `waves` | `{init(api), update(dt, api)}`: preplaced units, waves, `api.spawnBoss()` | |
| `payoff` | `bossDown` | `(api)`: the moment the boss falls (flash, burst, every enemy pops) | |
| `win` | `bossOrHearts` | `(api) -> null or {result: "win" or "close", why}` | `survive` (no boss: clear every wave) |

## What still needs code

- A finger action other than tapping a pad: dragging a tower from a tray, drawing a path, tapping enemies. Write an
  `input` part.
- Movement that is not along a path (enemies that wander, jump between lanes, stop and go): a `move` part.
- A goal other than the boss or surviving the waves (escort, protect several bases): a `win` part, often with a
  `payoff`.
- Grid lane defense (defenders placed on cells, enemies walking straight rows, a resource tapped up from
  the field): one straight path per row, pads on the cells, an `input` part that places on a tapped cell
  and collects the resource, and a `row` attack that only hits its own row.
- Both sides sending units down lanes at each other's towers is not this preset: see `lane-battle`
  (`references/archetype-lane-battle.md`).
- A moving camera or a map larger than one screen: a full build.
- A new attack style beyond the five: a few lines in `fire()` / `land()` of `game.js`; add it to the preset itself
  so the next game gets it.
- HUD the preset does not draw (a tower-card tray, a pause button, a wave counter of another level): leave it out
  and name it under "Simplified" in `analysis/brief.md` and `notes.md`. A tray the finger uses is an `input` part
  (above); a tray that only shows costs stays out, because each pad already shows its cost.

## Variants and what was run

- `variants/two-paths-five-enemies.json`: a second path from the west edge, five enemy types (critter, runner,
  armoured, flyer, splitter), mixed waves, and the five attack styles. Config only: the new types reuse the example's
  stills with `tint`.
- With placeholder stills (no sheets), the example and the variant each passed `qa.py --speed 2`, 67 of 67, on 3
  November 2026. `tune.py` converged on both: example `good` 1.0, `careless` 1.0 (good bot wins with 18% of the boss's path left, careless bot loses with the boss at 21% HP); variant `good` 1.2 to 1.3 across two runs (bot timing jitter), `careless` 1.4.
