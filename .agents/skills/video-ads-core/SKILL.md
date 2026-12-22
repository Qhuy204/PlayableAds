---
name: video-ads-core
description: Produce local batch MP4 ads, storyboards, ratio variants and a Cutroom review queue for registered Android and iOS apps. Use for video ads, batch creative, duyet video and app registry jobs.
---

Read `video-ads/core/README.md`. Run from the workspace root. Use `video-ads/app-registry/apps.csv` for routing, not evidence of store claims. Verify the target listing, platform, exact title, icon and visible features. Record source rights. Keep user footage and jobs local; no paid services or publishing without authorization.

1. Match the exact ID. Route caller, drama, gps, utility/pdf/browser, show, chat/language, tarot to their respective promo skill; use arcade-promo for games and shimeji-video-ads for pets. Use creative-research for reference briefs.
2. Generate a new job with `studio.py init`. Keep all source plans; select individual plans to render. Rework the beats to fit each source. A new variant should change a question, demonstration or outcome, not just color.
3. Render `--draft` for timing only. For final cuts set source, start, seconds, approved words and evidence. Check source timecodes with ffprobe. Fit the caption around action and existing subtitles. Split or remove text that gets too small.
4. Render without `--draft` in a new revision. Inspect decoded opening, each join, audio, CTA and ending. Use the board to seek, collect notes and export decisions. Keep source plans for revisions. Report what is illustrative, which checks ran and any missing material.
5. Cleanup is mandatory for every job, including custom and batch renders. Follow
   "Dọn sau khi xuất" in `video-ads/core/README.md`. Use a fresh temporary area,
   release only this run's disposable files after their last use, verify final
   media and board links again, then report reclaimed space and large leftovers.
   Never purge older jobs, shared caches or user files without explicit approval.

Recipes are story prompts, never locked visual themes. Decide the background,
framing, typography and motion from each shot's subject. Use the per-shot fields
in the README or author a custom composition if those controls are insufficient.
Compare small muted frames across the batch before export: if the same logo strip,
center rectangle, headline and CTA still dominate, redesign the staging, not the
palette. Keep a repeated layout only when it is a deliberate controlled test.

For caller or drama source edits, see the V2 section in the README. Start with
`python -B video-ads/core/auto.py <brief.json> <new-job>` for ranked moments,
transcript and A/B plans. Validate names and subtitle timings from the audio;
prefer approved SRT over uncertain recognition. Treat energy peaks as candidates,
not narrative conclusions. To fetch footage from a
link, use `video-ads/core/channel_dl.py`. Whenever footage is cut, follow
"Chọn đúng highlight" in `video-ads/core/README.md`. Use `--render` for a fresh batch or run `studio.py`
on reviewed plans, then `inspect_cut.py` on the encoded MP4s. Keep illustrative
phone layers labeled. Never use SocialPeta references as production inputs.
