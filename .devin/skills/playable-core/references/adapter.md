# The adapter contract

`assets/adapter.ts` is the only code that names an ad network. Feature code calls five methods and
two callbacks. Copy the file into the project; do not import it from the skill folder.

## Life of a playable

```text
load assets, draw frame 1
   -> ad.whenReady(start)      container decides when `start` runs
   -> start()                  the hook animates; the gameplay clock stays held
   -> first pointerdown        ad.interaction(); create the AudioContext; the clock runs
   -> play                     ad.interaction() on every gameplay touch
   -> end card                 ad.finish()
   -> CTA tap                  ad.install()
   -> Replay tap               ad.retry(), then reset and wait again
onPause / onResume             any time after start()
```

## Methods

| Call                   | When                                                | What the adapter does                                                           |
| ---------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------- |
| `createAdapter(opts)`  | once, at module start                               | reads `window.__PLAYABLE_NETWORK__`; throws on an unknown name                   |
| `whenReady(start)`     | once, after assets are decoded                      | runs `start` at once, or after the container's start signal (table below)       |
| `interaction()`        | each gameplay `pointerdown`                         | counts touches for the first-tap hold. Not for the mute button or a CTA         |
| `install()`            | a tap on any install button                         | makes the network's call. Returns `false` when the tap was held or no API exists |
| `finish()`             | the end card appears                                | Mintegral `gameEnd()`, once per round                                           |
| `retry()`              | Replay tapped                                       | Mintegral `gameRetry()`                                                         |
| `onPause` / `onResume` | options                                             | called when the container or the page hides and shows the ad                    |

`install()` ignores a second call within 500 ms, so a double tap fires once.

## What each network gets

| Target               | `whenReady` waits for                                 | `install()` calls              | Pause source                                         |
| -------------------- | ----------------------------------------------------- | ------------------------------ | ---------------------------------------------------- |
| `preview`            | nothing                                               | `window.open(store, '_blank')` | `visibilitychange`                                   |
| `meta`, `moloco`     | nothing                                               | `FbPlayableAd.onCTAClick()`    | `visibilitychange`                                   |
| `google`             | nothing                                               | `ExitApi.exit()`               | `visibilitychange`                                   |
| `tiktok`             | nothing                                               | `window.openAppStore()`        | `visibilitychange`                                   |
| `applovin`, `unity`, `mraid` | MRAID `ready`, then viewable                  | `mraid.open(storeUrl)`         | `viewableChange`, `exposureChange`, `visibilitychange` |
| `mintegral`          | `gameReady()` sent, then the container's `gameStart()` | `window.install()`            | `gameClose()` / `gameStart()`, `visibilitychange`    |

- **Store URL.** Only MRAID targets and `preview` use `opts.store`. iOS is detected from the user
  agent (iPhone, iPad, iPod, or a Macintosh with touch points); everything else gets the Android
  link. The other networks take the destination from the campaign.
- **First-tap hold.** On `applovin`, `unity` and `mraid`, `install()` does nothing until one touch
  has happened. The held tap itself counts, so a viewer who goes straight to the end card opens the
  store on the second tap. Show a small "tap again" pulse on the button when `install()` returns
  `false` there, so the hold does not look broken.
- **Outside a container.** A network build opened from disk finds no API. `install()` returns
  `false` and logs `install-unavailable`. It never falls back to `window.open`: a network build
  must not navigate by itself. Use the `preview` build to try the store link.
- **Every build carries every network's call names** as untaken branches. The head tag picks one
  at run time. If a network's validator ever objects to a foreign name such as `mraid` in a Meta
  build, split the adapter per network at build time and record the finding in `networks.md`.

## The head tag

The exporter writes it first in `<head>`, one value per build:

```html
<script>window.__PLAYABLE_NETWORK__="unity"</script>
```

`check-playable.mjs` reads it to confirm that a file is the build it claims to be: uploading the
Unity file to Meta is an ERROR there, not a silent pass.

## What `onPause` must stop

All of it, or the ad keeps playing sound under another app:

- the render and update loop (`app.ticker.stop()`, `game.pause()`, or your own flag);
- tweens and timelines (`gsap.globalTimeline.pause()`);
- every timer that advances gameplay: drive them from the loop's clock, not `setTimeout`, so
  stopping the loop stops them;
- audio: `audioContext.suspend()`, and resume it only in `onResume` after a touch has happened.

## Rules for feature code

- Never read `window.mraid`, `FbPlayableAd`, `ExitApi`, `openAppStore` or `install` directly.
- Never branch on the network name for gameplay. A layout difference between networks is a bug
  source; a legal difference (a close-button zone) goes through one config value.
- Call `install()` only inside a user-gesture handler. A timer that calls it is an auto-redirect.
- Keep the adapter's `log` option local: print it in `preview`, drop it elsewhere. Never send it.

## Using `@smoud/playable-sdk` instead

It is a sound alternative when the list of networks is long: MIT, 9.6 KB minified, about 27
networks, selected with build-time constants. It does not include the first-tap hold, and it
falls back to `window.open` when no API is found. Add both behaviors around it if you adopt it.

## Testing the adapter

```bash
node <skill>/scripts/selftest-adapter.mjs                 # the reference file
node <skill>/scripts/selftest-adapter.mjs src/ad/adapter.ts   # the project's copy
```

It drives every target against `assets/fake-containers.mjs` without a browser: the start gate,
pause and resume, the exact install call, the first-tap hold, the double-tap guard, the store URL
per platform, and silence outside a container. Run it after any change to either file.
