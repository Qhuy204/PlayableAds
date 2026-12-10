/**
 * Gameplay rules per tool, and global timings. Pure data: the simulation and the view both read
 * it, and a variant (another outcome, another count) is a change here only.
 */
export type ToolId = 'hammer' | 'axe' | 'bomb' | 'wand' | 'feather' | 'ice';
export type Mechanic = 'tap' | 'swipe' | 'drag' | 'hold' | 'rub';
export type Rarity = 'common' | 'rare' | 'secret';
export type Failure = 'slime' | 'explode' | 'freeze';
export type CharacterId = 'tabby' | 'husky' | 'penguin';

export interface ToolRule {
  mechanic: Mechanic;
  /** Valid gestures needed (taps, swipes, drops, rub strokes). */
  required: number;
  /** Hold mechanic: seconds of holding to reach 100%, and decay per second once released. */
  holdSec?: number;
  decayPerSec?: number;
  outcome: 'success' | 'fail';
  rarity?: Rarity;
  character?: CharacterId;
  failure?: Failure;
  /** Seconds of outcome animation after the last valid gesture (input locked). */
  resolveSec: number;
  /** Optional probability of success (deterministic first version: 1 or 0 by outcome). */
  successChance?: number;
}

export const TOOL_ORDER: ToolId[] = ['hammer', 'axe', 'bomb', 'wand', 'feather', 'ice'];

export const TOOL_RULES: Record<ToolId, ToolRule> = {
  hammer: { mechanic: 'tap', required: 3, outcome: 'success', rarity: 'common', character: 'tabby', resolveSec: 1.1 },
  axe: { mechanic: 'swipe', required: 1, outcome: 'fail', failure: 'slime', resolveSec: 1.4 },
  bomb: { mechanic: 'drag', required: 1, outcome: 'fail', failure: 'explode', resolveSec: 1.7 },
  wand: { mechanic: 'hold', required: 1, holdSec: 1.7, decayPerSec: 0.35, outcome: 'success', rarity: 'rare', character: 'husky', resolveSec: 1.2 },
  feather: { mechanic: 'rub', required: 5, outcome: 'success', rarity: 'secret', character: 'penguin', resolveSec: 1.2 },
  ice: { mechanic: 'drag', required: 1, outcome: 'fail', failure: 'freeze', resolveSec: 7.6 },
};

export const GAME = {
  /** Tool flight from the tray to the egg. */
  toolSelectSec: 0.25,
  /** Character reveal before the success end card. */
  revealSec: 1.6,
  /** Failure line on screen before the failure card. */
  failHoldSec: 1.1,
  /** Replay reset transition. */
  replaySec: 0.35,
  /** Untouched from the start: neutral end card. */
  idleEndSec: 30,
  /** No gestures for this long while playing: the player walked away — honest timeout ending.
   *  Industry research (Unity, Liftoff) says engaged sessions of 60-90 s are valuable, so an
   *  actively playing user is never cut off — only inactivity ends the attempt. */
  inactivityEndSec: 15,
  /** Last-resort cap on play time after the first touch, for pathological input patterns. */
  sessionCapSec: 120,
  /** Hint glove returns after this long without a valid gesture. */
  hintAfterSec: 2.5,
  /** Ignore a second tool pick within this window. */
  toolSwitchDebounceSec: 0.25,
  /** Hammer: taps closer than this are one tap (a swing must land). */
  tapMinGapSec: 0.2,
  /** Axe: minimum downward travel, in viewport heights, and dominance over sideways motion. */
  swipeMinVh: 0.09,
  swipeVerticalRatio: 1.2,
  /** Feather: minimum stroke length on the egg, in viewport heights. */
  rubStrokeMinVh: 0.07,
  /** Lock a tool after it failed (it shows a red cross). */
  lockFailedTools: true,
  maxFailures: 2,
};
