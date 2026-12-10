# The ending, the end card and reasons to install

These are working practices from playable studios, not measured results from this repository.
Treat each as a hypothesis and test variants on real traffic.

## What the viewer should feel at the end

"I am good at this." "I was one step from something big." "There is more I have not seen."

## Levers, in the order they act

1. **The first touch pays off within a second.** Never open on a menu or a tutorial panel.
2. **Visible growth.** Start small and grow on screen: one unit to a crowd, an egg to a dragon. A
   counter or a tier banner makes the growth the player's own.
3. **One real choice.** A gate, a card, a tower spot. The end card can name it back ("your build").
4. **A tease.** Something the real game has that the ad shows and does not give: a locked next
   tier as a silhouette, the next area scrolling into view, "NEXT: the boss". Take it from the
   recording. Tease only what exists: a broken promise is an uninstall on the first day.
5. **A cliffhanger, not a full stop.** A win ends on what comes next. A near-fail states the real
   distance ("1 piece left").
6. **The end card continues the player's run:** their numbers, their choice, how little of the
   game they have seen, and the tease behind the install button.

## The result line

Shown for about 1.5 seconds between play and the end card. It comes from
`resultLine(state)` in the simulation and has one variant per outcome:

| Outcome              | Line                                                    |
| -------------------- | ------------------------------------------------------- |
| win                  | the achievement, then what is next                      |
| close                | how close, with the real number                         |
| time cap             | what they reached, with the real number                 |
| idle after a touch   | a short honest line, then the end card                  |
| never touched        | no result line: straight to the end card, with no stats |

## The end card

| Element            | Rule                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------ |
| Install button     | the largest element, in the thumb zone, pulsing. Labeled as the store action          |
| Player's result    | 2 or 3 numbers from the run, or their choice. Hidden for an untouched viewer          |
| Game logo and icon | tappable, same action as the install button                                           |
| Hero or key art    | alive: a bob, light rays, a blink                                                     |
| The tease          | one glimpse of real content beyond the ad                                             |
| Replay             | small, away from the install button                                                   |
| Close zone         | keep the top corners empty: the network may draw its own close button there           |

- Every tap target on the card except Replay and mute calls `adapter.install()`. Nothing else
  opens the store.
- On AppLovin, Unity and generic MRAID the adapter holds the first tap of a viewer who never
  touched the game. Pulse the button when `install()` returns `false` so the second tap follows.
- The card stays up. Do not auto-restart the game behind it, and do not open the store on a timer.
- Call `adapter.finish()` when the card appears.

## During play

- A small install button ("pill") may stay on screen the whole time; TikTok recommends one. Keep
  it out of the play area so a gameplay tap never lands on it.
- Booster or shop buttons the slice does not implement are locked with a padlock, or are honest
  install buttons with a store label. Not a control that looks playable and opens the store.

## Variants

Build variants as config, never as forks: two hook lines, two teases, an easier and a harder
tuning, two end-card layouts. Name them in the spec id (`merge-v1-hookB`). Compare on cost per
first open or retained users, not on click rate alone: a playable tends to lower clicks and
filter for people who liked what they played.
