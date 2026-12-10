# Lane shooter preset: asset slots

Every slot is in `assets/manifest.json` and named in `config.json` (`images`, `sounds`). Make each one from the
client's recording (see the skill's `references/scenario-assets.md`): export the sharpest key frames, upload them,
and run an instruction-editing image model (pick it with `recommend`) with the frames as references. Write the frame(s) each slot was made
from in its manifest entry as `"from"` (and in `notes.md`): a network build refuses a slot without one, and
an element no frame shows is not in the game, so it leaves the level instead of getting a slot.

**Stills by default.** Units and enemies are a still or two, drawn through `PA.actor` (`step`, `bob`). Guns, shots,
gates, crates, barrels and walls are stills (shots may be code); rockets turn with `rotate`. A sheet is optional, never
required (`references/sprite-motion.md`, "Does it need a sheet?"): only a unit type that travels on screen for
seconds and whose gait shows earns one. The slots marked **sheet: optional** can take one.

Twelve or more pieces: ask for two transparent sheets (characters, props) rather than one; cells come out cleaner.
Cut them by alpha blobs, never by grid.

Placeholders for every slot: `python3 $SKILL/scripts/preset_placeholders.py <project> --font <font>`.

## The plate

| Slot | File | Size | Prompt template |
| --- | --- | --- | --- |
| `bg` | `assets/raw/plate.png` | 1152 x 2048 | Edit of the screenshot or the clearest frame: "REMOVE every unit, every shot, every count bubble, every gate with its posts, every enemy, every crate, then the whole HUD (name each element and where it is). KEEP the same camera, the same framing, the sky, the scenery and the empty road; continue the road's edge lines." |

Then measure the projection on the plate: the horizon `y`, and the road's half-width at two depths, into
`config.world` (`horizon`, `kz`, `halfW`; `skew` and `skewY` for a road that leans). Static edge dashes the engine
redraws scrolling: paint them out of the plate (OpenCV inpainting by colour inside the road's edge band). Check with
one storyboard frame that the gates span the road.

## Squad, enemies, boss

| Slot | Max px | Sheet | Prompt template |
| --- | --- | --- | --- |
| `unit1`, `unit2` | 130 | optional (`u` run) | Character sheet: "cell 1: the unit seen from behind, running, holding its gun, left foot forward; cell 2: the same, right foot forward". One still in both slots works too (`bob` does the run). |
| `cheer` | 300 | no | Same sheet: "the unit seen from the front, cheering, arms up". The win pose and the end-card hero. |
| `enemy1`, `enemy2` | 140, 160 | optional (`d` walk) | Same sheet: "the <enemy> seen from the front, walking toward the viewer"; enemy2 "the bigger <brute>". Every enemy type names one in `sprite` (types may share a still at another `size`). |
| `boss` | 420 | optional (`d` walk) | Same sheet: "the <boss> from frame <t>, front view, full body, walking toward the viewer". The `boss` ending's type. |
| a gun (`squad.gun`, `weapons.<id>.gun`, optional) | 80 | no | Prop sheet: "the <blaster> the units hold, side view". Without it the gun is part of the unit still. |

A 2-frame run as a sheet: one `sheets` entry (`{"name": "squad", "src": "assets/raw/squad_sheet.png", "grid":
[2, 1], "rows": [{"anim": "run", "view": "u"}]}`) and `"sprite": {"sheet": "squad"}` in `config.squad`. An enemy walk
toward the camera: `"rows": [{"anim": "walk", "view": "d"}]` and `"sprite": {"sheet": "<name>"}` in its type.

## Gates, crates, props

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `gateGood`, `gateBad` | 340 | Prop sheet: "a <blue / red> gate panel with completely blank glass, NO text and NO numbers". The engine draws `+5`, `x2`, `SPREAD` in the HUD font and raises them as they are shot. |
| `card` (optional) | 340 | "a blank pick-one card". Without it a `choice` row uses the gate panels. |
| `crate` | 150 | "the weapon crate from frame <t>, closed, front view". The upgrade's label (and `icon`) is drawn over it. |
| upgrade icons (optional) | 120 | "the <spread / rapid / rockets> icon from the crate, transparent". Named in `upgrades.<id>.icon`. |
| `rocket` | 90 | "the rocket from frame <t>, pointing up, transparent". Any weapon's `image`; without one, bolts are code-drawn streaks and rockets a code capsule. |
| `barrel`, `wall`, a fort (optional) | 150, 400, 600 | "the explosive barrel"; "a <brick wall> segment, front view, wide"; "the <fort gate> across the road" (`ending.image` for `wallBreak`, else `wall`). Needed only when the level has them, and then always. |

Add an optional slot with one manifest entry and one `images` line in `config.json`, then name it in
`config.obstacles`, a weapon's `image`, an upgrade's `icon` or `ending.image`.

## HUD, sound, font

| Slot | Length / px | Prompt template |
| --- | --- | --- |
| `coin`, `flag` | 96 | Crops of the screenshot HUD (`"crop"`, `"mask": "ellipse"` or `"key"`); redraw every baked number in code. `flag` sits at the end of the progress bar and on the finish line. |
| `logo` | 560 | The client's logo (`intake/logo.png`, `"key": true`; pad before trimming so the glow is kept). **No logo supplied:** generate one (transparent background, a frame as style reference), point `src` at `assets/raw/logo.png` and remove `key` and `key_tol`: keying cuts lines through its letters. |
| `shot`, `pop` | 0.25, 0.32 s | "short blaster shot"; "enemy pop". The runtime plays a sound at most about 3 times a second. |
| `good`, `bad`, `pickup` | 0.8, 0.7, 0.9 s | "positive gate chime"; "negative gate buzz"; "weapon pickup power-up" |
| `boom`, `boss` | 0.8, 1.6 s | "rocket explosion"; "<boss> stomp and roar" (also the wall's and the final stretch's entrance) |
| `win`, `fail` | 2.0, 1.5 s | "level complete fanfare"; "so close sting" (`boost_db` for quiet takes) |
| `music` | 30 s loop | "<mood> loop, starts at full energy on the first beat, no intro, no outro" |
| `font` | | an OFL font from the skill's `assets/fonts/`; keep `÷` in the subset text |
