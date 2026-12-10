# Crowd runner preset

Drag left and right; the crowd runs forward through gates and past obstacles to an ending. A new crowd runner
playable is built by filling `config.json` and making the assets in `slots.md`, not by writing a new `game.js`.
Ported from the `tests/02` build (the archetype guide's source): `config.example.json` is that level.

## Start a project

```bash
SKILL=<path to the skill>; P=<project dir>
cp -Rn "$SKILL/assets/presets/crowd-runner/." "$P/"; cp -n "$P/config.example.json" "$P/config.json"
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

- **Core:** a crowd that runs forward while the finger steers it sideways; math gates (+, -, x, /) and their panels; the ending the recording shows (castle army, boss, stairs or ramp).
- **Optional:** icon gates, pick-one rows, each obstacle (barrel, saw, wall, gap), walkers, enemy crowds, coins.

## What the config controls

Anything left out takes the `DEFAULTS` at the top of `src/game.js`; objects merge, arrays replace.

| Key | What it sets |
| --- | --- |
| `world` | the plate's projection: `horizon`, `kz` (y = horizon + kz / z), `halfW` (runway half-width at z = 1), `walk`, `skew`, `skewY`, `farZ` (draw distance) |
| `rules` | `speed` (runway units per second), `pxPerU` (drag px per lane unit), `start` units, `floor` (the count never drops below it before the ending), `maxDrawn`, `maxEnemies`, `roundCap`, `ownWindow` (seconds a pick still counts as the player's own), `resultHold`, `coins`, `winCoins` |
| `difficulty` | the ending's other side is sized from the player's strength: x `good` for a player with at least `goodPicks` own good picks (better gate, dodged obstacle), else x `careless` and always at least one more than the player. `minEnemies`. `tune.py` writes `good` and `careless` |
| `segments` | the track: `[{dur, speed (x rules.speed), width (lane width, 1 = full), items}]`; items arrive at `at` seconds into their segment |
| item `gate` | two or more panels, left to right: `options: [{op: "+", "-", "x" or "/", v}]`, or icon options `{give: {weapon: id}}`, `{give: {hero: id, n}}`, `{give: {skin: id}}` with a `label` and an optional `icon` |
| item `choice` | a pick-one row of two or three cards, same options as a gate |
| items: obstacles | `walkers {u: [lo, hi], n}` (walking enemies on a lane span), `barrel {u, roll, cost}` (rolls toward the crowd), `saw {u, amp, period, cost}` (sweeps across), `wall {u: [lo, hi], cost}`, `gap {u: [lo, hi]}` (every unit over it falls), `crowd {n}` (an enemy crowd across the runway: no dodging, a small clash) |
| `weapons` | id -> `{power, icon, label}`: a weapon multiplies the crowd's strength (each unit beats `power` enemies) |
| `units` | the crowd's `sprite` (one still, two stills or an optional sheet; `faces: "u"`), `cheer` (waiting pose and end-card hero), `size` [largest, smallest], `skins` id -> sprite, `heroes` id -> `{worth, size, sprite, icon}` |
| `enemy` | the enemy's `sprite`, `size`, `name`, `plural` |
| `ending` | `approach` (seconds after the last segment) and the ending's own keys, below |
| `gates`, `obstacles` | panel and obstacle slot names (`gap` too); an obstacle, icon gate or pick-one row with no art leaves the level (`PA.leaveOut`); the math gate panels are core |
| `text`, `colors`, `hud`, `endcard` | every line shown, colours, HUD slots (`coin`, `flag`, optional `swipe` bar image), end card |
| `images`, `sounds` | slot name -> `{{file}}` token |
| `tune` | `tune.py`'s knobs |

Endings (`parts.payoff`):

| Ending | Keys | What happens |
| --- | --- | --- |
| `castleClash` | `army` (the "?" shown before the reveal) | an army waits at the goal from frame 0; it is sized at the reveal, after the last item; the front rows cancel 1:1 |
| `boss` | `hpPerUnit`, `size`, `image`, `name` | one boss with an HP bar sized like the army; the crowd charges into it |
| `stairs` | `steps` (multipliers), `winStep` | each step costs units; a good player climbs past `winStep`, a careless one ends one step short |
| `ramp` | `zones` (multipliers), `winZone` | the crowd jumps; the landing zone depends on its strength, sized like the stairs |

## Parts you can swap

`config.parts` names one of each; register your own in `src/parts.js` (included before `game.js`). Each part gets
`api` (`api.G`, `api.CFG`, `api.KINDS`, `api.proj`, `api.zOf`, `api.sAt`, `api.maxU`, `api.setCount`,
`api.strength`, `api.nextItem`, `api.finish`, `api.fx`).

| Part | Default | Contract |
| --- | --- | --- |
| `input` | `drag` | `{down(x, y, api), move(x, y, api), up(api), hint(api) -> {side, amount}}`: sets `api.G.tu`, the target lane |
| `move` | `runForward` | `(dt, api)`: forward distance `G.S` and lane `G.u` |
| `spawn` | `track` | `{init(api), update(dt, api)}`: turns segments into items and resolves each one at the crowd line |
| `payoff` | `castleClash` | an ending: `(api) -> {init, update(dt), draw(list), bubble(c), done() -> {result, margin} or null, line(result) -> {text, sub}, progressEnd()}`; also `boss`, `stairs`, `ramp` |
| `win` | `ending` | `(api) -> null or {result, margin}` |
| item kinds | `gate`, `choice`, `walkers`, `barrel`, `saw`, `wall`, `gap`, `crowd` | `PRESET_PARTS.kinds.<name> = {steer(it) -> {betterU, worseU}, pass(it), draw(list, it, z), init(it)}` |

## What still needs code

- A finger action other than a horizontal drag (tap to switch lanes, hold to run, aim and shoot): an `input` part.
- Shooting while running (lane shooter): another archetype, not this preset.
- An obstacle or gate that is not in the table (magnets, conveyor belts, moving gates): a new item kind in
  `parts.js`; move it into the preset afterwards so the next game gets it.
- A camera that turns or a track that curves on screen: a full build (the plate is a fixed perspective).

## Variants and what was run

- `variants/icon-gates-rolling-obstacles.json`: a weapon gate, a character gate, a pick-one of three, rolling
  barrels, a sweeping saw, a narrow bridge with a gap, a wall, an enemy crowd, and the `boss` ending. Config only:
  the obstacles, the icon and card panels and the two icons have their own slots (placeholders until the real art exists).
- `variants/stairs-ending.json`, `variants/ramp-ending.json`: the same track with the multiplier endings.
- With placeholder stills (no sheets), the example and the icon-gates variant each passed `qa.py --speed 2`, 67 of
  67, on 3 November 2026; `tune.py` converged on both (from a deliberately wrong `good` 0.45 it bisected back to 0.725 in two rounds). The stairs and ramp variants were checked with `tune.py` only (good bot wins, careless bot ends one step short), not with the full `qa.py`.
