# Survivor shooter preset

Walk the arena; weapons fire on their own; gems fill the XP bar; each level-up offers cards and the player picks one;
the full bar becomes a screen-clearing payoff; then the ending (a boss, or surviving a timer). A new survivor playable
is built by filling `config.json` and making the assets in `slots.md`, not by writing a new `game.js`. Ported from
the `tests/01` build (the archetype guide's source): `config.example.json` is that level.

## Start a project

```bash
SKILL=<path to the skill>; P=<project dir>
cp -Rn "$SKILL/assets/presets/survivor/." "$P/" && cp -n "$P/config.example.json" "$P/config.json"
mkdir -p "$P/runtime" && cp "$SKILL/assets/runtime/runtime.js" "$P/runtime/"
python3 "$SKILL/scripts/preset_placeholders.py" "$P" --font "$SKILL/assets/fonts/fredoka/Fredoka-Bold.woff2"  # until the real assets exist
python3 "$SKILL/scripts/prep_assets.py" "$P"
python3 "$SKILL/scripts/tune.py" "$P"            # writes difficulty.good / careless into config.json
python3 "$SKILL/scripts/build.py" "$P" --networks all
# while placeholders remain only a test build runs: add --draft (never delivered). A delivered build needs
# every image made from the recording, its frame in the manifest entry's "from" (SKILL.md, "Only what the recording shows")
python3 "$SKILL/scripts/qa.py" "$P" --speed 2
```

`build.py` inlines `config.json` as `window.PRESET_CONFIG`, and the `{{asset}}` tokens inside it, so adding an enemy
type, a weapon or a card needs no edit to `index.src.html`. Store links, font and colours stay in `src/index.src.html`.

## What the recording must show

Check this against the recording before writing any config (SKILL.md, "Only what the recording shows"). A **core** element the recording does not show means this preset is not the game: pick the right genre, give the preset a part whose logic works without it, or build from the template. Never fake it. An **optional** element the recording does not show stays out of `config.json`; the preset works without it (and the engine also leaves out any optional element whose art is missing, with a console warning). Everything kept gets a slot made from its frame, named in the manifest entry's `"from"`.

- **Core:** a hero the player moves around a bounded floor; enemies that come at the hero; weapons that fire on their own; XP drops that fill a bar; a level-up choice between cards; and the ending the recording shows, a boss (`win: "boss"`) or a timer to survive (`win: "survive"`).
- **Optional:** each enemy type beyond one, ranged and splitting enemies, each card and weapon type beyond the starting weapon, heal and magnet drops, the screen-clearing payoff (`payoff: "none"` when the recording has none).

## What the config controls

Anything left out takes the `DEFAULTS` at the top of `src/game.js`; objects merge, arrays replace.

| Key | What it sets |
| --- | --- |
| `world` | plate name and world size (the plate is drawn at `w` x `h`, 1.5x the screen so the camera pans), `ellipse` (ground ratio of the camera), `camY` (where the hero sits on screen) |
| `arena` | `points`: the walkable floor traced on the plate (world units); `center`; `pad` per actor (`hero`, `enemy`, `boss`): the polygon shrinks by it so sprites stay on the floor. Enemies crawl in from its edge, off screen when they can |
| `rules` | `timeCap` (cap after the first touch), `endHold`, `hpFloor` (HP never drops below it before the ending), `maxEnemies`, `magnet` (gem pickup radius), `vacuum` (XP per second after a stage's `helpT`), `stageSpeed` (enemy speed per level), `dmgShow` (damage numbers show dmg x this), `hintRadius`, `goodTap` |
| `hero` | `hp`, `speed`, `size`, `start`, `weapons` owned at the start, `sprite`, `ring` colour |
| `difficulty` | `enemyHp`, `speed`; `good` and `careless`: the ending's strength (boss HP, or the final swarm's size and damage) x `good` for a player with at least `goodMoves` good moves (taps on the hinted open spot, the hinted card), else x `careless`. `tune.py` writes these two |
| `weapons` | id -> `type` and its keys, plus `icon`, `sound`, `bossRange` (the boss is the first target inside it). Types below |
| `cards` | id -> `name`, `desc` (two lines), `icon`, and either `weapon: id` (a new weapon) or `stat: {of, key, add / mul / set}` (or a list): `of` is a weapon id, `"all"` (every owned weapon) or `"hero"` (`speed`, `max` (also heals by the added HP), `magnet`, `damage`). `score` overrides the computed value |
| `levels` | one card pick each: `{xp, minT (earliest), helpT (after it the game adds XP), offer: [card ids], untaken (drop picked cards and owned weapons), show (default 3), best (the hinted card; else the one adding the most damage)}` |
| `enemies` | id -> `hp`, `speed`, `vary` (random extra speed share), `size`, `damage` and `hitGap` (contact), `gems`, `ranged: {range, rate, dmg, speed, size, color, image}` (holds at range and shoots), `splits: {into, count}`, `sprite`; a boss type adds `touch`, `touchGap`, `charge: {every, windup, speed, dur, recover, dmg}` |
| `sprite` | `{image}`, `{images: [a, b]}` (two stills step with distance) or, for the hero only, `{sheet}` (a prep_assets walk, with `image` as the fallback); `faces` (`r`, mirrored for left), `tint`, `anchor`, `motion` (`step`, `bob`, `tilt`, `squash`, any `PA.actor` option) |
| `preplaced` | the swarm waiting at frame 0: `{enemy or mix, count, r: [min, max]}` around the hero |
| `waves` | bursts `{at, enemy or mix, count, gap}` and streams `{at, to, rate: n or [from, to], enemy or mix}`; `mix` is `{type: weight}`; `near: true` spawns around the hero instead of at the edge. They stop when the ending starts |
| `pickups` | `gem: {image, size, xp}`; `heal: {image, size, amount, chance, max}`; `magnet: {image, size, time, chance, max}` (`null` = none). Drops come from kills, seeded |
| `nova` | the payoff: `xp`, `minT`, `helpT` (its XP stage after the last level), `radius`, `chain` (lightning targets), `heal` (HP back to full), `delay` before the ending, `color` |
| `endingAt` | with `parts.payoff: "none"`: the game second the ending starts |
| `boss` | `{enemy, seconds, minHp, timeout, warn, waves}`: HP = max(`minHp`, the player's own boss DPS x `seconds`) x good / careless; it drops in after `warn` s; `waves` run during the fight |
| `survive` | `{seconds, waves}`: the final swarm; its spawn rate, burst counts and contact and shot damage x good / careless (so it stays tunable whichever enemy types the level keeps); the HP floor is off |
| `text`, `colors`, `hud`, `endcard` | every line shown (hook, prompts, banners, result lines, stat labels), colours, HUD kill counter, end-card logo and hero |
| `images`, `sounds` | slot name -> `{{file}}` token |
| `tune` | `tune.py`'s knobs: `{path, bot, lo, hi, target: [lo, hi] margin}` |

Weapon types (each needs `type`; cards can change any key):

| `type` | Keys | What it does |
| --- | --- | --- |
| `single` | `rate`, `dmg`, `count`, `spread`, `speed`, `range`, `life`, `image`, `color`; `splash`, `arc`, `flight` | auto-fire at the nearest enemy, `count` bolts fanned by `spread`; with `splash` > 0 a lobbed rocket that bursts (one per nearby target) |
| `orbit` | `count`, `radius`, `spin`, `dmg`, `hitGap`, `bossGap`, `size`, `image` | drones circle the hero and hit what they touch; `bossGap` (0.6 s) keeps hugging the boss from paying |
| `nova` | `every`, `radius`, `dmg`, `color` | a shock ring around the hero every `every` s (only when something is inside) |
| `chain` | `rate`, `dmg`, `range`, `jumps`, `jumpRange`, `falloff`, `color` | lightning to the nearest enemy, then `jumps` more, damage x `falloff` per jump |
| `cone` | `rate`, `dmg`, `range`, `angle` (half-angle, rad), `color` | burns every enemy in a cone toward the nearest one |

Endings (`parts.win`) and their results: `boss`: win when it falls ("WAVE CLEARED!", kills), close when the hero falls
or the fight passes `boss.timeout` ("BRUTE AT 23% HP"). `survive`: win when the clock runs out with the hero standing
("SURVIVED!"), close when the hero falls ("4 S TO GO"). Every run also ends at `rules.timeCap` ("TIME'S UP!") or
after 10 s without input ("TIME OUT!", or straight to the end card when untouched). The `result` event's `margin`:
boss win = share of `timeout` left, boss loss = share of boss HP left; survive win = share of HP left, survive loss =
share of the timer left.

## Parts you can swap

The engine is five parts; `config.parts` names one of each. To swap one, register it in `src/parts.js` (included
before `game.js`) and name it in the config: the rest of the engine is untouched. Each part gets `api` (`api.G` is
the live state; `api.CFG`, `api.POLY`, `api.clampTo`, `api.addEnemy`, `api.spawnEdge`, `api.spawnNear`,
`api.pickType`, `api.hitEnemy`, `api.hitBoss`, `api.killEnemy`, `api.hurtHero`, `api.addWeapon`, `api.addWaves`,
`api.startEnding`, `api.spawnBoss`, `api.estDps`, `api.factor`, `api.finish`, `api.openSpot`, `api.wipe`, `api.fx`).

| Part | Default | Contract | Other built-in |
| --- | --- | --- | --- |
| `input` | `tapToMove` | `{down(x, y, api), move(x, y, api), up(api), steer(api) -> {x, y} (-1..1), hint(api) -> {at} or {from, to}, label(api)}`; the goal is set on pointerdown, so quick taps are never lost | `dragToSteer` (a virtual stick from where the finger went down) |
| `move` | `chase` | `(enemy, dt, api)`: one enemy's step; set `e.vx`, `e.vy` (ranged types hold at their range). The engine adds crowding, contact damage, shots and the arena clamp | |
| `spawn` | `waves` | `{init(api), update(dt, api)}`: the preplaced swarm, then `G.spawns` (bursts) and `G.streams` | |
| `payoff` | `nova` | `{xp, start(api), update(dt, api), drawWorld(c, api), drawUi(c, api), target(api) -> rect}`: `start` runs when the last XP stage fills; it must end in `api.startEnding()` | `none` (no screen clear: the ending starts at `endingAt`) |
| `win` | `boss` | `{start(api), check(api) -> null or {result, why}, margin(kind, why), sub(kind, why), left()?}` | `survive` |

The XP stages, the card picks (the hand points at the best card, the player always picks), the HP floor, the camera,
the HUD and the end card are the engine's and the same for every part.

## What still needs code

- A finger action other than walking: aiming by hand, a dash or a skill button: an `input` part (a dash also needs a
  few lines in the engine's hero update).
- Enemies that do more than chase or hold and shoot (bats that circle, burrowers, enemies that flee): a `move` part.
- A goal other than the boss or the timer (escort, collect N items, defend a crystal): a `win` part, often with a
  `payoff`.
- A screen-clearing moment other than the ring (a giant laser, an airstrike): a `payoff` part.
- A new weapon type beyond the five (boomerang, mines, a whip): a case in `fireWeapon()` and `weaponDps()` of
  `game.js`, and a draw block; add it to the preset itself so the next game gets it.
- Weapon evolutions (two maxed weapons merge into one), chests, rerolls, or a second card row: engine code.
- A camera that scrolls past the plate (an endless map) or a side view: a full build.
- Bosses with more than walk and charge (projectile patterns, phases): a few lines in `updateBoss()`.

## Variants and what was run

- `variants/four-enemies-chain-survive.json`: four enemy types (critter, a fast runner, a tank that splits into
  runners, a ranged spitter), chain, cone and pulse weapons plus three stat cards over three level-ups, heal and
  magnet drops, and the survive-the-timer ending (11 s). Config only: the new types reuse the example's stills with
  `tint`; the spitter uses its own slot.
- `variants/drag-to-steer.json`: the example level with `parts.input: "dragToSteer"`, and the hero naming an optional
  walk sheet (it draws the still when the project has none).
- Run on 3 November 2026, each in a fresh copy of the preset with placeholder stills (no sheets): `tune.py`, then
  the full `qa.py --speed 2` on all nine networks.

| Config | qa.py | tune.py (good / careless) | Active | Fail | Meta |
| --- | --- | --- | --- | --- | --- |
| example (boss) | 67/67 | converged, 1.0 / 0.85 | win, end card 34.2 s, boss down with 63% of its time left | close at 31.9 s, boss at 30% HP | 344 KB |
| four enemies, chain, survive | 67/67 | converged, 1.0 / 0.8 | win, end card 41.3 s | close at 40.7 s, about 1 s to go | 363 KB |
| drag to steer (boss) | 67/67 | converged, 1.0 / 0.85 | win, end card 35.1 s | close at 32.0 s, boss at 23% HP | 345 KB |

  Untouched runs reach the end card at 10.0 s with nothing played; touch once then idle, at 12.3 s. The optional
  hero walk sheet (a 4 x 2 `dr` / `ur` sheet through prep_assets) was checked separately: it renders and plays with
  no errors. The careless margin moves by about 0.2 between runs at the same value (bot timing at speed 8), so a
  rerun of `tune.py` can land on a slightly different `careless`.
