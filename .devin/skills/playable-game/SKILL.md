---
name: playable-game
description: >-
  Build a playable ad that is a slice of a mobile game - merge, sort puzzle, match, crowd runner,
  lane shooter, pin pull, idle arcade, tower defense and similar genres. Covers choosing the slice
  and its one verb, PixiJS or Phaser against the size budget, the beat sheet, the waiting screen
  and hint hand, an honest win and near-fail, the end card, tuning, and the QA bot. Use whenever
  the ad shows gameplay, including Vietnamese requests such as "làm playable game", "playable cho
  game", "mini game quảng cáo". Always load playable-core with it.
allowed-tools:
  - read
  - grep
  - glob
---

# Playable Game

A game playable is 30 to 45 seconds of the real game, cut down to one thing the finger does and
one moment worth installing for. Network wiring, packaging, QA and the honesty rules live in
`playable-core`: load it first. If the ad demos an app feature rather than gameplay, use
`playable-utility`.

## Slice, do not port

A playable cannot hold a game. It holds one slice:

- **One verb.** What the finger does most of the time in the real game: tap, drag, swipe, drag and
  release. A two-thumb control collapses to one finger, and the brief says so.
- **One signature payoff.** The moment that makes the genre: a board clear, a legendary merge, the
  crowd clash, the boss held at the gate. It lands 10 to 25 seconds in and is the biggest, loudest
  thing in the ad.
- **Real.** The slice exists in the game. Simplify freely; never invent a mechanic. See
  playable-core `references/compliance.md`.

## Decide before building

Write these in `design/brief.md`. Ask the user once, in one message, for whatever is missing:
a gameplay recording or screenshots, the logo, store links, the art and sound they own.

1. **The verb,** read from the recording, not from the genre label.
2. **The payoff,** and the second at which it should land.
3. **The archetype** it follows ([references/archetypes.md](references/archetypes.md)), or
   "new" with a beat sheet of its own.
4. **Depth:** hypercasual (the verb only), casual (the verb plus one meta beat such as an upgrade
   card), midcore (a faithful slice of the real loop).
5. **How it ends** for a good player, a careless one, and one who never touches the screen.
6. **The tease:** something the real game has that the ad shows but does not let the player
   reach. None is better than an invented one.
7. **The engine** (next section), with the size it leaves for art.

With only an idea and no recording, build from the brief and the archetype, and hand it over as a
concept, not as the user's game.

## Engine: PixiJS unless the game needs Phaser

| The slice needs                                                        | Use                | Minified |
| ---------------------------------------------------------------------- | ------------------ | -------: |
| Taps and drags on a board, tweens, a few dozen sprites, particles      | PixiJS + GSAP      |   552 KB |
| Grid logic: merge, sort, match, sliding, simple spawners               | PixiJS + GSAP      |   552 KB |
| Many moving bodies with collisions, arcade physics, pooled waves       | Phaser (Arcade)    | 1,188 to 1,363 KB |
| Rigid-body physics: stacks, ropes, pins releasing loose pieces         | Phaser (Matter)    | 1,188 to 1,363 KB |
| Scenes, cameras, tilemaps, a real level structure                      | Phaser             | 1,188 to 1,363 KB |
| A 3D slice: camera in space, free rotation, a 3D game advertised faithfully | three.js via the `playable-3d` skill | 522 to 635 KB |

- **Start from PixiJS.** Most ad slices are a board, a verb and a payoff. A hand-written
  simulation for one mechanic is small and exact.
- **Choose Phaser for what it replaces,** not because "it is a game". It does not tree-shake, and
  under Meta's 2 MB it leaves about 500 to 650 KB for every image and sound.
- **With Phaser, check the network list first.** If Meta's single-file limit applies, write the
  asset budget into the brief before any art is made.
- **3D means the `playable-3d` skill** (three.js only; Babylon and PlayCanvas do not fit the
  budget). The simulation-first rule still applies: physics and collisions stay in pure
  TypeScript, three.js only draws.
- Details, versions and setup pitfalls: [references/engines.md](references/engines.md).

## The beat sheet

Times count from the first touch.

| When      | Beat                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------- |
| wait      | The board is alive and readable. One target glows, the hand loops the exact gesture, one line of copy. The gameplay clock is held |
| 0 to 2 s  | The first touch pays off at once: a burst, a sound, a number                                    |
| 2 to 10 s | The verb loop. Visible growth: a counter, a tier, a bigger crowd                                |
| 10 to 25 s | Escalation into the signature payoff. Duck the music under it                                  |
| 25 to 40 s | The ending: a win for good play, an honest near-fail otherwise                                 |
| end       | A result line for about 1.5 s, then the end card: the player's own numbers, the tease, install |

Write the real beat sheet for the game into the brief, with a time on every row, before coding.

## Rules of play

- **The game waits for the first touch, alive.** Clock held, no spawns, no timers. The target
  glows and the hand loops the gesture on a real good move.
- **The ad never plays for the viewer.** No demo move, no rescue autopilot, no auto-picked card.
  What the genre automates stays automatic once play starts (a crowd runs forward, towers fire,
  a generator spawns). Every choice is the player's.
- **The hint only points.** It returns after about 2.5 seconds without input, at a move the
  solver or the level script says is good.
- **Three endings, all built:** the goal; a time cap of 30 to 45 seconds of play; about 10 seconds
  with no input. An untouched viewer goes straight to the end card with no stats.
- **A good player can win. A careless one ends one step short.** Tune with rules that reward real
  good moves. Never force a loss, and never script a near miss that happens whatever the player
  does: that is a false claim about the game.
- **Result text is computed.** "So close, 1 left" only when one is left.
- **Every control on screen works,** or it is locked with a padlock, or it is clearly an install
  button. A decorative button that looks live gets tapped at the worst moment.
- **Replay** clears tweens and timers, resets the state, and waits for a touch again.
- **Sound stays calm.** Nothing repeats faster than about three times a second: one sound per
  group of events. A mute button, always.

## Build order

1. **Brief** (`design/brief.md`): the seven decisions, the beat sheet, the asset map with the
   source of every asset.
2. **Simulation first** (`src/sim.ts`): rules, level and tuning as pure code with a seeded random
   generator and a fixed time step. It must run in Node with no DOM
   ([references/sim-and-bot.md](references/sim-and-bot.md)).
3. **Two bots in Node:** one plays well and must win inside the planned length; one plays badly
   and must not win. Tune numbers here, before any drawing.
4. **Rendering and input** on top of the simulation. Act on `pointerdown`.
5. **The waiting screen, the hint hand, the three endings, Replay.**
6. **Feedback:** sound, shake, bursts, counters, music ducking around the payoff.
7. **End card** ([references/endcard.md](references/endcard.md)), mute, install buttons through
   `adapter.install()`.
8. **`window.__qa()`**, then export, static check and browser QA per `playable-core`, with the
   two bots driving the browser runs.

Keep every tunable in one config object. A variant (another hook line, a harder level, a
different tease) is a config change.

## Common mistakes

- Rebuilding the whole game loop instead of one slice, and running out of bytes and time.
- A mechanic the game does not have, because it tests well as an ad.
- An ad that plays itself for a few seconds "to show the fun". Use the hint hand.
- A dead waiting screen: nothing moves, so the ad looks broken.
- A hint that points at a bad or impossible move.
- A fail state the player cannot avoid, sold as "so close".
- Hard-coded result text that is wrong for most runs.
- Choosing Phaser for a tap-and-tween board, then cutting art to fit 2 MB.
- Gameplay timing on `setTimeout` or raw frame time: it breaks at 120 Hz and after a pause.
- Tuning by hand in the browser instead of with the bots.
- Art, characters or music the advertiser does not own.

## Files

- [references/archetypes.md](references/archetypes.md): per genre, the verb, payoff, beats, endings, tuning idea and bots.
- [references/engines.md](references/engines.md): PixiJS and Phaser for playables, versions, loading without requests, pause.
- [references/sim-and-bot.md](references/sim-and-bot.md): the simulation module, determinism, the QA hook, the two bots.
- [references/endcard.md](references/endcard.md): result line, end card, and the reasons to install.

For engine APIs use the official skills if they are installed (`pixijs`, the Phaser skills,
`gsap-core`). They are not bundled here.
