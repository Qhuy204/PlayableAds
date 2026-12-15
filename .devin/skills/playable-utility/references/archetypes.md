# Utility archetypes

One entry per kind of app. Each gives the gesture, the payoff, a beat list and the traps. Times
count from the first touch and are starting points to tune, not measured results: none of these
has shipped from this repository yet. When one does, add what was learned under its entry.

If the app fits none, build from the shape in SKILL.md: one gesture, an instant payoff, a personal
result.

## Desktop pet (Shimeji, mascot, virtual pet)

- **Gesture:** drag the pet and let go. Second gesture, if any: tap to make it react.
- **Payoff:** it dangles while held, falls, lands, then walks, climbs the screen edge or sits on
  an app icon. The charm is that it behaves on its own over the home screen.
- **Beats:** wait: the pet idles on a home screen, the hand drags it a short way. 0 s: the viewer
  drops it, it lands and walks. 4 s: "pick a friend", a tray of 3 characters, tap adds a second
  pet. 10 s: the pets interact or one climbs the edge. 16 s: result, "your screen", then end card.
- **Layers:** DOM home screen (wallpaper, icon grid). Pets as sprite sheets: CSS `steps()` or
  Canvas 2D for one or two pets, PixiJS `AnimatedSprite` for several plus particles.
- **Built once:** `playables/mooshi-shimeji` (30 November 2026; deleted 9 December 2026, never run on a
  network). What it taught:
  - four SVG pets in the DOM need no engine: the whole ad is 52 KB;
  - a viewer who follows the hints finishes five interactions in under 8 s, before any pet has
    wandered or climbed. A minimum play time (12 s) next to the interaction goal fixed that;
  - one small breathing pet and a hint hand change about 2% of the pixels, under the 3% the
    `hook_alive` check asks for. A pulsing spotlight behind the pet brought it to 3.4 to 4%;
  - put the pet rules in a module with no DOM and tune them with scripted viewers in Node first.
  - Shimeji sprite packs: 500 px PNGs named 1-8, 11-14, 22-25 (1 stand, 2-3 walk, 4 fall, 5-8
    dragged, 11 sit, 12-14 climb), facing left. Check each pack: some break the convention;
  - step sprite frames at about 5 a second; at the 60 fps render rate they look twitchy. Keep
    squash, stretch and spin light on drawn art; the frames already carry the pose;
  - a flat mock home screen looks fake: an Android-style launcher (punch-hole, labelled themed
    icons, search bar, dock, gesture bar, the viewer's own time and date) reads as a real phone.
- **Built and scaled (30 creatives):** `playables/shimeji-mystery-egg` (+ 16 pet variants),
  `mooshi-kitten-dance`, `mooshi-kitten-scream`, `mooshi-scuba-cat`, `mooshi-meme` (v01-v10),
  unified into `templates/egg-reveal`. What production taught:
  - **Template-first core:** keep all engine/UI/network files in one shared template and isolate
    creative data in a single `creative.ts` (`mode: 'shimeji' | 'video'`), with a core sync script
    and CLI generator so fixes ship cleanly across dozens of variants without code drift;
  - **Pre-prepare assets on selection:** load sprite sheets or call `video.load()` as soon as the
    user picks an option, not at reveal impact, to avoid first-reveal stutter on iOS;
  - **Balance green-screen clips by visible subject bounds:** measure non-green bounds per clip
    offline and apply per-clip `crop`, `size` (`vh`), and baseline `bottom` (`%`) so single pets
    and group clips read at consistent visual weight in both portrait and landscape;
  - **Separate multi-line teaser copy from centered prompts:** put teaser text ("Who is inside?")
    on its own line above "Tap a tool!" so the prompt stays centered on narrow, square and
    landscape viewports;
  - **3D reveal discipline:** avoid flat 2D circles/stars/fan-rays over a PBR scene — use real 3D
    volumetric light columns + 3D ground ripples inside the HDR scene, and keep everything in a
    single WebGL context with `pow()`-safe GLSL for Apple Metal.
- **Traps:** gravity and edge-walking need a tiny state machine (held, falling, landed, walking,
  climbing), not a physics engine. Characters must be ones the app ships and has the rights to.
  Keep frames small: a pet drawn 96 px tall needs about 192 px frames (256 px WebP quality 76 keeps
  3 full 16-frame Shimeji packs + 3D stage under ~1.1 MB zipped).

## Live wallpaper and theme

- **Gesture:** swipe sideways between wallpapers, or tap a thumbnail.
- **Payoff:** the whole phone changes at once: wallpaper, clock style, icon tint. Motion in the
  wallpaper (parallax on drag, particles, a looping scene) is the product, so show it moving.
- **Beats:** wait: lock screen with a slowly moving wallpaper, hand swipes. 0 s: first swipe,
  crossfade plus a small parallax. 2 to 12 s: 3 to 5 more, each from a different category.
  12 s: "set as wallpaper" button, tap it: the phone unlocks to a matching home screen.
  15 s: end card with their pick.
- **Layers:** DOM phone frame and UI. Still wallpapers as images. PixiJS only for real particle,
  shader or depth effects that the app has.
- **Traps:** images are the whole budget: 4 to 6 wallpapers at about 540 x 960 JPEG, not 20. Do
  not show a video wallpaper as a video file. Use only wallpapers the app is licensed to offer.

## Keyboard (themes, fonts, stickers)

- **Gesture:** tap a theme chip, then type a few keys.
- **Payoff:** the keyboard restyles under the finger, and typed letters appear in a chat bubble in
  the chosen font or with the chosen effect.
- **Beats:** wait: a chat screen, a plain keyboard, the hand taps a theme chip. 0 s: the theme
  applies with a ripple. 2 to 8 s: two more themes. 8 to 14 s: "type something", any key adds a
  letter of a prepared word, with key-pop feedback and sound. 15 s: the message sends, end card
  shows their keyboard.
- **Layers:** DOM and CSS only. Themes are CSS variables. GSAP for key pops.
- **Traps:** never open the device's real keyboard (no focused `<input>`). Never ask for or keep
  what a person types: use a fixed word that fills in whatever key is pressed. Keys need at least
  40 px touch targets in the scaled layout.

## Photo editor, filter, AI effect

- **Gesture:** drag a before/after divider, or tap filter thumbnails; a slider for strength.
- **Payoff:** the photo changes live.
- **Beats:** wait: a sample photo with the divider nudging. 0 s: the viewer drags, before and
  after are revealed. 4 to 12 s: 3 or 4 filters as thumbnails. 12 s: "save", a short flourish,
  end card with their edit.
- **Layers:** DOM plus two stacked images with a clipped overlay is enough for before/after. CSS
  `filter` covers brightness, contrast, saturation, blur, hue. Use PixiJS filters only for effects
  CSS cannot do.
- **Traps:** the "after" must be what the app really produces from that photo: export it from the
  app, do not paint it. No camera or photo-library access: an ad webview has none. For AI effects
  there is no model call in the ad; ship pre-rendered results and present them as examples of the
  app's output, not as live processing of the viewer's own face. Sample photos need model releases.

## Charging animation, lock-screen and widget styles

- **Gesture:** tap or swipe through styles; optionally "plug in" by dragging a cable.
- **Payoff:** the animation plays full screen with a battery number counting up.
- **Beats:** wait: a dark lock screen, a cable waiting, the hand drags it. 0 s: plug in, the first
  animation bursts. 3 to 12 s: swipe through 3 or 4 styles. 13 s: "apply", end card.
- **Layers:** DOM and CSS or SVG with GSAP for most styles. PixiJS for particle-heavy ones.
- **Traps:** do not imitate a system battery warning. The battery number is decoration: do not
  claim to read or improve the real battery.

## Launcher, icon pack, home-screen customization

- **Gesture:** tap a style, or drag a widget onto the grid.
- **Payoff:** every icon restyles in a wave.
- **Beats:** wait: a plain home screen. 0 s: first style, staggered icon flip. Then 2 or 3 more
  styles, then place one widget. Result: the finished screen.
- **Layers:** DOM grid. Icons from one atlas per style.
- **Traps:** other companies' app icons are their trademarks. Use generic glyphs or the pack's own
  designs for apps it is entitled to depict.

## AI avatar, character creator

- **Gesture:** tap choices (hair, outfit, style) on a base character.
- **Payoff:** the character updates, then a reveal of the finished look.
- **Layers:** layered sprites in DOM or PixiJS. Pre-rendered variants; no generation at run time.
- **Traps:** combinations multiply assets: 3 slots of 3 options is 9 layered sprites, not 27
  renders. Do not suggest the ad is generating anything live.

## GPS, family locator, phone finder & navigation

- **Gesture:** tap a family member / safety zone / ping button on an interactive map, drag a
  geofence radius slider, or tap a "Ring / Locate" radar pulse to find a misplaced phone.
- **Payoff:** the map smoothly pans and zooms to the live pin with animated route/distance,
  arrival badge ("Arrived at School · 2 min ago"), safe-zone pulse, or radar lock-on finding the
  phone with audio ping.
- **Beats:** wait: stylized live map with pulsing avatar pins and one highlighted target + hand
  prompt ("Tap to check in" / "Set Safe Zone" / "Find Phone"). 0 s: first tap smoothly flies the
  camera to the pin and reveals status card (ETA, battery, safe zone). 4-12 s: 2nd and 3rd
  interactions (drag Safe Zone circle around Home/School, trigger arrival notification inside the
  app UI, or switch map style / satellite view). 14-18 s: personalized safety summary card showing
  the viewer's configured circle/zone, then end card.
- **Layers:** **DOM + SVG / Canvas 2D only** (zero 3D engine needed; total playable easily fits
  150-500 KB, well under Meta's 2 MB cap). Draw the map offline using bundled stylized vector/SVG
  streets, blocks, parks and water — or one compact pre-rendered WebP map tile (`1024x1024`) with
  CSS/Canvas pan-and-zoom (`transform: translate3d(...) scale(...)`). Never request Google Maps,
  Mapbox or OpenStreetMap tiles over the network (hard rejection on every network).
- **Traps:**
  - **Strict policy line (Google Ads & Meta):** NEVER use covert tracking, cheating-partner, or
    "track without them knowing" copy/scenarios — these trigger immediate disapproval/suspension
    under Google's *Enabling dishonest behavior* policy. Always frame around mutual-consent family
    safety, parent-child check-in, finding your own lost device, or navigation/speedometer.
  - **No fake OS dialogs:** never imitate iOS/Android "Allow Location While Using App" system
    sheets or fake system push banners. Keep all alerts inside the drawn app frame.
  - **No real geolocation API calls:** never call `navigator.geolocation` inside an ad webview;
    use clean fictional/generic city blocks and sample avatars.

## Emulator and retro-console apps

Do not embed an emulator core or any game. Show the app's own interface (library, controller
layout, save states) with original placeholder art. See playable-core `references/compliance.md`.
