# Tower defense preset: asset slots

Every slot is in `assets/manifest.json` and named in `config.json` (`images`, `sounds`). Make each one from the
client's recording (see the skill's `references/scenario-assets.md`): export the sharpest key frames, upload them,
and run an instruction-editing image model (pick it with `recommend`) with the frames as references. Add to every
prompt: "the frames are small and a little soft: redraw at full detail, same design". Write the frame(s) each slot was made
from in its manifest entry as `"from"` (and in `notes.md`): a network build refuses a slot without one, and
an element no frame shows is not in the game, so it leaves the level instead of getting a slot.

**Transparent sheets and cut-outs:** an image-edit model with a transparent background option; find it with `recommend` and confirm the option in `model_schema_get`. The plate is a plain edit (no transparency).

**Stills by default.** Towers, pads, projectiles, the goal, the helper and the HUD are always stills. Units are
stills too, drawn through `PA.actor` procedural motion (`step`, `bob`, `tilt`, `squash`). Only a unit that travels
for seconds and whose gait the viewer reads may get a sheet, and only when the build looks wrong without it
(`references/sprite-motion.md`, "Does it need a sheet?"). The slots marked **sheet: optional** below can take one.

Placeholders for every slot: `python3 $SKILL/scripts/preset_placeholders.py <project> --font <font>`.

## The plate

| Slot | File | Size | Prompt template |
| --- | --- | --- | --- |
| `bg` | `assets/raw/plate.png` | 1152 x 2048 | Edit of the clearest early frame: "REMOVE every enemy, tower, the objective, the helper, every effect and the whole HUD. KEEP the map, the path and all <n> build pads in place, every pad empty. Same camera, same colours, same lighting." |

After the plate: `python3 "$SKILL/scripts/preset_overlay.py" "$P"` writes `qa/overlay.jpg`, the plate with a labelled
grid in world units. Open it once, read each path's centre line off the grid (about 25 points, entry first, goal last)
into `config.paths[].points` and each pad's centre into `config.pads`, then run it again: the paths and pads are drawn
on the plate, so one look checks them. The plate drifts from the frame (pads by
up to 5 px, bends by 20 px): always re-measure on the plate, never on the frame.

## Units

| Slot | Max px | Sheet | Prompt template |
| --- | --- | --- | --- |
| `critterA`, `critterB` | 128 | optional | Transparent 2 x 1 sheet from frames <t1>, <t2>: "the exact <enemy> from the reference, seen <from the side, walking right>, two poses of one walk: legs apart, legs together. Same size in both cells, feet on one baseline, no ground, no shadow, no text." One still in both slots works too (procedural `bob` does the walk). |
| `boss` | 300 | optional | "The exact <boss> from frame <t>, front view at a slight high angle, standing, full body, transparent background." Its stomp is `step` + `bob` + `squash`. |
| more enemy types | 128 | optional | Same prompt per type; add a manifest entry and an `images` line. Without art yet, reuse a slot with `sprite.tint` (the variant does). |

A unit sheet replaces both stills: one `sheets` entry (for example `{"name": "critter", "src":
"assets/raw/critter_sheet.png", "grid": [4, 2], "rows": [{"anim": "walk", "view": "r"}, {"anim": "walk", "view":
"d"}]}`), then `"sprite": {"sheet": "critter"}` on the enemy type. The prompt is in `sprite-motion.md` (enemies
coming at the camera: `d` walk, plus `r` when they turn on a path; 2 to 4 frames).

## Towers (stills, never sheets)

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `<tower>1`, `<tower>2` | 200 / 230 | Transparent sheet from frames <t1>, <t2>: "the <tower> from the reference WITHOUT its round build pad, level 1; and its upgrade, level 2: the same tower, taller, with gold trim. Both facing right." Level 2 is a design: the recording rarely shows it. Cut tower sheets by grid (`"grid": [2, 1], "cell": n, "alpha_floor": 60` per image), not by `blob`: the glow of a level-2 tower joins neighbouring cells into one blob. |
| `cannonUp1`, `cannonUp2` | 200 / 230 | Optional second view for a turret that aims: 2 x 1 sheet, references `cannon1` + `cannon2` side by side: "the same cannons seen three-quarter from behind, muzzle up and to the right". Without these slots, delete `sprite.up` in the config and the `4b-tower-angles` frame in `qa_bot.py`'s `STORYBOARD`. |

Muzzle points (`sprite.muzzle`, `muzzleUp`) are fractions of the sprite (x from the left, y from the top) where the
shot starts; read them off the still. Projectiles, range rings, price tags, up arrows, slow bubbles, chain bolts and
beams are code.

## Objective, helper, HUD

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `goal` | 320 | "The <objective> from frame <t>, front view, full, transparent background." |
| `helper`, `helperSad` | 220 | "The <helper character> from frame <t>, happy, transparent background"; the sad one is an edit of the happy one: "the same character, worried". Leave `helper: null` in the config when the game has none. |
| `coin`, `heart` | 64 | Crops of the HUD frame (`"crop"`, `"mask": "ellipse"`), about 45 px, no baked numbers. |
| `logo` | 560 | The client's logo (`intake/logo.png`, `"key": true`). **No logo supplied:** generate one ("the game's name as a chunky game logo in the recording's style, transparent background", a frame as style reference), point the slot's `src` at `assets/raw/logo.png` and remove `key` and `key_tol`: a generated transparent logo needs no keying, and keying cuts lines through its letters. |

## Sound and font

| Slot | Length | Prompt template |
| --- | --- | --- |
| `shot` | 0.3 s | "a short soft <cannon pop / bubble blow / zap>, game UI, no reverb tail" (pitched per tower in code) |
| `pop` | 0.35 s | "<enemy> defeated, cartoon pop" |
| `build`, `upgrade` | 0.7 s, 1.0 s | "tower placed, chunky thud with sparkle"; "level up chime" |
| `boss`, `hit` | 1.5 s, 0.45 s | "giant footstep stomp with low roar"; "the objective takes a hit, dull thud" |
| `win`, `close` | 2.0 s, 1.5 s | "short victory fanfare"; "so close, descending sting". Boost quiet takes with `boost_db`. |
| `music` | 30 s loop | "<mood of the recording> loop, starts at full energy on the first beat, no intro, no outro" |
| `font` | | an OFL font from the skill's `assets/fonts/` near the recording's HUD, subset by prep_assets |
