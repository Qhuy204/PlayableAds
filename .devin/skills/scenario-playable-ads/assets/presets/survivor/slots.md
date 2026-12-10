# Survivor preset: asset slots

Every slot is in `assets/manifest.json` and named in `config.json` (`images`, `sounds`). Make each one from the
client's recording (see the skill's `references/scenario-assets.md`): export the sharpest key frames, upload them,
and run an instruction-editing image model (pick it with `recommend`) with the frames as references. Add to every
prompt: "the frames are small and a little soft: redraw at full detail, same design". Write the frame(s) each slot was made
from in its manifest entry as `"from"` (and in `notes.md`): a network build refuses a slot without one, and
an element no frame shows is not in the game, so it leaves the level instead of getting a slot.

**Stills by default.** Enemies, the boss, pickups, projectiles, drones and icons are stills, drawn through `PA.actor`
procedural motion (`step`, `bob`, `tilt`, `squash`); a swarm is too many and too small for anyone to read a gait.
The hero is the one unit that may get a walk sheet: it travels on screen the whole ad and the viewer watches it. Make
the sheet only when the still looks wrong in the build (`references/sprite-motion.md`, "Does it need a sheet?").

Placeholders for every slot: `python3 $SKILL/scripts/preset_placeholders.py <project> --font <font>`.

## The plate and the arena

| Slot | File | Size | Prompt template |
| --- | --- | --- | --- |
| `bg` | `assets/raw/plate.png` | 1152 x 2048 | Edit of the clearest early frame: "REMOVE the hero, every enemy, gem, pickup, effect, number, bar and the whole HUD. KEEP the floor, the walls and the decor around it. Same camera, same framing, same colours; fill where characters stood with matching floor. Nothing on the floor." |

After the plate: trace the walkable floor's outline over a plate overlay (15 to 20 points, clockwise) into
`config.arena.points`, in world units (plate px x `world.w` / plate width; the example's world is 1080 x 1920 over a
720 x 1280 plate). Set `arena.center` inside it. Unclamped units walk over grass, cliffs and ruins, so trace the floor
the recording's units stay on, not the whole picture.

## Hero

| Slot | Max px | Sheet | Prompt template |
| --- | --- | --- | --- |
| `hero` | 230 | optional | "The exact hero from frame <t>, three-quarter view from above, facing right, standing with the weapon ready, full body, transparent background, no shadow." It is also the end-card hero. |

The optional walk: one image edit at 2048 x 1024, references the `hero` still and the frame: "4 x 2 grid of eight
equal cells: top row a 4-frame walk cycle seen front-right (three-quarter from above), bottom row the same walk seen
back-right; same size in every cell, feet on one baseline per row, transparent background". Then one manifest entry,

```json
"sheets": [{"name": "hero", "src": "assets/raw/hero_walk.png", "grid": [4, 2],
            "rows": [{"anim": "walk", "view": "dr"}, {"anim": "walk", "view": "ur"}], "height": 230}]
```

and `"sprite": {"sheet": "hero", "image": "hero", "motion": {"step": 26}}` on `hero` in the config. The left
diagonals are mirrors; frames step with distance (26 px), so the feet do not slide. Look at
`assets/raw/hero_sheet_check.png` once.

## Enemies and boss (stills)

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `critterA`, `critterB` | 120 | Transparent 2 x 1 sheet from frame <t>: "the exact <critter> from the reference, three-quarter view from above, facing right, two poses of one crawl. Same size in both cells, no ground, no shadow, no text." One still in both slots works too. |
| `spitter` | 130 | The same prompt for the ranged enemy; its shots are code-drawn orbs (`ranged.color`) unless `ranged.image` names a still. |
| `boss` | 340 | "The exact <boss> from frame <t>, three-quarter view from above, facing right, full body, transparent background." Its stomp is `step` + `bob` + `squash`; the charge lane, the wind-up shake and the stars are code. |
| more enemy types | 120 | Same prompt per type; add a manifest entry and an `images` line. Without art yet, reuse a slot with `sprite.tint` (the variant does). |

Ask for all the small stills in one transparent 3 x 2 sheet ("one isolated element centred in each cell") and cut
them with `grid` + `cell`; add `"alpha_floor": 60` when the model adds glow halos.

## Pickups, icons, logo

| Slot | Max px | Prompt template |
| --- | --- | --- |
| `gem` | 64 | From the same sheet: "the XP gem, small, transparent background". Gems are drawn about 40 px. |
| `heart`, `magnet` | 72 | The heal and magnet drops, the same way. Only needed when `pickups.heal` / `pickups.magnet` are on. |
| `iconBlaster`, `iconSpread`, `iconOrbit`, `iconRapid`, `iconRocket`, `iconChain`, `iconCone`, `iconNova`, `iconBoots`, `iconHeart` | 112 | Crops of the recording's weapon and card icons (`"crop"`). A weapon's `icon` shows in the HUD slots and on its card. A card or weapon the recording never shows is not in the game: leave it out of `levels`, do not invent an icon. |
| `logo` | 560 | The client's logo (`intake/logo.png`, `"key": true`). **No logo supplied:** generate one (transparent background, a frame as style reference), point `src` at `assets/raw/logo.png` and remove `key` and `key_tol`: keying cuts lines through its letters. |

Bolts, rockets, drones, chain lightning, flames, pulse rings, the nova ring, bars, cards, damage numbers and the
hint hand are code. A weapon may name a still instead (`image` on `single` or `orbit`).

## Sound and font

| Slot | Length | Prompt template |
| --- | --- | --- |
| `pop` | 0.4 s | "<enemy> defeated, small crystal pop" (plays on kills, never faster than `soundGap`) |
| `gem` | 0.35 s | "XP gem pickup, bright tick" (pitched up with the combo) |
| `levelup` | 1.6 s | "level up chime, instant onset" |
| `nova` | 2.4 s | "huge energy shockwave burst" (also the boss's fall, pitched up) |
| `roar` | 1.8 s | "<boss> roar, early peak" |
| `hit` | 0.45 s | "hero takes a heavy hit, dull thud" |
| `win`, `close` | 2.0 s, 1.5 s | "short victory fanfare"; "so close, descending sting". Boost quiet takes with `boost_db`. |
| `shot` | 0.3 s | optional, only for a weapon with `sound: "shot"`; the source build removed its blaster sound as annoying |
| `music` | 30 s loop | "<mood of the recording> loop, starts at full energy on the first beat, no intro, no outro" |
| `font` | | an OFL font from the skill's `assets/fonts/` near the recording's HUD, subset by prep_assets |
