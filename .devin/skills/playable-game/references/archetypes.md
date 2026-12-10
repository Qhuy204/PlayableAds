# Game archetypes

One entry per genre: the ad verb, the payoff, a beat outline, how it ends, the tuning idea that
makes a win and a near-fail both reliable, the engine, and what the two bots do. Times count from
the first touch.

These are condensed starting points. The approach, and the deeper guide for each genre with
measured timings from a passing build, come from the `scenario-playable-ads` skill (MIT):
<https://github.com/scenario-labs/skills/tree/main/skills/scenario-playable-ads/references>
(`archetype-*.md`). Read the matching guide there before building a genre for the first time.
None of these has shipped from this repository yet: after one does, add what was learned here.

Classify by what the finger does, not by the store category. If nothing fits, see "No archetype"
at the end.

## Merge

- **Verb:** drag an item onto its twin. **Payoff:** the top-tier item appears, with a full-screen
  celebration.
- **Beats:** wait on a busy board with one pair glowing. 0 to 8 s: tier-ups, each lighting a slot
  in a chain banner. About 9 s: the legendary merge. Then a timed second phase where a generator
  fills the board and the player must keep room. About 30 s: result.
- **Endings:** board kept clear until the timer ends (win); board full (near-fail, with the real
  seconds left); time cap; idle.
- **Tuning idea:** pace phase one by the generator, not by the player. Make phase two a timer, not
  a count, so a fast player cannot finish early. Skip a spawn when the board is nearly full and
  the player merged in the last few seconds: someone who is playing never loses to bad luck.
- **Engine:** PixiJS + GSAP. A grid, drag and drop, tweens.
- **Bots:** good: drag the hinted pair every 1.3 s. Bad: play phase one, then drag items onto
  non-matching ones.

## Sort puzzle (balls, liquid, screws)

- **Verb:** tap a container, tap another. **Payoff:** a container completes and pops; the final
  move clears the board.
- **Beats:** wait with the first legal move hinted. 0 to 8 s: an easy board of 3 or 4 containers,
  three quick completions. 8 to 11 s: "too easy?" and a harder board drops in. To 30 s: the real
  puzzle, with a "one move left" highlight before the last pour.
- **Endings:** solved (win); out of moves or out of time (near-fail, with the real count left);
  idle.
- **Tuning idea:** every board is checked by a solver (breadth-first search over pours). One rule
  function drives the game, the solver, the hint, the move counter and undo, so they cannot
  disagree. The near-fail comes from a move limit a few above optimal, not from a rigged board.
- **Engine:** PixiJS + GSAP, or DOM and CSS for a simple look.
- **Bots:** good: follow the solver. Bad: alternate legal but useless pours until the limit.

## Match (match-3, tile match)

- **Verb:** swap or tap. **Payoff:** a cascade that clears the board or the objective.
- **Beats:** like sort: an easy first match, a few cascades, one objective ("clear the jelly"),
  a last-move highlight.
- **Tuning idea:** a fixed, seeded board whose cascades you have checked, so the payoff is real
  and repeatable. Detect "no moves" and reshuffle rather than dead-end.
- **Engine:** PixiJS + GSAP. **Status:** no deep guide upstream; start from sort (solver, honest
  counts).

## Crowd runner (math gates)

- **Verb:** drag left and right. **Payoff:** the crowd clashes with the enemy at the goal.
- **Beats:** wait at the start line with gate one readable and its better side glowing. 2, 5, 9 s:
  three gate pairs, each needing a move to the other side. 12 s: an obstacle to dodge. 16 s: a
  real math choice (x2 or +30). 23 s: the enemy's size is revealed. 25 to 31 s: the clash, units
  cancelling one for one, slow motion for the last few.
- **Endings:** more units than the enemy (win); a few short (near-fail, with the real number);
  time cap; idle.
- **Tuning idea:** forward motion is automatic; steering is the player's. Draw at most a few dozen
  units and show the true count in a bubble. The better gate is decided from the live count when
  the crowd passes. If the enemy's size depends on how the player did, the result line must still
  state the real difference, and a player who chooses well must win.
- **Engine:** PixiJS with a simple pseudo-3D projection on a static background. Phaser is not
  needed: there is no free physics.
- **Bots:** good: steer to the better gate each time. Bad: hold one side.

## Lane shooter (gates and waves)

- **Verb:** drag left and right; firing is automatic. **Payoff:** the grown squad mows down a
  large wave, then a boss falls.
- **Beats:** as crowd runner, plus shootable gates that raise the squad count, weapon crates, a
  horde at about 15 s and a boss at about 25 s.
- **Tuning idea:** auto-fire always targets the boss once it is on screen, so its health bar is
  honest. Size the boss from the squad the player actually built.
- **Engine:** PixiJS with pooled bullets, or Phaser Arcade if bullets, enemies and pickups need
  real overlap tests in bulk.
- **Bots:** good: line up with gates and crates. Bad: stay in one lane.

## Pin pull

- **Verb:** tap or swipe a pin. **Payoff:** the treasure pours into the cart; a wrong pin releases
  lava on it.
- **Beats:** three short rooms. Room one: two pins, one obvious order. Room two: three pins with a
  water-before-lava idea. Room three: four pins with one trap.
- **Endings:** all treasure saved (win); some lost (near-fail, with the real count); the hero hit
  (loss); idle.
- **Tuning idea:** a small cell simulation (gems, water, lava, stone) decides every outcome. The
  hint, the result lines and the "right order" all read from it; nothing is scripted. Early
  mistakes rewind after a near miss; only the last room can be lost.
- **Honesty:** this genre is the best-known case of ads that do not match the game. Build it only
  for a game that has these levels.
- **Engine:** PixiJS with the cell simulation, or Phaser Matter if loose rigid bodies must tumble.
- **Bots:** good: the right order per room. Bad: pull the bait pin first.

## Idle arcade (carry and serve)

- **Verb:** tap the ground to walk there. **Payoff:** an automation kicks in and a new area
  unlocks.
- **Beats:** 0 s: the first carry to the machine. 5 s: the first sale, coins fly to the counter.
  15 s: buy a conveyor. 22 s: hire a helper. About 35 s: the big unlock.
- **Endings:** the unlock (win); the day timer runs out a few coins short (near-fail, with the
  real shortfall); idle.
- **Tuning idea:** everything except walking happens by standing in a zone. Each purchase visibly
  speeds up income. One function holds the good strategy and drives the guide arrow, the hint and
  the good bot.
- **Engine:** PixiJS + GSAP. Walking, zones and stacks are simple distance checks.
- **Bots:** good: follow the strategy function. Bad: run the loop but never buy.

## Tower defense

- **Verb:** tap a pad to build, tap a tower to upgrade. **Payoff:** the boss stopped at the gate.
- **Beats:** wait with wave one marching in place. 0 s: the first tower. 9 s: the first upgrade.
  11 and 19 s: waves two and three. 21 s: the boss enters. 25 to 35 s: last builds, slow motion as
  the boss nears the gate. About 38 s: the boss falls.
- **Endings:** boss down (win); boss reaches the gate or lives run out (near-fail, with the boss's
  real health); time cap; idle.
- **Tuning idea:** fixed tower types per pad, so the choice is where and when. Set the boss's
  health when it spawns, from the damage the towers that exist can deal along its path, so a
  player who built sensibly wins narrowly. Towers target the boss first.
- **Engine:** PixiJS for path-following enemies and range checks. Phaser Arcade only if
  projectiles need bulk collision.
- **Bots:** good: build and upgrade at the hinted pads. Bad: one early tower, then taps on empty
  ground.

## Other genres: nearest starting point

| Genre                                   | Verb                    | Start from                   |
| --------------------------------------- | ----------------------- | ---------------------------- |
| Survivor shooter (auto-fire, swarms)    | tap to move             | idle arcade (movement) + lane shooter (waves); upstream has a guide |
| Dodge runner, party obstacle course     | drag or swipe           | crowd runner                 |
| Eat and grow (hole, blob)               | drag to move            | idle arcade (free movement)  |
| Idle tycoon (tap, upgrade)              | tap                     | merge (progression, coins)   |
| Platformer                              | tap where to land       | upstream has a guide         |
| Racing                                  | drag to steer           | upstream has a guide (3D)    |
| Aim and release (archery, bubble, golf) | drag back, release      | new: needs its own beat sheet |
| Makeover, restore, ASMR cleaning        | drag or rub             | new; close to a utility playable |
| Choice story                            | tap one of two or three | new; DOM is enough           |
| Card battler                            | drag a card to a target | new                          |

## No archetype

1. Watch the recording and write down the verb and the most satisfying moment.
2. If the game is too big for one verb (strategy, story, open world), cut one moment that is a
   verb plus a payoff: one fight, one choice, one build, one run.
3. Use the beat sheet in SKILL.md. Plan one extra review round with the user.
4. If the recording shows only menus or cutscenes, ask for raw gameplay. Do not guess a mechanic.
5. A two-thumb control scheme becomes one finger: tap where to go, tap a target to act. Tell the
   user this differs from the real controls and let them decide.
6. A landscape game in a portrait ad is re-cut along the portrait axis (a side-scroller becomes a
   climb), not squeezed into a strip.
7. After it passes QA, add its entry to this file.
