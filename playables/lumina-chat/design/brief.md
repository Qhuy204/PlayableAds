# Lumina Google style-preview batch

## Source and scope

- Product: Lumina: Character AI Chat, Google Play package `com.asiadragon.aichat.roleplay`.
- Live content source: `GET /styles?kind=image_to_image` from `api.md`; each build resolves a named style and downloads its `pictureBefore` / `pictureAfter` previews at build time.
- Creative: one portrait before/after swipe comparison per ad, then a Lumina install end card.
- Network: Google Ads App campaigns; package each creative as a ZIP with `index.html` at the root and the Google Exit API tag.
- Audience disclosure: the creative marks Lumina as 21+ only, matching the Play listing.
- Runtime: no API calls, media jobs, tracking, external assets, storage, or generated media. The only external script is Google's allowed `exitapi.js`.
- Important boundary: the ad compares the API's existing style previews. It does not claim that the ad itself generated a viewer-specific image. The end card describes the roleplay/chat feature listed on Google Play.

## Variants

Twenty active image styles with both preview images are used. See `google-variants/manifest.json` for live style IDs and categories.

## Interaction

1. The style preview is visible at load, with a swipe hint.
2. The viewer drags the divider to compare the exact API `pictureBefore` and `pictureAfter` samples.
3. At the after edge, a short result beat appears and the end card follows.
4. Idle visitors reach the end card without being shown a made-up user result.
5. Install calls `ExitApi.exit()` only from the two clearly labeled install buttons.

## Assets

- Before/after examples: GeneralAi API style preview URLs, downloaded with the API's read-only Bunny token, resized to JPEG for the build.
- App icon: Google Play listing icon.
- No externally hosted fonts or runtime media.
