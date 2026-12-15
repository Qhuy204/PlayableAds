# Shimeji Mystery Egg — M8 handover

## Local deliverables

| Network | Package | HTML | ZIP | Static check | Fake container |
| --- | --- | ---: | ---: | --- | --- |
| Meta | `dist/meta/shimeji-mystery-egg-meta.zip` | 1,771 KB | 915 KB | 0 errors, 0 warnings | pass |
| Google Ads | `dist/google/shimeji-mystery-egg-google.zip` | 1,771 KB | 915 KB | 0 errors, 0 warnings | pass |
| TikTok | `dist/tiktok/shimeji-mystery-egg-tiktok.zip` | 1,771 KB | 915 KB | 0 errors, 0 warnings | pass |

All builds are self-contained; the only allowed remote scripts are the SDK scripts required by
Google and TikTok. The in-app adapter is the only store exit. Its CTA calls are verified against
the network fakes: Meta `FbPlayableAd.onCTAClick()`, Google `ExitApi.exit()`, TikTok
`openAppStore()`.

## QA run

- Adapter self-test: 84 passed, 0 failed.
- Network fake-container smoke test: Meta, Google and TikTok — 3/3; zero unexpected requests or
console errors.
- Rules simulation: 48 passed, 0 failed.
- Pointer-driven browser play: 36 passed, 0 failed.
- UI overlap audit: 24 passed, 0 failed.
- VFX: 8 passed, 0 failed; ice freeze: 9 passed, 0 failed; contact: 4 passed, 0 failed;
  mystery rotation: 5 distinct silhouettes verified.
- End-card and secondary CTA: 3 passed, 0 failed.

## Timing decisions

- No-touch end card: 30 seconds.
- During play: inactivity ends the attempt after 15 seconds without input; active play may continue
  up to a 120-second defensive cap.
- Research references: Unity recommends building for an engaged loop of around a minute or more
  (https://unity.com/blog/unlocking-playables); IAB says a playable should offer an exit after
  30 seconds, excluding end-card content
  (https://www.iab.com/wp-content/uploads/2024/03/IAB_Creative_Guidelines_Best_Practices_Advertising_Gaming_March_2024.pdf).
  Actual optimal duration should be A/B-tested against campaign retention and install metrics.

## Not verified

- Meta Playable Preview, Google H5 Validator and TikTok's own preview were not run; local checks
  cannot guarantee network approval.
- The user's real Android/iOS devices were not available for this run. Mobile profiling and
  rendering-quality optimization are still underway in an isolated copy; see `PERF-REPORT.md` when
  available.
- The user supplied the official Android Mooshi listing:
  `com.androidapp.mooshi.ah_shimeji.my_screen_pet`. The iOS URL remains a store search fallback,
  not a verified app listing. The three exported network SDK exits do not consume that URL.
  Confirm the official iOS listing before any MRAID build.
- Confirm rights to the catalog thumbnails for Goku, Chiikawa, Stickman, Zenitsu and Luffy before
  paid distribution; catalog availability is not proof of advertising license.
