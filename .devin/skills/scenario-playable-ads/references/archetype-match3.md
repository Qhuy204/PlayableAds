# Archetype: match-3 (swap to match)

**Preset:** this genre has a config-driven engine in `assets/presets/match3/` (SKILL.md, "Genre presets"). Start
there; this guide explains the design, the tuning and the mistakes behind it.

No source game: the preset was built from scratch and tested with placeholder stills only. Its example level (8 x 8,
five kinds, collect 28 red in 14 moves) and two config-only variants passed the skill's QA, 67 of 67 checks in fake
ad containers in headless Chromium (results table: the preset's hand-over note). Example active run: win with 2 moves left, RAINBOW BLAST at 10.1 s of play, end card at 39.1 s.
Careless run: out of moves with 1 red left, "SO CLOSE! 1 MORE MOVE WOULD DO IT!", end card at 26.6 s. Untouched
viewer: the idle timeout shows the end card at 10.0 s (touch once, then idle: 12.3 s). Meta 348 KB with placeholders.

Triple tile match (tap tiles into a tray, three of a kind leave) is a different verb: this guide does not cover it.

## Original-IP rules (read first)

The genre's leaders have famous screens. Change each of these and check them against the leaders' store pages before
the build and again on the QA frames; a human does the final side-by-side check.

| Element | What this pattern does instead |
| --- | --- |
| Piece shapes | the client's own pieces from the recording. Never candies, wrapped sweets, striped candy, jewels cut like a leader's gems, or a leader's fruit set. Placeholders give each kind its own outline shape as well as its colour |
| Specials' look | stripes and arrows drawn in code on the kind's own still, a ring for the bomb, the client's own rainbow piece. Never a striped candy, a wrapped candy or a chocolate ball |
| Board frame | drawn in code: one rounded square per cell, so the frame follows the level's mask. No leader's wooden, jelly or gold frame |
| Mascot | the client's own character, or none (the end card then shows a pyramid of the level's pieces). Never a leader's mascot or its pose on the end card |
| Booster and special names | the client's own, or plain words: LINE, BOMB, RAINBOW, RAINBOW BLAST. Never a leader's booster name (a lollipop hammer, a colour bomb named after a sweet) |
| Cascade callouts | NICE!, GREAT!, AMAZING!, INCREDIBLE! in `text.cascade`. Never a leader's spoken word set or its voice |
| Name and font | no word of a leader's title in the game or level name; an OFL font from the skill, not a leader's logo font |

## Controls

- **Drag a piece onto a neighbour, or tap two neighbours.** Both work at once (`dragOrTap`). A drag swaps once the
  finger has moved 0.36 of a cell; a second tap on the lifted piece puts it down. Taps are acted on at pointerdown.
- **Legal swap:** it makes a run of 3+ at either end, or moves a colour bomb, or swaps two specials (a combo). An
  illegal swap slides there and back with a wobble and a soft bonk, and costs nothing.
- **Before the first touch the board waits, alive:** every piece breathes, the opening swap's two pieces glow and lean
  toward each other, the hand loops that drag, the hook ("SWAP TO MATCH 3!" and "COLLECT 28 RED") pops in. The clock
  and the move counter are held.
- **Hint:** after 2.5 s without input the hand loops the solver's best swap. It only points.
- **Never autoplay.** Every swap is the player's. Cascades, blasts and the refill run on their own after a swap; that
  is the genre, not a move.
- **Specials:** 4 in a line makes a line blast along that line, an L or T a bomb (3 x 3), 5 in a line a colour bomb.
  Swapping a colour bomb with a piece clears every piece of that kind; two specials swapped combine (line + line: a
  cross; line + bomb: three rows and three columns; bomb + bomb: 5 x 5; colour bomb + special: every piece of that
  kind becomes that special and fires; two colour bombs: the whole board).
- **Blockers:** ice and chains hold a piece in place (a match or blast through it breaks a layer); crates fill a cell
  (a match next to it breaks a layer); jelly lies under a piece. Fixed cells stop the fall, and pieces slide in
  diagonally round them. Items fall like pieces and are collected at the bottom of their column.

## Beat sheet (35 to 45 s)

| Time after first touch | Beat |
| --- | --- |
| before | waiting screen: logo, hook, goal line, the opening pair glowing, hand loop, "SWIPE TO SWAP". 10 s untouched: end card "CAN YOU CLEAR IT?" with no stats |
| 0 to 1 s | the opening swap makes a LINE (the level script: a special from the very first touch) |
| 1 to 9 s | three swaps of steady progress: cascades with NICE! / GREAT!, goal pieces fly to the HUD, the counter ticks down |
| 9 to 15 s | the hint reveals the planted setup: one swap makes the colour bomb (RAINBOW!), the next swaps it with the goal kind: RAINBOW BLAST, flash, shake, slow motion, music ducked. The payoff |
| 15 to 35 s | the rest of the goal; "3 MOVES LEFT!" when the counter reaches 3 |
| ~35 s | result: "LEVEL CLEAR!" with confetti, or "SO CLOSE! 1 MORE MOVE WOULD DO IT!" (only when the solver finds that swap), or "OUT OF MOVES! 3 RED LEFT", or "TIME'S UP!" at the cap |
| +2.4 s | end card: COLLECTED n/N, MOVES LEFT, BEST CHAIN, "LEVEL 2 IS WAITING", PLAY FREE, Replay |

## Tuning that made win and near-fail reliable

- **One pure board model.** Every rule (swap, match, specials, fall, refill) works on a plain board object, so the
  solver clones it and plays every valid swap ahead with its cascades. The refill is seeded and its state is in the
  board, so a clone repeats the real refill exactly: the hint, the "1 more move" line and the replay never disagree.
- **The game resolves a swap at once and replays its event log** (clear, fire, make, hit, fall, spawn, collect) as
  tweens. The board model is never half-way through an animation, so a slow device cannot change the outcome.
- **The opening is searched, not written.** From the seed, the engine tries boards until one has no match standing,
  at least three valid swaps, and a first swap that makes a special at once (independent of the refill), then plants
  the colour-bomb setup in the lowest free row, where cascades above leave it alone.
- **Cascades never happen by accident.** A new piece is painted where it lands: with chance `luck` a kind that
  completes a match, else one that does not. Luck decays per cascade step (0.55) and stops after 8 steps.
- **Scripted luck rewards good play.** The difficulty f divides the luck and divides by f² a bias toward the kinds the
  goals need now (the goal kind; the kinds held in ice; the pieces under an item). A player whose swaps were mostly
  good (half or more scored at least 0.8 x the hint's) gets `difficulty.good`, anyone else `difficulty.careless`.
  Counting it as a ratio, the current swap included, matters: with "two good swaps before it counts", the good bot's
  first refill used the careless setting, the two knobs leaked into each other and tune.py could not converge.
- **Count the payoff window in swaps, not seconds.** The hint saves the setup for `payoff.afterSwaps` swaps (3). A
  window in seconds made every run depend on how fast the bot (or the CPU) played.
- **Time budget.** A good swap with its cascade and a 1 s pause takes about 3 s. 14 to 16 moves and a band of 1 to 3
  moves left for the good bot put the end card at 38 to 41 s; 18 moves ran into the 45 s cap, and a 0.6 s bot pause
  left the end card only just over the 33 s floor.
- **tune.py bands:** good bot `[0.05, 0.25]` (share of moves left), careless `[-0.15, -0.02]` (share of the goal
  left). A level with an items goal moves in whole items: widen the careless band to `[-0.2, -0.02]`. Clear goals
  respond weakly to the careless knob (a careless player rarely plays near the ice): give it room (`lo: 0.1`).
- **Honest near-fail:** at the end the solver tries every swap on the final board; "1 MORE MOVE WOULD DO IT!" only
  when one would have met every goal.
- **Sound:** one sound per cascade step (pop pitched up by the step, or blast, or bomb); the runtime gap stops any
  name repeating faster than about 3 a second. The payoff ducks the music to 0.12 for 1.8 s; a blast to 0.25.

## QA bot pattern

- `qa()` exposes `hint` (the hand's swap, `from` and `to` in client px), `options` (every valid swap with its solver
  `score`, its top `row` and `good`), `busy` (a swap or cascade is playing), `movesLeft`, `goals` (`left`, `n`),
  `swaps`, `goodMoves`, `payoffAt`, `shuffles`, `bestSteps`, `progress` (0 until the first touch), `empty`, `cta`.
- `active`: 1.0 s after the board settles (a human pause), drags `hint.from` to `hint.to` (exercises the drag input).
- `fail`: 0.45 s after the board settles, taps two pieces (exercises the tap-tap input): a valid swap that is not
  good, picked by a fixed stride through the list, so it plays all over the board, blind to the goal. It plays every
  move and ends out of moves.
- `STORYBOARD`: hook, first swap, first special, first 3-step cascade, payoff, low moves, result, end card.
  `STORYBOARD_IDLE`: hook, still waiting at 6 s, end card.
- Events: `play`, `swap`, `badSwap`, `special`, `cascade`, `payoff`, `lowMoves`, `collect`, `shuffle`, `result`
  (with `margin`, `oneMore`, `left`), `endcard`. `window.__game.shuffle()` forces the reshuffle for a check.

## Asset map

Image rows use an instruction-editing image model; pick it with `recommend`. Prompts per slot: the preset's
`slots.md`.

| Element | Source |
| --- | --- |
| Backdrop | image edit of the clearest frame with the board, pieces and HUD removed; the middle kept quiet |
| Pieces, one per kind | one transparent sheet from two frames ("exactly the n pieces from the reference, one per cell"), cut by grid |
| Colour bomb, ice, chain, crate, jelly, item | the recording's own, one still each from the frame where it is clearest |
| Line and bomb specials | code overlays (stripes and arrows, a ring) and a glow on the kind's still |
| Board frame and cells | code, following the mask |
| HUD panels, MOVES, goal counts, timer, callouts, banners, beams, bolts, confetti | code |
| Hero | the game's character from a frame, or none |
| Logo | intake logo, keyed; or generated |
| Hand | shared hand, `PA.draw.hintHand` (drag loop) |
| SFX and music | sound-effect model: swap, bad, pop, special, blast, bomb, collect, shuffle, win, close; a 30 s music loop |

Record each slot's source frame (time stamp) in `notes.md`.

## Mistakes seen

- **A difficulty knob that cannot reach the goal.** Cascade luck alone barely moved the result: new pieces land at the
  top, far from the goal and the ice. The fix was a bias on the kinds the goals need now, on top of the luck.
- **Knobs leaking between the bots** (see Tuning): the player's class must be known from the first swap.
- **Timing in the rules.** A payoff window in seconds, and three tune runs in parallel that slowed the bots into the
  time cap, both made results unrepeatable. Rules count swaps; run tune.py one project at a time.
- **A payoff on the first swap.** "One swap clearing 22 is the payoff" fired on move 1 with six kinds and generous
  luck. It now only counts after the hold.
- **A blocker band that seals the board.** A full-width band of locked ice stops every fall below it: the cells there
  never refill and the bottom of the board goes dead. Leave open columns; diagonal slides feed the rest.
- **A careless bot that only plays the top rows** never touches ice in the middle, so its loss stayed the same at any
  knob. It now picks swaps all over the board.
- **A glow that hides the piece.** An additive white glow on the colour bomb washed its rainbow out to a white disc;
  the colour bomb's glow is weaker than the others'.
- **No sheets.** Nothing in this genre needs a sprite sheet: every motion is a tween on a still.
