---
name: playable-core
description: >-
  Shared rules, network adapter, packaging and QA for HTML5 playable ads on Meta, TikTok, Google
  Ads, AppLovin, Unity Ads, Mintegral, Moloco and generic MRAID. Use for any work on a playable ad
  or interactive end card - wiring the install/CTA call (FbPlayableAd.onCTAClick, ExitApi.exit,
  mraid.open, openAppStore, window.install), exporting or zipping a build per network, size limits,
  a rejected or failing upload, MRAID lifecycle, playable QA. Also for Vietnamese requests such as
  "làm playable", "xuất playable", "đóng gói playable", "playable bị reject". Load it together
  with playable-utility (app demos) or playable-game (game slices).
allowed-tools:
  - read
  - grep
  - glob
---

# Playable Core

The part every playable shares, whatever it shows: one adapter that talks to the ad network, one
package per network, one QA pass. The experience itself belongs to a sibling skill:

- `playable-utility`: the ad demos an app (pet, wallpaper, keyboard, photo editor, UI).
- `playable-game`: the ad is a slice of a game (merge, sort, runner, pin pull, tower defense).
- `playable-3d`: the ad renders real-time 3D, on top of either of the two above.

Load one of them for the creative work. Come back here for anything that touches a network.

## Ground rules

These hold on every network. Each one is a documented rejection reason on at least one of them.

1. **Self-contained.** No request leaves the ad: no CDN, web font, analytics, remote config, `fetch`
   or XHR. Two exceptions, each for one network only: Google's `exitapi.js` and TikTok's playable SDK.
2. **One exit.** The store opens only through `adapter.install()`, from a real tap. No
   `window.open`, no `location` change, no `<a href>`, no timer that opens the store.
3. **The first tap never opens the store** on AppLovin, Unity and generic MRAID. The adapter holds
   it. Do not work around the hold.
4. **Silent until touched.** Create the `AudioContext` on the first `pointerdown`. Mute and stop
   the clock when the ad is hidden. Always offer a mute button.
5. **Start on the container's signal.** Nothing moves before `adapter.whenReady` calls back; pause
   on `onPause`, continue on `onResume`.
6. **Fit any screen.** Lay out portrait first, and stay usable in landscape and on a tablet:
   AppLovin, Unity and Mintegral require both orientations.
7. **Pointer events, not touch events,** so a mouse works too. Mintegral's review runs in a
   desktop browser.
8. **No storage.** No `localStorage`, `sessionStorage`, cookies or IndexedDB: Google bans local
   storage and ad webviews often block the rest. Keep state in memory.
9. **Honest.** Show only what the app or game really does. No fake system dialogs, fake close
   buttons or mechanics the product lacks. See [references/compliance.md](references/compliance.md).
10. **Budget raw bytes.** A single-HTML network counts the file on disk, where base64 adds a
    third. See [references/size-budget.md](references/size-budget.md).

## Workflow

1. **Intake.** Ask once, in one message: which networks, the App Store and Google Play links, the
   app or game and the one thing the ad must show, the assets on hand and who owns them. Without
   store links the build is a preview only: say so.
2. **Pick the track** and load its skill: `playable-utility` or `playable-game`.
3. **Wire the adapter.** Copy [assets/adapter.ts](assets/adapter.ts) into the project and route
   every start, pause, touch, end card and install through it
   ([references/adapter.md](references/adapter.md)). Never call a network API from feature code.
4. **Export one build per network**, each with its own `window.__PLAYABLE_NETWORK__` head tag and
   package layout ([references/export.md](references/export.md),
   [references/networks.md](references/networks.md)):
   `node <skill>/scripts/export-playable.mjs dist/index.html --name <slug> --networks meta,google,tiktok`.
   It writes each package and runs the static check on it.
5. **Static check** every deliverable:
   `node <skill>/scripts/check-playable.mjs dist/meta/index.html --network meta`.
   Fix every ERROR. Read every WARNING and say why each one is safe.
6. **Runtime QA** in a browser, inside the fake containers ([references/qa.md](references/qa.md)):
   zero requests, no console errors, the exact CTA call, the start gate, pause and resume, the
   first-tap hold, both orientations.
7. **The network's own tool.** Ask the user to run each network's preview or validator
   (links in networks.md). Local QA cannot replace it.
8. **Hand over** with the report below.

After changing the adapter or the fakes: `node <skill>/scripts/selftest-adapter.mjs` (Node 22.18
or later). It must print `0 failed`.

## Networks at a glance

Details, sources and what is still unconfirmed: [references/networks.md](references/networks.md).

| Network     | Deliverable                                | Limit                               | Install call                  | Start signal           |
| ----------- | ------------------------------------------ | ----------------------------------- | ----------------------------- | ---------------------- |
| `meta`      | ZIP, `index.html` at root (or single HTML) | ZIP 5 MB, 100 files; HTML 2 MB      | `FbPlayableAd.onCTAClick()`   | none                   |
| `moloco`    | single HTML, no ZIP                        | under 5 MB                          | `FbPlayableAd.onCTAClick()`   | none                   |
| `google`    | ZIP                                        | 5 MB, 512 files                     | `ExitApi.exit()` + exitapi.js | none                   |
| `tiktok`    | ZIP: `index.html` + `config.json` at root  | under 5 MB zipped                   | `window.openAppStore()` + SDK | none                   |
| `applovin`  | single HTML                                | 5 MB                                | `mraid.open(storeUrl)`        | MRAID ready + viewable |
| `unity`     | single HTML                                | under 5 MB                          | `mraid.open(storeUrl)`        | MRAID ready + viewable |
| `mintegral` | single HTML or ZIP (sources disagree)      | 5 MB                                | `window.install()`            | `gameReady` handshake  |
| `mraid`     | single HTML                                | 5 MB (some exchanges want 2 MB)     | `mraid.open(storeUrl)`        | MRAID ready + viewable |

Not covered: Liftoff/Vungle, Digital Turbine, Snapchat and others (notes in networks.md).
ironSource is being shut down in 2026: build for Unity Ads instead.

The safe common target is **one HTML file under 2 MB**. It fits Meta as it is, and every other
network after repackaging.

## The adapter in ten lines

```ts
import { createAdapter } from './ad/adapter';

const ad = createAdapter({
  store: { ios: APP_STORE_URL, android: GOOGLE_PLAY_URL },
  onPause: () => app.pause(),   // stop ticker, tweens, audio
  onResume: () => app.resume(),
});

await app.load();                       // decode assets, draw the first frame
ad.whenReady(() => app.start());        // the container decides when
stage.on('pointerdown', () => ad.interaction());   // gameplay touches only
cta.on('pointertap', () => ad.install());          // the only store exit
app.onEndCard(() => ad.finish());
replay.on('pointertap', () => { ad.retry(); app.reset(); });
```

## Handover report

Use this template. Never write "ready for" a network whose own tool was not run.

```markdown
# <playable name> - handover

| Network | Deliverable | Size | Static check | Fake-container QA | Network's own tool |
| ------- | ----------- | ---- | ------------ | ----------------- | ------------------ |
| meta    | dist/meta/<name>-meta.zip | 1.4 MB (HTML 1.9 MB) | OK, 2 warnings | pass | not run |

## Warnings accepted
- <rule>: <why it is safe>

## Not verified
- <network tool not run, device not tested, unconfirmed spec item>

## Honesty check
- What the ad shows that the product really does: ...
- Simplified or left out: ...
```

## Common mistakes

- Calling `FbPlayableAd`, `mraid` or `ExitApi` from feature code instead of the adapter.
- Zipping the folder, so `index.html` sits one level down. Zip the files.
- One "universal" file uploaded to every network. Each network gets its own build.
- Measuring gzip size for a single-HTML network. The limit is the file on disk.
- A capitalized TikTok SDK path. The address is all lowercase; the capitalized one fails to load.
- Starting music or a timer at load on an MRAID network, before the ad is viewable.
- Testing in a browser profile that already ran the ad. Use a fresh context each run.
- Reporting a network as passed when only the local checks ran.

## Files

- [assets/adapter.ts](assets/adapter.ts): the reference adapter. Copy it into the project.
- [assets/fake-containers.mjs](assets/fake-containers.mjs): network stand-ins for QA.
- [scripts/export-playable.mjs](scripts/export-playable.mjs): one built page in, one package per network out.
- [scripts/check-playable.mjs](scripts/check-playable.mjs): static check of one deliverable.
- [scripts/selftest-adapter.mjs](scripts/selftest-adapter.mjs): adapter against the fakes, no browser.
- [references/networks.md](references/networks.md): per-network contract, sources, open questions.
- [references/adapter.md](references/adapter.md): adapter contract and per-network behavior.
- [references/export.md](references/export.md): what goes into each network's package.
- [references/qa.md](references/qa.md): static, runtime and manual QA.
- [references/size-budget.md](references/size-budget.md): measured engine sizes and asset rules.
- [references/compliance.md](references/compliance.md): what an ad may claim and show.
- [NOTICE.md](NOTICE.md): sources and licenses.
