# Lane shooter preset

Drag left and right; the squad runs up the road and fires on its own. Shoot gates to raise their numbers before you
run through them, take upgrades from gates and crates, mow down enemy waves, then the level's ending: a boss, a wall
to break, or a distance to reach. A new lane shooter playable is built by filling `config.json` and making the assets
in `slots.md`, not by writing a new `game.js`. Ported from the `tests/05` build (the archetype guide's source):
`config.example.json` is that level.

## Start a project

```bash
SKILL=<path to the skill>; P=<project dir>
cp -Rn "$SKILL/assets/presets/lane-shooter/." "$P/"; cp -n "$P/config.example.json" "$P/config.json"
mkdir -p "$P/runtime" && cp "$SKILL/assets/runtime/runtime.js" "$P/runtime/"
python3 "$SKILL/scripts/preset_placeholders.py" "$P" --font "$SKILL/assets/fonts/fredoka/Fredoka-Bold.woff2"  # until the real assets exist
python3 "$SKILL/scripts/prep_assets.py" "$P"
python3 "$SKILL/scripts/tune.py" "$P"            # writes difficulty.good / careless into config.json
python3 "$SKILL/scripts/build.py" "$P" --networks all
# while placeholders remain only a test build runs: add --draft (never delivered). A delivered build needs
# every image made from the recording, its frame in the manifest entry's "from" (SKILL.md, "Only what the recording shows")
python3 "$SKILL/scripts/qa.py" "$P" --speed 2
```

`build.py` inlines `config.json` as `window.PRESET_CONFIG`, and the `{{asset}}` tokens inside it. Store links, font
and colours stay in `src/index.src.html`.

## What the recording must show

Check this against the recording before writing any config (SKILL.md, "Only what the recording shows"). A **core** element the recording does not show means this preset is not the game: pick the right genre, give the preset a part whose logic works without it, or build from the template. Never fake it. An **optional** element the recording does not show stays out of `config.json`; the preset works without it (and the engine also leaves out any optional element whose art is missing, with a console warning). Everything kept gets a slot made from its frame, named in the manifest entry's `"from"`.

- **Core:** a squad that the finger moves sideways while it shoots forward on its own; enemies coming down the road; good and bad gates with their panels; the ending the recording shows (boss, a wall to break with its art, or distance).
- **Optional:** crates, barrels, walls across a lane, pick-one rows, upgrade icons, each enemy type beyond one.

## What the config controls

Anything left out takes the `DEFAULTS` at the top of `src/game.js`; objects merge, arrays replace.

| Key | What it sets |
| --- | --- |
| `world` | the plate's projection: `horizon`, `kz` (y = horizon + kz / z), `halfW` (road half-width at z = 1), `walk`, `skew`, `skewY`, `farZ` (draw distance), `boost` / `boostMax` (far objects drawn and hit up to boostMax x bigger, the genre's perspective cheat) |
| `rules` | `scroll` (z per second the road approaches), `pxPerU` (drag px per lane unit), `start` units, `floor` (the count never drops below it before the ending), `maxDrawn`, `maxShots`, `roundCap`, `ownWindow`, `resultHold`, `coins`, `killCoins`, `unitH` [few, many], `reach` (how far beside the squad a crate still counts) |
| `lanes` | `count` (panels per gate and the lanes `lane: i` refers to), `width` (how far the squad may move, in road half-widths) |
| `difficulty` | the ending is sized from the player's own fire power when it starts, x `good` for a player with at least `goodPicks` own good picks (better panel, crate taken, barrel shot, wall dodged), else x `careless`. `tune.py` writes both |
| `squad` | the units' `sprite` (one still, two stills or an optional sheet; `faces: "u"`), `cheer` (the win pose and end-card hero), `weapon` (the starting gun), `gun` (an optional still held by every unit), `name`, `plural` |
| `weapons` | id -> `kind` (`bolt` or `rocket`), `rate` (s between shots per gun), `dmg`, `speed`, `range` (z), `pierce` (enemies a bolt passes through), `splash` / `splashDmg` (rocket blast), `image` (optional still; bolts are code-drawn from `color`, `glow`, `width`, `len`), `gun`, `label` |
| `upgrades` | id -> `{up: "rate" \| "damage" \| "guns" \| "spread", v}`, `{weapon: id}` (a new gun: pierce, rockets), `{extra: id}` (a launcher that fires on its own at the nearest target), `{units: n}`; plus `label`, `icon`. Gates and crates name them in `give` (or give an inline object) |
| `enemies` | id -> `hp`, `speed` (z/s toward the squad), `size`, `r` (hit radius), `armour` (flat, at least 20% gets through), `cost` (units it takes when it reaches the squad), `chase` (drift toward the squad), `splits: {into, count}`, `boss`, `reward`, `chunks` (burst colours), `sprite` |
| `track` | the level, items by arrival time `at` (s after the first touch); every item kind is below |
| `ending` | `at` (when it starts) and the ending's own keys, below |
| `gates` | panel slots (`good`, `bad`, `card`) and the shoot-up rule: `hits` for the first step, `grow` more per step, `cap` steps, `xHits` for an `x` panel |
| `obstacles` | slot names for `crate`, `barrel`, `wall`; a barrel, crate, wall or pick-one row with no art leaves the level (`PA.leaveOut`); the gate panels are core |
| `text`, `colors`, `hud`, `endcard` | every line shown (`{name}` and `{pct}` are filled in), colours, HUD slots (`coin`, `flag`, optional `drag` bar image), end card |
| `images`, `sounds` | slot name -> `{{file}}` token |
| `tune` | `tune.py`'s knobs |

Track items (`config.track`, `KINDS` in `game.js`):

| Kind | Keys | What happens |
| --- | --- | --- |
| `gate` | `options` left to right: `{op: "+", "-", "x" or "/", v}` (math on the count) or `{give, label, icon}` (an upgrade); `step`, `cap`, `hits` per option; `shoot: false` | shots raise the panel they hit (a red -5 climbs toward +); the squad's lane at the gate takes that panel |
| `choice` | the same `options` | a pick-one row of cards; shots pass through |
| `crate` | `options: [{u or lane, give}]` (several = a pick-one), `hp` | steer into one to take it; with `hp`, shots break it open first and it flies to the squad |
| `barrel` | `u` or `lane`, `hp`, `splash`, `dmg`, `cost` | shoot it and it blows up the enemies around it; one that reaches the squad costs `cost` units |
| `wall` | `u: [lo, hi]`, `hp`, `cost` | shots chip it and break it; an intact wall the squad runs into costs `cost` units |
| `wave` | `groups: [{enemy, n, cols, u or lane, spacing, rowGap, dz, hp}]`, `banner` | enemy types walk down the road; a `banner` wave announces itself and ducks the music while it lasts |

Endings (`parts.payoff`):

| Ending | Keys | What happens |
| --- | --- | --- |
| `boss` | `enemy` (its type: sprite, size, r, armour), `z0`, `speed`, `name`, `image` | the boss walks in; HP = fire power x the seconds it spends in range x the size factor; it falls ("BOSS DOWN!") or reaches the line ("SO CLOSE! BOSS HAD n% HP LEFT", or "THE BOSS WON!" above 35%) |
| `wallBreak` | `z0`, `speed`, `name`, `image` (else the `wall` slot; cracks are drawn over it) | a wall across the road, sized like the boss; break it before it reaches the squad |
| `distance` | `dur`, `enemy`, `cols`, `rows`, `z0` | rows of enemies to the finish line; each row gets the fire the squad can put on it in the gap between rows x the size factor; units lost never come back; any unit left at the finish wins |

## Parts you can swap

`config.parts` names one of each; register your own in `src/parts.js` (included before `game.js`). Each part gets
`api` (`api.G`, `api.CFG`, `api.KINDS`, `api.proj`, `api.boost`, `api.maxU`, `api.setCount`, `api.firePower`,
`api.spawnEnemy`, `api.damage`, `api.explode`, `api.nextItem`, `api.steerNext`, `api.finish`, `api.fx`).

| Part | Default | Contract |
| --- | --- | --- |
| `input` | `drag` | `{down(x, y, api), move(x, y, api), up(api), hint(api) -> {side, amount}}`: sets `api.G.tu`, the target lane |
| `move` | `strafe` | `(dt, api)`: the squad's lane `G.u` and the road distance `G.road` |
| `spawn` | `track` | `{init(api), update(dt, api)}`: the track's items, enemies, firing and shots, the ending's start |
| `payoff` | `boss` | an ending: `(api) -> {init, start, update(dt), draw(list), target(), hitTest(shot, z0, z1), hit(shot), steer(), done() -> {result, margin} or null, onResult(r), line(r) -> {text, sub}, stat(r), hud()}`; also `wallBreak`, `distance` |
| `win` | `ending` | `(api) -> null or {result, margin}` |
| item kinds | `gate`, `choice`, `crate`, `barrel`, `wall`, `wave` | `PRESET_PARTS.kinds.<name> = {init(it), steer(it) -> {betterU, worseU}, hitTest(it, shot, z0, z1) -> z or null, hit(it, shot), pass(it), draw(list, it), update(it, dt)}` |

## Sprites

Stills by default (`references/sprite-motion.md`, "Does it need a sheet?"): units and enemies are one or two stills
moved by `PA.actor` (`step`, `bob`). Any unit or enemy type may name an optional prep_assets sheet in `sprite.sheet`;
enemies walk toward the camera, so their sheet is a `d` walk; the squad's is a `u` run. Guns, shots, gates, crates,
barrels and walls are always stills.

## What still needs code

- A finger action other than a horizontal drag (tap to switch lanes, hold to fire, aim by touch): an `input` part.
- Enemies that shoot back, turrets, moving gates, a track item not in the table: a new item kind in `parts.js`; move
  it into the preset afterwards so the next game gets it.
- Units that join from the road (rescue a prisoner, recruit on the run) beyond a `{units: n}` upgrade: a kind.
- A goal other than the three endings (escort, survive a timer with a score): a `payoff` and a `win` part.
- A camera that turns, a curving road or a top-down shooter: a full build (the plate is a fixed perspective).

## Variants and what was run

- `variants/three-lanes-wall-break.json`: 3 lanes, 4 enemy types (grunt, fast runner, armoured, splitter), a gun gate
  (spread, pierce or -2), a pick-one of three upgrades (rapid, damage, an extra gun), an explosive barrel, a wall to
  shoot or dodge, a crate shot open for rockets, and the `wallBreak` ending. Config only: the new types reuse the
  example's stills; the barrel, the wall and the card panel have their own slots.
- `variants/distance-ending.json`: the example's track up to the fourth gate, then the `distance` ending.
- Results on 3 November 2026 (placeholder stills, no sheets, a fresh copy each, `tune.py` then `qa.py --speed 2`) are
  in the table below.

| Config | qa.py | tune.py (good / careless) | Active | Fail | Meta / Google KB |
| --- | --- | --- | --- | --- | --- |
| example (tests/05 level, boss) | 67/67 | converged in 1 round, 0.72 / 1.24 | win at 30.9 s, squad 46, Titan down with 37% of its walk left; end card 35.1 s (source 35.1 s) | close, Titan 30% HP left | 334 / 183 |
| three lanes, 4 enemy types, wall break | 67/67 | converged in 1 round, 0.72 / 1.24 | win at 32.2 s, squad 28; end card 36.4 s | close, fort 14% left | 335 / 183 |
| distance ending | 67/67 | converged in 1 round, 0.72 / 1.24 | win at 32.3 s, 46 of 46 at the finish; end card 36.5 s | close, overrun 67% of the way | 334 / 183 |

Every run: untouched end card at 10.0 s, touch once then idle 12.4 s, hook 6.5% of pixels changing in 1.5 s, no
console errors, no requests. `tune.py` from a deliberately wrong `good` of 1.15 (the good bot lost) bisected back to
0.775 in one round; the careless margin follows its knob (-0.30 at 1.24, -0.42 at 1.9). The distance variant's good
band is [0.1, 1.0]: a flawless finish counts as a win in band.
