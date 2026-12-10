# Archetype: lane-battle

**Status: built.** The preset in `assets/presets/lane-battle/` has the engine (`src/game.js`, parts,
`qa_bot.py`, manifest): a new lane-battle playable is a config and its assets, not a new `game.js`. Its
PRESET.md lists every key, the tuned values and the QA runs (the two-lane arena and the tug-of-war variant
both pass `qa.py --speed 2`).

Both sides spawn units that walk lanes on their own toward the other side's towers. The player spends
a regenerating energy bar on cards; the opponent is a script. Destroy towers to win.

## Is it this genre, or tower defense?

Compare on the five preset things (SKILL.md, "Genre presets"):

| | tower-defense | lane-battle |
| --- | --- | --- |
| Finger action | tap a fixed pad to build or upgrade | pick a card, drop it anywhere on your half |
| Who moves | only the enemies; towers stand still | both sides' units walk and fight |
| Goal | hold the base; a boss settles it | take the opponent's towers |
| How you lose | hearts run out, boss reaches the gate | the clock runs out with fewer towers taken |
| Camera | top-down map with one or more paths | an arena split in two halves, or one side-view lane |

Four of five differ, so an arena game on the tower-defense preset is always a full build. Use this
genre for:

| Variant | Camera | Lanes | Seen in |
| --- | --- | --- | --- |
| `two-lane-arena` | portrait, top-down, player at the bottom | 2, joined by bridges over a river | real-time card battlers |
| `tug-of-war` | side view, player base on the left | 1 | side-scrolling base battles, hybrid-casual "spawn and push" games |

Stay on `tower-defense` for **grid lane defense** (defenders placed on a grid of cells, enemies walking
straight rows, a resource collected by tapping): the defenders stand still, so it is the tower-defense
preset with one straight path per row, an `input` part that taps cells, and a row-only attack (its
PRESET.md, "What still needs code").

## Controls

- **Pick and drop.** Tap a card in the tray (4 in hand plus a "next" card), then tap the arena; or drag
  the card onto the arena. Both work. A card the player cannot afford stays grey and a tap on it shows
  "NEED n".
- Drops land on the player's half only. While a card is held, the opponent's half turns red: that teaches
  the rule without a word. A side tower that falls opens its pocket on the opponent's half.
- A spell card (an area blast) lands anywhere.
- Units walk and fight on their own; that is the genre. Nothing is ever played for the player.
- **Before the first touch:** the battle clock is held and both sides are frozen. The hand drags the
  first card to the left bridge on a 1.4 s loop, the red half flashes, the hook banner pulses.
- **Hint:** after 2.5 s without input the hand shows the next good card and where to drop it. It always
  shows a move: when nothing is affordable it points at the card to save for and pulses the energy bar
  up to its cost. Never a "hold" with no hand.

## Ad clock and idle: why the pilot ended too soon

The runtime's idle timeout ends the game after 10 s without input. In this genre the player
legitimately watches for long stretches (units walking, energy filling), so a raw 10 s timer ends
real games in the middle of a push. The pilot also told the player to hold after the first drop, which
invited the wait that then ended the game.

- **Idle counts only while the player is the hold-up:** energy is full (or at least the most expensive
  card in hand is affordable) and none of the player's units is alive. Otherwise reset it every frame:
  the engine calls the runtime's `PA.idleHold(busy)` each frame, which holds the 10 s timeout clock at
  zero while the 2.5 s hint clock keeps running (games that never call it keep the plain timeout).
- The battle runs in real seconds: the HUD clock counts down real time, with no tempo multiplier.
  50 s of battle, x2 energy for the last 20 s.
- The cap ends the battle; a good player ends it earlier by taking the main tower (about 35 to 42 s).

## Win, near-fail and the pilot's "impossible to win"

The pilot only counted a win when the opponent's main tower fell, inside 47 s, against 1,200 + 2,200 HP
and scripted defenders. Taking one or two towers still ended on a loss line. Rules for the ad:

- **Big win:** the main tower falls. "ALL TOWERS DOWN!", every tower pops, end card.
- **Win:** the clock runs out with more towers taken than lost (the real rule of the genre). "YOU WIN
  1-0!" with the main tower's honest percentage as the sub-line.
- **Near-fail:** the clock runs out level or behind. "SO CLOSE!" with the honest score and percentages.
- **The opponent never takes the main tower** in the ad and takes at most one side tower
  (`opponent.maxTowersTaken`). The ad is about the player's push.
- **Set the main tower's HP when it wakes, honestly** (the tower-defense preset sets the boss HP the same
  way): when the first side tower falls, simulate the player's units on the field plus the energy income
  until the cap, spent on the hint's moves, and sum the damage D they would deal to the main tower.
  HP = clamp(D x f, `main.minHp`, `main.maxHp`), f = `difficulty.good` when the player made at least
  `goodMoves` drops that matched the hint, else `difficulty.careless`. `tune.py` sets both so the
  good bot takes the main tower with about 15% of the clock left and the careless bot ends on a win or
  near-fail with the main tower above 20%.
- Side towers have fixed HP, low enough that the first push takes one: a fast card plus one support
  should take a side tower in about 12 s.

## Beat sheet (35 to 45 s)

| Time | Beat |
| --- | --- |
| 0 s | First drop: the unit lands with its name label, sprints over the bridge within 2 s |
| ~3 s | It reaches the side tower; the tower's HP number drops on every hit |
| ~7 s | The opponent's push in the other lane: a tank with support behind it |
| ~8 s | **The one real choice:** the area blast on the support, or a splash unit on the tank. Both work |
| ~10 s | "PERFECT DEFENCE!" when the answer clears the push |
| ~14 s | First side tower down: slow motion, debris, shake, ducked music, the score ticks, the main tower wakes |
| 30 s left | "x2 ENERGY!" banner |
| 25 to 40 s | The pocket push on the main tower, its HP bar under the HUD, the clock red under 10 s |
| ~38 s | Big win; or the bell with the honest line |
| +2.5 s | End card: towers taken, cards played, damage dealt, PLAY FREE |

## What the first build changed

- **A threat is a pushing unit,** not only one on our half: an opponent unit heading for one of our
  buildings counts. The blast then meets the support before it crosses (about 8 s), as the beat sheet wants.
- **A push step saves for a pending answer.** While the plan's answer step waits for its push, the next push
  step shows "save for it" (the hand on the card, the energy bar pulsing up to its cost plus the answer's)
  instead of spending the energy the answer needs. Without it the pilot's plan lost the right tower.
- **The opponent's scripted push lands together:** `opponent.energyMax` (its own cap, starting full) lets the
  tank and both supports drop at `t: 7`; with the player's cap of 10 the last support came 2.7 s late.
- **The honest HP factors are small.** The simulation leaves out the opponent's defenders and lets every
  unit hit the main tower at once, so D runs 15,000 to 30,000 and the tuned `difficulty.good` is 0.15 to 0.2
  on the arena (0.4 to 0.5 on one lane). The careless factor hits `main.maxHp` early; that is the point: a spammer
  meets a main tower that holds.
- On the arena the opponent's towers stand under the HUD, so their HP bars sit under the base; a sleeping
  main tower shows no number until its honest HP is set (it would jump at wake otherwise).

## Starting numbers (tune from here)

Units walk at an ad tempo: 90 px/s on a 720 x 1280 world (the rusher 150, the tank 60). Energy starts at
7 of 10, one point a second, two a second in x2. Side towers 900 HP, firing 50 damage every 0.8 s at 245
px. Card costs 1 to 5. Every value is in `config.json`; PRESET.md lists them.

## Unit motion: the leg swap

The pilot's units were one still each, rocked and bobbed while walking: they slid rather than ran.

- **With a sheet (preferred):** one 2 x 2 sheet per unit type from one image edit: row 1 the back view
  (`u`, the player's side), row 2 the front view (`d`, the opponent's side), each "legs apart, left leg
  forward" and "legs apart, right leg forward". Same body, same size, feet on one baseline; only the legs
  and a 1 px body bob change. `PA.actor` with `step` (about 14 px per frame at 60 px tall) so feet never
  slide; `phase` desyncs units of one card. Prompt: `sprite-motion.md`, "Runner seen from behind".
- **Without a sheet (fallback):** `motion.legSwap`. The still is split at the hip line (`hip`, a
  fraction from the top, about 0.7). The two halves of the leg band lift by turns (`lift`, 2 to 3 px) on
  a cycle driven by distance walked; the body above the hip bobs 1 px at twice the rate. No tilt: a
  rocking still reads as wobbling, not running.
- Attack: a short lunge toward the target (10 px) and back. Deploy: drop from 80 px with a small squash.

## QA bot pattern

- `qa()` exposes `phase`, `progress`, `clock`, `energy`, `hand` (card, cost, `afford`, client x/y of
  the slot), `towers` (side, kind, hp, max, alive), `score` (taken, lost), `units` (count per side),
  `hint` (card and client x/y), `result`, `why`.
- `active`: plays the hint's card at the hint's spot as soon as it is affordable, with a 0.4 s reaction.
- `fail`: drops the cheapest affordable card in the left lane every 4 s, never answers the push.
- `touch_once_then_idle_reaches_endcard` still has to pass: one drop, then nothing. The unit dies at
  the tower, energy fills, and the idle timer runs from there.
- `STORYBOARD`: hook 0.6 s, first drop, the opponent's push, the answer, first tower down, x2 energy,
  main tower push, result, end card.

## Asset map

Everything comes from the recording (`references/scenario-assets.md`); prompts per slot are in the
preset's `slots.md`.

| Element | Source |
| --- | --- |
| Arena plate | edit of the clearest early frame: REMOVE every unit, tower, effect, card and the HUD; KEEP the ground, river, bridges and tower pads |
| Towers | stills, player colour and opponent colour, side and main; one rubble still each. No damage states unless the recording shows them |
| Units | one sheet per type (back and front rows, 2 frames each), or a back still and a front still with `legSwap` |
| Cards | one still per card from the tray frame, without the cost badge (the cost is drawn in code) |
| Energy icon, score icon | crops of the HUD frame, about 45 px |
| HUD, tray, HP bars, energy bar, red half, name labels, projectiles, area blast ring | code |
| SFX | card pick, drop, melee hit, arrow, blast, tower hit, tower fall, score, x2 sting, win, near-fail; at most 3 a second |

## Mistakes seen

- The 10 s idle timeout ended games while the player watched a push. Hold the idle timer as above.
- The hint said "hold" after the first drop, so the hand vanished and the viewer waited. Always point.
- Only the main tower counted as a win, inside 47 s, so a normal player always saw a loss line. Count a
  lead at the bell as a win and set the main tower's HP at wake.
- The HUD clock ran 1.6 times faster than real time to fit the game's real timer. Show real seconds.
- One still per unit, rocked while walking, looked like sliding. Use the leg swap.
- The ad named the source game's real cards and labels. Use the client's names only when the client
  owns them, never in the skill.
