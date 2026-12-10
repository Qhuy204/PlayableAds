# Lane battle preset: asset slots

Every slot is named in `config.json` (`images`, `sounds`). Make each one from the client's recording
(`references/scenario-assets.md`): export the sharpest key frames, upload them, and run an
instruction-editing image model (pick it with `recommend`) with the frames as references. Add to every
prompt: "the frames are small and a little soft: redraw at full detail, same design". Record the source
frame of every slot in `notes.md`.

## The plate

| Slot | File | Size | Prompt template |
| --- | --- | --- | --- |
| `bg` | `assets/raw/plate.png` | 1152 x 2048 (`side`: 2048 x 1152); the manifest fits it to 1280 on the long side | Edit of the clearest early frame: "REMOVE every unit, every tower, every effect, the card tray and the whole HUD. KEEP the ground, the river, both bridges and the empty tower pads in place. Same camera, same colours, same lighting." |

After the plate, measure on the plate (never on the frame): the river line, each bridge's x, each tower
pad's centre, the field rectangle and the line where the player's half starts.

## Towers (stills)

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `towerMySide`, `towerOppSide` | 200 | Transparent 2 x 1 sheet from frame <t>: "the side tower from the reference, WITHOUT its pad: left in the player's colour, right in the opponent's colour. Same design, same size." |
| `towerMyMain`, `towerOppMain` | 260 | The same for the main tower. |
| `rubbleSide`, `rubbleMain` | 200 / 260 | "the same towers destroyed: a low pile of rubble on the pad, no flag." Only add damage states the recording shows. |
| `baseMine`, `baseOpp` | 320 | (`tug-of-war`) "the player's base / the opponent's base from frame <t>, side view, full, transparent background." |

## Units

Each unit type gets a sheet (preferred) or two stills plus `legSwap` (`references/archetype-lane-battle.md`,
"Unit motion").

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `<unit>` sheet | 128 a cell | One image edit, the unit cut out of the clearest frame as the reference: "Transparent 2 x 2 sheet of the exact <unit> from the reference. Row 1: seen from behind, running away from the camera; row 2: seen from the front, running toward the camera. In each row, two frames of one run: left leg forward, right leg forward. Same body, same size, feet on one baseline; only the legs and a tiny body bob change. No ground, no shadow, no text, no lines between cells." Manifest: `{"name": "<unit>", "grid": [2, 2], "rows": [{"anim": "walk", "view": "u"}, {"anim": "walk", "view": "d"}]}`. Side camera: one row, `"view": "r"`. |
| `<unit>Back`, `<unit>Front` | 128 | Without a sheet: "the exact <unit>, seen from behind (from the front), standing with legs slightly apart, full body, transparent background". Legs apart matters: `legSwap` splits the leg band down the middle. |

Units look the same for both sides; the HP bar and the ring under each unit, in the side's colour, tell
them apart. The player's units use the back row, the opponent's the front row.

How the engine finds a unit's art: `sprite.sheet` (a prep_assets sheet of that name) when the manifest
builds one; otherwise the stills `<sheet>Back` and `<sheet>Front` (the manifest's placeholders use these
names, so a unit can start on stills and move to a sheet later with no config change); or
`sprite.images` `{u, d}` named outright. On the side camera a still `r` is used when given, else the back
still walks right and the front still walks left. Stills always walk with the leg swap (`motion.legSwap`).

## Cards, spell, HUD

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `card<Name>` | 150 | "The <unit> card from the tray frame <t>, portrait, its frame and art only, WITHOUT the cost badge", one per card. The cost badge, the grey unaffordable state and the "next" card are code. |
| `blast` | 160 | "a round fiery projectile, top view, transparent background". The ring, flash and debris are code. |
| `energy`, `score` | 64 | Crops of the HUD frame (`"crop"`, `"mask": "ellipse"`), about 45 px, no baked numbers. |
| `logo` | 560 | The client's logo (`intake/logo.png`, `"key": true`). **No logo supplied:** generate one (transparent background, a frame as style reference), point `src` at `assets/raw/logo.png` and remove `key` and `key_tol`: keying cuts lines through its letters. |

## Sound and font

| Slot | Length | Prompt template |
| --- | --- | --- |
| `pick`, `drop` | 0.3 s, 0.5 s | "card picked up, soft paper flick"; "unit lands, chunky thud with a small dust puff" |
| `hit`, `arrow` | 0.35 s | "sword hit on armour"; "arrow released" |
| `blast` | 1.0 s | "fireball impact, short boom" |
| `towerHit`, `towerFall` | 0.4 s, 1.8 s | "stone tower takes a hit"; "stone tower collapses, rumble" |
| `score`, `double` | 0.8 s, 1.2 s | "reward chime"; "energy surge sting" |
| `win`, `close` | 2.0 s, 1.5 s | "short victory fanfare"; "so close, descending sting" |
| `music` | 30 s loop | "<mood of the recording> battle loop, starts at full energy on the first beat, no intro, no outro" |
| `font` | | an OFL font from the skill's `assets/fonts/` near the recording's HUD, subset by prep_assets |
