# Match-3 preset: asset slots

Every slot is in `assets/manifest.json` and named in `config.json` (`images`, `sounds`, `pieces.kinds[].image`). Make
each one from the client's recording (see the skill's `references/scenario-assets.md`): export the sharpest key
frames, upload them, and run an instruction-editing image model (pick it with `recommend`) with the frames as
references. Add to every prompt: "the frames are small and a little soft: redraw at full detail, same design". Record
the source frame of every slot in `notes.md`.

**Stills only, never sheets.** Pieces, specials, blockers and items are tapped, swapped, dropped and popped: every
motion is a tween (swap slide, fall with a small bounce, pop, special glow, the colour bomb's spin). See
`references/sprite-motion.md`, "Does it need a sheet?".

**Original IP.** Use the client's own pieces from the recording. Never redraw a famous leader's candies, jewels,
fruit or cookies, its board frame, its mascot, or its booster art and names (see `references/archetype-match3.md`).

Placeholders for every slot: `python3 $SKILL/scripts/preset_placeholders.py <project> --font <font>`. Each kind
gets its own colour and its own outline shape, so the kinds read apart without colour too; keep that in the real art.

## Backdrop

| Slot | File | Size | Prompt template |
| --- | --- | --- | --- |
| `bg` | `assets/raw/plate.png` | 1152 x 2048 | Edit of the clearest frame: "REMOVE the board, every piece, every blocker and the whole HUD. KEEP the scene behind the board (sky, room, landscape), same colours and lighting; the middle of the image must be quiet." The board's frame and cells are code (`colors.board`, `cellA`, `cellB`): a board image never lines up with a config's mask. |

## Pieces (one still per kind, transparent)

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `red` ... `orange` (the level's kinds) | 128 | One transparent sheet from frames <t1>, <t2>: "exactly the <n> game pieces from the reference, one per cell, front view, centred, same size, no board, no shadow, no glow, no text." Cut by grid (`"grid": [n, 1], "cell": k` per kind). Rename the slots and `pieces.kinds` to the game's own pieces; `key` letters feed `board.layout` and `refill.queue`. |
| `colorBomb` | 128 | "The <colour bomb / rainbow piece> from frame <t>, front view, transparent background." When the recording shows no 5-match special, set `specials.color: false` and `payoff.plant: false`: the payoff is then a big combo or a long cascade (`payoff.minClear`). |

Line and bomb specials are the kind's still with a code overlay (stripes and arrows, a ring) and a glow. When the
recording shows them with their own art, that is a code change in `drawSpecial()`.

## Blockers and items (stills, transparent)

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `ice` | 128 | "The <ice / frost / glass> cover from frame <t>, one cell, semi-transparent, front view." Drawn over its piece; its layers show as opacity and a number. |
| `chain` | 128 | "The <chain / rope / lock> from frame <t>, crossing one cell, transparent background." |
| `crate` | 128 | "The <crate / stone / box> blocker from frame <t>, one cell, front view." |
| `jelly` | 128 | "The <jelly / carpet / tile> under the pieces from frame <t>, one flat cell." |
| `item` | 128 | "The <item to bring down> from frame <t>, front view, transparent background." |
| `star` | 96 | The score-goal icon: a HUD crop (`"crop"`, `"mask": "ellipse"`), no baked numbers. |

## HUD, hero, logo

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `hero` | 300 | The game's own character from frame <t>, happy, transparent background. Leave it out (and its `images` entry) when the game has none: the end card then shows a pyramid of the level's pieces. |
| `logo` | 560 | The client's logo (`intake/logo.png`, `"key": true`). **No logo supplied:** generate one ("the game's name as a chunky game logo in the recording's style, transparent background", a frame as style reference), point the slot's `src` at `assets/raw/logo.png` and remove `key` and `key_tol`. |

## Sound and font

| Slot | Length | Prompt template |
| --- | --- | --- |
| `swap` | 0.25 s | "a soft whoosh, two pieces trading places, game UI" |
| `bad` | 0.45 s | "a soft bonk, an illegal move, not harsh" |
| `pop` | 0.35 s | "<pieces> clearing, bright cartoon pop" (pitched up per cascade step in code: one per step) |
| `special`, `blast` | 0.8 s each | "a sparkling power-up chime"; "a line blast, a quick zap sweeping across" |
| `bomb` | 1.4 s | "a big rainbow explosion with a shimmer tail" (the payoff; boost quiet takes with `boost_db`) |
| `collect`, `shuffle` | 0.7 s each | "an item collected, a happy plink"; "cards shuffling, quick swoosh" |
| `win`, `close` | 2.0 s, 1.5 s | "short victory fanfare"; "so close, a descending sting" |
| `music` | 30 s loop | "<mood of the recording> puzzle loop, starts at full energy on the first beat, no intro, no outro" |
| `font` | | an OFL font from the skill's `assets/fonts/` near the recording's HUD, subset by prep_assets |
