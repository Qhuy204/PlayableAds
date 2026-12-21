# What a playable may show

A playable is an advertisement. Two things decide whether it survives: the network's review, and
the advertising rules of the country it runs in. Both ask the same question: does the ad show the
product the viewer will get?

This file is guidance for building, not legal advice. Policy belongs to the user: when a creative
choice is close to a line below, say so and let them decide.

## The line

**Allowed: simplify.** Shorter levels, an easier first move, one feature out of many, a tidier
screen, a tutorial hand, a faster pace than the real product.

**Not allowed: invent.**

- A mechanic, mode, character, reward or feature the product does not have.
- A result the product cannot give: a filter the editor lacks, a pet action the app does not do.
- Gameplay that is not the game's gameplay (the classic case: a pin-pull puzzle advertising a
  game with no pin-pull levels).
- A disclaimer instead of honesty. "Not actual gameplay" on top of invented gameplay was judged to
  contradict the ad, not to fix it.

A useful test: could a person who installs after playing find, within the first session, the thing
they just did in the ad? If not, change the ad.

## What the rule-makers say

Collected in November 2026 from secondary write-ups, except where a network page is named. Read
the current policy before relying on any line.

- **UK, ASA.** Four rulings published on 4 November 2026 (King, Scopely, Omnilojo, Vistrex) upheld
  complaints against mobile game ads whose content was not in the game, under CAP Code rule 3.1
  (misleading advertising). Rule 3.7 puts the burden of proof on the advertiser. The cases were
  found by the regulator's own monitoring, not only by complaints.
- **TikTok.** Its playable guidance is quoted as: do not mislead users with gameplay that is
  inconsistent with the app, and do not disguise download prompts.
- **Google.** The Misrepresentation policy covers ads that give misleading information about a
  product.
- **Apple.** App Review guideline 2.3.1(a) covers misleading marketing inside or outside the App
  Store, and can cost the app its listing.
- **Meta.** Its advertising standards cover misleading practices.

## Interface honesty

These get an ad rejected on most networks, and they are deceptive design in any case:

- a fake close button, or a close button that opens the store;
- a fake system dialog, notification, battery or virus warning, or anything that imitates the
  phone's own interface to trigger a tap. (Showing the app's real screens inside a drawn phone
  frame is fine: it is clearly part of the ad.);
- a button that looks like a game control and opens the store. A real control does its job; a
  store button says what it does ("Install", "Get the app", "Play free"). In particular, a
  secondary "TRY AGAIN" button on a failure end card must genuinely replay — never silently open
  the store;
- an idle hint hand that baits the viewer into a guaranteed loss. Point at a deterministic,
  reload-stable winning action;
- opening the store without a tap, on the first tap (AppLovin, Unity), or from a timer;
- a countdown that pressures the viewer and starts before they touch anything (AppLovin);
- hiding or moving the container's own close button. Leave the top corners clear: about 50 px on
  each side may sit under a network's button.

## Result text and difficulty

- Compute every result line from the real state. "So close! 1 left" appears only when one is left.
- Tuning may reward good play (a generous first level, a helping rule for an active player).
  Tuning must not force a loss the viewer could not avoid, or script a "near miss" at a fixed
  percentage whatever they do. A rigged outcome presented as the viewer's own play is a false
  claim about the game.
- A viewer who plays well should be able to win.

## Claims and content

- **Name the product in the ad itself.** Google rejects with *Unidentified business* when no frame
  names the product, service or company. Put the exact store listing name (and ideally the app
  icon) on the end card, plus a small persistent brand line that no UI element overlaps. Observed
  rejection: December 2026, Mooshi playables whose end cards showed only character names.
- **Fill the whole ad slot at every aspect ratio.** Google rejects with *Image quality* when the
  creative leaves flat uniform margins (pillarbox/letterbox), or looks sideways, blurry or
  strobing. Extend the scene art full-bleed (gradient/floor/decor across the whole canvas) and
  keep gameplay in the central band — flat-color side bars still count as not filling the space.
- Numbers on screen ("10M players", "4.9 stars", "free") must be true today and provable. When
  unsure, describe instead of claiming.
- "Free" needs care when the app has subscriptions or paid features.
- Use only assets the advertiser owns or has licensed for advertising: art, music, fonts, voices,
  brand marks. Keep a note of where each asset came from.
- No other company's characters, interface or name, including a market leader the ad resembles.
- Emulator and retro-console apps: never ship or show a commercial game's ROM, art or music.
- Generated art and audio are assets like any other: the same ownership and accuracy rules apply,
  and the ad must still show what the product really does.
- **GPS, family locator and phone tracker apps:** Google Ads (*Enabling dishonest behavior*) and
  Meta strictly prohibit promoting covert tracking, partner/spouse surveillance or "spy without
  consent" hooks ("catch a cheater", "track secretly", "read messages"). Frame GPS playables
  strictly around **mutual-consent family/friends safety circles**, **parent-child safety**,
  **finding one's own lost phone**, or **navigation/speed/route utilities**. Never fake OS
  location-permission popups or fake emergency/stalker alerts.

## Before handover

Fill the "Honesty check" block of the handover report: what the ad shows that the product really
does, and what was simplified or left out. If you cannot fill it from the brief, ask.
