---
name: shimeji-video-ads
description: >-
  Produce vertical (720x1280, ~26-29 s, under 15 MB) promotion VIDEO ads for the Shimeji screen-pet
  app (Mooshi: Shimeji Screen Pets): diagonal iPhone mockup with a battery icon, a trio of
  shimeji swinging from the battery, themed caption, slow zoom, a feature-demo middle clip, and a
  Mooshi / Google Play end card, with English voice-over. Generates Christmas-outfit characters and
  backgrounds with codex, renders many variants in bulk with GPU ffmpeg, dubs source clips to
  English with OpenAI TTS, and uploads to Google Drive. NOT for playables (HTML5 ads) - use the
  playable-* skills for those. Also for Vietnamese requests: "làm video quảng cáo shimeji",
  "render video mooshi", "gen thêm biến thể video", "up video lên drive".
allowed-tools:
  - read
  - write
  - bash
---

# Shimeji video ads (Mooshi)

Everything lives in `kit/` (self-contained: no absolute paths, copy the folder anywhere). Needs on PATH: Python with
PIL/numpy/scipy, ffmpeg + ffprobe (`kit/encoder.py` picks the GPU encoder that works: NVIDIA, AMD, Intel or macOS; CPU only if the user allows), Node 22+ and
the `codex` CLI for image generation (or set `CODEX_BIN`), bash (Git Bash on Windows). Secrets: copy
`kit/.env.example` to `kit/.env` (or export the variables / set `SHIMEJI_ENV` to a file); never print them.
Fonts are bundled in `kit/assets/fonts`. Scripts chdir to `kit/` themselves. Reply to the user in Vietnamese, short; they ask "Xong chưa"
often, so answer with a real count and ETA.

## What a video is (25.8 s, or 28.8 s with a 7.5 s dubbed middle clip)

1. 0-11.1 s intro: diagonal iPhone mockup, ONE battery icon for the whole video, 3 shimeji from ONE
   anime/film swinging from the battery (`swing.py`), caption (2 lines), gradual zoom into the phone.
2. 11.1-15.6 s (or 18.6) middle: a feature-demo clip taken from the user's zip, scaled to fill 720x1280.
3. Last 10.2 s: Mooshi end card (app icon, bouncing "Mooshi" bubble text, Google Play badge).
4. Audio: English narration (`dist/dubbed/base_EN.mp4`, translated + OpenAI TTS) over the whole video;
   a dubbed middle clip ducks it to 0.12 and plays its own English voice.

## Rules the user set (do not break)

- Middle clip comes from the zip videos, never reused from the Emoji Battery reference video. Voice is
  English everywhere (translate with whisper-1 translations, re-voice with OpenAI TTS; key in
  `kit/.env` as `OPENAI_API_KEY`, read at runtime, never print it).
- All text (captions) follows the Christmas theme. Characters wear Christmas outfits, backgrounds are
  Christmas scenes.
- Each video: the 3 shimeji come from one anime/film; one battery icon per video; background does not
  jump.
- GPU encode always (`kit/encoder.py` picks the encoder; `ENCODER=<name>` forces one). Never switch to CPU
  (`GPU=0`) without the user's permission. Under 15 MB each.
- Do not keep rendered frames (the script deletes its work dir; `KEEP=1` only for debugging).
- Image generation is BATCHED (sprite sheet of 6 characters per image, 2 backgrounds per image) to save
  quota. Do not spawn subagents unless asked.
- Never create Drive folders or upload without the user's go-ahead for that target.

## Pipeline

1. **Assets** (already in `kit/assets`: 30 `x-*.png` Christmas sprites, 8 `bg-x*.png`, battery badges,
   fonts, end-card art). New characters/backgrounds: edit `tools/genxmas.mjs` (codex CLI, 4 concurrent,
   run from `kit/`), then `python tools/splitxmas.py` keys the green #00FF00 sheets into sprites and
   writes fist anchors to `gen/xmas/fists.json` (swing.py needs the fist point of each sprite;
   verify with a red-dot check image).
   codex: `codex exec --skip-git-repo-check -m gpt-6-luna -` (the model must be one the account can use) with the prompt on stdin, `maxBuffer` 64 MB, 1.5-4 min per image.
2. **Variants** `gen/v/variants.json`: `{name: {bg, sprites:[3 x {file, fist}], caption:[l1,l2]}}`.
   Naming `xm-<franchise>-<bgcode>`; caption = `<FRANCHISE> CHRISTMAS` / background phrase
   (SILENT NIGHT, WINTER WONDERLAND, COZY CHRISTMAS EVE, SWEET CANDY CHRISTMAS, MAGICAL CHRISTMAS,
   SNOWY SUNSET XMAS, CHRISTMAS MARKET, FLYING WITH SANTA). 10 trios x 8 backgrounds = 80 combos.
   Each variant needs a distinct middle clip in `gen/v/mid.json`:
   `{src, start, len, dub}` (undubbed: start 1.0 len 4.5; dubbed `_EN`: start 0 len 7.5).
3. **Middle clips**: put the zip's mp4 files in `src-zip/`. `python dub.py <file>...` makes
   `dist/dubbed/<name>_EN.mp4`. `dist/dubbed/base_EN.mp4` is the English narration of the reference
   (regenerate with `dub.dub(source, 'dist/dubbed/base_EN.mp4')` if the reference changes).
4. **Render**: `bash tools/rv.sh <variant>` (one) or `bash tools/retry.sh` (all missing, 3 parallel
   workers, writes `dist/retry.done`). Output `dist/mooshi-ad-<variant>.mp4`. About 1 video/100 s with
   3 workers. Poll with a loop of `sleep 10` and a file check (the Bash tool backgrounds long sleeps).
5. **Verify** every video: duration >= 25 s, size <= 15 MB (`ffprobe`), no `Traceback` in
   `dist/log-*.txt`, no leftover `dist/diagonal-work*`. Delete 0-byte / <1 MB mp4s before re-running.
   If one is over 15 MB, re-encode: `python encoder.py shrink in.mp4 out.mp4`.
6. **Upload** (only when the user says so): `PYTHONIOENCODING=utf-8 python tools/drive_up.py` reads
   `GOOGLE_DRIVE_*` and `DRIVE_PARENT_ID` from `.env`, creates `<root>/<person>` folders and uploads
   resumably: `python tools/drive_up.py --root 16.12_Shimeji --people Tiến:10,Xuân:rest`. The user splits
   files between two people; the previous batch went to a shared drive next to `2.12_shimeji`.

## Pitfalls found

- A final ffmpeg concat failed with `-22 EINVAL` for clips with SAR != 1: the middle-clip filter must end
  with `setsar=1` (already done).
- An AMF ffmpeg can hang forever at the final encode (mp4 without moov atom, work dir stays). Check
  file mtime vs now, stop only your own hung render processes and retry in fresh scratch.
- Failed renders leave 0-byte mp4s that fool "already exists" checks; test with `[ -s file ]` and size.
- `genxmas.mjs` must be run from `kit/` (cwd based paths) or it fails silently.
- Windows: `PYTHONIOENCODING=utf-8`, strip `\r`, files written by tools may be CRLF.
- Change of caption text means re-rendering the video (text is baked into frames); use `tools/remux.py`
  only for audio changes.
- Google Drive: the token needs scope `drive`; the target `16.12_Shimeji` did not exist and
  had to be created with the user's OK.

## Required cleanup before handoff

Use isolated per-run scratch for frame sequences, intermediate muxes and test
exports. Close workers before releasing only this run's disposable files.
Preserve originals, generated artwork, narration, plans, final variants and
review dependencies. Never purge existing jobs or shared assets. After QA
recheck delivered files and report reclaimed space and large leftovers.
