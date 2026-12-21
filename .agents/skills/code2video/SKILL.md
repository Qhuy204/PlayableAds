---
name: code2video
description: Turn a long local video into a short vertical promo using a reviewed edit plan and local code rendering. Use for code2video, video dài thành promo ngắn, or cutting long footage into a short ad without paid video generation.
---

# Code2video

Use `video-ads/code2video/cli.mjs` from the workspace root. Rendering uses local FFmpeg and ffprobe. The installed Herk Edit Kit at `video-ads/herk-edit-kit/` supplies `short-form-edit`, `video-storytelling`, and HyperFrames workflows for more elaborate compositions.

1. Inspect the source video and its audio. Preserve the original. Identify the product, audience, truthful hook, strongest demonstration and CTA from the actual footage. Use a supplied transcript or local transcription when speech matters. Never invent claims.
2. Run `node video-ads/code2video/cli.mjs analyze <video> <plan.json> [target-seconds]`. This scans scene changes and proposes evenly distributed source ranges. Inspect the footage and edit the JSON `segments` (`start`, `duration`, `caption`), `brand`, `cta`, and `endSeconds` for a coherent promo. Times are source seconds. The automatic proposal has no semantic understanding.
3. Render with `node video-ads/code2video/cli.mjs render <plan.json> <new-output.mp4>`. The output is 720×1280, 30 fps, H.264/AAC with a blurred background, animated captions and a closing card. Source audio is retained. Check that any speech joins work and remove distracting audio in a separate edit if needed.
4. Inspect the encoded video, including opening, every cut, captions, audio and end card. Revise the plan and render to a new filename. Report the output path and any review limitations.
5. Before handoff, follow the cleanup checklist in `video-ads/core/README.md`.
   Use a fresh temporary directory for intermediate clips, decoded frames and
   QA extractions. Release only this run's disposable files, preserve originals,
   plans and deliverables, recheck playback and report reclaimed space.

No paid generation or uploads are needed. For custom motion graphics, use the kit's HyperFrames skills and local assets. Do not invoke paid services without authorization.
