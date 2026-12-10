# Assets from the game's own frames

Every asset in a playable comes from what the user supplied: a gameplay recording, screenshots, the
game's own art, 3D and audio files, a logo, a font, store links. Scenario rebuilds what the frames show
at full detail, or matches the studio's files; it never invents the game.

## Inputs

| Case                       | Motion and payoff from                 | Stills (plate, sprites, HUD) from                                  |
| -------------------------- | -------------------------------------- | ------------------------------------------------------------------ |
| Recording only (preferred) | the recording                          | its frames                                                         |
| Screenshots only           | the genre guide and `game_description` | the screenshots                                                    |
| Both                       | the recording                          | the recording's frames; the screenshots only as a reference       |
| The studio's own files, with any of the above | the recording, or the genre guide | the supplied files, in the mode chosen per kind of asset (as supplied, complement, derive); frames for what they do not cover: [existing-assets.md](existing-assets.md) |

- With a recording, never edit from the client's store screenshots or marketing key art: rebuild every
  plate, sprite and HUD crop from frames. Screenshots help read layout and small detail. Two exceptions,
  both the user's choice: files supplied as the game's own art (used as supplied, or as references for
  what is missing), and a key art the user asked to derive the assets from
  ([existing-assets.md](existing-assets.md)).
- Where a recording and a screenshot disagree, the recording wins.
- With screenshots only, the beat sheet and timings come from the genre guide. Ask for a short clip.

## Rights and source check

Answer these at the top of `analysis/brief.md` before using any frame:

- **Rights.** An ad for a game needs the owner's assets or written permission. Ask the user to
  confirm they own or license the game, and that any supplied art, music, fonts and models may be used
  in ads (a licence for the game does not always cover ads). Write the answer, or "not confirmed".
- Unattended, write "not confirmed", build, and open `notes.md` with it: the build is a test until
  the user confirms the rights.
- **First-party capture or third-party video?** A video found online is a reference only. Ask for a
  raw device capture, the logo, the store links and the font. Signs of a third-party capture: soft
  upscaled frames, spliced clips with a jumping timer or score, a cut to another game, player
  controls or a play button, subscribe badges.
- **Platform UI is never art.** Do not copy player controls, captions, overlays or face-cams,
  watermarks, the mouse cursor, letterbox bars, progress bars, timestamps, or anything after a cut
  to another clip. List what you see.
- **Crop per element before uploading,** so no job sees an overlay. Never use footage past a cut.

## Working with frames

- Score frame sharpness (edge variance) when picking stills; the sharpest frame of a moment wins.
- A character can change outfit within one recording: describe what the video shows and ask which
  look is on model.
- Make a 4 fps contact sheet first. Then pull full-resolution PNGs only at chosen moments:
  `ffmpeg -ss <t> -i gameplay.mp4 -frames:v 1 f_<t>.png`.
- Pick frames per element, not one master frame: the calm setup frame for the HUD and the plate, the
  clean moment after effects for pieces, the payoff moment for the hero pose. Skip motion-blurred
  frames.
- Upload 3 to 5 frames with `upload_asset`. Give each job only the frames that show its elements.
- The asset map in `analysis/design.md` lists the source frame of every asset (`f_0.1`,
  `screenshot 2`, or "code").
- **Recordings glitch.** Numbers drift, labels flip, pieces change color. Write them under
  "recording glitches, do not copy" in the brief, and redraw every HUD number live.
- **Missing views** (a level-2 tower never shown, a worried face) are designed as variants of what
  the frames show. List them as open questions for the user.

## Generating with Scenario

Connection, uploads and the core loop are in the `scenario` skill. For each asset:

1. `recommend` with the table's `capability` value and the user's words as `prompt`; read
   `next_step`. The `prompt` carries what the value cannot: edit, transparent, music or SFX.
2. `model_schema_get` on the pick: sizes, reference slots, transparent background, take count.
3. `dry_run` with the references attached, since references can change the price. Once per model and
   reference count is enough: a job that repeats both (the next SFX, a second sheet) skips it.
4. `model_run` with `wait=false`, then `jobs_wait`. Keep at most 4 jobs in flight.
5. `asset_download` (`png` for images; omit the format for audio), then
   `curl -fsSL -o <file> "<url>"`.

| Asset                             | `capability` | Settings that worked                                                              |
| --------------------------------- | ------------ | --------------------------------------------------------------------------------- |
| Plate                             | `img2img`    | 2 to 3 frames as references, high quality, 1152 x 2048                            |
| Sprite sheets                     | `img2img`    | transparent background, 1536 x 1024, 3 x 2 cells, the frames that show each piece |
| Moving characters (any body)      | `img2img`    | transparent background, 2048 x 1024, 4 x 2: two views of one cycle; see [sprite-motion.md](sprite-motion.md) |
| Logo, only when none was supplied | `img2img`    | transparent background, frames as style references                                |
| Clean render for 3D               | `img2img`    | 1024 x 1024, one object, plain mid-gray background                                |
| 3D model                          | `img23d`     | low poly; see [3d-games.md](3d-games.md)                                          |
| Seamless texture                  | `txt2img`    | 1024 x 1024, tiles in both directions                                             |
| SFX                               | `txt2audio`  | 0.3 to 2.5 s, one take each                                                       |
| Music                             | `txt2audio`  | 30 s instrumental loop                                                            |

Detail per lane: `scenario-image` (edits, references), `scenario-game-assets` (sheets, cut-outs),
`scenario-audio` (SFX, music), `scenario-3d` (image-to-3D). Walk, run, fly and swim cycles for any
body: [sprite-motion.md](sprite-motion.md).

- **Check the schema before a sheet or logo job:** the model must return a transparent background
  with several references attached; `recommend`'s first pick may not.
- **A 429 `parallel-custom-jobs`:** wait for your own running jobs with `jobs_wait`, then launch the
  rest. Never resubmit at once.

## Prompt patterns

- **Plate:**
  1. "Remove: ..." naming every character, item, effect, number and HUD element with its position.
  2. "Keep exactly the same: ..." for the scenery, framing and camera.
  3. "Fill where characters were with matching floor; nothing on the floor."
  - For soft frames add "the frames are small and a little soft: redraw at full detail, same
    design".
  - Name reusable slots to empty: "the five round slots become empty wooden recesses".
- **Sheets:**
  - "Strict 3 columns by 2 rows, exactly one element per cell, generous empty transparent space,
    nothing crossing a cell border, no grid lines, no labels."
  - Number each cell with its view direction.
  - For color variants: "match the pieces in the reference frames exactly; only the color changes".
  - Ask for blank panels (gates, buttons) and draw the numbers in code.
  - Use two sheets (characters, props) rather than one crowded sheet.
- **Cutting sheets.** The grid is never exact: cut with `"blob": n` and check
  `prep_assets.py --blobs`. Glowing art (stars, rings, fire) touches across cells: cut it with
  `crop` boxes and `"largest_blob": false`. Drop glow halos with `alpha_floor`.
- **Logo.** Use the user's logo when supplied, keyed off a plain background with `"key": true`. Pad
  it before trimming so its glow is not cut flat, and fade the glow at the edges. With no logo
  supplied, generate one with a transparent background, point the slot's `src` at
  `assets/raw/logo.png` and remove `key` and `key_tol`: keying cuts lines through a generated logo's
  letters.
  Otherwise ask for a transparent background first, and key a flat background only as the fallback.
- **Music:** "Starts immediately at full energy on the first beat, no intro, no fade in, no outro,
  loops seamlessly." Trim trailing silence with `max_s`. If a take fades out anyway, cut the loop on whole bars and check its last
  second for silence.
- **SFX:** short, with an instant onset. Nobody can listen during an agent run: pick by onset and
  loudness, boost quiet takes with `boost_db`, and say in the report that the audio was not heard.
  Prompt for an "instant attack" and pass `negativePrompt: "music, voice, background noise"` where
  the model takes one.

## Report

`notes.md` lists every Scenario job id, the source frame or supplied file of every asset, the tuning,
and what to look at first.
