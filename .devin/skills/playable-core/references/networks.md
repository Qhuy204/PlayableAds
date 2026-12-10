# Networks: packaging, install call, lifecycle

Last full review: 30 November 2026. Networks change their specs. Before the first delivery to a
network, re-read its page and run its own preview tool.

How to read the status marks:

- **[doc]** read on the network's own documentation during the November 2026 review.
- **[2nd]** known only from third-party write-ups or other tools' notes. Treat as likely, not certain.
- **[open]** sources disagree or nothing confirms it. Settle it in the network's own tool.

Sizes: `scripts/check-playable.mjs` uses 1 MB = 1,048,576 bytes and warns within 5% of a limit,
because no network says which megabyte it means.

## Contents

- [Meta](#meta) · [Moloco](#moloco) · [Google Ads](#google-ads) · [TikTok](#tiktok)
- [AppLovin](#applovin) · [Unity Ads](#unity-ads) · [Mintegral](#mintegral) · [Generic MRAID](#generic-mraid)
- [Not covered](#not-covered) · [Where to start](#where-to-start)

## Meta

Target name `meta`. Facebook, Instagram and Audience Network.

| Item         | Rule                                                                                            | Status |
| ------------ | ----------------------------------------------------------------------------------------------- | ------ |
| Deliverable  | a single HTML file, or a ZIP                                                                    | [doc]  |
| ZIP          | up to 5 MB, at most 100 files                                                                   | [doc]  |
| HTML file    | up to 2 MB, alone or as `index.html` inside the ZIP                                             | [open] |
| Install call | `FbPlayableAd.onCTAClick()`                                                                     | [doc]  |
| Start signal | none: start at load                                                                             | [doc]  |
| Banned       | `mraid.js`, XHR and any external request, JavaScript redirects                                  | [doc]  |
| Layout       | built in portrait, responsive                                                                   | [doc]  |
| Campaign     | app promotion objective only; needs a lead-in video; upload in Ads Manager                      | [doc]  |
| `index.html` | at the root of the ZIP                                                                          | [2nd]  |

- **2 MB or 5 MB?** Meta's developer documentation and its upload error messages state 2 MB for
  the HTML file. The specification panel of the Playable Preview tool states 5 MB for `index.html`
  (reported by another tool's maintainers, 2 November 2026). Build to 2 MB: it passes both.
- **Placements.** Facebook Feed and Stories and Audience Network play the interactive part.
  Instagram placements show only the lead-in video. Audience Network skips the lead-in video.
- Source: <https://developers.facebook.com/docs/app-ads/formats/playable-ad/>
- Own tool: <https://developers.facebook.com/tools/playable-preview/> (needs a Meta business
  login). It reports "FbPlayableAd.onCTAClick() activated successfully" after a tap on the CTA.

## Moloco

Target name `moloco`. The cheapest second network after Meta: the same install call.

| Item         | Rule                                  | Status |
| ------------ | ------------------------------------- | ------ |
| Deliverable  | a single HTML file. A ZIP is refused  | [2nd]  |
| Limit        | under 5 MB                            | [2nd]  |
| Install call | `FbPlayableAd.onCTAClick()`           | [2nd]  |
| Banned       | `mraid.js`, XHR                       | [2nd]  |

- Moloco's help center blocks automated reading, so every row comes from search excerpts of its
  guide. Ask the user to open the page once before the first delivery.
- Source: <https://help.moloco.com/hc/en-us/articles/24124525963799-Playable-and-Interactive-End-Card-IEC-creative-guide>

## Google Ads

Target name `google`. App campaigns only.

| Item         | Rule                                                                                          | Status |
| ------------ | --------------------------------------------------------------------------------------------- | ------ |
| Deliverable  | ZIP, relative paths only                                                                      | [doc]  |
| Limit        | 5 MB, at most 512 files; up to 20 ZIPs per ad group                                           | [doc]  |
| Orientation  | `<meta name="ad.orientation" content="portrait">` (or `landscape`, or `portrait,landscape`)  | [doc]  |
| Install call | `ExitApi.exit()`                                                                              | [doc]  |
| Script       | `https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js` in `<head>`           | [doc]  |
| Start signal | none                                                                                          | [doc]  |
| Banned       | local storage; sound before the user interacts; outside files except Google-hosted libraries | [doc]  |
| `index.html` | at the root of the ZIP                                                                        | [2nd]  |

- Without `exitapi.js`, Google adds its own install button and the ad's own CTA does nothing. The
  adapter calls `ExitApi.exit()`, so the script tag is required here.
- Google allows its own hosted fonts and a few hosted libraries. Do not use that allowance: an
  inlined asset keeps one code base for every network.
- The same ZIP is rejected by Campaign Manager and Display & Video 360, which want a `clickTag`
  (reported by another tool's maintainers, 2 November 2026). This target is for Google Ads only.
- Source: <https://support.google.com/google-ads/answer/9981650>
- Own tool: <https://h5validator.appspot.com/adwords/asset>. Keep "Select for App Campaigns"
  ticked. Anyone with the link can open an upload: never upload a client build there.

## TikTok

Target name `tiktok`. Covers TikTok placement and TikTok Ad Network (formerly Pangle): one spec.

| Item         | Rule                                                                                         | Status |
| ------------ | -------------------------------------------------------------------------------------------- | ------ |
| Deliverable  | ZIP, smaller than 5 MB after compression                                                     | [doc]  |
| Layout       | `index.html` and `config.json` in the first-level directory                                  | [doc]  |
| config.json  | `{ "playable_orientation": 0 }` with 0 = either, 1 = portrait only, 2 = landscape only       | [doc]  |
| Script       | `https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js`       | [doc]  |
| Script place | at the bottom of `<body>`, before the developer's own JS                                     | [doc]  |
| Install call | `window.openAppStore()`. The SDK does the jump: never open the store yourself                | [doc]  |
| Start signal | none                                                                                         | [doc]  |
| Banned       | the `mraid.js` format, HTTP requests, external dynamic loading, JavaScript redirects         | [doc]  |
| Campaign     | needs a video, image or carousel next to the playable; upgraded Smart+ App Promotion         | [doc]  |

- **Key casing.** TikTok's own page shows `playable_orientation`, all lowercase (read 30 November
  2026). Several third-party pages quote `Playable_orientation` for the TikTok-placement article,
  which did not load during the review. Write the lowercase key. If Ads Manager rejects the ZIP on
  the config, try the capitalized key and record the result here. [open]
- **SDK path casing.** Use the all-lowercase address above. A capitalized `Playable/sdk/Playable-sdk.js`
  appears in some guides and returns 404.
- **JSON.** TikTok's own example ends with a trailing comma, which is not valid JSON. Write
  `{"playable_orientation": 0}`.
- TikTok recommends, without requiring: a guide the viewer understands within 2 seconds; sound only
  after a tap; a store button visible throughout; moving on by itself after 10 seconds without input.
- Source: <https://ads.tiktok.com/help/article/how-to-create-tiktok-pangle-playable-ads>
- Own tool: upload in TikTok Ads Manager (Assets > Creative Library > Playables). It validates the
  ZIP and gives a QR code for a phone preview. A banner confirms the store call; the store itself
  does not open in preview.

## AppLovin

Target name `applovin`.

| Item         | Rule                                                                              | Status |
| ------------ | --------------------------------------------------------------------------------- | ------ |
| Deliverable  | a single HTML file, every asset inlined (base64)                                  | [doc]  |
| Limit        | 5 MB                                                                              | [doc]  |
| Protocol     | MRAID 2.0. The container injects `window.mraid`: add no `mraid.js` script tag     | [doc]  |
| Install call | `mraid.open(storeUrl)`                                                            | [doc]  |
| Start signal | MRAID ready (state not `loading`)                                                 | [doc]  |
| First tap    | must not open the store                                                           | [doc]  |
| Timers       | any countdown starts only after the first interaction                             | [doc]  |
| Audio        | muted until the first interaction; stops when the ad is hidden                    | [doc]  |
| Orientation  | portrait and landscape both required                                              | [doc]  |
| WebGL        | show a fallback if WebGL is unavailable                                           | [doc]  |

- The adapter also waits for viewable, which AppLovin's page does not ask for. It is the safer
  reading. [open]
- Source: <https://support.applovin.com/en/growth/promoting-your-apps/creatives/best-practices-and-guidelines>
- Own tool: <https://p.applov.in/playablePreview?create=1> (no login). It shows "You have
  successfully clicked" after the CTA. Test both orientations with its Rotate button.

## Unity Ads

Target name `unity`.

| Item         | Rule                                                                                  | Status |
| ------------ | ------------------------------------------------------------------------------------- | ------ |
| Deliverable  | one minified `index.html`, every asset inlined as base64                              | [doc]  |
| Limit        | under 5 MB                                                                            | [doc]  |
| Protocol     | MRAID 3.0, injected by the webview (no script tag)                                    | [doc]  |
| Install call | `mraid.open(storeUrl)`, only after gameplay and a deliberate tap, never the first tap | [doc]  |
| Start signal | MRAID `ready`, then viewable                                                          | [doc]  |
| Hidden       | pause and mute on `viewableChange`                                                    | [doc]  |
| Banned       | XHR                                                                                   | [doc]  |
| Orientation  | responsive in portrait and landscape. Single-orientation builds are deprecated        | [doc]  |
| Devices      | Android 5 and later, iOS 13 and later                                                 | [doc]  |

- Unity's best practices: a first interaction within 2 seconds, the mechanic understood in 3 to 5
  seconds.
- The adapter also listens to `exposureChange` (MRAID 3). Unity's pages name `viewableChange` only.
- Sources: <https://docs.unity.com/en-us/grow/acquire/creatives/playable/specifications>,
  <https://docs.unity.com/en-us/user-acquisition/creatives/best-practices/playable>
- Own tool: not identified in this review. Ask the user how their Unity account previews playables.

## Mintegral

Target name `mintegral`. The least certain contract in this file.

| Item         | Rule                                                                             | Status |
| ------------ | -------------------------------------------------------------------------------- | ------ |
| Limit        | 5 MB                                                                             | [doc]  |
| Deliverable  | "HTML (single file)" in the AppGrowth help center's asset table                  | [doc]  |
| Deliverable  | a ZIP where the ZIP, the folder and the HTML share one name (`x.zip > x/x.html`) | [2nd]  |
| Assets       | everything except JS and HTML inlined as base64                                  | [2nd]  |
| Install call | `window.install()`                                                               | [2nd]  |
| Lifecycle    | `window.gameReady()` once loaded, `window.gameEnd()` on win or loss              | [2nd]  |
| Optional     | `window.gameRetry()` on replay; the container calls `gameStart()`, `gameClose()` | [2nd]  |
| Protocol     | not MRAID                                                                        | [2nd]  |
| Orientation  | renders in portrait and landscape, free rotation                                 | [doc]  |
| Banned       | a custom close button, a custom loading screen                                   | [2nd]  |
| Review       | runs in a desktop browser with a mouse; 3 to 5 business days                     | [2nd]  |

- **HTML or ZIP?** [open] Mintegral's help center (read 30 November 2026) lists the playable as a
  single HTML file. The Mindworks guideline, as quoted by several third parties including Unity's
  Playworks documentation, describes the same-name ZIP. The Mindworks page itself needs a browser
  and could not be read. Build both, and let the Mindworks test tool decide.
- **Start callback name.** [open] One widely used SDK listens for `mintGameStart` / `mintGameClose`;
  other tools define `gameStart` / `gameClose`. The adapter defines all four.
- **The gate.** The adapter calls `gameReady()` and waits for the start callback. If the test tool
  shows a frozen first frame, the container never called it: report that instead of removing the gate.
- Sources: <https://helpcenter.mintegral.com/en/docs/asset-specs>,
  <https://helpcenter.mintegral.com/en/docs/playable-ad-guide>
- Own tool: the Mindworks Playable Test Tool, <https://www.mindworks-creative.com/review/doc>.
  Every test case must be green.

## Generic MRAID

Target name `mraid`. For an MRAID buyer without a target of its own. It behaves like `unity`,
first-tap hold included.

- Digital Turbine (formerly AdColony): MRAID 2.0, about 2 MB recommended. [2nd]
- ironSource Exchange's MRAID guidelines state 4 MB for assets plus code. [2nd]
- Keep an `mraid` build under 2 MB unless the buyer's own page says more.

## Not covered

No adapter target and no check for these. Do not improvise one: read the network's page with the
user first, then add a target here, in `adapter.ts`, the fakes and `check-playable.mjs` together.

- **ironSource.** Direct demand ended on 30 April 2026; the exchange and the iAds SDK end on 31
  December 2026. Unity Ads is the migration path. Do not start new work for it.
- **Liftoff / Vungle.** Three submission paths with different packages: Accelerate (HTML or ZIP,
  5 MB, `mraid.open`), Vungle Adaptive (a flat ZIP with `ad.html`,
  `parent.postMessage('download','*')`), and the exchange (MRAID 2.0). [2nd] Its own pages disagree
  on whether to post `complete`. Ask which path the account uses before building.
- **Snapchat, Chartboost, InMobi, Tapjoy and other DSPs.** The open-source `@smoud/playable-sdk`
  (MIT) maps about 27 networks behind one API and measures 9.6 KB minified. Read its source for a
  network's call names before writing a new target; do not treat it as proof of a network's rules.

## Where to start

Meta, Google and TikTok first: their three contracts differ the most (a bare call, a script plus a
meta tag, a script plus a manifest), so an exporter that handles all three handles the rest.
Then Moloco (the Meta build as a single file), then AppLovin and Unity (the MRAID gate).
