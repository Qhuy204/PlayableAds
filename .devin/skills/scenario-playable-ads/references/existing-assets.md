# Starting from the studio's own assets

Read this when the user already has art, 3D, sound or music for the game: production sprites, a background, a
logo, rigged characters, a sound bank, a music track, a key art, a previous ad's files. The skill does not have to
start from nothing. The agent takes the files, catalogs them, and uses them in the build in one of three modes,
chosen per kind of asset.

The recording (or the screenshots) still decides the mechanic, the beats and the layout: supplied files change
where the art comes from, never what the game is.

## 1. Intake

Ask for them in the first round of questions ("Start here" in `SKILL.md`), in the same message:

- "Do you already have art, 3D models, sounds or music for this game? Send what you can, in any format: PNG, PSD
  exports, sprite sheets, GLB or FBX, WAV or MP3, fonts. Say which files are the game's current art and which are
  concept or marketing art."
- Who owns the files and whether they may be used in ads (section 7).

Put every file the user sends in `intake/assets/`, keeping their folder names. **Never edit, rename, convert or
overwrite a file there.** Every change (a cut-out, a recolour, a trimmed loop, a converted model) is a new file in
`assets/raw/`; `prep_assets.py` reads either folder and writes only `assets/web/`. The originals stay as the user
sent them, for the next ad and for the report.

## 2. Catalog: `asset_inventory.py`

```bash
python3 "$SKILL/scripts/asset_inventory.py" "$P"              # reads intake/assets/, never writes there
python3 "$SKILL/scripts/asset_inventory.py" "$P" --src intake/client_pack --max-mb 2
```

It writes `analysis/assets_inventory.json` and `analysis/assets_inventory.md`, one row per file:

| Kind | Measured |
| --- | --- |
| image | width, height, transparency, the number of separate shapes (a sheet or an atlas), five main colours, the WebP size at playable resolution |
| audio | length, channels, sample rate, peak and mean level, silence at either end, the loop seam of music (8 s and longer) |
| video | length, size, frame rate, sound track: reference footage or a source for sprite motion, never inlined |
| 3D | GLB meshes, vertices, materials, textures, skin and joints, animation clips with their names, Draco compression |
| font | family, and whether the file allows embedding |

Each row carries `flags`, problems to solve before use, and an empty `use` field. The summary line gives an
estimate of the inlined size if every usable file went in as it is, against the strictest cap (Meta's 2 MB HTML).
Read the `.md`, not the files: open the art itself once, as one contact sheet (ImageMagick `montage`, 1600 px at
most), to describe the style.

Write in `analysis/brief.md`, under "Supplied assets":

- **The style, in words:** palette (the inventory's colours), line weight, shading, proportions, camera angle,
  texture detail. This text goes into every prompt in section 4.
- **The state of the 3D:** rigged or not, which clips exist (idle, run, attack, hit, death, cheer), which are
  missing, the poly count against the 10k to 30k a phone ad carries.
- **The audio:** which sounds map to which event, which take is too quiet or clips, whether the music loops.
- **What cannot be used as it is**, with the flag's fix, and what cannot be used at all (an unknown type, a broken
  file, a file the rights do not cover). Tell the user in one message, then carry on with the rest: an unusable
  file never blocks the build.

Common flags and their fix:

| Flag | Fix |
| --- | --- |
| separate shapes in one image | a sheet or an atlas: cut each piece with `"blob": n` after `prep_assets.py <project> --blobs <file>` |
| JPEG, no transparency | a plate or a reference; a sprite needs a cut-out (`"key": true` on a flat background, or an image edit) |
| over 4096 px | fine as a source; send a 2048 px copy when it is a generation reference |
| several frames in one file (GIF, APNG) | export the frames, or use them as a sprite-motion source |
| FBX, OBJ, BLEND, USD | convert to one `.glb` (Blender, or the studio's tool), then pack it |
| Draco-compressed GLB | export without Draco: the packers read plain glTF buffers |
| rigged with clips | `rig3d/pack_rigged_glb.py --base-clips`, or one `--clip name=file.glb#index` per clip |
| rigged, no clips | add clips ([rigged-3d.md](rigged-3d.md)) |
| peaks at 0 dBFS | `"boost_db": 0` in its manifest entry: a limiter with no gain |
| leading silence on a short sound | `"trim": true` |
| music with an audible seam, or too long | cut at a bar line, or `"max_s"` with `"fade_s"` |
| font forbids embedding | an OFL face from `assets/fonts/`, or the user's written permission |

## 3. Three modes, chosen per kind of asset

Ask once, in the same message as the genre question, and record the answer in `assets_inventory.json` (`"mode"`,
for example `{"art": "complement", "3d": "as-is", "audio": "derive"}`) and in `analysis/brief.md`. Without an
answer, use **complement**: it keeps everything the user sent and fills the rest.

| Mode | What goes in | Generation |
| --- | --- | --- |
| **1. As supplied** | only the user's files for that kind of asset, cut, keyed, resized and compressed | none of that kind |
| **2. Complement** | the user's files, plus the slots they do not cover | only the missing slots, in the same style (section 4) |
| **3. Derive** | new assets made from one or a few supplied files | everything else of that kind, from those files |

Mixing is the normal case: the art as supplied, the 3D complemented, the audio derived from the art.

**As supplied.** Map every slot the game needs to a file before writing the config. A core slot with no file is a
question for the user, never art drawn in code; an optional element with no file drops out of the level
(`PA.leaveOut`). The only additions are the effects the skill always draws in code (sparks, rings, numbers) and
the hint pointer.

**Complement.** List the slots in `analysis/design.md` with a column "supplied file / to generate". Generate only
the second group. A supplied file always wins over a generated one for the same slot, even when a generated take
looks better: say so in the report if you think the supplied one hurts the ad.

**Derive.** Name the source file for each derived asset. Common cases:

- **From one key art to the whole set:** the plate (an edit that removes the characters and the text), each
  character and prop as a transparent still, the icon, the logo when there is none. The key art is the reference
  on every job; the character stills then go through [sprite-motion.md](sprite-motion.md) or
  [rigged-3d.md](rigged-3d.md).
- **From the assets to variants:** colourways ("same piece, only the colour changes", or a hue shift on a copy
  with Pillow for flat colours), themes (the same plate in snow, at night, in a festival dress), new levels laid out
  from the same pieces. A variant is not a new mechanic: the recording rule still holds.
- **From the art to the audio:** music and SFX that fit what the art shows. Describe the setting, the materials
  (wood, glass, slime, metal), the mood and the pace in the prompt; one SFX per event in the design.
- **From a 3D model to 2D:** renders of a supplied GLB (Blender, or a three.js page) as stills or sheet sources,
  when the ad is 2D.

## 4. Style matching for every generated asset

The supplied art is the style reference. On Scenario MCP:

1. Upload 2 to 4 supplied files per job with `upload_asset`: the one closest in subject (the same character, the
   same kind of prop) and one that carries the style best. A key art and a clean sprite together work better than
   either alone. Crop or downsize first (2048 px at most).
2. Pick the model with `recommend` for an image edit with several references, and check in `model_schema_get` that
   it takes that many references and returns a transparent background when the slot needs one.
3. Put the style text from the brief in the prompt, plus "match the line weight, shading, palette and proportions
   of the reference sprites exactly; same camera angle and scale; only the subject is new".
4. For a sheet of new pieces, give the existing pieces as references and say how big the new ones are relative to
   them, so they sit at the same scale in the game.
5. Sounds next to a supplied bank: describe the bank's character (length, attack, brightness, how dry or wet) and
   level-match with `boost_db`. Music next to supplied SFX: the same instruments and energy.
6. 3D next to supplied models: image-to-3D from a still made in the supplied style, the same poly budget and
   texture size as the supplied models, rigged and animated like them ([rigged-3d.md](rigged-3d.md)).

Check the match before building: one contact sheet with each generated asset next to its closest supplied one.
Reject a take that reads as another game (other outline, other lighting, other proportions) and redo it with the
style difference named in the prompt.

## 5. The manifest

Every image's `"from"` names the file it was made from, and `src` may point straight into `intake/assets/`:

```json
{"name": "boss", "src": "intake/assets/art/boss_idle.png", "from": "intake/assets/art/boss_idle.png", "max": 360},
{"name": "plate", "src": "assets/raw/plate.png", "from": ["intake/assets/art/key_art.png", "analysis/frames/gameplay_f_4.2.png"],
 "size": [720, 1280]},
{"name": "robot_pink", "src": "assets/raw/robot_pink.png", "from": "intake/assets/art/robot_green.png"}
```

- As supplied: `"from"` is the file itself.
- Complement: `"from"` lists the supplied files used as references (and the recording frame, if one shows it).
- Derive: `"from"` is the source file it was derived from.

`build.py` refuses an image whose `"from"` is missing or names a file that is not in the project, exactly as for
art rebuilt from frames.

## 6. Size budget and QA

Production files are made for a game install, not a 2 MB ad. Before building, compare the inventory's estimate
with the cap of the strictest network the user runs (Meta: 2 MB for the HTML; Google: 5 MB for the ZIP; the
others: 5 MB). If it is tight or over:

- images: `max` per slot at the size it shows on a 720 x 1280 screen, `quality` 70 to 82, `alpha_floor` on soft
  edges, one atlas instead of many files;
- sheets: fewer frames per state, smaller `height`;
- audio: mono, `"bitrate": "48k"` for effects, music cut to one 20 to 30 s loop (`max_s`), effects trimmed;
- fonts: subset to the game's text (prep does it);
- 3D: `pack_glb.py` or `rig3d/pack_rigged_glb.py` (quantized, one texture at 256 to 512 px, two bone influences
  saves space); decimate a model above 30k vertices first.

`qa.py` treats supplied and generated assets the same way: the same size checks per network, the same game
checks, the same storyboard. It does not know which is which, so check by eye that compression did not damage the
supplied art (banding on gradients, halos on cut-outs, a logo gone soft) and that a supplied sound did not clip
after `boost_db`.

## 7. Rights and ownership

- Ask the user to confirm the files are theirs or licensed for advertising, and write the answer in
  `analysis/brief.md` ("Rights, supplied assets: confirmed by the user" or "not confirmed").
- Licences often cover the game and not ads: store-bought asset packs, music licensed for in-game use, fonts
  licensed for the app but not for web embedding. Ask about each of these when the inventory shows one.
- Uploading a file as a reference sends it to the user's Scenario project: say so when you ask.
- A file the user does not own or license is not used, even as a reference.

## 8. Report

`notes.md` gets one table: every asset in the build with its source.

| Asset | Source | Change |
| --- | --- | --- |
| `plate` | supplied, `intake/assets/art/bg_level3.png` | resized to 720 x 1280, WebP 76 |
| `hero` sheet | generated, references `intake/assets/art/hero_front.png`, `hero_side.png` | job id |
| `robot_pink` | derived from `intake/assets/art/robot_green.png` | hue shift |
| `music` | supplied, `intake/assets/audio/theme.wav` | cut to 24 s on a bar line, 64k mono |

Then the inventory's unusable files and why, and the rights answer.

## Mistakes

- **Editing a supplied file in place.** Copy it to `assets/raw/` first.
- **Generating a slot the user supplied,** or redrawing their logo.
- **A generated piece next to production art without references:** two art styles in one ad.
- **Inlining a 4K PNG or a 3 MB WAV as it is,** then missing the cap.
- **Trusting file names:** `final_v2.png` may be an old version. Check against the recording and ask.
- **Using marketing key art as level art** when the user said to use the game's art (it is drawn for a poster, not
  a play field), or the reverse.
- **A music track licensed for the game only,** used in the ad.
