---
name: playable-utility
description: >-
  Build a playable ad that demos a utility or lifestyle app instead of a game - desktop pet or
  Shimeji, live wallpaper, theme or icon pack, keyboard, photo editor or filter, charging
  animation, launcher, widget, AI avatar, any "try the feature before you install" ad. DOM and CSS
  first, PixiJS for effects, GSAP for motion. Use whenever the thing being advertised is an app
  feature rather than gameplay, including Vietnamese requests such as "làm playable cho app",
  "playable Shimeji", "playable hình nền", "playable bàn phím". Always load playable-core with it.
allowed-tools:
  - read
  - grep
  - glob
---

# Playable Utility

A utility playable lets the viewer use one feature of the app for about 20 seconds and leaves them
holding a result they made. Network wiring, packaging, QA and the honesty rules live in
`playable-core`: load it first. If the ad is a slice of a game, use `playable-game` instead.

## What it is

- **One feature, one gesture.** Drag the pet. Swipe the wallpapers. Tap a keyboard theme. Slide the
  filter. Not a tour of the app.
- **The real feature.** The gesture and its result match what the installed app does. Use the
  app's own screens, art and names. See playable-core `references/compliance.md`.
- **A result the viewer made.** Their wallpaper on the lock screen, their pet's outfit, their
  edited photo. The end card shows it back to them.
- **Short.** 15 to 25 seconds of interaction. These lengths are house defaults to test, not
  network rules.

## Decide before building

Write the answers in `design/brief.md` in the project. Ask the user when the brief does not say.

1. **Which feature** sells the app, and what gesture drives it in the real app?
2. **What is the payoff** of one gesture? It must be visible within half a second.
3. **What does the viewer end with?** A personal result, named on the end card.
4. **Which archetype** is closest ([references/archetypes.md](references/archetypes.md))?
5. **Which layer draws what** (next section)? Default to the lightest one that works.
6. **Assets:** real screenshots, exported art, the icon, the store name. What is missing?

## Pick the layers

| The ad needs                                                    | Use                         | Runtime cost |
| --------------------------------------------------------------- | --------------------------- | -----------: |
| Screens, buttons, text, lists, sliders, a keyboard, a phone UI  | DOM + CSS                   |         0 KB |
| Timed motion, sequences, springy feedback                       | GSAP                        |        71 KB |
| A few moving sprites, simple particles, a drawing surface       | Canvas 2D                   |         0 KB |
| Many sprites, filters, blend modes, shaders, heavy particles    | PixiJS (WebGL) under the UI |       482 KB |
| Photo filters on a real image                                   | CSS filters, else PixiJS    |    0 or 482 KB |
| A 3D showcase or effect that is itself the payoff               | three.js via `playable-3d`  |       522+ KB  |

- **DOM first.** Text, layout, localization and tap targets are free and exact in the DOM. A
  keyboard or settings screen rebuilt on a canvas is slower to make and worse to read.
- **PixiJS is the effects layer,** one transparent canvas under or over the DOM, never the whole
  interface. Add it only when a row above needs it.
- **No Phaser here.** If the ad needs physics, levels or a win condition, it is a game: switch to
  `playable-game`.
- **3D is the exception, not a layer.** A rotating character or product can sell an app, but the
  engine costs more than everything else combined; use the `playable-3d` skill and write the
  reason into the brief. Never advertise a 2D app with a 3D scene the app does not have.
- Patterns, CSS and the PixiJS setup: [references/dom-pixi.md](references/dom-pixi.md).

## The shape of the ad

```text
wait     The app scene is alive. One target glows, a hand shows the gesture, one line of copy.
         Nothing else moves forward. No sound yet.
try      First touch: an immediate, visible result. Then 2 to 4 more uses of the same gesture,
         each a little richer (a new skin, a second pet, a stronger effect).
result   The viewer's own outcome, full screen, for about 1.5 s.
endcard  Their result, the app icon and name, one install button, a small Replay.
```

Three ways to reach the end card, all required:

- **Goal:** the planned number of interactions is done.
- **Time cap:** about 25 seconds after the first touch.
- **Idle:** about 10 seconds with no input at all. An untouched viewer goes straight to the end
  card, with no made-up result.

Rules that keep it honest and approvable:

- **Wait for the first touch.** The scene may breathe and the hand may loop, but the ad never
  performs the gesture for the viewer.
- **The hint only points.** It returns after about 2.5 seconds without input.
- **Every touch answers at once:** motion in the same frame, sound if unmuted.
- **An install button is always reachable,** small during play, dominant on the end card. Label it
  for what it does: "Install", "Get the app".
- **A mute button, always,** and it is not a gameplay touch.
- Do not imitate the phone's system UI to draw a tap. A drawn phone frame around the app's own
  screens is fine.

## Build order

1. `design/brief.md`: the six answers above, the beat list with times, the asset list with sources.
2. Static layout in DOM and CSS for 360x640, then landscape and tablet. No logic yet.
3. The state machine: `wait -> try -> result -> endcard`, driven by one clock that the adapter can
   pause. Keep tunables in one config object
   ([references/experience-spec.md](references/experience-spec.md)).
4. The gesture and its payoff. Then the hint hand, the idle timeout and Replay.
5. Effects layer (PixiJS) only now, if the brief needs it.
6. End card, mute, install buttons through `adapter.install()`.
7. `window.__qa()` snapshot, then export, check and QA per `playable-core`.

Keep the experience data-driven: copy, colors, asset names, counts and timings in the config, so a
new variant is a new config and not a new code path.

## Size

Most utility playables fit in 2 MB without effort when they stay in the DOM. Screenshots are the
usual cost: crop to the phone area, downscale to the drawn size, and prefer rebuilding flat UI in
CSS over shipping it as an image. Budget table: playable-core `references/size-budget.md`.

## Common mistakes

- A feature tour. Three features at 7 seconds each teach nothing; one feature used four times does.
- Rendering the app's interface on a canvas because an engine was already loaded.
- A result screen that is the same for everyone. Show what this viewer picked.
- Showing a premium or unreleased feature as if it were free and present.
- Fake notifications or system prompts as the hook.
- Text baked into images: it cannot be localized and blurs on tablets.
- Forgetting landscape. The phone mock moves to one side and the copy to the other; nothing is
  cut off.
- Autoplaying the gesture "to show how it works". Use the hint hand.

## Files

- [references/archetypes.md](references/archetypes.md): per app type, the gesture, payoff, beats, layers and traps.
- [references/dom-pixi.md](references/dom-pixi.md): page skeleton, scaling, input, PixiJS and GSAP setup, pause and fallback.
- [references/experience-spec.md](references/experience-spec.md): the config shape and the state machine.

For PixiJS and GSAP API details use the official skills if they are installed (`pixijs`,
`gsap-core`, `gsap-timeline`). They are not bundled here.
