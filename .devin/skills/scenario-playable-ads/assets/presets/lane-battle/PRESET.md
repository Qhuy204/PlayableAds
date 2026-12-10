# Lane battle preset

Pick a card, drop it on your half; units walk their lane and fight on their own; take the opponent's
towers. A new lane battle playable is built by filling `config.json` and making the assets in `slots.md`,
not by writing a new `game.js`. `config.example.json` is a portrait two-lane arena; `variants/tug-of-war.json`
is one side-view lane. The reasons behind every rule are in `references/archetype-lane-battle.md`.

## Start a project

```bash
SKILL=<path to the skill>; P=<project dir>
cp -Rn "$SKILL/assets/presets/lane-battle/." "$P/" && cp -n "$P/config.example.json" "$P/config.json"
mkdir -p "$P/runtime" && cp "$SKILL/assets/runtime/runtime.js" "$P/runtime/"   # needs PA.idleHold
python3 "$SKILL/scripts/preset_placeholders.py" "$P" --font "$SKILL/assets/fonts/fredoka/Fredoka-Bold.woff2"  # until the real assets exist
python3 "$SKILL/scripts/prep_assets.py" "$P"
python3 "$SKILL/scripts/tune.py" "$P"            # writes difficulty.good / careless into config.json
python3 "$SKILL/scripts/build.py" "$P" --networks all
python3 "$SKILL/scripts/qa.py" "$P" --speed 2
```

For the tug of war, `cp variants/tug-of-war.json config.json` instead (a full config). `build.py` inlines
`config.json` as `window.PRESET_CONFIG` with its `{{asset}}` tokens, so a new card or tower needs no edit
to `index.src.html`.

## What the recording must show

Check this against the recording before writing any config (SKILL.md, "Only what the recording shows"). A **core** element the recording does not show means this preset is not the game: pick the right genre, give the preset a part whose logic works without it, or build from the template. Never fake it. An **optional** element the recording does not show stays out of `config.json`; the preset works without it (and the engine also leaves out any optional element whose art is missing, with a console warning). Everything kept gets a slot made from its frame, named in the manifest entry's `"from"`.

- **Core:** an arena (two lanes, or one side-view lane) with both sides' towers and their rubble; a hand of unit cards dropped on the player's half; regenerating energy; units walking their lane to the other side's towers; at least 5 cards with art (the hand of 4 plus the next).
- **Optional:** each card beyond those 5, spells, a river and bridges, side towers (one lane), the opponent's later script steps.

## What the config controls

Anything left out takes the `DEFAULTS` at the top of `src/game.js`; objects merge, arrays replace.

| Key | What it sets |
| --- | --- |
| `world` | plate name and size (720 x 1280 units, `side`: 1280 x 720), `camera` (`top` for an arena, `side` for one lane), `unitScale` (drawn size of units on a small side view), `laneAt` (`side`: where the lane sits on screen) |
| `field` | the playable rectangle, the player's half (`playerMinY` on `top`, `playerMaxX` on `side`), `river` (`y`, `half`) and `bridges` (x of each), or none |
| `lanes` | `{id, x}` on `top` (units keep to it until a bridge), `{id, y}` on `side` |
| `rules` | `battleSeconds` (real seconds after the first touch), `doubleAt` (seconds left when energy doubles), `energy` (`start`, `max`, `regen` per second), `endHold` |
| `idle` | `holdWhileBusy: true` (the idle timer counts only while energy is at least `fullAt` and no player unit is alive), `fullAt` (`max` or `costliest`) |
| `towers` | id -> `side` (`player`, `opponent`), `kind` (`side`, `main`), `x`, `y`, `lane`, `hp`, `dmg`, `rate` (seconds between shots), `range`, `r`, `h` (drawn height, default 2.6 r), `sleeps` (a main tower wakes when hit or when a side tower falls), `image`, `rubble` |
| `main` | `hpAt`: when the opponent's main tower HP is set honestly (`wake`: when it wakes; `firstCross`: when the player's first unit crosses the middle, for one lane with no side towers; `fixed`: the tower's own `hp`), `minHp`, `maxHp`, `floor` (the player's main tower never drops below this share, default 0.35) |
| `cards` | id -> `name` (label at the drop), `cost`, `card` (tray image), `unit` or `spell`; a unit: `hp`, `dmg`, `rate` (seconds between hits), `range`, `speed`, `target` (`any`, `building`), `count`, `splash`, `proj`, `r`, `h`, `sprite`; a spell: `dmg`, `towerDmg`, `radius`, `flight`, `image` |
| `deck` | the player's card order: the first 4 are the hand, the 5th is "next", played cards go to the back |
| `sprite` (units) | `{sheet}` (a prep_assets sheet with `u` and `d` rows; without it the stills `<sheet>Back` / `<sheet>Front`) or `{images: {u, d, r}}`; `motion`: `step`, `bob`, `phase`, `legSwap` (`hip`, `lift`) for stills |
| `opponent` | `script`: a list of `{when, card, lane, at, delay, why}` where `when` is a time (`t: 7`), an event (`playerCrossed: lane`, `towerDown: side`, `playerBuildingTargeterOver: "river"`) or `answer: lane` (reacts once to the player's push in a lane, after `delay`); `at` is `[x, y]`, `inFrontOfIt`, `beforeMain`, `base` or `bridge`. `maxTowersTaken`, `energyShare` (its income as a share of the player's), `energyMax` (its cap, starting full, so a scripted push lands together), `hp` (a factor on its units' HP) |
| `difficulty` | `good`, `careless` (factors on the main tower's simulated damage), `goodMoves`, `towerHp` (a factor on every side tower) |
| `bestPlan` | the hint's and the active bot's plan: ordered `{card, lane, at}` steps (`at`: `bridge`, `behindTank`, `pocket`, `base` or `[x, y]`), with `{answer: lane, card, at: "supportCluster", alt}` steps for the push. Without it, or after it, the engine picks by rule: answer a push, else push the weakest lane (the pocket once a side tower is down), else save for the push card |
| `win` | `bigWin` (main tower down), `leadAtBell` (`win` or `close`) |
| `text`, `colors`, `hud`, `endcard` | the hook, banners (`double`, `counter`, `towerDown`), result lines (`bigWin`, `leadWin`, `close`, `closeLine`, `mainLine` with `{taken}`, `{lost}`, `{pct}`), `need`, `mainTower`, `timeout`, `endTagline`, `stats`; side and panel colours, the energy colour; HUD icons; end-card logo and hero |
| `images`, `sounds` | slot name -> `{{file}}` token; the engine plays `pick`, `drop`, `hit`, `arrow`, `blast`, `towerHit`, `towerFall`, `score`, `double`, `win`, `close` and `music` |
| `tune` | `tune.py`'s knobs: `{path, bot, lo, hi, target: [lo, hi] margin}` for `difficulty.good` and `difficulty.careless` |

## How the engine plays

- **Before the first touch** the clock is held and nothing moves; the hand drags the hint's card to its spot
  on a 1.4 s loop, the opponent's half blinks red and the hook banner pulses.
- **The hint always points at a move** (`computeHint` in `game.js`): an answer step when its lane is being
  pushed, else the next push step, else the rule. When the card is not affordable yet, the hand taps the card
  and the energy bar pulses up to its cost. A push step that would spend the energy a pending answer needs
  shows "save for it" until both fit.
- **Idle:** each frame the engine calls `PA.idleHold(busy)`; the 10 s timeout counts only while energy is at
  `idle.fullAt` and no player unit is alive. The 2.5 s hint clock is not held.
- **Win:** the opponent's main tower down is the big win (every tower pops); at the bell a lead wins and
  level or behind is "SO CLOSE!" with the honest score and the main tower's percentage. The opponent never
  takes the main tower (`main.floor`) and takes at most `opponent.maxTowersTaken` side towers.
- **The main tower's honest HP:** at `main.hpAt` the engine simulates the player's units on the field plus
  the income until the bell, spent on the best push card in hand (the hint's rule) and dropped in the pocket
  or at the bridge, against that tower alone. D is the damage they would deal; HP = clamp(D x f, `minHp`,
  `maxHp`), f = `good` for a player with `goodMoves` hinted drops, else `careless`. The simulation leaves out
  the opponent's defenders, so D is large and the tuned factors are small.
- **Motion:** sheets go through `PA.actor` with `step`, the view set by side (the player's units always
  show `u`, the opponent's `d`; `r` and `l` on the side camera). Stills use the leg swap: split at `hip`,
  the left and right halves of the leg band lift in turn by `lift` px on a cycle driven by distance walked,
  the body bobs at twice the rate, no tilt. A drop falls from 80 px with a squash; a hit lunges 10 px.

## Parts to swap

The engine is five parts; `config.parts` names one of each. Register your own in `src/parts.js` (included
before `game.js`). Each part gets `api` (`api.G` is the live state; `api.CFG`, `api.spawn`, `api.castSpell`,
`api.hurtUnit`, `api.hurtTower`, `api.play`, `api.finish`, `api.waypoint`, `api.laneOf`, `api.canDrop`,
`api.oppMain`, `api.myMain`, `api.hint`, `api.fx`).

| Part | Default | Contract | Other built-in |
| --- | --- | --- | --- |
| `input` | `pickAndDrop` | `{down(x, y, api), move, up}`: tap a card then the field, or drag it; a grey card shows NEED n | `tapToSpawn` (tug of war: a tap on a unit card spawns it at the base; a spell is still dropped) |
| `move` | `laneWalk` | `(unit, dt, api)`: walk toward the target, cross the river at the nearest bridge; set `u.vx`, `u.vy` | `straight` (one lane, side view) |
| `opponent` | `script` | `{init(api), update(dt, api)}`: the config's script, paid from its own energy; never plays for the player | |
| `payoff` | `towerDown` | `(api, tower)`: slow motion, debris, shake, ducked music, the score ticks, TOWER DOWN! | |
| `win` | `towersOrBell` | `(api) -> null or {result, why}` | `mainOnly` (only the main tower counts) |

## Variants

- `variants/tug-of-war.json`: one side-view lane, a base at each end, units spawn at the player's base
  (`tapToSpawn`, `straight`), the same energy and cards, no side towers, so the base's HP is set at
  `firstCross` and a lead at the bell counts as close. Reuses the example's unit and card slots plus
  `baseMine` / `baseOpp`.

## What still needs code

- A drop that is not a unit or an area spell (a building, a trap, a lane-wide wall): a few lines in
  `play()` and the unit update of `game.js`; add it to the preset itself.
- An opponent that decides on its own (spends its energy by rule after the script runs out): an
  `opponent` part.
- A moving camera or an arena larger than one screen: a full build.

## What was run

On 3 November 2026, with placeholder stills (no sheets, so every unit walked with the leg swap), each config
was copied into a fresh project and run through `preset_placeholders.py`, `prep_assets.py`, `tune.py`,
`build.py --networks all` and `qa.py --speed 2`:

| | `tune.py` | `qa.py --speed 2` | Active run (good bot) | Fail run (careless bot) |
| --- | --- | --- | --- | --- |
| `config.example.json` (arena) | converged in 6 rounds: `good` 0.18, `careless` 1.4 | 67 of 67 | main tower down at 40.2 s of battle (19.5% of the clock left), 3-0, end card at 44.3 s; main HP set at wake 4,592 (D 25,512); PERFECT DEFENCE! twice | SO CLOSE! 1-1 at the bell, main tower at 50% |
| `variants/tug-of-war.json` | converged in 4 rounds: `good` 0.394, `careless` 1.4 | 67 of 67 | base down at 40.4 s (19.1% left), end card at 43.4 s; base HP set at first cross 5,719 (D 14,514) | SO CLOSE! at the bell, base at 33% |

Both: the untouched run reaches the end card at 10.0 s with nothing played; one tap then nothing reaches it
at 12.3 s; with one drop and no more input the timeout fires 10 s after the last unit died, not 10 s after
the drop. Builds are about 400 KB per network. `main.maxHp` was raised from 12,000 to 15,000 after the
careless bot finished at 22% on the cap; the QA above is with 15,000.

`tune.py` jitters with load: run alone, the variant tuned to `good` 0.515; with seven Playwright jobs at once,
0.394. Both pass. The runtime change (`PA.idleHold`) was checked against the other presets the same day:
crowd runner, lane shooter, survivor and tower defense `config.example.json` 67 of 67 each. Sort fails the
same two checks (`active_length`, `fail_path_loses`) with the old and the new runtime alike, so the change is
not the cause.
