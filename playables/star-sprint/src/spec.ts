/**
 * Everything a variant may change. No DOM and no asset imports here: Node runs this file too.
 * See design/brief.md for what the numbers mean.
 */
export interface Spec {
  id: string;
  app: { name: string; storeAndroid: string; storeIos: string };
  locale: string;
  copy: {
    hook: string;
    hintDrag: string;
    goalBanner: string;
    resultGoal: string;
    /** {n} stars collected, {goal} needed. */
    resultCap: string;
    endIdle: string;
    endStats: string;
    cta: string;
    replay: string;
  };
  theme: { sky: string; fog: string; trackA: string; trackB: string; side: string; ink: string; accent: string; cta: string; ctaDark: string };
  run: {
    lanes: number;
    laneWidth: number;
    speedStart: number;
    /** Units per second gained per second of play. */
    speedRamp: number;
    speedMax: number;
    /** Lateral lane-switch speed, units per second. */
    laneSpeed: number;
    /** Seconds of slowdown after hitting a barrier. */
    stumbleSec: number;
    /** Speed multiplier while stumbling. */
    stumbleFactor: number;
  };
  flow: {
    starsToGoal: number;
    /** The goal ending never comes sooner than this, so the run still breathes. */
    minPlaySec: number;
    timeCapSec: number;
    idleEndSec: number;
    hintDelaySec: number;
    resultHoldSec: number;
    /** Seconds of slow motion at the goal payoff (wall-clock stretch of sim time). */
    slowmoSec: number;
  };
  audio: { volume: number };
  seed: number;
}

export const spec: Spec = {
  id: 'star-sprint-runner-v1',
  // A concept pilot: no real game, no store page. The adapter falls back to these in preview.
  app: { name: 'Star Sprint', storeAndroid: 'https://example.com/star-sprint', storeIos: 'https://example.com/star-sprint' },
  locale: 'en',
  copy: {
    hook: 'Grab every star. Dodge everything else.',
    hintDrag: 'Swipe to switch lanes',
    goalBanner: 'STAR RUSH!',
    resultGoal: '10/10 - unstoppable!',
    resultCap: '{n}/{goal} stars',
    endIdle: 'Grab every star. Dodge everything else.',
    endStats: 'You collected {n} of {goal} stars',
    cta: 'Install',
    replay: 'Replay',
  },
  theme: {
    sky: '#7ec8f7', fog: '#9fd8fb', trackA: '#5b8def', trackB: '#4f81e0', side: '#3d6cd0',
    ink: '#12245e', accent: '#ffc22e', cta: '#22c55e', ctaDark: '#15803d',
  },
  run: {
    lanes: 3,
    laneWidth: 1.4,
    speedStart: 5.2,
    speedRamp: 0.055,
    speedMax: 8.5,
    laneSpeed: 9,
    stumbleSec: 1.0,
    stumbleFactor: 0.35,
  },
  flow: {
    starsToGoal: 10,
    minPlaySec: 16,
    timeCapSec: 30,
    idleEndSec: 10,
    hintDelaySec: 2.5,
    resultHoldSec: 1.6,
    slowmoSec: 0.55,
  },
  audio: { volume: 0.5 },
  seed: 7,
};
