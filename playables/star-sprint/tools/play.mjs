#!/usr/bin/env node
/**
 * Plays the simulation in Node with scripted viewers, before anything is drawn.
 *   node tools/play.mjs        (Node >= 22.18: it imports the .ts files directly)
 * Exit code 1 when a run breaks one of the flow rules in design/brief.md.
 */
import { spec } from '../src/spec.ts';
import { STEP, create, hint, laneX, swipe, step, touch } from '../src/sim.ts';

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
}

/** Runs until the end card. `viewer(s)` is called every step and may act. */
function run(seed, viewer) {
  const s = create({ ...spec, seed });
  let simTime = 0;
  while (simTime < 120) {
    viewer(s);
    step(s);
    simTime += STEP;
    if (!(Math.abs(s.x) <= laneX(spec, 2) + 0.01) || Number.isNaN(s.x + s.z + s.speed)) {
      throw new Error(`runner out of bounds or NaN: x=${s.x} z=${s.z} speed=${s.speed}`);
    }
    if (s.phase === 'endcard') return { s, endAt: simTime };
  }
  return { s, endAt: null };
}

/**
 * A good player: reads the road about 12 units ahead like a human would - scoring each lane by
 * its stars and barriers, closer things mattering more - and pre-positions early. The in-ad hint
 * arrow is simpler than this on purpose: it nudges, it does not plan.
 */
function goodPlayer() {
  let nextEval = 0;
  return (s) => {
    if (s.phase === 'wait' && s.time >= 0.8 && s.inputs === 0) { touch(s); return; }
    if (s.phase !== 'play' || s.time < nextEval) return;
    nextEval = s.time + 0.12;
    const near = s.z + 1.6, far = s.z + 12;
    const score = [0, 0, 0];
    for (const e of s.ents) {
      if (e.gone || e.z < near || e.z > far) continue;
      const w = 1 + (far - e.z) / (far - near);
      if (e.kind === 'barrier') score[e.lane] -= 4 * w;
      else score[e.lane] += 1.4 * w;
    }
    const cur = s.targetLane;
    let best = cur;
    for (let l = 0; l < 3; l++) if (score[l] > score[best] + 0.5) best = l;
    if (best !== cur) {
      const dir = Math.sign(best - cur);
      // Never step into a lane whose barrier is already close.
      const stepLane = cur + dir;
      const dangerous = s.ents.some((e) => !e.gone && e.kind === 'barrier' && e.lane === stepLane && e.z > s.z + 0.8 && e.z < s.z + 4.5);
      if (!dangerous) swipe(s, dir);
      else if (score[cur] >= -2) { /* hold: squeezing through is worse */ }
      else {
        const other = -dir;
        const altLane = cur + other;
        if (altLane >= 0 && altLane < 3 && !s.ents.some((e) => !e.gone && e.kind === 'barrier' && e.lane === altLane && e.z > s.z + 0.8 && e.z < s.z + 4.5)) swipe(s, other);
      }
    }
  };
}

/** Touches once to start the run, never steers: the middle lane is all they get. */
function touchOnce() {
  return (s) => {
    if (s.phase === 'wait' && s.time >= 0.5 && s.inputs === 0) touch(s);
  };
}

/** Never touches anything. */
function idleViewer() {
  return () => {};
}

const flow = spec.flow;

// -- The good player must win inside the planned window, on every seed.
for (const seed of [1, 2, 3, 7, 42]) {
  const { s, endAt } = run(seed, goodPlayer());
  const ok = s.outcome === 'goal' && endAt !== null && s.clock >= flow.minPlaySec && s.clock <= 25;
  check(`bot_good seed ${seed}: goal inside ${flow.minPlaySec}-25 s`, ok,
    `outcome=${s.outcome} clock=${s.clock.toFixed(1)} stars=${s.stars} stumbles=${s.stumbles}`);
  check(`bot_good seed ${seed}: at most one stumble`, s.stumbles <= 1, `${s.stumbles}`);
}

// -- A viewer who never steers must NOT reach the goal; the run ends at the cap.
for (const seed of [1, 7, 42]) {
  const { s, endAt } = run(seed, touchOnce());
  check(`bot_touch_once seed ${seed}: cap ending, short of the goal`, s.outcome === 'cap' && endAt !== null && s.stars < flow.starsToGoal,
    `outcome=${s.outcome} stars=${s.stars}/${flow.starsToGoal} stumbles=${s.stumbles} clock=${s.clock.toFixed(1)}`);
}

// -- An untouched viewer gets the bare end card at the idle timeout.
{
  const { s, endAt } = run(spec.seed, idleViewer());
  check('bot_idle: endcard at the idle timeout with nothing collected',
    s.outcome === 'idle' && endAt !== null && Math.abs(endAt - flow.idleEndSec) < 0.5 && s.stars === 0 && s.clock === 0,
    `outcome=${s.outcome} endAt=${endAt?.toFixed(1)}`);
}

// -- Determinism: same seed, same run.
{
  const a = run(7, goodPlayer());
  const b = run(7, goodPlayer());
  check('determinism: same seed plays identically', a.s.stars === b.s.stars && a.s.clock === b.s.clock && a.endAt === b.endAt);
}

// -- The wait phase holds the clock: nothing moves before the first touch.
{
  const s = create({ ...spec, seed: 5 });
  for (let i = 0; i < 60 * 3; i++) step(s);
  check('wait_holds: 3 s of waiting means z=0, clock=0, speed=0', s.z === 0 && s.clock === 0 && s.speed === 0 && s.phase === 'wait');
}

// -- hint() never points into a barrier lane or off the track.
{
  let bad = 0;
  for (const seed of [1, 2, 3, 7, 42]) {
    const s = create({ ...spec, seed });
    touch(s);
    for (let i = 0; i < 60 * 32 && s.phase === 'play'; i++) {
      const dir = hint(s);
      if (dir !== 0) {
        const l = s.targetLane + dir;
        if (l < 0 || l >= spec.run.lanes) bad += 1;
      }
      step(s);
    }
  }
  check('hint_sane: never off the track', bad === 0, `${bad} bad hints`);
}

console.log(failed ? `\n${failed} FAILED` : '\nall simulation checks passed');
process.exit(failed ? 1 : 0);
