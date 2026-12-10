# Archetype: idle arcade (carry-stack tycoon)

The viewer walks a worker around a small yard: pick up raw items, carry them as a stack, feed a
machine, carry the product to a counter, get paid, and pour coins into pads that build upgrades,
until a new area unlocks. No preset: build from the template with this guide.

This guide comes from one build that passed the skill's QA and then needed four rounds of the
user's edits. Every edit is folded in below, so the first build should not need them.

| Step | Do this                                                                          | Section          |
| ---- | -------------------------------------------------------------------------------- | ---------------- |
| 1    | Read the recording for the chain, the stations, the stack and the pads           | Read the recording |
| 2    | Cut it to one chain, two upgrades and one unlock                                 | The slice        |
| 3    | Make the assets from the frames, including the hero's walk sheet                 | Asset map        |
| 4    | Lay out the yard: zones, blockers, doorways, walk area                           | The yard         |
| 5    | Write one `brain()` that the hint, the arrow and both QA bots share              | The brain        |
| 6    | Tune the economy with the bots, not by hand                                      | Tuning           |
| 7    | Sound each event once; list every `audio.play` with its real rate                | Sound            |
| 8    | QA, then check the frames against the list in "Before hand-off"                  | Before hand-off  |

## Read the recording

Write these down in `analysis/brief.md`, each with the frame that shows it:

- **The chain:** raw item, where it comes from, the machine, the product, who buys it, the price.
- **The source's shape:** scattered pickups on the ground (they vanish and regrow), a field, a
  shelf. Rebuild the shape the recording shows: a single "stand in this bed" zone reads as broken.
- **The counter's shape:** does the worker walk behind it to sell? Then it is an open counter with a
  doorway, not a closed box.
- **The stack:** where it sits on the worker (on the back, in the hands, in a basket), how it leans,
  the cap and its "MAX" sign.
- **The pads:** what each one builds, its price, the order they appear, the unlock at the end.
- **The render style of carried items:** match it exactly. Soft 3D items in the recording mean soft
  3D sprites, never flat icons.
- **The camera:** fixed or following. Most are a fixed high 3/4 view of one yard.

## The slice

One chain, two automations and one unlock fit 35 to 45 s. Never port the whole map.

1. The worker carries raw items to the machine.
2. Products pop out; the worker carries them to the counter; customers pay.
3. **Upgrade 1** (about 15 s): automates the first leg (a conveyor from the source to the machine).
4. **Upgrade 2** (about 22 s, its pad appears just after upgrade 1): a helper carries products.
5. **Unlock** (about 34 s): a new area pops in. This is the signature payoff.

Each automation must visibly bring more money (faster arrivals), or buying feels pointless.

## Controls

- **Tap to move, never a joystick or a drag.** Tap the ground and the worker walks there; hold and
  slide to keep steering. A floating joystick was replaced at the user's request: it also hid the
  counter in every QA frame.
- Set the goal in `onDown` and `onMove`, never in `update`, so quick taps are never lost.
- Push a goal out of the blockers and clamp it to the walk area. Mark it with a pulsing ring.
- Everything else happens by standing in a zone: pick, drop, serve, pay. One item per 0.11 s.
- A pad takes its full price in 1 s of standing, capped by the coins in pocket.

## The yard

- **Zones:** ellipses (`ry = 0.62 * r`) for the machine's input, the product tray, the serve spot
  and each pad. Radii that worked: feed 54, tray 56, serve 50, pad 54.
- **Source pickups:** about 20 spots on a fixed seed, picked within 72 px of the worker. A picked
  spot shows a sprout for 4 s, then pops back in 0.7 s.
- **Blockers:** rectangles for the counter, the machine and the counter's awning. Widen them until
  the worker never grazes an edge; check this in the frames.
- **Doorways:** to walk behind an open counter, `route()` sends the worker to a doorway point first
  and releases him only once clear of the wall. Mark the doorway as pass-through (`via`), so the QA
  bot never waits short of it.
- **Start position:** clear of every blocker and placed so the stack never covers a pad's label.

## The worker and the stack

- **The worker gets a walk sheet;** everyone else is a still. The viewer watches him walk all ad
  long, and a bobbing, flipping still was rejected. One sheet: two rows (`dr`, `ur`) of 4 frames,
  mirrored for `dl` and `ul` ([sprite-motion.md](sprite-motion.md)). Customers and the helper are
  stills with `bob`.
- Generate the worker with an **empty** basket or empty hands: the stack is drawn in code.
- Draw the stack from a basket offset per facing. It goes behind the head when he faces the camera
  and in front when he walks away. It leans against the walk direction, 19 px per item, cap 8,
  "MAX" at the cap.
- Items fly on short arcs (0.26 to 0.32 s) between the stack and each station.

## The brain

Write one function, `brain(mode)`, that returns the next useful target. It drives:

- the guide arrow over the target (hidden once the worker stands in its zone);
- the hint pointer and the dashed trail, before the first touch and after 2.5 s idle;
- the `active` QA bot (`brain('good')`) and the `fail` QA bot (`brain('nobuy')`, the same loop
  without pads).

Rules that made it play well:

- Leave the tray once the stack holds what the queue needs.
- Detour to an affordable pad at any time, even while carrying.
- Never wait on a pad for coins: standing on a pad stops serving.
- Use a stop radius around each target, or the bot jitters.

Design the near-fail on the `nobuy` bot from day one. Never tune a weakened autopilot: autoplay is
not allowed, and that tuning was all thrown away.

## Waiting screen

Before the first touch:
- the day clock, the patience bars, the arrivals and the machine are all held;
- the worker stands holding a full-looking stack (7 of 8) near the machine;
- the logo pops in (outBack, 0.6 s) over a one-line hook;
- the hint taps the machine with "TAP TO MOVE", a dashed trail runs from the worker to it, and the
  arrow bounces over it.

That moved about 10% of the pixels by 1.5 s, enough for `hook_moves_without_input`. Keep the logo
and the hook clear of the machine.

## Beat sheet (35 to 45 s)

Times after the first touch, from the active bot.

| Time    | Beat                                                                                       |
| ------- | ------------------------------------------------------------------------------------------ |
| 0 s     | The worker walks the stack to the machine; a product pops onto the tray every 0.3 s        |
| ~5 s    | First sale: products to the counter, the front customer pays, coins fly to the HUD         |
| 5 to 14 s  | The loop: source, machine, tray, counter. Patience bars drain green, yellow, red            |
| ~15 s   | Upgrade 1: stand on the pad, coins pour in, a ring fills, it pops in, one banner           |
| ~22 s   | Upgrade 2 (the helper), "HELPER HIRED!"                                                    |
| ~34.5 s | **Unlock:** flash, shake, fanfare, the new area pops in, a coin shower, "NEW AREA UNLOCKED!" |
| +2.8 s  | A result banner, then the end card                                                         |
| 42 s    | If the day ends first: "SO CLOSE!" with the real numbers                                   |

## Tuning

Values that made the good bot win and the careless one end narrowly short (a 720 x 1280 world):

| Setting    | Value                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------- |
| Prices     | upgrade 1: 40, upgrade 2: 70, unlock: 115. Start at 0 coins.                                  |
| Day        | 42 s, started by the first touch. Keep at least 5 s between the good bot's win and the cap.    |
| Worker     | 330 px/s, stack cap 8, one item per 0.11 s                                                     |
| Machine    | 0.3 s per item, tray holds 16. It must produce faster than the worker can carry.               |
| Source     | regrow 4 s; the conveyor takes one item every 0.32 s with a 1.2 s ride                         |
| Helper     | 0.72x the worker's speed, carries 4, loads one per 0.14 s                                      |
| Customers  | 3 waiting at the start (patience 15, 12.5, 10 s), 4 slots; want 2 (30% want 3); pay 6 each; +2 s patience per item received |
| Arrivals   | every 2.0 s, then 1.3 s after upgrade 1, 0.8 s after upgrade 2                                 |
| RNG        | seeded, with a fixed source layout, so runs repeat within a frame or two                       |

- If arrivals cap the earnings, skill makes no difference (both bots earned the same). Speed
  arrivals up with each automation.
- Serve the next customer while they step up; a swap that waits costs 0.65 s every sale.
- Tune with a dev-only override and parallel runs of both bots, never one rebuild per guess. Remove
  the override before the delivery build.

## Endings and the end card

- **Goal:** the unlock. Result banner "SHOP EXPANDED!" (or the game's own words), then the end card.
- **Time cap:** the day ends. "SO CLOSE!", then "N coins short of the <unlock>" (cost − paid −
  coins), or "The <unlock> was one step away" when it was affordable, plus "N customers walked out"
  when any did.
- **Idle:** 10 s with no input. Untouched: straight to the end card. After a touch: the "SO CLOSE!"
  line for 1.4 s first.
- **End card:** logo, the worker's still, the result title and three live stats (coins earned,
  customers served, areas 1/2 or 2/2). An untouched viewer sees no stats. PLAY FREE is the biggest
  thing; a PLAY FREE pill sits at the top right during play.

## Camera

Fixed. Scale with `k = min(cover, viewportH / 1280 * 1.12)`, so it never crops more than about 12%
of the yard. Wider than that (tablets): draw the plate cover-fit behind, dimmed. A plain cover fit
hid the unlock pad under the HUD. Shake 8 on a purchase and 16 on the unlock.

## Sound

The agent cannot listen, and the user found the noise. Sound each event once, never each item.

| Sound            | Plays                                      | Settings                                    |
| ---------------- | ------------------------------------------ | ------------------------------------------- |
| `pick`           | picking up (the one the user liked)        | volume 0.55, pitch 0.97 to 1.03, `minGap` 0.33 |
| `plop`           | an item into the machine                   | `minGap` 0.3                                |
| `pop`            | a product onto the tray                    | volume 0.35, `minGap` 0.4                   |
| `coin`           | a sale                                     | volume 0.85, `minGap` 0.3                   |
| `build`          | a purchase completes                       | ducks the music to 0.12 for 1.2 s           |
| `unlock`         | the unlock                                 | ducks the music until the result            |
| `sad`            | a customer walks out                       | once per customer                           |
| music            | from the first touch                       | 0.4, fades to 0.25 on the end card          |

- **Silent:** paying on a pad (the coins pouring are visual; `build` marks the end) and serving each
  item (the sale's `coin` marks it).
- Never raise `pick`'s pitch as the stack grows: it reads as an annoying rising tick.
- Before hand-off, list every `audio.play` call with how often it can really fire, and say in the
  report that the audio was not heard.

## QA bot pattern

- `qa()` exposes `phase`, `progress` (0 until the first touch), `coins`, `earned`, `served`,
  `walked`, `tray`, the worker (world position, stack, feet in client coordinates), the pads (paid,
  cost, done, shown), and `advice` / `adviceNoBuy` (the brain's target in world units plus `sx`,
  `sy` in client coordinates).
- `active`: click `advice.sx, sy` until within 18 world px, then click the worker's own feet to stay.
  `fail`: the same on `adviceNoBuy`.
- Use clicks, never QA's `move`: it is joystick-relative and overshoots by about 25 px.
- `STORYBOARD`: hook 1.0 s, first sale, the queue at 11 s, each purchase (`buy` with `id`), the
  unlock, the result, the end card. `STORYBOARD_IDLE`: 0.1, 1.0, 6.0 s and the idle end card.

## Asset map with source frames

Everything comes from the recording's frames ([scenario-assets.md](scenario-assets.md)); the
client's logo when supplied. Record each asset's frame in the manifest's `"from"`.

| Element                                         | Make it                                                                                      |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Yard plate                                      | image edit of the calmest wide frame: REMOVE every character, item, pad, coin and the HUD; KEEP the ground, the machine, the counter (open side kept open), the source area and the locked area |
| Worker                                          | still from the clearest frame, **empty-handed**; then one walk sheet, 2 rows x 4, `dr` and `ur` ([sprite-motion.md](sprite-motion.md)) |
| Helper, 2 to 4 customer types                   | stills on one transparent sheet, cut by `"blob"`; `alpha_floor` about 60 for glow halos       |
| Raw item, product, coin, coin pile, sprout      | one transparent sheet **in the recording's render style** (soft 3D items stay soft 3D)       |
| Unlock building, upgrade machines               | stills on a transparent sheet from the frames that show them built                            |
| Logo                                            | the client's file, keyed; or generated (see scenario-assets.md, "Logo")                       |
| Stack layout, zones, pads, rings, patience bars, trail, arrow, HUD pills | code, in the recording's palette (effects and UI, not art)                        |
| Font                                            | the bundled face closest to the HUD ([fonts guide](../assets/fonts/FONTS.md))              |
| SFX                                             | 2 takes each of the sounds above; boost quiet takes with `boost_db`                          |
| Music                                           | a 30 s loop at full energy from the first beat                                                |

## Before hand-off

Look at the QA frames for each of these; every one was a real defect:

- The worker never walks through or grazes the counter, the awning or the machine.
- The stack never covers a pad's label, and the arrow never covers the stack.
- Banners sit clear of what they announce: the unlock banner below the new area (y about 0.36),
  nothing under the day pill or the HUD.
- On a tablet frame, the unlock pad is fully visible.
- The patience bars reach red at least once in the fail run; if no one ever walks out, the queue
  puts no pressure on the player.
- Every `audio.play` and its real rate are listed in `notes.md`.

## Mistakes seen

- **A still worker that bobs and flips** instead of walking. Give the worker a walk sheet; only him.
- **Flat item icons** next to soft 3D items in the recording.
- **A closed counter** where the recording's worker walks behind it to sell.
- **One "stand in the bed" zone** instead of pickups that vanish and regrow.
- **A joystick or drag control.** Tap to move.
- **A demo walk or a rescue autopilot** before or after the first touch. The hint only points.
- **A sound per item** while paying, serving or collecting: 9 to 14 a second. Sound the event once.
- **Arrivals that cap the earnings,** so buying upgrades changes nothing.
- **A good bot that waits on a pad** or never leaves the tray.
- **Applying unnamed feedback to the wrong game** when several are open: confirm which one.
