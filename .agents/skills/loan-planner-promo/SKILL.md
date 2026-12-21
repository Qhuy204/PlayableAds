---
name: loan-planner-promo
description: Render or adapt the Loan Planner calculator screen demo with Dynamic Island, synchronized highlights, monthly payments and an Install card. Use for Loan Planner fullscreen, video app tinh khoan vay, or a new version of this screen-recording-style promo.
---

# Loan Planner promo

Use this skill for the Loan Planner: Loan Calculator simulated screen video. Default to fullscreen, no phone border, visible Dynamic Island, 942x2048 at 30 fps. Only use `--mockup` if a device shell is explicitly requested. Inspect `assets/loan-planner-fullscreen.png` for the approved composition and `assets/loan-planner-fullscreen.mp4` for motion.

## Reproduce locally

Use a writable project copy of this folder. Run inside that copy with Node 22+, FFmpeg (libx264), ffprobe and Chrome. Windows with Segoe UI and Segoe UI Black matches the reference. Never overwrite earlier renders.

```sh
npm ci --no-audit --no-fund
node scripts/render.mjs review-01.mp4
```

If Chrome is unavailable, run `npx playwright install chromium` and add `--chromium` to the render command. Rendering uses local media; no AI services or uploads.

## Original UI option

Use `node scripts/render.mjs lime.mp4 --original-ui --lime` for midnight navy, ivory cards and lime accents. This changes colors only, preserving the reference's centered amount, controls, camera motion and narration. The row masks in `scripts/lime.mjs` target the bundled 360x640 source.

For soft sky blue and pale cream, use `node scripts/render.mjs sky.mp4 --original-ui --sky`. Substitute `--navy` for navy and amber, or omit the palette flag for green. All use H.264 Main 4:2:0 with the original AAC track for browser playback.

For "UI goc", "giong video goc, chi thay ten app", or a reference comparison, run `node scripts/render.mjs original-review.mp4 --original-ui`. This mode uses the included 360x640 source directly, not the calculator template. It changes the visible Fast Loan name in the header and two caption lines to Loan Planner. No added phone, CTA, retiming, or new voice. It needs FFmpeg drawtext and Segoe UI Bold (or set PROMO_FONT to a similar bold font). Check the first and last frame, and both captions at 7s and 25s. Only use with this precise source; text masks are frame-specific.

**Internal comparison, not a Loan Planner advertisement.** The reference still says Fast Loan aloud and displays loan application claims unrelated to the calculator. Do not publish it as Loan Planner. The bundled original.mp4 is from the Fast Loan reference linked below.

## Make a variant

For the 20-example navy/lime calculator batch use Python 3.11+, Pillow, Segoe UI fonts on Windows, FFmpeg and ffprobe. Use a new job folder. The V6 ZIP includes the matching English audio and timing JSON in `batch20/voice`. In a writable extracted folder run:

```sh
python scripts/batch.py batch20
python scripts/check_batch.py batch20
```

This produces 20 vertical 720x1280 MP4s, comparison sheets, a CSV and a delivery ZIP. Review the two sheets and audio before delivery. The simulation uses fixed APR, monthly amortization and no fees. These are calculator illustrations, not credit offers. The narration is local Kokoro, not the Fast Loan audio. To change the examples edit `EXAMPLES` in `scripts/examples.py`, then run `python scripts/examples.py newjob/voice MODEL_DIR` with Kokoro ONNX, NumPy, `kokoro.onnx` and `voices.bin` installed locally. Use `newjob` instead of `batch20` in both commands. The checker expects exactly 20 unique values in each column.

1. Verify brand, features, rights and target language. This is a simulation based on the [Play listing](https://play.google.com/store/apps/details?id=com.dongtien.loanplanner.track), not a recording of Android. The screenshot crop is `assets/s3.png`, the icon is `assets/icon.png`, and `assets/frame.png` is the supplied mockup cutout.
2. **Internal reference only.** `assets/reference.m4a` and captions come from [Fast Loan](https://www.youtube.com/watch?v=6NBWsEICrQw). Rights to publish are not verified. The voice names a different app and describes lending. For a distribution version replace both narration and captions with cleared, truthful calculator copy, update the review footer, and verify store asset rights. Do not claim that Loan Planner lends or approves applications.
3. Edit `assets/cues.json` in the copy: caption and term events are `[frame, value]`, at 30 fps. Use a first caption at frame 0 and a final empty string. Only use trusted text with `<br>` and `<b>` markup. Valid terms are 3, 6, 9 and 12 months. Provide AAC in `assets/reference.m4a` ending before frame 839.
4. Update the principal counter and amortization formula in `scripts/screen.html` together with displayed rates, payoff dates, highlight regions, focus timing and end card in `scripts/store.js`. For a different screenshot, realign each output and marker. Keep monthly payments rounded only for display. The reference is $500 at 29% nominal annual interest: $48.50 monthly and $581.98 total for 12 months.
5. Keep the CTA separate from the narration. If changing duration, adjust frame 839 (CTA start) in `scripts/store.js` and 929 (exclusive end) in `scripts/render.mjs`. Keep a three-second closing card. The renderer reuses identical frames; include all changing animation state in the array returned from `draw`.

## Check the encoded output

```sh
ffprobe -v error -show_entries stream=codec_name,width,height,duration,r_frame_rate review-01.mp4
ffmpeg -n -v error -i review-01.mp4 -vf "fps=1,scale=235:-2,tile=6x6" -frames:v 1 sheet-01.png
```

Review the opening, every term change, total and payment, caption line breaks, camera cutout, footer, audio timing and Install card. Confirm the default has no outer frame. Report the MP4 path and any review limitations.

## Required cleanup before handoff

Use a fresh temporary directory for ZIP extraction tests, test-only npm installs,
test renders and surplus screenshots. Avoid copying the whole batch to package
it. Verify the final ZIP and MP4s outside scratch, then release only this run's
temporary copies, including on failure when no longer needed. Keep source audio,
timings, scripts, deliverables and compact QA sheets. Never remove prior releases
or shared dependencies without explicit approval. Recheck delivered paths after
cleanup and report measured space reclaimed and remaining large files.
