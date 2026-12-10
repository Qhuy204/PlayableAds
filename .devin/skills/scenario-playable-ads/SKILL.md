---
name: scenario-playable-ads
description: "Use when a mobile game's gameplay recording or screenshots should become a playable ad: an HTML5 interactive ad or interactive end card for Meta, Google Ads App campaigns, AppLovin, Unity Ads, Mintegral, Moloco, Liftoff, TikTok Pangle or any MRAID network, with a hint hand, a CTA, a mute button and an end card, packaged per network and QA-tested in headless Chromium. Starts from scratch or from the studio's existing art, 3D, sound and music: uses the files as supplied, generates only what is missing in their style, or derives the rest from one key art. Keywords: playable ad, HTML5 playable, MRAID, FbPlayableAd, ExitApi, end card, CTA, hypercasual ad, existing assets, key art."
license: MIT
---

# Scenario Playable Ads

## Overview

A playable is a 35 to 45 s slice of a real game that runs inside an ad network's container. It has:

- one self-contained HTML file with no network requests;
- one verb the viewer understands within 2 s;
- a game that waits for the viewer and never plays itself;
- a mute button, always;
- the genre's signature payoff;
- a win or an honest near-fail, then an end card with an install button.

**Input:** a gameplay recording and/or screenshots of the user's game, plus a logo, store links, a
description and a genre pick when the user has them. When the studio already has art, 3D models, sounds or
music, they go in too: used as supplied, complemented with generated pieces in the same style, or used to derive
the rest ([references/existing-assets.md](references/existing-assets.md)).

**Output:** `dist/<network>/index.html` for nine networks and a local preview, the ZIP each ZIP
network takes, and a bundle of all of them. A build ships only when it passes the 19 base QA checks
plus the per-network checks.

**What was tested.** The nine-network packaging ran against fake containers in headless Chromium: 64
of 64 checks on a copy of one game. The scripts in this skill, with the first-tap guard, the Pangle
SDK placement and the input and sound holds added since, pass 67 of 67 checks on the template's
placeholder game in the same fake containers. That game also passed AppLovin's playable preview
(portrait) and Google's HTML5 validator on the App Campaigns profile (2 November 2026). Google's
Campaign Manager and Display & Video 360 policies reject the `google` ZIP, which needs a `clickTag`
there. Meta's playable preview took the `meta` ZIP, passed its spec checks and registered the CTA
tap. No other network's own tool was run. Say which tools were run when you hand a build over, and
run each network's own preview first ([references/networks.md](references/networks.md)). Each
archetype guide comes from one build that passed the 19 base checks.

Requirements: a local shell, Python 3.12 or later with Pillow, numpy, scipy, fontTools and brotli;
Playwright for Python with Chromium; ffmpeg. Install with
`pip install "pillow>=13,<14" "numpy>=2.5,<3" "scipy>=1.18,<2" "fonttools>=4.60,<5" "brotli>=1.1,<2" "playwright>=1.64,<2"`
then `playwright install chromium`; check with `ffmpeg -version`. The scripts, runtime and template
sit in this skill's `scripts/` and `assets/` folders, so the agent needs file access to the skill.

Connection, uploads and the core loop: the `scenario` skill. Image edits: `scenario-image`. Sheets
and cut-outs: `scenario-game-assets`. SFX and music: `scenario-audio`. Image-to-3D: `scenario-3d`.
If a sibling skill named here is missing from your available skills, load it with `skill_get`
(Scenario MCP) or ask the user to install it (https://github.com/scenario-labs/skills#install);
unattended, proceed from tool schemas and flag the gap.

## Quick reference

| Step        | What happens                                                                                |
| ----------- | ------------------------------------------------------------------------------------------- |
| 1. Intake   | `intake/`: recording and/or screenshots, logo, `intake.json` (store links, networks, genre); the studio's own files in `intake/assets/`, cataloged by `asset_inventory.py` |
| 2. Analysis | `footage.py sheet`, then `analysis/brief.md` and `analysis/design.md` (beats, asset map)    |
| 3. Assets   | plate, transparent sheets, HUD crops, logo, SFX, music in `assets/raw/`: supplied, generated in their style, or derived, per kind of asset |
| 4. Build    | `src/game.js` on the runtime; `assets/manifest.json` (each image's `"from"`: the recording frame, client file or supplied asset it was made from), then `prep_assets.py` |
| 5. Package  | `build.py --networks all` (the default is `meta,google`)                                    |
| 6. QA       | `qa.py --speed 2`, then `qa/report.json` and the one board `qa/storyboard_vs_real.jpg`      |
| 7. Report   | `notes.md`: job ids, the source frame of every asset, tuning, open questions                |
| 8. Video    | when a video is wanted: `capture.py` writes the win and the near-fail as MP4 with sound     |

```bash
SKILL=<path to this skill>; P=<project dir>
python3 "$SKILL/scripts/footage.py" sheet "$P"      # one contact sheet per clip, 3 clips at most
python3 "$SKILL/scripts/footage.py" frames "$P" gameplay.mp4 2.5 6  # full frames for references only
python3 "$SKILL/scripts/asset_inventory.py" "$P"   # when the user sent files: analysis/assets_inventory.md
cp -Rn "$SKILL/assets/template/." "$P/"   # exits 1 when a file is already there: never chain it with &&
mkdir -p "$P/runtime" && cp "$SKILL/assets/runtime/runtime.js" "$P/runtime/"
python3 "$P/make_placeholders.py" "$P" --font "$SKILL/assets/fonts/fredoka/Fredoka-Bold.woff2"  # optional
python3 "$SKILL/scripts/prep_assets.py" "$P"        # assets/raw and intake/ to assets/web/
python3 "$SKILL/scripts/build.py" "$P" --networks all  # refuses images with no "from" and placeholders; tests: --draft
python3 "$SKILL/scripts/qa.py" "$P" --speed 2       # qa/report.json and qa/*.png (run it only after a build that succeeded)
python3 "$SKILL/scripts/capture.py" "$P"            # capture/active.mp4 and fail.mp4, after QA passes
```

- `cp -Rn` never overwrites what the project already has, such as `intake/`, and then exits 1 on macOS: put it on
  its own line, never before `&&`.
- Never edit the runtime or the scripts per game. Work around a gap in the game's own code and write
  it in `notes.md`.
- Replace the template's game section with your genre. Keep its structure: config, reset, wait,
  play, result, input on pointerdown, draw, `qa()` with `progress`, boot.
- A level laid out on the plate (pins, a board, a path) sets the template's `WORLD`, so `worldFit()` keeps it
  whole on tall and tablet screens; the cover fit crops it.
- The hint pointer is the runtime's drawn finger unless the project adds `assets/web/hand.webp` (a hand cut out of
  a recording frame, or generated: a cartoon hand, palm side, index finger up, thumb visible). Its fingertip sits
  at `HAND.tipX` 0.276 and `tipY` 0.007 of the image (`runtime.js`, `const HAND`): pad a generated hand to that
  anchor. A phone ad needs a finger; a mouse arrow reads as desktop.
- Most games need no sprite sheet: pieces move by tweens. A character that travels on screen and whose
  gait shows gets one sheet, one `sheets` entry and one `PA.actor`; everything else is a still,
  optionally with procedural motion: [references/sprite-motion.md](references/sprite-motion.md).

## Time and token budget

Most of a build's time is model turns, and every turn re-reads the whole context. Frames, sheets and
screenshots stay in that context until the end, so each image you open makes every later turn slower
and dearer. Keep it small:

- **Footage: three clips at most, the first four minutes of each.** `footage.py sheet` turns each clip
  into one labelled contact sheet (black bars cropped). Read each sheet once and write what it shows
  into `analysis/brief.md`: beats with times, the HUD, the payoff moments. To settle the timing of one
  moment, make a dense sheet (`--clips x.mp4 --range 30-36 --fps 4`), not a run of single frames.
  Pull full frames (`footage.py frames`) only for Scenario references and `COMPARE`, about 6 to 10.
- **Hand the footage pass to a subagent when you can spawn one.** Give it the clip paths and this
  section; it returns the brief draft, the beat times, two genre candidates with reasons and the
  chosen frame paths. The sheets then never enter the build's context. Before writing `brief.md`, check
  the draft's HUD and layout claims against one full frame (level number, counters, button rows): a
  draft read from thumbnails misses small text.
- **Open an image once.** Do not reopen a sheet, frame or QA shot you have already described; work
  from your notes.
- **QA: the board first.** Read `qa/report.json` and `qa/storyboard_vs_real.jpg`, then at full size
  only the frames [references/qa-checks.md](references/qa-checks.md) lists. Fix everything found
  before rerunning `qa.py`.
- **Video: never write a capture tool.** `capture.py` records the active run (a win) and the fail run
  (a near-fail) at 1080x1920 and 30 fps on a stepped clock, with the sound rebuilt from the game's own
  clips, opening on the waiting hook. Run it once, after QA passes, in the background (about a minute
  per 40 s run). `--outro card.png` appends an end card.
- **Scenario jobs in parallel:** start every image, SFX and music job with `wait=false`, then wait on
  all of them at once.

## Start here

When the user has not yet said what they have (for example "how do I make a playable ad?"), ask
once, in one message, for everything the build needs, then wait. Do not generate anything yet.

1. A gameplay recording of 30 s to 2 min and/or store screenshots. With neither, stop: the skill
   rebuilds what it sees and never invents a mechanic. Ask in the same line whether they own or
   license the game, and whether the recording is a raw device capture or a video found online (see
   [references/scenario-assets.md](references/scenario-assets.md), "Rights and source check").
2. The game name, the logo file, the HUD font if they have it, the App Store and Google Play links,
   and one line on what the player does.
3. The ad networks they run, or "not sure" (the build covers nine).
4. Whether the game is 3D with a free camera (see the decision points below).
5. Any art, 3D models, sounds or music the game already has, in any format, and which files are the
   game's current art rather than concept or marketing art. Supplied files never replace the recording or
   screenshots: they show the look, not the mechanic. See
   [references/existing-assets.md](references/existing-assets.md).

Say in two lines what they will get: the game's core loop rebuilt as code from the recording, with
their own files where they sent some and generated art and sound for the rest, never the recording itself,
so side features are simplified. Then watch the
recording, catalog any supplied files (`asset_inventory.py`), and ask the genre question below, with the
mode question for supplied files in the same message. Those are the only two rounds of questions the user
needs to answer; the Scenario team and project, when the `scenario` skill asks for them, go in the
first round.

## Two questions before generating anything

Answer both in `analysis/brief.md`.

1. **Which genre is it?** Watch the recording first (contact sheet and key frames). Then ask the
   user one question with these options:
   - the two genres from [references/genres.md](references/genres.md) that fit best, each with a
     one-line reason from the recording (what the finger does, the most satisfying moment);
   - "I don't know, you choose": pick the best fit and say why in one line;
   - "Other": ask what the player does and what makes it fun, and store it as `game_description`.

   Record the answer in `intake.json`. Classify from the recording, not the label, and state your
   confidence. No guide, a hybrid, or a game too big for one verb: follow
   [references/unknown-genre.md](references/unknown-genre.md). Never invent a mechanic the recording
   does not show.

   **When the hook or the intake text asks for more than the recording shows**, split it in two:
   - more of what the recording shows (more levels, waves or rounds made of the same pieces, the same verb
     and the same hazards; a wrong move the player can choose) is not a new mechanic. Build it, and use
     it to reach 35 to 45 s of play when the recording shows one short level (rising difficulty, the
     archetype guide's level count);
   - a mechanic no frame shows (a rewind, a new hazard, a new power) is dropped and named in the brief.
     The archetype guides follow this rule; where one describes such a feature, build it only when the
     recording shows it.

2. **Why would someone install after playing?** Plan the levers from
   [references/make-them-install.md](references/make-them-install.md): a first touch that pays off
   at once, visible growth, one real choice, a tease from the recording, a cliffhanger ending with
   the player's own state on the end card.

## Decision points

1. **Genre and product model** (hypercasual, hybrid-casual, casual, midcore) go into `intake.json`.
   The genre's row names its guide or the nearest one.
2. **Hook:** one opening pattern while the game waits: a power spike, a near-win, a satisfying
   motion, or a clear promise. One short line on a backing plate. Fail-bait is allowed only as the
   player's own choice.
3. **Signature payoff:** the moment that makes the genre (a screen wipe, a crowd clash, a legendary
   merge), at 10 to 25 s of play, the biggest and loudest thing in the ad.
4. **Ending:** a good player wins, a careless one ends one step short, an untouched viewer gets the
   end card after 10 s. Cap play at 35 to 45 s after the first touch.
5. **Original IP:** when the genre has a famous leader, list what the game must not share with it
   (characters, piece shape, board and track silhouette, how ammo is shown, the name). Have a human
   compare with the leader's store page. See
   [references/archetype-paint-train.md](references/archetype-paint-train.md).
6. **Networks:** ask which ones the user runs. Per-network contracts, confirmed facts and the
   unconfirmed list: [references/networks.md](references/networks.md).
7. **3D games:** ask before generating. A fixed or side camera means 2.5D from frames; a free 3D
   camera means considering three.js with an image-to-3D model. Unattended, build 2.5D and say so.
   See [references/3d-games.md](references/3d-games.md); for rigged and animated characters,
   [references/rigged-3d.md](references/rigged-3d.md).
8. **Orientation:** portrait first. Re-slice a landscape level along the portrait axis instead of
   letterboxing it, and collapse an on-screen pad to one finger (say it is drift and ask the user;
   unattended, ship the one-finger verb and record the drift in `notes.md`).

## Archetype index

| Archetype                       | Ad verb                                 | Guide                                                  |
| ------------------------------- | --------------------------------------- | ------------------------------------------------------ |
| Survivor shooter                | tap to move, auto-fire, tap a card      | [survivor](references/archetype-survivor.md)           |
| Crowd runner with math gates    | drag left and right                     | [crowd runner](references/archetype-crowd-runner.md)   |
| Lane shooter with gates         | drag left and right, auto-fire          | [lane shooter](references/archetype-lane-shooter.md)   |
| Merge-2                         | drag an item onto its twin              | [merge](references/archetype-merge.md)                 |
| Sort puzzle                     | tap source, tap target                  | [sort](references/archetype-sort.md)                   |
| Match-3 (swap to match)         | drag a piece onto a neighbour, or tap two | [match-3](references/archetype-match3.md)            |
| Conveyor color puzzle           | tap to dispatch a shooter               | [paint train](references/archetype-paint-train.md)     |
| Pin pull                        | tap or swipe a pin                      | [pin pull](references/archetype-pin-pull.md)           |
| Idle arcade                     | tap to move                             | [idle arcade](references/archetype-idle-arcade.md)     |
| Tower defense                   | tap a pad to build or upgrade           | [tower defense](references/archetype-tower-defense.md) |
| Lane battle (arena, tug of war) | pick a card, drop it on your half       | [lane battle](references/archetype-lane-battle.md)     |
| Platformer, as a portrait climb | tap where to land, tap again in the air | [platformer](references/archetype-platformer.md)       |
| Racing, real 3D                 | drag to steer, tap to boost             | [racing](references/archetype-racing.md)               |

A new archetype gets `references/archetype-<name>.md` with these sections: Controls, Beat sheet,
Tuning, QA bot pattern, Asset map with source frames, Mistakes seen. Then add its row here and mark
it built in `genres.md`.

## Genre presets: fill a config, do not write a game

Seven genres have a preset in `assets/presets/<genre>/`: an engine on this runtime whose level is data.
`tower-defense` (paths, pads, tower and enemy types, waves, boss) and `crowd-runner` (track segments,
math and icon gates, pick-one choices, obstacles, four endings) are listed with the five below. Each holds `src/game.js`,
`config.example.json` (the source build's level), `variants/`, `assets/manifest.json`, `slots.md` (a
prompt per asset slot), `qa_bot.py` (reads only `qa()`, so it works with any config) and `PRESET.md`
(every config key, the swappable parts, what still needs code).
- `lane-shooter`: lanes, shootable math and upgrade gates, crates, barrels, walls, weapon and enemy
  types, waves; boss, wall-break and distance endings.
- `survivor`: arena polygon, five weapon types, level-up cards (weapons or stats), enemy types (ranged,
  splits), waves, pickups, the screen-clearing payoff; boss and survive-the-timer endings.
- `sort`: container kinds (jar, tube, bottle, bolt, shelf) and piece kinds (balls, liquid, nuts, cards,
  fruit), run or single moves, hidden pieces, frozen pieces, locked containers, undo and extra-container
  boosters, fixed or solver-generated levels; all-sorted, move-limit and timer endings. No sheets.
- `lane-battle`: a two-lane arena or a one-lane side-view tug of war, unit cards dropped on the player's
  half, regenerating energy (x2 near the end), side and main towers, a scripted opponent that never takes
  the main tower; main-tower win, lead-at-the-bell win, level-or-behind near-fail. Needs `PA.idleHold`.
- `match3`: board size, holes and shape mask, piece kinds, line / bomb / colour-bomb specials and their
  combos, ice, chains, crates, jelly, items to bring down, collect / clear / score / items goals, move
  limit, seeded refill with scripted luck; goal, out-of-moves (honest "1 more move") and timer endings.
  The solver plays every swap ahead for the hint. No sheets.

After the genre question, compare the recording with the preset on five things: **the finger action,
the goal, how you lose, the payoff, the camera.** Write the comparison in `analysis/brief.md`, then pick
the tier:

| Differ from the preset | Tier | Work |
| --- | --- | --- |
| none | 1. config only | fill `config.json`, make the slots, `tune.py`, build, QA |
| one, and a part covers it | 2. preset plus one swapped part | as tier 1, plus one part in `src/parts.js`: finger action = `input`, how you lose or the goal = `win` (with `payoff` when the goal's moment changes), payoff = `payoff` |
| two or more, or the camera | 3. full build | the template and the archetype guide, as before |

More towers, other paths, five enemy types, icon gates or different obstacles are tier 1: they are
config. **The recording always wins.** Never swap in the preset's mechanic where the recording shows
another one: when something the recording shows has no config key or part, it is tier 2 or 3, and the
brief says so. Tell the user what was simplified.

**Only what the recording shows.** This is part of the comparison, before any config or asset. List
every element the recording shows, with the frame that shows it. First check the genre itself against
[references/genres.md](references/genres.md), "What the recording must show": every genre, with or
without a preset, lists its core there, and a core element the recording does not show means the genre
is wrong. Then hold the list against the preset's PRESET.md, "What the recording must show":
- **A core element the recording does not show** (a crowd runner with no gates, a sort game with no
  container): the preset does not match the game. Pick the right genre, give the preset a part whose
  logic works without it (tier 2), or build from the template (tier 3). Never fake it.
- **An optional element the recording does not show** (a saw, a heal drop, a third enemy type): leave it
  out of `config.json`. The preset works without it.
- **Everything the level keeps** gets a slot made from its frame (or the client's files), named in the
  slot's manifest entry as `"from"`.

Nothing is ever drawn in code instead of art; the one exception is the default hint pointer. Effects
(sparks, bolts, rings, bars, numbers) are code, styled after the recording. The game never stops over
art: an optional element left without art drops out of the level by itself (`PA.leaveOut`, a console
warning), and missing core art is a console error that fails QA (`PA.coreArt`), the sign of a preset that
does not match. A network build refuses any image without `"from"` and any placeholder not yet replaced.
Leaving an element out is a safety net, not the design path: it can unbalance the level (a dropped goal
makes it short, a dropped threat makes it unlosable), and then `tune.py` reports NOT CONVERGED or QA
fails the length. Write the config from the recording's elements and size its goals and waves for them.

```bash
cp -Rn "$SKILL/assets/presets/<genre>/." "$P/"; cp -n "$P/config.example.json" "$P/config.json"
mkdir -p "$P/runtime" && cp "$SKILL/assets/runtime/runtime.js" "$P/runtime/"
python3 "$SKILL/scripts/preset_placeholders.py" "$P" --font "$SKILL/assets/fonts/fredoka/Fredoka-Bold.woff2"  # until real assets exist
python3 "$SKILL/scripts/preset_overlay.py" "$P"  # qa/overlay.jpg: the plate with a grid, to trace paths and pads
python3 "$SKILL/scripts/prep_assets.py" "$P"
python3 "$SKILL/scripts/tune.py" "$P"        # good bot wins, careless bot loses narrowly; writes config.json
python3 "$SKILL/scripts/build.py" "$P" --networks all && python3 "$SKILL/scripts/qa.py" "$P" --speed 2
# while placeholders remain, only a test build runs: build.py --draft (never delivered)
```

- `build.py` inlines `config.json` as `window.PRESET_CONFIG`, with its `{{asset}}` tokens.
- Sprites follow "Does it need a sheet?" in [references/sprite-motion.md](references/sprite-motion.md):
  every unit type takes a still (procedural `PA.actor` motion) or, optionally, a sheet named in its
  `sprite`. Towers, pads, projectiles, gates and obstacles are stills.
- `tune.py` plays the `active` and `fail` bots at speed 8 and bisects the config's `tune.knobs`
  (`difficulty.good`, `difficulty.careless`). `qa.py --speed 2` afterwards is the check that counts.
  It stops at the first page error and prints it: fix the config, never tune around a crash.
- A gap you fill in `parts.js` that the next game will need too belongs in the preset: move it there.

## Rules every playable follows

- **Never autoplay.** The game never makes a move for the player: no demo, no rescue autopilot, no
  auto-picked card, no auto-fired ultimate, no auto-placed tower. The world may run where that is the genre (a crowd runs forward), but every
  choice is the player's.
- **Wait, alive, for the first touch.** The gameplay clock is held, the target glows, and the hand
  loops the exact gesture on a real good move. `qa()` exposes `progress`, which stays 0 until the
  first touch.
- **Three endings:** the goal, a time cap of 35 to 45 s of play, and a 10 s idle timeout. After a
  start, an honest line shows for at most 1.5 s before the end card.
- **Hint, never a move.** The hand returns after 2.5 s idle and only points.
- **Mute button, always.** The runtime draws it and it cannot be turned off; `cfg.mute` only moves
  it. It never counts as the first touch. Keep game targets away from it (bottom-left by default).
- **Only the game's own art.** With a recording, every plate, sprite and HUD crop is rebuilt from
  its frames or taken from the files the studio supplied as the game's art, in the mode the user chose
  ([references/existing-assets.md](references/existing-assets.md)); store screenshots and marketing key
  art are a reference for layout and detail unless the user chose to derive from them. Supplied files
  are never edited in place. The client's logo is used when supplied; otherwise one is generated from
  the game name with frames as style references.
- **The first tap never opens the store** on `applovin`, `unity` and `mraid`. The runtime enforces
  it.
- **Calm sounds.** Nothing repeats faster than about 3 times a second (`cfg.soundGap`). Duck the
  music around each payoff (`PA.audio.duck`) and boost quiet takes with `boost_db`, never plain
  gain.
- **Result text on a backing plate** (`PA.draw.banner`), sized to the text, in a band clear of the
  piece it describes.
- **Honest result text,** computed from the real state: "SO CLOSE! 1 left!" only when one move
  remains.
- **A near-fail for bad play.** Scripted luck rewards the player's own good moves, so careless play
  ends just short.
- **Replay** calls `PA.clearTweens()` before `reset()`, and the game waits again.

Asset sourcing, prompts and model discovery:
[references/scenario-assets.md](references/scenario-assets.md). Starting from the studio's own files:
[references/existing-assets.md](references/existing-assets.md). Moving sprites:
[references/sprite-motion.md](references/sprite-motion.md). Lessons and known runtime gaps:
[references/build-lessons.md](references/build-lessons.md). Every QA check, build refusal and the
game contract: [references/qa-checks.md](references/qa-checks.md).

## Worked example: a sort puzzle from a 40 s recording

1. The user drops `gameplay.mp4`, a logo and store links in `intake/`. `footage.py sheet` shows
   taps that pour liquid between jars, and a jar that pops when full. Ask the genre question with
   `sort-puzzle` and `match-tile`; the user picks `sort-puzzle`.
2. `analysis/design.md`: the hook "Can you sort them all in one go?", a jar pop at about 12 s, a
   near-fail with one jar left, and a tease of a locked level 25 on the end card.
3. Upload three frames. Generate the plate (an image edit that removes jars, liquids and HUD), one
   transparent sheet of jars and the mascot, five SFX and a 30 s music loop, each via `recommend`,
   `model_schema_get`, `dry_run`, `model_run` with `wait=false`, and `jobs_wait`. Key the user's
   logo with `"key": true`.
4. Write the solver and the game from [references/archetype-sort.md](references/archetype-sort.md).
   Run `prep_assets.py`, then `build.py --networks all`.
5. `qa.py --speed 2` fails `idle_never_autoplays`: a demo pour moved `progress` before the first
   touch. Remove it, let the hand loop the pour gesture instead, and rebuild.
6. Open `qa/storyboard_vs_real.jpg`: a banner covers the jar it describes. Move it to the top band.
7. Hand over the bundle ZIP with `notes.md`, and say which networks' own tools were run
   ([references/networks.md](references/networks.md)) and that the rest were tested only in fake
   containers.

## Common mistakes

- **An ad that plays itself.** A demo takes the move away from the viewer.
- **A dead waiting screen,** which fails `hook_moves_without_input` and looks broken.
- **A hint on the wrong spot.** The hand must point at a real good move from the solver or the level
  script.
- **Chattering sounds:** a tick per coin at 10 to 25 a second. One sound per event group.
- **Hard-coded near-fail text,** which lies to players who lost by a lot.
- **Copying recording glitches or platform UI,** or baked HUD numbers. Redraw numbers live.
- **Cutting a sheet by grid math.** Sprites cross the cells: use `"blob": n` and check `--blobs`.
- **A sheet per direction, or frames cut one by one.** Two views mirrored in one `sheets` entry.
- **Decorative buttons that look live.** Make them work, or make them a CTA.
- **Accidental CTAs:** a whole menu strip wired to the store. Keep the CTA on the pill and the end card.
- **The goal readable too late,** such as a gate still at the horizon at 2 s. Bring it in early.
- **Units or zeros the game never shows** on the end card.
- **An asset with no source frame or supplied file** in the asset map.
- **Editing a supplied file in place, or generating a slot the studio supplied.** Copy it to `assets/raw/`
  first; a supplied file wins over a generated one for the same slot.
- **Claiming a network passed** when only `qa.py` ran.

## Files

- Scripts, run by the agent: [scripts/prep_assets.py](scripts/prep_assets.py) (crop, cut out, key,
  compress, subset fonts), [scripts/asset_inventory.py](scripts/asset_inventory.py) (catalog the studio's
  own files: sizes, formats, colours, sheets, rigs and clips, loops, flags, the size estimate), [scripts/build.py](scripts/build.py) (inline and package per network),
  [scripts/qa.py](scripts/qa.py) (Playwright QA in fake containers),
  [scripts/pack_glb.py](scripts/pack_glb.py) (a GLB into a JS include for three.js),
  [scripts/rig3d/](scripts/rig3d/pack_rigged_glb.py) (a rigged GLB and its clips into one include, with a small
  skinned-mesh player and a pose check),
  [scripts/footage.py](scripts/footage.py) (contact sheets and full frames from the recordings, on a
  budget), [scripts/capture.py](scripts/capture.py) (the win and near-fail videos with sound),
  [scripts/tune.py](scripts/tune.py) (a preset's difficulty from a good and a careless bot),
  [scripts/preset_placeholders.py](scripts/preset_placeholders.py) (a preset's placeholder stills),
  [scripts/preset_overlay.py](scripts/preset_overlay.py) (the plate with a grid and the config's paths and pads),
  [scripts/browser.py](scripts/browser.py) (headless Chromium with the scripts' fallback, for your own
  Playwright checks: a plain `pw.chromium.launch()` often finds no browser).
- Genre presets: [tower defense](assets/presets/tower-defense/PRESET.md),
  [crowd runner](assets/presets/crowd-runner/PRESET.md),
  [lane shooter](assets/presets/lane-shooter/PRESET.md),
  [survivor](assets/presets/survivor/PRESET.md),
  [sort](assets/presets/sort/PRESET.md),
  [match-3](assets/presets/match3/PRESET.md),
  [lane battle](assets/presets/lane-battle/PRESET.md).
- Runtime, copied into each project: [assets/runtime/runtime.js](assets/runtime/runtime.js)
  (`window.PA`).
- Template game: [index.src.html](assets/template/src/index.src.html),
  [game.js](assets/template/src/game.js), [manifest.json](assets/template/assets/manifest.json),
  [intake.json](assets/template/intake/intake.json), [qa_bot.py](assets/template/qa_bot.py),
  [make_placeholders.py](assets/template/make_placeholders.py).
- OFL fonts with their licenses ([which face for which genre](assets/fonts/FONTS.md)): [Fredoka](assets/fonts/fredoka/Fredoka-Bold.woff2)
  ([OFL](assets/fonts/fredoka/OFL.txt)), [Rajdhani](assets/fonts/rajdhani/Rajdhani-Bold.woff2)
  ([OFL](assets/fonts/rajdhani/OFL.txt)),
  [Lilita One](assets/fonts/lilita-one/LilitaOne-Regular.woff2)
  ([OFL](assets/fonts/lilita-one/OFL.txt)),
  [Orbitron](assets/fonts/orbitron/Orbitron-ExtraBold.woff2) ([OFL](assets/fonts/orbitron/OFL.txt)).
