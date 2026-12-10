# Genre picker

What the user picks is **what their game is**. The pipeline then derives two more things:

| Axis                       | Set by                                              | Decides                                                                                                                                                                   |
| -------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Genre** (family → genre) | the user, from the picker below                     | which archetype guide to follow, the payoff, the asset list                                                                                                               |
| **Ad verb**                | the archetype guide (the one input the viewer uses) | controls, hint hand, QA bot actions                                                                                                                                       |
| **Product model**          | the user (or inferred from the recording)           | fidelity: _hypercasual_ one verb; _hybrid-casual_ and _casual_ one verb plus one meta beat (a level-up card, a coin counter); _midcore_ a faithful slice of the real loop |

Most market lists mix these up (a "runner" is a genre, "swipe" is a control, "merge" is a mechanic).
Keep them apart: two games in the same genre can need different ad verbs, and the same verb serves
many genres.

The fidelity rule: the further the playable drifts from the real game, the more of the installs it
brings leave on day 1. Midcore studios usually want the faithful slice.

## The picker (7 families, 27 genres, plus Other)

Status: **built** = a guide written from one build that passed the 19 base QA checks; **nearest** =
no guide yet, start from the named guide and expect design work; **new guide** = nothing close.

### 1. Action & Shooting: aim at threats and survive

| Genre id           | What it is                                              | Ad verb                    | Signature payoff                    | Status → guide                          |
| ------------------ | ------------------------------------------------------- | -------------------------- | ----------------------------------- | --------------------------------------- |
| `survivor-shooter` | free-moving hero, auto-fire, swarms, level-up cards     | tap to move (point-and-go) | ultimate wipes the screen           | **built** → `archetype-survivor.md`     |
| `lane-shooter`     | squad at the bottom, threats and gates come down a road | drag left/right            | the big squad mows down a huge wave | **built** → `archetype-lane-shooter.md` |
| `vertical-shmup`   | plane/ship flies up a scrolling sky, bullet patterns    | drag to move               | screen-filling weapon power-up      | nearest → lane shooter                  |
| `arena-brawler`    | hero on a hazard arena (falling tiles, bumpers)         | drag to move               | knock-out combo                     | nearest → survivor                      |

### 2. Runners & Crowds: keep moving, grow the group

| Genre id       | What it is                                              | Ad verb                 | Signature payoff                  | Status → guide                                              |
| -------------- | ------------------------------------------------------- | ----------------------- | --------------------------------- | ----------------------------------------------------------- |
| `crowd-runner` | crowd runs a track through math gates to a clash        | drag left/right         | crowd clash at the goal           | **built** → `archetype-crowd-runner.md`                     |
| `dodge-runner` | endless lanes or a river; dodge, collect, jump          | swipe / drag left-right | near-miss streak, speed burst     | nearest → crowd runner                                      |
| `crowd-gather` | walk a city, recruit idle people into your crowd        | drag to move            | your crowd swallows a rival's     | nearest → crowd runner (count logic) + survivor (free move) |
| `eat-and-grow` | eat smaller things to get bigger (hole, blob, creature) | drag to move            | grow past the boss and swallow it | nearest → survivor (free move)                              |

### 3. Puzzle: think, then one satisfying move

| Genre id         | What it is                                                | Ad verb                | Signature payoff                                                            | Status → guide                                                            |
| ---------------- | --------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `sort-puzzle`    | balls, liquids, screws, cars into matching containers     | tap source, tap target | container pops complete; one-slot-left near-fail                            | **built** → `archetype-sort.md`                                           |
| `conveyor-color` | color shooters ride a loop and paint/clear matching cells | tap to dispatch        | picture completes and comes alive                                           | **built** → `archetype-paint-train.md` (read its original-IP rules first) |
| `match-tile`     | match-3 or triple tile match                              | swap / tap             | cascade combo, board clear                                                  | match-3 **built** → `archetype-match3.md` (preset `match3`); triple tile: nearest → sort |
| `pin-pull`       | pull pins in order to save the hero / route the treasure  | tap or swipe a pin     | the treasure pours into the cart; a wrong pin is the player's own fail-bait | **built** → `archetype-pin-pull.md`                                       |
| `tilt-maze`      | roll a ball through a maze into the hole                  | drag to tilt           | last-second drop into the hole                                              | new guide                                                                 |

### 4. Merge, Build & Simulate: watch something grow or get restored

| Genre id           | What it is                                                                                           | Ad verb                    | Signature payoff                                                    | Status → guide                              |
| ------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------- | ------------------------------------------- |
| `merge`            | merge-2 chain on a board                                                                             | drag onto twin             | legendary unlock                                                    | **built** → `archetype-merge.md`            |
| `idle-tycoon`      | tap to collect, buy upgrades, numbers go up                                                          | tap                        | visible building upgrade, money burst                               | nearest → merge (progression + coins)       |
| `idle-arcade`      | walk a worker around: collect, carry a stack, feed a machine, serve a customer queue, buy automation | tap to move (point-and-go) | automation kicks in (conveyor, hired helper) and a new area unlocks | **built** → `archetype-idle-arcade.md`      |
| `makeover-restore` | clean, repair, decorate a car, house, pet                                                            | drag / rub                 | before/after reveal                                                 | new guide                                   |
| `base-builder`     | build and defend a camp or kingdom (4X lite)                                                         | tap to build               | first raid repelled                                                 | nearest → merge (build) + survivor (combat) |

### 5. Strategy & Battles: place units, plan, win the clash

| Genre id        | What it is                               | Ad verb                                    | Signature payoff           | Status → guide                           |
| --------------- | ---------------------------------------- | ------------------------------------------ | -------------------------- | ---------------------------------------- |
| `tower-defense` | place towers along a path against waves  | tap a pad to build, tap a tower to upgrade | the boss held at the gate  | **built** → `archetype-tower-defense.md` |
| `grid-lane-defense` | defenders placed on a grid of cells, enemies walk straight rows | tap a cell to place, tap to collect the resource | the last row held as the big wave hits | nearest → tower defense (one straight path per row; `input` and row attack parts) |
| `lane-battle`   | both sides drop units that walk lanes to the other side's towers; regenerating energy; a two-lane arena or one side-view lane | pick a card, drop it on your half | a tower falls in slow motion | **built** → `archetype-lane-battle.md` (preset: `assets/presets/lane-battle/`) |
| `card-battler`  | deck or auto-battler; one big combo turn | drag card to target                        | combo turn wipes the enemy | new guide                                |
| `army-clash`    | draw or drop units, armies collide       | drag to draw / drop                        | the big clash              | nearest → crowd runner (count clash)     |

### 6. Racing & Sports: speed, aim and timing

| Genre id          | What it is                                                                                                | Ad verb                                | Signature payoff                                                                                   | Status → guide                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `racing`          | time trial or race down a track: steer the bends, boost on the straights, beat the record (or the rivals) | drag left/right to steer, tap to boost | a boost / warp down the straight, then a new record at the line (with rivals: overtake into first) | **built** → `archetype-racing.md` (real 3D, see `3d-games.md`) |
| `aim-and-release` | archery, golf, basketball, bubble shooter                                                                 | drag back and release                  | one-shot trick (many targets, hole-in-one)                                                         | new guide                                                      |

### 7. Adventure, Story & Party: a character, a choice, a moment

| Genre id         | What it is                                                                                                    | Ad verb                                            | Signature payoff                                | Status → guide                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------- | ------------------------------------- |
| `platformer`     | side-view hero runs and jumps over ledges, spikes, switches and keys to a goal (often an on-screen ◀ ▶ A pad) | tap where to land, tap again in the air (air jump) | the level's goal moment, played with a flourish | **built** → `archetype-platformer.md` |
| `trap-adventure` | explorer dodges traps through a temple or dungeon                                                             | swipe / drag                                       | escape as the room collapses                    | nearest → dodge runner → crowd runner |
| `choice-story`   | pick 1 of 2 to 3 options, instant consequence                                                                    | tap an option                                      | the right choice transforms the scene           | new guide                             |
| `party-obstacle` | race a crowd of players through an obstacle course                                                            | drag to move                                       | first across the line among dozens              | nearest → crowd runner                |

### Other: not on the list

| Genre id | What it is                                    | Ad verb            | Signature payoff                              | Status → guide                              |
| -------- | --------------------------------------------- | ------------------ | --------------------------------------------- | ------------------------------------------- |
| `other`  | the user says the game fits none of the above | from the recording | from the recording and the user's description | follow [unknown-genre.md](unknown-genre.md) |

When the user picks **Other**, their own description of the game (`intake.json` →
`game_description`) is a first-class input. Read it before the recording. It names what they think
the core loop and the best moment are, and the recording confirms or corrects that. Build only what
the recording shows.

## What the recording must show

The genre is right only when the recording shows its core. List what every frame shows before picking (the
contact sheet from `footage.py sheet`), then hold it against this table. **A core element the recording does
not show means the genre is wrong:** pick the genre whose core the recording does show, or treat the game as
`other` ([unknown-genre.md](unknown-genre.md)). Elements beyond the core are optional: build only the ones the
recording shows, never one it does not. A genre with a preset lists core and optional in more detail in its
PRESET.md ("What the recording must show"); when the genre fits but the preset's logic needs something the
recording lacks, give the preset a part that works without it, or build from the template.

| Genre id | Core: the recording must show |
| --- | --- |
| `survivor-shooter` | a hero moved freely on a bounded floor; enemies that close in; weapons firing on their own; XP drops; a level-up card choice |
| `lane-shooter` | a squad at the bottom moved sideways, shooting forward on its own; threats and gates coming down a road |
| `vertical-shmup` | a ship moved by the finger; a scrolling sky; enemy bullet patterns; a weapon power-up |
| `arena-brawler` | a hero on a hazard arena; enemies or hazards that knock it off; the arena's edge |
| `crowd-runner` | a crowd running forward, steered sideways; math gates that change its count; a clash or goal at the end |
| `dodge-runner` | a runner moving forward on lanes or a river; obstacles to dodge; pickups |
| `crowd-gather` | a leader walking a map; idle people who join the crowd on touch; a rival crowd |
| `eat-and-grow` | a player that grows by swallowing smaller things; things of every size; a bigger target |
| `sort-puzzle` | containers; pieces (or liquid colours) moved from container to container; a full container that completes |
| `conveyor-color` | colour shooters on a loop; a picture of coloured cells they clear; dispatching a shooter by tap |
| `match-tile` | a grid of pieces matched in 3s (swap, or a tray for triple tiles); a goal |
| `pin-pull` | pins that block a path; something that pours or falls when a pin goes (treasure, water, lava); the hero or cart |
| `tilt-maze` | a maze; a ball rolled by tilting; the hole |
| `merge` | a board of items; two equal items merging into the next tier; a chain to a top item |
| `idle-tycoon` | a tap that earns; upgrades bought with the earnings; a visible building or machine that upgrades |
| `idle-arcade` | a worker walked around; stacks carried from a source to a machine or customer; buying an upgrade or area |
| `makeover-restore` | a dirty or broken object; a tool rubbed or dragged over it; the restored look |
| `base-builder` | a camp or base with build spots; buildings placed by tap; a raid to repel |
| `tower-defense` | a path; build pads; towers firing on their own; waves walking to a goal |
| `grid-lane-defense` | a grid of cells in rows; defenders placed on cells; enemies walking straight rows; a resource collected |
| `lane-battle` | both sides' towers; unit cards dropped on the player's half; energy; units walking lanes |
| `card-battler` | a hand of cards; a target (enemy, board); a turn that resolves |
| `army-clash` | units drawn or dropped; two armies that collide |
| `racing` | a track; a vehicle steered by the finger; a boost; a finish line or record |
| `aim-and-release` | a projectile pulled back and released; targets (hoop, hole, bubbles, enemies) |
| `platformer` | a side-view hero that runs and jumps; ledges and hazards; a goal |
| `trap-adventure` | an explorer moving through rooms; traps triggered on a path; an exit |
| `choice-story` | a character in a scene; 2 or 3 options to tap; a consequence shown at once |
| `party-obstacle` | many racers on an obstacle course; moving obstacles; a finish line |

## Writing it into the intake

```json
"genre": { "family": "puzzle", "id": "sort-puzzle" },
"product_model": "hybrid-casual",
"game_description": "In the user's words: what the player does, what makes it fun, what the ad should show"
```

- `family` is one of `action-shooting`, `runners-crowds`, `puzzle`, `merge-build-simulate`,
  `strategy-battles`, `racing-sports`, `adventure-story-party`, or `other`.
- `id` is one row above. A game that mixes two genres takes the one whose verb the ad uses; note the
  other in `analysis/brief.md`.
- `product_model` is one of `hypercasual`, `hybrid-casual`, `casual`, `midcore`.

## Choosing when the user is not sure

1. Watch the recording: what does the player's finger do most of the time? That verb narrows it to a
   family.
2. What is the most satisfying moment in the recording? That picks the genre within the family.
3. If two genres fit, pick the one with a **built** guide.
4. If the user picks "I don't know, you choose", say in one line what you picked and why, and give
   the confidence (see [unknown-genre.md](unknown-genre.md)). When every offered row is a stretch,
   say so: the honest pick can be a genre the list is missing (that is how `platformer` was added).

## Uncovered genres

When the row says _nearest_ or _new guide_:

- Tell the user before building: the genre has no tested guide, so expect an extra review round.
- Start from the nearest guide's code structure (runtime use, the waiting screen, honest near-fail,
  QA bot), and design the genre's own beat sheet in `analysis/design.md`.
- After it passes QA, write `references/archetype-<name>.md` (the name in the guide column; the
  `conveyor-color` guide is `archetype-paint-train.md`), add its row to the archetype index in
  `SKILL.md`, and flip its row here to **built**.

## Where this list came from

Built for this skill from common market genre lists and the mechanic families mobile studios
commonly cite. It groups by the player's fantasy and the ad verb and copies no single source.
Revisit it when a _nearest_ row gets its own guide.
