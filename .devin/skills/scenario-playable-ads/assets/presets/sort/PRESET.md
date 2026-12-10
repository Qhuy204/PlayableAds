# Sort puzzle preset

Tap a container, then another: the top run of one colour moves over (ball, jelly, water, nut, card or fruit sort).
A new sort playable is built by filling `config.json` and making the assets in `slots.md`, not by writing a new
`game.js`. Ported from the `tests/04` build (the archetype guide's source): `config.example.json` is its two boards,
the group move included (a tap on a run and a tap on a target move the whole same-colour run, with one sound).

## Start a project

```bash
SKILL=<path to the skill>; P=<project dir>
cp -Rn "$SKILL/assets/presets/sort/." "$P/" && cp -n "$P/config.example.json" "$P/config.json"
mkdir -p "$P/runtime" && cp "$SKILL/assets/runtime/runtime.js" "$P/runtime/"
python3 "$SKILL/scripts/preset_placeholders.py" "$P" --font "$SKILL/assets/fonts/lilita-one/LilitaOne-Regular.woff2"  # until the real assets exist
python3 "$SKILL/scripts/prep_assets.py" "$P"
python3 "$SKILL/scripts/tune.py" "$P"            # writes difficulty.spare into config.json
python3 "$SKILL/scripts/build.py" "$P" --networks all
# while placeholders remain only a test build runs: add --draft (never delivered). A delivered build needs
# every image made from the recording, its frame in the manifest entry's "from" (SKILL.md, "Only what the recording shows")
python3 "$SKILL/scripts/qa.py" "$P" --speed 2
```

`build.py` inlines `config.json` as `window.PRESET_CONFIG`, and the `{{asset}}` tokens inside it. Store links, font
and colours stay in `src/index.src.html`.

## How the ad plays (every config)

- **Never autoplay.** Before the first touch the board waits, alive: the solver's first run hops and glows, its
  target pulses, pieces breathe and blink, the hook pops in, and the hand loops tap-tap on that move. Nothing ever
  moves a piece for the player.
- **The hint hand always points at a move from the solver**: after 2.5 s without input, the solver's next move (or
  the best target for a lifted run); at the last move, that move.
- **One solver for everything.** A BFS on the state (one string per container) drives the hint, the move limit
  (optimum + `difficulty.spare`), the last-move moment, the generator and the honest result text: "SO CLOSE! 1 jelly
  left!" only when one move remains, else "NICE TRY! 3 jars to go!"; "TIME'S UP!" for a timer or the round cap.
- **Three endings:** the level's own ending (all sorted / move limit / timer), the round cap 35-45 s after the
  first touch (`rules.roundCap`), 10 s without input (the end card at once when nothing was moved, else one honest
  line first).
- **Sound:** one `drop` per move, pitched up by how many pieces travelled (never one per piece); no sound repeats
  faster than about 3 a second. The mute button is the runtime's.
- **Sprites:** no sheets. Pieces and containers are stills from the recording (liquid layers are poured colour); every motion is
  a tween.

## What the recording must show

Check this against the recording before writing any config (SKILL.md, "Only what the recording shows"). A **core** element the recording does not show means this preset is not the game: pick the right genre, give the preset a part whose logic works without it, or build from the template. Never fake it. An **optional** element the recording does not show stays out of `config.json`; the preset works without it (and the engine also leaves out any optional element whose art is missing, with a console warning). Everything kept gets a slot made from its frame, named in the manifest entry's `"from"`.

- **Core:** containers (`container.image`) and pieces (one image per colour, or liquid colours); moving the top piece or run from one container to another.
- **Optional:** the lid, the mascot, boosters, hidden, frozen and locked pieces, a second level.

## What the config controls

Anything left out takes the `DEFAULTS` at the top of `src/game.js`; objects merge, arrays replace.

| Key | What it sets |
| --- | --- |
| `world` | plate name; `top` / `bottom`: the band the containers' bases fill (720 x 1280 units), `rowGap`, `lift` (space above a lifted piece), `bias` (where spare space goes), `hookY` |
| `rules` | `roundCap`, `onto` (`same`: onto an empty container or the same colour on top; `any`: anywhere with room), `maxPerRow` (auto layout), `coins`, `coinsPerContainer`, `winHold` / `loseHold` / `idleHold` / `preBanner` (seconds), `maxNodes` (BFS cap) |
| `feel` | every animation time: `lift`, `hop`, `drop`, `train` (gap between pieces of a run), `pourGo` / `pourPer` / `pourBack`, `lid`, `pop`, `levelOut` / `levelIn`, `callout`, `confetti`, `shake` |
| `difficulty` | `spare`: moves beyond the solver's optimum on a `moves` level (`tune.py` writes it); `timeSpare` + `secPerMove`: a `timer` level's seconds = optimum x secPerMove + timeSpare |
| `kinds.containers` | the container kinds table (see below); override any number, or add a kind (its look is always `container.image`) |
| `kinds.pieces` | the piece kinds table (see below) |
| `container` | `kind`, `capacity`, `image` (a still; else the kind's code drawing), `front` (an overlay over the pieces), `lid` (a still for completed containers, `null` for none), `size` |
| `piece` | `kind`, `image` (one grey still tinted per colour, optional), `size` |
| `colors` | letter -> `{hue, image}`: the letters used in boards; `image` = a still for that colour, else `piece.image` tinted with `hue`, else a code disc |
| `levels` | played in order. `board: ["GGYY", ...]` (bottom first, `""` = empty, a lowercase letter = a hidden piece of that colour) or `generate: {colors, empty, optimal: [lo, hi], minMulti, hidden, seed, tries}`; `layout: [4, 3]` (containers per row, any number of rows: `[2, 2, 2, 2, 2]` is five rows of two) and `rowShift`, or `positions: [[x, base], ...]` (one per container, measured on the plate in 720 x 1280 units: split groups, two columns, an arc) with an optional `scale`; `ending`: `sorted`, `moves` (`moves`: a fixed limit, else optimum + spare) or `timer` (`time`); `frozen: [{at: [container, slot], until: n}]`, `locked: [{c, after: n}]` (open once n containers are complete); `label` (the level plank), `intro: {text, sub}` (the banner between levels) |
| `boosters` | left to right: `undo` (`charges`), `restart`, `extra` (`action`: `cta` = an install intent, as in the source; `add` = one empty container, once per level); `icon` = an image slot |
| `mascot` | `{image, x, y (negative = from the bottom), h}` or `null`; cheers on every completion |
| `text` | every line shown, with `{n}`, `{piece}`, `{pieces}`, `{container}`, `{containers}` filled in: hook (one or two lines), promise (untouched end card), win, close, nice, timeUp, outOfMoves, stuck, lastMove, left / oneLeft, toGo / oneToGo, callouts, stat labels, booster labels |
| `theme` | ink, plank, panel, button, hook / win / lose colours, dim, glass, ring, confetti |
| `hud`, `endcard` | coin slot, which HUD parts show; end-card logo and its max height |
| `images`, `sounds` | slot name -> `{{file}}` token |
| `tune` | `tune.py`'s knob: `{path: "difficulty.spare", bot: "fail", lo: 6, hi: 0, target: [-0.15, -0.05]}`. More spare is easier, so `lo` (the easy end) is the larger number; the bisection works the same way |

### Part tables

| Table | Entries | Each sets |
| --- | --- | --- |
| container kinds (`kinds.containers`) | `jar`, `tube`, `bottle`, `bolt` (for nuts), `shelf` (horizontal) | `shape` (jar / tube / bottle: the outline for the glow and the liquid; the look is `container.image`), `w`, `step` (one piece), `pad`, `head` (space above the top piece), `piece` [w, h], `r`, `neck`, `orient` (`h` = pieces side by side) |
| piece kinds (`kinds.pieces`) | `ball` (jelly), `liquid` (layers), `nut`, `card`, `fruit` | `motion` (`hop`: rise, arc, drop, a run as a train; `pour`: the container tilts over the target), `breathe`, `blink`, `spin`, `tilt` |
| move rules (`parts.rule` + `rules.onto`) | `run` (the top run moves together, as many as fit), `single` (one piece at a time); `onto`: `same` or `any` | |
| special pieces (per level) | hidden (`?`, lowercase in the board: shows when it reaches the top, breaks a run), frozen (`frozen`: cannot move until n containers are complete), locked container (`locked`) | all in the solver's state, so hints and the generator respect them |
| boosters (`boosters`) | `undo`, `restart`, `extra` (`cta` or `add`) | `charges`, `action`, `icon` |
| levels (`levels`) | fixed (`board`) or generated (`generate`: random fill the solver accepts, guaranteed solvable, optimum in a range, at least `minMulti` group moves) | |
| endings (`levels[].ending`) | `sorted`, `moves`, `timer` | the scripted near-fail: MOVES = optimum + spare, so a player who wastes moves ends one short |

## Parts you can swap

The engine is five parts; `config.parts` names one of each. To swap one, register it in `src/parts.js` (included
before `game.js`) and name it in the config: the rest of the engine is untouched. Each part gets `api` (`api.G` is
the live state, `G.st` one string per container; `api.solve`, `api.legal`, `api.apply`, `api.count`, `api.move`,
`api.select`, `api.putBack`, `api.tap`, `api.contAt`, `api.finish`, `api.hint`, `api.world`, `api.fx`).

| Part | Default | Contract | Other built-in |
| --- | --- | --- | --- |
| `input` | `tapTap` (tap source, tap target; tap it again or empty space to put back) | `{down(x, y, api), move, up, drawHint(c, hint, api)}` | `drag` (press a container, drag, release on the target; the hand drags) |
| `rule` | `run` | `{count(st, i, j, ctx) -> pieces moved, legal?(st, i, j, ctx)}`; the solver uses it too | `single` |
| `level` | `standard` | `(levelDef, api) -> {board, frozen, locked}` | (a fixed board, or the built-in generator) |
| `payoff` | `lidPop` (lid drops, pop, confetti, coins, callout, mascot cheer) | `{complete(i, api), win(api)}` | `sparkle` (no lid: glow and sparkles) |
| `win` | `level` | `(api) -> null, {result: "win"} (level sorted; the engine goes to the next level or the win) or {result: "close", why}` | |

`window.PRESET_PARTS.endings` and `.boosters` add entries to those tables (an ending is `{init(level), check() ->
null or why}`; a booster `{label, enabled(b), run(b, api), badge?}`).

## What still needs code

- A goal other than sorting every container (clear N containers, collect a target colour, match-3 on a shelf
  where three alike vanish): a `win` part, and for match-3 a `rule` part plus a clear step in the payoff.
- Pieces that change colour, bombs that count down, containers that move or rotate, conveyor feeds of new pieces:
  new state and a new `rule` part (the solver follows the rule part, so the hint stays honest).
- Tap a target and let the game choose the source, or tap a piece in the middle of a stack: an `input` part.
- More than about 6 colours in a generated level: the BFS slows (7 colours, 9 containers: 3 to 10 s at load).
  Give a fixed `board` instead (search it offline with the same rules), or raise `generate.optimal`'s range.
- A board that does not fit one screen (scrolling shelves, a camera): a full build.
- A board whose optimum is over about 15 moves does not fit a 35-45 s ad (a 22-move, 8-colour board ran into the
  round cap): give the ad a smaller board than the recording's level and say so in the brief.
- A new container look: a still in `container.image` (plus `container.front` for a glass front over the pieces).

## Variants and what was run

- `variants/nuts-bolts-hidden-moves.json`: nuts on bolts (capacity 4), a 3-colour warm-up, then a solver-generated
  main level (5 colours, 2 empty bolts, optimum 13, one hidden nut), the move-limit ending and the sparkle payoff.
  Config only: the bolt and one grey nut are stills, the nut tinted per colour.
- Run on 3 November 2026, each in a fresh copy with placeholder stills (no sheets): `tune.py` converged on both at
  `spare` 2 (good bot wins with 2 moves left; careless bot ends one move short, "SO CLOSE! 1 ... left!"), then the
  full `qa.py --speed 2` passed 67 of 67 on both. Example: active end card 35.3 s, careless 38.5 s, untouched 10.0 s,
  Meta 286 KB. Variant: 39.3 s, 43.1 s, 10.0 s, 265 KB. From a wrong start (`spare` 5) `tune.py` bisected back to
  1.875 (rounds to 2) in four rounds.
- Smoke-checked without the full QA (the good bot to the end, no console errors): liquid in tubes with drag input,
  a frozen layer, a locked tube and a timer ending; cards on shelves with the single-piece rule, undo and the
  `add` booster; five rows of bottles (`layout: [2, 2, 2, 2, 2]`); a two-column split board (`positions`).
