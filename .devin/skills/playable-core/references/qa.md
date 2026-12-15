# QA for a playable

Four layers. Each one catches what the layer before cannot. Report which layers ran.

| Layer                  | Tool                                   | Proves                                                    | Does not prove                    |
| ---------------------- | -------------------------------------- | --------------------------------------------------------- | --------------------------------- |
| 1. Static              | `scripts/check-playable.mjs`           | size, package layout, no external files, the CTA is wired | that the ad runs                  |
| 2. Adapter self-test   | `scripts/selftest-adapter.mjs`         | the adapter makes each network's calls in order           | that the game calls the adapter   |
| 3. Browser, fake hosts | Playwright + `assets/fake-containers.mjs` | the built file behaves inside a stand-in container     | that the network accepts it       |
| 4. The network's tool  | each network's preview or validator    | the network accepts the file                              | device performance, review policy |

## 1. Static check

```bash
node <skill>/scripts/check-playable.mjs dist/meta/game-meta.zip --network meta
node <skill>/scripts/check-playable.mjs dist/unity/index.html --network unity --json
```

- Exit code 0 means no ERROR. Add `--strict` in CI to fail on warnings too.
- An ERROR is a broken rule: fix it.
- A WARNING is a pattern that libraries often carry as dead code (`fetch` in PixiJS's asset
  loader, `XMLHttpRequest` and `localStorage` in Phaser, `new Function` in both; `fetch` in
  three.js's `FileLoader` and an `example.com` address in its code). Keep it only when layer 3
  shows zero requests, and list it in the handover report with the reason.
- The `window.open` and `location` checks match source text. A minifier often rewrites them
  (`window.open(` becomes `n.open?.(`), so a clean static check does not prove the absence of a
  stray store exit: the browser check `no_stray_open` does.
- The script reads the head tag `window.__PLAYABLE_NETWORK__` and fails when the file is another
  network's build.

## 2. Adapter self-test

`node <skill>/scripts/selftest-adapter.mjs [path/to/adapter.ts]` on Node 22.18 or later. Run it
after any edit to the adapter. It must end with `0 failed`.

## 3. Browser QA inside fake containers

The skill ships the stand-ins, not a runner: each project keeps its own `qa/run.mjs`, because the
taps it makes depend on the game. `playables/pet-fusion/qa/run.mjs` is a working one to copy
from. It needs `playwright` and one Chromium build as dev dependencies
of the project (`npx playwright install chromium`).

Setup for every run:

- a **new browser context per run**, so no state survives. An ad that looks right on its second
  load and wrong on its first is the most common escaped bug;
- `context.addInitScript({ content: fakeContainerScript(network) })` before the page loads;
- route the two allowed external scripts to `EXTERNAL_STUBS` and count every other request;
- serve the file over `http://127.0.0.1` or open it as `file://`. Collect `console` errors and
  `pageerror`;
- read the container's view of the ad from `window.__adCalls`, and hide or show the ad with
  `window.__adFake.setViewable(false | true)`.

The playable exposes one hook for QA, `window.__qa()`, returning a plain snapshot. Keep it in every
build: it is a few bytes and makes each claim below checkable.

```ts
window.__qa = () => ({
  started,              // adapter.whenReady has called back
  paused,
  phase,                // 'wait' | 'play' | 'result' | 'endcard'
  progress,             // 0 until the viewer's first touch, then grows with play
  audio,                // AudioContext state, or null before the first touch
  cta: { x, y },        // client coordinates of the end-card install button
  pill: { x, y } | null,   // an always-visible install button, if the design has one
  hint: { x, y } | null,   // where the hint hand points: a real good move
});
```

Checks, per built network unless noted:

| Check                           | Pass when                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------- |
| `zero_requests`                 | no request other than the page itself and that network's one allowed script                  |
| `no_console_errors`             | no `console.error`, no uncaught exception, in any run                                        |
| `gate_holds`                    | applovin, unity, mraid, mintegral: `started` is false until the fake reports viewable        |
| `gate_opens`                    | `started` is true after it does                                                              |
| `pause_resume`                  | `setViewable(false)` sets `paused`, stops the clock and suspends audio; `true` undoes it     |
| `hook_alive`                    | with no input, at least 3% of pixels differ from the first frame at some point within 1.5 s (compare several frames: a loop can be back at its start at any one instant) |
| `silent_before_touch`           | `audio` is null until the first `pointerdown`                                                |
| `no_autoplay`                   | with no input, `progress` stays 0 until the end card                                         |
| `idle_reaches_endcard`          | with no input, `phase` becomes `endcard` within the idle timeout plus 5 s                    |
| `cta_calls_api`                 | a tap on `cta` (and on `pill`) adds exactly that network's call to `__adCalls`               |
| `first_tap_held`                | applovin, unity, mraid: a CTA tap as the very first touch adds nothing to `__adCalls`        |
| `no_stray_open`                 | `window.open` never appears in `__adCalls` on a network build                                |
| `mintegral_hooks`               | `gameReady` first; `gameEnd` once at the end card; `gameRetry` after Replay                  |
| `replay_resets`                 | after Replay, `phase` is `wait` again and `progress` is 0                                    |
| `active_run_ends`               | a scripted good player reaches the end card inside the planned length                        |
| `viewports`                     | no clipped or overlapping UI at 360x640, 390x844, 768x1024 and 844x390 (screenshots, by eye) |
| `mouse_and_touch`               | the whole flow works with mouse events and with touch events                                 |

After the checks pass, open the screenshots. A passing run with an unreadable banner or a button
under the notch is still a broken ad.

### Practical lessons from shipped QA runs

- **Check alignment on frame 1, not only after transitions settle.** Percentage-based offsets or
  slide-in transitions can push a hint glove off-screen or shift a centered prompt on its first
  visible frame. Also re-measure positions after an orientation switch once sliding trays finish
  moving.
- **Capture multi-frame filmstrips for reveals and animated payoffs.** Take 5-6 sequential frames
  (anticipation -> impact -> emerge -> hero) into one contact sheet and judge aesthetics by eye.
  Pass/fail assertions will not tell you a 2D burst looks cheap or a clip is undersized.
- **Verify exported ZIPs have zero leaked store URLs on platform-managed networks.** Google
  (`ExitApi.exit()`), Meta (`FbPlayableAd.onCTAClick()`) and TikTok (`openAppStore()`) resolve
  the store destination from the campaign — keep hardcoded store URLs only in `preview` / `mraid`
  builds, and remove or isolate obsolete ZIPs from delivery bundles.
- **Desktop GPU Chromium != iPhone.** Running headless Chromium with the desktop GPU (e.g. D3D11
  on Windows) speeds up 3D QA dramatically, but it hides Apple Metal shader bugs (`pow()` `NaN`
  under bloom) and iOS multi-WebGL-context tearing. Always run a real iPhone pass when shaders or
  video are involved.

## 4. The network's own tool

Links are in [networks.md](networks.md). Upload a neutral build first when the tool is public
(Google's validator link can be opened by anyone who has it). Record the date and the result in the
handover report. For a network with no tool run, write "not run".

## By hand, on a phone

Automation cannot judge these. Do them once per playable on one mid-range Android phone and one
iPhone, through each network's phone preview where it has one:

- load time on mobile data, and time to the first frame;
- frame rate during the busiest moment; heat after three replays;
- sound: starts on the first touch, stops when the app is backgrounded, obeys the mute button;
- rotation in both directions mid-play; the notch and the home indicator do not cover controls;
- the install button opens the right store page.

## What QA cannot tell you

- Whether review will approve the creative: policy is judged by people.
- Whether the ad converts. That needs live traffic and a comparison.
- Performance on low-end devices beyond the ones you held.
