# Match-3 preset

Swap two neighbouring pieces to line up 3 or more of a kind; matches clear, the board falls and refills, cascades
chain, specials and their combos blast. A new match-3 playable is built by filling `config.json` and making the
assets in `slots.md`, not by writing a new `game.js`. Built from scratch (no source test game):
`config.example.json` is a classic 8 x 8 collect-the-colour level. The archetype guide is
`references/archetype-match3.md`.

## Start a project

```bash
SKILL=<path to the skill>; P=<project dir>
cp -Rn "$SKILL/assets/presets/match3/." "$P/"; cp -n "$P/config.example.json" "$P/config.json"
mkdir -p "$P/runtime" && cp "$SKILL/assets/runtime/runtime.js" "$P/runtime/"
python3 "$SKILL/scripts/preset_placeholders.py" "$P" --font "$SKILL/assets/fonts/fredoka/Fredoka-Bold.woff2"  # until the real assets exist
python3 "$SKILL/scripts/prep_assets.py" "$P"
python3 "$SKILL/scripts/tune.py" "$P"            # writes difficulty.good / careless into config.json
python3 "$SKILL/scripts/build.py" "$P" --networks all   # with placeholders still in: --draft (a test build, never delivered)
python3 "$SKILL/scripts/qa.py" "$P" --speed 2
```

`build.py` inlines `config.json` as `window.PRESET_CONFIG`, with its `{{asset}}` tokens. Store links, font and
colours stay in `src/index.src.html`. There is no plate to trace: the board is drawn in code over the backdrop, so
`preset_overlay.py` is not needed.

## How it plays

- **Input:** drag a piece onto a neighbour, or tap two neighbours. An illegal swap slides back with a wobble and costs
  nothing. Taps are acted on at pointerdown.
- **Waiting, alive:** every piece breathes, the opening swap's two pieces glow and lean toward each other, and the hand
  loops that drag. The clock is held. Nothing swaps for the viewer.
- **Level script:** the opening board is searched from the seed so its first good swap makes a special at once (a line
  or a bomb), whatever the refill does. A colour-bomb setup (four of a kind with a gap, the fifth just above the gap)
  is planted in the lowest free row. For the first `payoff.afterSwaps` swaps the hint saves it and every combo, so a
  good player sets it off at about 9 to 15 s of play: the RAINBOW BLAST payoff (flash, shake, slow motion, music
  ducked).
- **Solver:** after every settle it lists every valid swap and plays each one ahead on a clone (cascades and the
  seeded refill included, so the prediction is exact) and scores it on goal progress, pieces cleared, specials made and
  fired, and cascade length. The hint is the best one; the hand returns after 2.5 s idle and only points.
- **Scripted luck for good play:** new pieces get their kind where they land. With chance `luck` one that completes a
  match (a cascade), else one that does not, so no cascade happens by accident. A bias favours the kinds the goals need
  now. Both depend on the player: a player whose swaps were mostly good gets `difficulty.good`, a careless one
  `difficulty.careless`.
- **No dead board:** when no valid swap is left, the free pieces fly to the middle and back in a seeded reshuffle,
  with "NO MOVES: SHUFFLE!".
- **Endings:** all goals met (win), out of moves, `rules.timeCap` after the first touch, 10 s idle. The loss line is
  honest: "SO CLOSE! 1 MORE MOVE WOULD DO IT!" only when the solver finds a swap that would have finished the level,
  else "OUT OF MOVES! 3 RED LEFT".
- **Sound:** one sound per cascade step (pop, pitched up by the step; or blast, or bomb), never one per tile.

## What the recording must show

Check this against the recording before writing any config (SKILL.md, "Only what the recording shows"). A **core** element the recording does not show means this preset is not the game: pick the right genre, give the preset a part whose logic works without it, or build from the template. Never fake it. An **optional** element the recording does not show stays out of `config.json`; the preset works without it (and the engine also leaves out any optional element whose art is missing, with a console warning). Everything kept gets a slot made from its frame, named in the manifest entry's `"from"`.

- **Core:** a grid of pieces swapped two at a time to make lines of 3; every piece kind the level uses; a goal the level shows; the colour bomb when the level makes colour bombs (the payoff plant).
- **Optional:** each blocker type (ice, chain, crate, jelly) and its clear goal, items to bring down, holes in the board, line and square bombs.

## What the config controls

Anything left out takes the `DEFAULTS` at the top of `src/game.js`; objects merge, arrays replace.

| Key | What it sets |
| --- | --- |
| `seed` | the opening board search and every refill (seeded: tuning and QA runs repeat) |
| `view` | the band the board fits in: `top` (HUD and hook), `bottom` (CTA), `side`, `maxCell` (logical px) |
| `rules` | `moves` (0 = no move limit: the timer is the limit), `timeCap`, `endHold`, `lowMoves` (the "3 MOVES LEFT!" warning), `swapTime`, `popTime`, `fallTime` (s per cell) |
| `difficulty` | `good`, `careless` (tune.py writes them; higher is harder: luck / f, goal bias / f^2), `goodRatio` (the share of good swaps, this one counted, for the good setting), `goodShare` (a swap is good when its score is at least this share of the hint's) |
| `board` | `cols`, `rows`; `mask` (rows of `#` and `.`, `.` a hole: pieces fall through holes), `holes` ([[x, y]]); `layout` (rows of piece keys, `?` random, `@` colour bomb, `.` hole: a hand-written opening, skips the search and the plant) |
| `pieces` | `kinds` ([{id, key, name, image, color}], six by default), `count` (how many this level uses, the first n) |
| `specials` | `line` (4 in a line: a row or column blast along it), `bomb` (L or T: a square of `bombRadius`), `color` (5 in a line: a colour bomb), `comboRadius` (bomb + bomb), `colorImage` |
| `blockers` | [{type, layers, cells or rect}]: `ice` and `chain` sit on a piece, which cannot move; a match or blast through it breaks one layer and the piece stays. `crate` fills a cell; a match next to it or a blast breaks a layer. `jelly` is under a piece; clearing the piece breaks a layer. Fixed cells stop the fall; pieces slide in diagonally |
| `items` | `{image, name, start: [[x, y]], total}`: pieces to bring down; collected at the bottom of their column, the next enters from the top |
| `goals` | all must be met: `{type: collect, kind, n}`, `{type: clear, blocker}` (n = all present), `{type: score, n}`, `{type: items, n}` |
| `refill` | `luck` (cascade chance per new piece), `decay` (per cascade step), `maxSteps`, `weights` (by kind id), `goalBias`, `queue` (per column, the keys of the first pieces to drop: a scripted cascade) |
| `payoff` | `plant` (the colour-bomb setup), `afterSwaps` (how many swaps the hint saves it and every combo for), `minClear` (after that, one swap clearing this many is the payoff too) |
| `score` | points per piece (x the cascade step), per special made, per blocker hit |
| `text`, `colors`, `hud`, `endcard` | every line shown (hook, `{goal}` in `hookGoal`, cascade callouts, special names, result lines, stat labels), board and panel colours, the score-goal icon, end-card logo and hero (no hero still: a pyramid of the level's pieces) |
| `images`, `sounds` | slot name -> `{{file}}` token |
| `tune` | tune.py's knobs: `{path, bot, lo, hi, target: [lo, hi] margin}`; the margin of a win is the share of moves left, of a loss minus the share of the goals left |

## Parts you can swap

The engine is seven parts; `config.parts` names one of each. To swap one, register it in `src/parts.js` (included
before `game.js`) and name it in the config. The board parts (`swap`, `match`, `gravity`, `specials`) must be pure on
the board they are given: the solver calls them on clones. Each part gets `api` (`api.G` the live state, `api.B` the
board; `api.CFG`, `api.L`, `api.center`, `api.cellAt`, `api.adjacent`, `api.neighbour`, `api.movable`, `api.trySwap`,
`api.kindAt`, `api.runLen`, `api.fixed`, `api.blocked`, `api.newPiece`, `api.rnd`, `api.later`, `api.fx`,
`api.banner`, `api.goalsLeft`, `api.finish`).

| Part | Default | Contract |
| --- | --- | --- |
| `input` | `dragOrTap` | `{down, move, up (x, y, api), hint(api) -> {from, to} or null}` |
| `swap` | `adjacent` | `(B, a, b, api) -> bool`: the swap may happen (a match at either end, a colour bomb, two specials) |
| `match` | `lines` | `(B, api) -> [{k, cells, runs: [{dir, cells}]}]`: runs of 3+, crossing runs in one group |
| `gravity` | `fall` | `(B, ctx, api) -> {fall: [{id, to}], spawn: [{id, p, x, n, to}]}`: moves pieces down, `api.newPiece(B, x)` at a column top; the engine paints new pieces after |
| `specials` | `classic` | `{make(group, swapCells) -> {sp, at} or null, fire(B, i, sp) -> {cells, k}, combo(B, a, b) -> {kind, cells, fires, k} or null}` |
| `payoff` | `rainbow` | `(info, api)`: the moment (`info.at` the cell, `info.cleared`, `info.combo`) |
| `win` | `goals` | `(api) -> null or {result: "win" or "close", why}` |

## What still needs code

- **Triple tile match** (tap tiles into a 7-slot tray, three of a kind leave) is a different verb and board: not this
  preset. A full build, with the sort guide for the solver.
- **Swap rules** other than "it must match": free swaps that cost a move without a match need a `swap` part plus a
  change in `resolve()` (it returns null when nothing matches).
- **Shapes other than lines** (2 x 2 squares, diagonal matches): a `match` part, and a `specials.make` that knows them.
- **Gravity other than down** (sideways, toward the centre, portals between holes): a `gravity` part.
- **Spreading blockers** (a goo that grows each move a turn is wasted), bombs with a countdown, conveyors: a hook
  after each settle in `game.js`; add it to the preset so the next game gets it.
- **Boosters** (a hammer, a shuffle button): make any shown booster a CTA, as the sort guide's +JAR; real booster
  logic needs code.
- **A hexagonal board** or a moving camera over a tall level: a full build.

## Variants and what was run

- `variants/holes-ice.json`: a 7 x 9 board with holes (cut top corners and a notch), ice in two columns either side
  of the middle (two layers in its middle row), single ice lower down, two chains; goal: clear all the ice. Config only.
- `variants/six-kinds-bring-down.json`: six kinds, three acorns to bring down (two on the board at the start), crates
  in the bottom corners and jelly between them, plus 15 red to collect. Config only.
- Run on 3 November 2026, each in a fresh copy with placeholder stills (no sheets): `tune.py`, then
  `build.py --networks all --draft`, then `qa.py --speed 2`.

| Config | qa.py | tune.py (good / careless) | Active run | Careless run |
| --- | --- | --- | --- | --- |
| example, 8 x 8, collect 28 red, 14 moves | 67/67 | converged, 1.5 / 0.65 | win, 2 moves left, payoff 10.1 s, end card 39.1 s | 1 red left, "1 more move", end card 26.6 s |
| holes-ice, 7 x 9, clear 19 ice, 16 moves | 67/67 | converged, 1.0 / 0.115 | win, 3 moves left, payoff 20.0 s, end card 38.3 s | 2 ice left, "1 more move", end card 37.8 s |
| six-kinds-bring-down, 3 acorns + 15 red, 16 moves | 67/67 | converged, 0.716 / 0.311 | win, 2 moves left, payoff 11.2 s, end card 40.8 s | 1 acorn left, "1 more move", end card 41.5 s |

  Payoff times are seconds of play. Idle: end card at 10.0 s; touch once then idle: 12.3 s. Meta 348 to 349 KB.
  The dead-board reshuffle never happened in these runs; `window.__game.shuffle()` forced it once (no errors, a valid
  swap afterwards). The ice level's careless knob is weak: its loss barely moves until 0.12 (see the archetype guide).
