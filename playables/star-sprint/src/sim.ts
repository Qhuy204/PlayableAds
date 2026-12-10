/**
 * The rules of the run as pure TypeScript: no DOM, no three.js, no randomness outside the seeded
 * course. Node plays this file with bots before anything is drawn (tools/play.mjs), and the
 * browser build draws it. Fixed-stepped at 60 Hz by the caller.
 */
import type { Spec } from './spec.ts';

export const STEP = 1 / 60;

export interface Ent {
  kind: 'star' | 'barrier';
  lane: number;
  z: number;
  /** Star collected or barrier already stumbled through. */
  gone: boolean;
}

export type Phase = 'wait' | 'play' | 'result' | 'endcard';
export type Outcome = 'goal' | 'cap' | 'idle' | null;

export interface SimEvent {
  type: 'start' | 'lane' | 'star' | 'stumble' | 'goal' | 'cap' | 'endcard';
  /** For 'star': total so far. For 'lane': direction. */
  n?: number;
}

export interface Sim {
  spec: Spec;
  phase: Phase;
  outcome: Outcome;
  /** Wall-clock sim seconds since create(); gameplay seconds since the first touch. */
  time: number;
  clock: number;
  /** Seconds since the last input of any kind. */
  idleT: number;
  inputs: number;
  x: number;
  lane: number;
  targetLane: number;
  z: number;
  prevZ: number;
  speed: number;
  stumbleT: number;
  stumbles: number;
  stars: number;
  ents: Ent[];
  resultT: number;
  rng: () => number;
  events: SimEvent[];
}

/** mulberry32: small, seeded, good enough for a course layout. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function laneX(spec: Spec, lane: number): number {
  return (lane - (spec.run.lanes - 1) / 2) * spec.run.laneWidth;
}

/**
 * Lays out the course deterministically. Patterns teach then test: lines and zigzags early,
 * barriers joining in, gates (two lanes blocked, stars in the gap) later. Middle-lane stars are
 * kept scarce on purpose: a viewer who never steers must not reach the goal (checked by the bots).
 */
function course(spec: Spec, rand: () => number): Ent[] {
  const ents: Ent[] = [];
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  /** A lane that is not the middle one, loosely alternating. */
  const sideLane = () => (rand() < 0.5 ? 0 : spec.run.lanes - 1);
  const otherLane = (lane: number) => {
    const options = [0, 1, 2].filter((l) => l !== lane);
    return pick(options);
  };

  let z = 16;
  let segmentIndex = 0;
  while (z < 460) {
    const tier = z < 45 ? 0 : z < 110 ? 1 : 2;
    const kind: string = tier === 0
      ? pick(['line', 'line', 'zigzag', 'dodge'])
      : tier === 1
        ? pick(['line', 'zigzag', 'dodge', 'dodge', 'gate'])
        : pick(['zigzag', 'dodge', 'gate', 'gate', 'mix']);

    if (kind === 'line') {
      const lane = sideLane();
      for (let i = 0; i < 3; i++) ents.push({ kind: 'star', lane, z: z + i * 2.2, gone: false });
      z += 7;
    } else if (kind === 'zigzag') {
      const dir = rand() < 0.5 ? 1 : -1;
      const start = dir === 1 ? 0 : 2;
      for (let i = 0; i < 3; i++) ents.push({ kind: 'star', lane: start + i * dir, z: z + i * 2.4, gone: false });
      z += 7.5;
    } else if (kind === 'dodge') {
      const bl = Math.floor(rand() * 3);
      const sl = otherLane(bl);
      ents.push({ kind: 'barrier', lane: bl, z: z + 1.5, gone: false });
      ents.push({ kind: 'star', lane: sl, z: z + 0.6, gone: false });
      ents.push({ kind: 'star', lane: sl, z: z + 3.0, gone: false });
      z += 6;
    } else if (kind === 'gate') {
      const gap = Math.floor(rand() * 3);
      for (const lane of [0, 1, 2]) if (lane !== gap) ents.push({ kind: 'barrier', lane, z: z + 2, gone: false });
      for (let i = 0; i < 3; i++) ents.push({ kind: 'star', lane: gap, z: z + i * 2.2, gone: false });
      z += 7.5;
    } else {
      // 'mix': a barrier to dodge while a zigzag crosses the lanes.
      const bl = Math.floor(rand() * 3);
      ents.push({ kind: 'barrier', lane: bl, z: z + 1.2, gone: false });
      const dir = rand() < 0.5 ? 1 : -1;
      const start = dir === 1 ? 0 : 2;
      for (let i = 0; i < 3; i++) {
        const lane = start + i * dir;
        if (lane !== bl || i * 2.4 > 2.4) ents.push({ kind: 'star', lane, z: z + i * 2.4, gone: false });
      }
      z += 8;
    }

    z += 4.5 + rand() * (tier === 2 ? 3 : 5);
    segmentIndex += 1;
  }
  return ents.sort((a, b) => a.z - b.z);
}

export function create(spec: Spec): Sim {
  const rand = rng(spec.seed);
  return {
    spec,
    phase: 'wait',
    outcome: null,
    time: 0,
    clock: 0,
    idleT: 0,
    inputs: 0,
    x: 0,
    lane: 1,
    targetLane: 1,
    z: 0,
    prevZ: 0,
    speed: 0,
    stumbleT: 0,
    stumbles: 0,
    stars: 0,
    ents: course(spec, rand),
    resultT: 0,
    rng: rand,
    events: [],
  };
}

function begin(s: Sim): void {
  if (s.phase !== 'wait') return;
  s.phase = 'play';
  s.events.push({ type: 'start' });
}

/** Any touch of the play area. Starts the run if it has not started. */
export function touch(s: Sim): void {
  s.idleT = 0;
  s.inputs += 1;
  if (s.phase === 'wait') begin(s);
}

/** dir -1 = left, +1 = right. Implies a touch. One swipe, one lane. */
export function swipe(s: Sim, dir: -1 | 1): void {
  touch(s);
  if (s.phase !== 'play') return;
  const next = Math.max(0, Math.min(s.spec.run.lanes - 1, s.targetLane + dir));
  if (next !== s.targetLane) {
    s.targetLane = next;
    s.events.push({ type: 'lane', n: dir });
  }
}

export function step(s: Sim): void {
  s.time += STEP;
  s.idleT += STEP;

  if (s.phase === 'wait') {
    if (s.idleT >= s.spec.flow.idleEndSec) {
      s.phase = 'endcard';
      s.outcome = 'idle';
      s.events.push({ type: 'endcard' });
    }
    return;
  }

  if (s.phase === 'play') {
    s.clock += STEP;
    const run = s.spec.run;
    const base = Math.min(run.speedMax, run.speedStart + run.speedRamp * s.clock);
    s.speed = s.stumbleT > 0 ? base * run.stumbleFactor : base;
    if (s.stumbleT > 0) s.stumbleT = Math.max(0, s.stumbleT - STEP);

    s.prevZ = s.z;
    s.z += s.speed * STEP;

    // Lane position eases toward the target lane at a fixed lateral speed.
    const tx = laneX(s.spec, s.targetLane);
    const dx = tx - s.x;
    const move = run.laneSpeed * STEP;
    s.x = Math.abs(dx) <= move ? tx : s.x + Math.sign(dx) * move;
    if (Math.abs(s.x - laneX(s.spec, s.lane)) < run.laneWidth * 0.4) s.lane = Math.round((s.x / run.laneWidth) + (s.spec.run.lanes - 1) / 2);

    // Crossings: an entity is judged at the instant the runner passes its z.
    for (const e of s.ents) {
      if (e.gone || e.z > s.z || e.z <= s.prevZ) continue;
      const ex = laneX(s.spec, e.lane);
      if (e.kind === 'star') {
        if (Math.abs(ex - s.x) <= 0.85) {
          e.gone = true;
          s.stars += 1;
          s.events.push({ type: 'star', n: s.stars });
        }
      } else if (Math.abs(ex - s.x) <= 0.55) {
        e.gone = true;
        s.stumbleT = run.stumbleSec;
        s.stumbles += 1;
        s.events.push({ type: 'stumble' });
      }
    }

    const flow = s.spec.flow;
    if (s.stars >= flow.starsToGoal && s.clock >= flow.minPlaySec) {
      s.phase = 'result';
      s.outcome = 'goal';
      s.resultT = 0;
      s.events.push({ type: 'goal' });
    } else if (s.clock >= flow.timeCapSec) {
      s.phase = 'result';
      s.outcome = 'cap';
      s.resultT = 0;
      s.events.push({ type: 'cap' });
    }
    return;
  }

  if (s.phase === 'result') {
    s.resultT += STEP;
    if (s.resultT >= s.spec.flow.resultHoldSec) {
      s.phase = 'endcard';
      s.events.push({ type: 'endcard' });
    }
  }
}

/** Flush the events of the current frame. */
export function drain(s: Sim): SimEvent[] {
  if (s.events.length === 0) return s.events;
  const out = s.events;
  s.events = [];
  return out;
}

/**
 * Where the hint should point, or null when the current course is fine. Looks a few units ahead:
 * if a barrier threatens the current lane, toward the nearest safe lane; otherwise toward the
 * closest star in an adjacent safe lane. Used by the hint arrow and by the good bot.
 */
export function hint(s: Sim): -1 | 0 | 1 {
  if (s.phase !== 'play') return 0;
  const near = 2.2, far = 8.5;
  const laneThreatened = (lane: number) => {
    const x = laneX(s.spec, lane);
    return s.ents.some((e) => !e.gone && e.kind === 'barrier' && e.z > s.z + near && e.z < s.z + far && Math.abs(laneX(s.spec, e.lane) - x) < 0.1);
  };
  const cur = s.targetLane;
  if (laneThreatened(cur)) {
    for (const dir of [-1, 1] as const) {
      const l = cur + dir;
      if (l >= 0 && l < s.spec.run.lanes && !laneThreatened(l)) return dir;
    }
    return 0;
  }
  // Drift toward a star in an adjacent lane if that lane is safe.
  for (const dir of [-1, 1] as const) {
    const l = cur + dir;
    if (l < 0 || l >= s.spec.run.lanes || laneThreatened(l)) continue;
    const x = laneX(s.spec, l);
    const star = s.ents.some((e) => !e.gone && e.kind === 'star' && e.z > s.z + 1 && e.z < s.z + far && Math.abs(laneX(s.spec, e.lane) - x) < 0.1);
    if (star) return dir;
  }
  return 0;
}

/** Entities currently within [z0, z1] of track, for rendering and bots. */
export function windowEnts(s: Sim, z0: number, z1: number): Ent[] {
  return s.ents.filter((e) => e.z >= z0 && e.z <= z1);
}
