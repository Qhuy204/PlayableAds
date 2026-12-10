# Crowd runner preset: asset slots

Every slot is in `assets/manifest.json` and named in `config.json` (`images`, `sounds`). Make each one from the
client's recording (see the skill's `references/scenario-assets.md`): export the sharpest key frames, upload them,
and run an instruction-editing image model (pick it with `recommend`) with the frames as references. Write the frame(s) each slot was made
from in its manifest entry as `"from"` (and in `notes.md`): a network build refuses a slot without one, and
an element no frame shows is not in the game, so it leaves the level instead of getting a slot.

**Stills by default.** Units are a still or at most a 2-frame run, drawn through `PA.actor` (`step`, `bob`). Gates,
cards, icons and obstacles are stills; barrels and saws spin with `rotate`. A crowd's units are small and many: a
sheet is optional, never required (`references/sprite-motion.md`: "Runner seen from behind: `u` run, 2 to 4
frames"). The slots marked **sheet: optional** can take one.

Placeholders for every slot: `python3 $SKILL/scripts/preset_placeholders.py <project> --font <font>`.

## The plate

| Slot | File | Size | Prompt template |
| --- | --- | --- | --- |
| `bg` | `assets/raw/plate.png` | 1152 x 2048 | Edit of the screenshot or the clearest frame: "REMOVE the crowd, every gate, every enemy, the count bubbles, background characters and the whole HUD (name each element and where it is). KEEP the sky, the scenery, the goal and the empty runway exactly the same." |

Then measure the projection on the plate: the horizon `y`, and the runway's half-width at two depths, into
`config.world` (`horizon`, `kz`, `halfW`, `skew`, `skewY`). Check with one storyboard frame that the gates sit on the
runway edges.

## Units and enemies

| Slot | Max px | Sheet | Prompt template |
| --- | --- | --- | --- |
| `run1`, `run2` | 160 | optional | One transparent 3 x 2 sheet from the screenshot (cut by blobs, never by grid): "cell 1: the unit seen from behind, running, left leg forward; cell 2: the same, right leg forward; ...". One still in both slots works too (`bob` does the run). |
| `cheer` | 300 | no | Same sheet, "the unit seen from the front, cheering, arms up". It is the waiting pose and the end-card hero. |
| `enemy` | 160 | optional | Same sheet, "the enemy unit seen from the front, walking toward the viewer". Walkers, enemy crowds and the castle army all use it. |
| a skin (`units.skins.<id>`) | 160 | optional | "the same unit in <skin>", one still or two; named in an icon gate `{"give": {"skin": id}}`. |
| a hero (`units.heroes.<id>`) | 220 | optional | "the <hero character>, seen from behind, running". Without it the hero is the unit drawn bigger. |

A 2-frame run as a sheet: one `sheets` entry (`{"name": "runner", "src": "assets/raw/runner_sheet.png", "grid":
[2, 1], "rows": [{"anim": "run", "view": "u"}]}`) and `"sprite": {"sheet": "runner"}` in `config.units`.

## Gates, cards, icons

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `gateGood`, `gateBad` | 400 | Same sheet as the units: "a BLANK <blue / red> gate panel, no numbers, no text". The engine draws `+10`, `x2`, `÷2` in the HUD font. |
| `gateIcon`, `card` (optional) | 400 | "a blank <gold> panel for an item gate"; "a blank pick-one card". Without them icon gates and choices use the gate panels. |
| weapon / hero icons (optional) | 200 | "the <sword> icon from the recording, transparent". Named in `weapons.<id>.icon` or `units.heroes.<id>.icon`; needed by every icon gate the level has. |

## Obstacles (only the ones the recording shows; each needs its art)

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `barrel` | 240 | "the rolling <barrel / boulder / log> from frame <t>, seen from the front, round, transparent". Spins with `rotate`. |
| `saw` | 260 | "the spinning <saw / blade> from frame <t>, face-on, transparent". |
| `wall` | 400 | "a <brick wall> segment from frame <t>, front view, wide, transparent". |
| `gap` | 400 | "the hole in the runway from frame <t>, seen from the camera, wide": fitted into the gap's span. |
| `boss` | 420 | "the <boss> waiting at the end, front view, full body, transparent". For the `boss` ending; without it the enemy unit is drawn big. |

Add an optional slot with one manifest entry and one `images` line in `config.json`, and name it in
`config.obstacles` (or `ending.image` for the boss).

## HUD, sound, font

| Slot | Length / px | Prompt template |
| --- | --- | --- |
| `coin`, `flag` | 96 | Crops of the screenshot HUD (`"crop"`, `"mask": "ellipse"` or `"key"`); redraw every baked number in code. |
| `logo` | 560 | The client's logo (`intake/logo.png`, `"key": true`). **No logo supplied:** generate one (transparent background, a frame as style reference), point `src` at `assets/raw/logo.png` and remove `key` and `key_tol`: keying cuts lines through its letters. |
| `good`, `bad`, `pop` | 0.8, 0.8, 0.35 s | "positive gate chime"; "negative gate buzz"; "unit added pop" |
| `clash` | 1.5 s | "cartoon crowd brawl, puffs and thuds" (repeats every 1.5 s through the clash; compress quiet takes) |
| `win`, `fail` | 2.0, 1.5 s | "level complete fanfare"; "so close sting" (`boost_db` for quiet takes) |
| `music` | 30 s loop | "<mood> loop, starts at full energy on the first beat, no intro, no outro" |
| `font` | | an OFL font from the skill's `assets/fonts/`; keep `÷` in the subset text |
