---
name: arcade-promo
description: >-
  Direct, edit and verify original video ads for games and emulators using
  gameplay, local footage, or YouTube and Play Store links. Use for creative
  research, concept variants, Bitboy, GBA, promo game V3, dựng trailer arcade,
  quảng cáo game, làm như bản Bitboy, or a gameplay + store link pair.
  Use code2video for general non-game footage.
---

# Arcade Promo

Act as an editor, not a template picker. A gameplay link and store link are
enough to begin. Respect the requested scope (research, concept, isolated
revision or full production). For a production brief, deliver playable files,
not just a plan. Default to English ad copy and reply in the user's language.
Work in a new local job or revision. Preserve previous exports. No paid
generation, uploads or publishing without authorization.

## Find the idea before opening a layout

1. Verify the product, platform, listing name, icon and claims against the
   actual store page. Distinguish the game shown from the app being sold.
   Inspect real footage at native resolution, including audio when possible.
   Find a distinctive verb, object, choice or interruption with a visible
   consequence. Note exact source times, HUD edges and what is missing.
2. Identify the viewer by motivation and situation, not a demographic label.
   What would stop this person scrolling? What are they skeptical about?
   What shot would answer that skepticism without a caption?
3. Consider contrasting ways to tell the story before choosing. Compare
   opening image, point of view, action, payoff, product proof and sound.
   Try one idea with no decorative frame and one that could not work for
   another game. These are thought exercises, not required deliverables.
   If replacing the game and wordmark leaves the concept unchanged, rework it.
4. Pick a direction and state the reason briefly. For multiple variants,
   vary the premise or evidence, not just color, type or music. For a controlled
   A/B test, instead isolate the requested variable. For a small revision,
   keep approved decisions intact and change only the affected sequences.

If research is requested, distinguish the brand's own ads from competitors.
Sample hooks, transitions and endings from the actual media, not just AI tags.
Separate observations from hypotheses. Distribution is not conversion.
Borrow a storytelling mechanism, not another advertiser's footage, identity
or unverified claims. Record rights and sources separately from outputs.

## Build around the footage

For a reference-led brief, deconstruct the opening, first proof, shift in
stakes and resolution as timecoded observations before proposing a new
sequence. Mark what is inferred. Translate the mechanism to the current
product, not the reference's artwork. Write the opening line and identify
the shot that answers it before choosing typography. If the request is for
full ads, do not silently substitute short hook tests.

Direct movement like an edit: identify what the eye follows, the cause of
the move, its landing point and the reading hold. A reveal may ease to rest;
a racing pass may cut at speed; a tense decision may need no motion at all.
Keep the focal point stable across cuts when it matters. Test the hardest
move at speed, not just on stills. Remove animation competing with the payoff.
For batches, derive a seekable review board from the same shot map that
drives rendering. Record rejected choices and post-review changes separately
from the original scores. No external package is required for this workflow.

Never bind a concept, game or audience to a fixed background theme. Decide
whether a background is even needed per scene. Derive staging from the setting,
footage or story. Brand recognition does not require a permanent top bar,
centered phone, headline slot or repeated end card. Compare opening, midpoint
and ending across cuts at thumbnail size with the copy hidden. If silhouettes
are interchangeable, redesign the camera, layering, reading order and payoff
before rendering. Preserve intentional A/B controls and the original HUD.

Keep a short shot map in the job: source range, output time, action, message
if needed, sound cue and protected areas. Use frames, seconds or music events
as appropriate. Let the action determine duration, pacing, camera, layout
and CTA. A continuous take can be stronger than a montage. Silence, game
audio, licensed music and a custom score are all legitimate choices.

For voice-led ads, inspect the reference's actual speech windows, not just
its captions. Write for the ear: give the viewer a reason to watch, leave
room for the payoff, and time a spoken brand CTA to the app card. Use a
stock TTS voice suited to the situation, not an imitation of the reference.
Check acronym pronunciation, rendered phrase lengths and gaps, duck the
music under speech, and measure the decoded AAC mix. Keep the music-only
master and offer a same-time A/B switch when extending an existing cut.

- Start with the best evidence or a question the next shot can answer.
  Test the opening muted. Establish the product early without insisting on
  a logo bar. The CTA must point to the advertised app, not the featured game.
- Compose each aspect ratio separately. Track moving subjects, HUD, captions
  and placement safe areas. Move copy only for a reason, usually at a cut;
  shorten or remove it before shrinking it. Do not obscure watermarks.
- Preserve pixel art, the active field and its native aspect. Do not invent
  gameplay, victories, controls in use, bundled games or store reviews.
  Use real app capture for literal product demos. A stylized device mockup
  is illustrative, not evidence of the app's actual interface.
- Generate original supporting art when appropriate and authorized. For a
  device, guide image generation with a measured mask, then fit the aperture
  in code. A phone's body ratio and the emulated display ratio are different.
  GBA is 240:160 (3:2). On landscape phones, put the D-pad in the left
  gutter and A/B in the right; never cover the game. Keep controls circular.
  If the screen becomes unreadable, use the device only for a reveal and
  return to full gameplay. Do not make a phone obligatory.

## Choose the production path

The supplied tools are independent conveniences. Use only those that help.
On this workspace run from the root, or resolve paths relative to this skill.

```powershell
$tool = '.agents/skills/arcade-promo/scripts/promo.py'
$job = 'dist/arcade/<slug>-01'
python -B $tool prepare '<youtube-url>' '<google-play-url>' $job
python -B $tool inspect $job 0 1 2 3
```

`prepare` can take `--source <local-copy>` and produces an overview, icon
and rough preset plan. Its highlight finder is not an editor: follow "Chọn đúng highlight" in `video-ads/core/README.md`. Local projects
can skip this step. See `preset.md` for dependencies and download recovery.

**Custom cut (preferred for new ideas):** write the composition and edit
decisions inside the job, using the most suitable local tools. Use FFmpeg,
Pillow/OpenCV, motion graphics or a different renderer as needed. Do not
force it through `promo.py`'s preset validator. There is no required style
enum, fixed BPM, template, field position, number of beats or end-card length.
Check arbitrary exports independently, passing the intended dimensions,
frame rate and total frame count from the shot map, not the encoded file:

```powershell
python -B .agents/skills/arcade-promo/scripts/check_cut.py "$job/spot.mp4" --size 1080x1920 --fps 30 --frames 450
```

**Preset cut:** if the user wants the original arcade format, or it genuinely
fits the idea, follow `preset.md` for the existing `proof`, `render` and
`verify` commands. Its constraints are implementation details of that path.

## Finish and review

Use the requested specs. For a standard two-link brief with no specs, default
to 9:16 and 4:5 H.264/AAC at 30 fps (1080x1920 and 1296x1620). Respect an
existing campaign's delivery contract. Proof the opening, hardest action,
transitions, longest copy and CTA in every format before encoding. Inspect
both sides of significant edits and the final decoded frames. Check audio
sync, peaks and loudness; report if listening was unavailable.

Keep a small preview separate from the original when an embedded player
limits file size. Test actual playback, seek and switching in the user's
player, not just HTTP status. Deliver local paths, relevant editorial
trade-offs, limitations and unresolved usage rights.

## Required cleanup before handoff

- Stream or decode one shot group at a time. Put raw RGB (including extensionless
  rushes), temporary mixes and proof frames in a fresh per-run temporary directory.
  Keep source ranges and decode settings so future edits can rebuild them.
- After the last consumer, close FFmpeg and memory maps. After QA, release only
  disposable intermediates created by this run. Use scoped cleanup on failure too.
  Never purge an existing job or shared cache: another cut may read its frames.
- Preserve sources, plans, code, rights, masters, requested variants and review
  dependencies. Recheck playback and board links after cleanup. Report measured
  space reclaimed and any large leftovers. Ask before deleting pre-existing data.
