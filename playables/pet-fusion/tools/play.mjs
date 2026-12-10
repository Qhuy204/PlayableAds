#!/usr/bin/env node
/** Bots drive the sim in Node - same proof as the other playables. */
import { createSim, fusionResult } from '../src/sim.ts';
import { spec, ROSTER, PETS } from '../src/spec.ts';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  PASS ${name}`); } else { fail++; console.log(`  FAIL ${name} ${extra}`); }
};
const DT = 1 / 60;
function run(bot, maxSec = 40) {
  const sim = createSim();
  const log = [];
  for (let i = 0; i < maxSec * 60 && !sim.state.done; i++) {
    bot(sim, i * DT);
    sim.step(DT);
    log.push(...sim.drainEvents());
  }
  return { sim, log };
}

function goodBot(a, b, pace = 0) {
  let next = 0;
  return (s, t) => {
    if (t < next) return;
    const st = s.state;
    if ((st.phase === 'wait' || st.phase === 'pick') && st.picks.length === 0) { s.input({ type: 'pick', pet: a }); next = t + pace; }
    else if (st.phase === 'pick' && st.picks.length === 1) { s.input({ type: 'pick', pet: b }); next = t + pace; }
    else if (st.phase === 'pick' && st.picks.length === 2) { s.input({ type: 'fuse' }); next = t + pace; }
    else if (st.phase === 'hatch') { s.input({ type: 'tapEgg' }); next = t + pace; }
  };
}

console.log('bot: good player (fox+cat, taps egg fast)');
{
  const { sim, log } = run(goodBot('fox', 'cat'));
  check('ends goal', sim.state.endReason === 'goal', `got ${sim.state.endReason}`);
  check('result is foxcat', sim.state.result === 'foxcat', `got ${sim.state.result}`);
  const ttg = log.find((e) => e.kind === 'endcard')?.t ?? 99;
  check('goal inside maxPlaySec', ttg < spec.maxPlaySec, `t=${ttg.toFixed(1)}`);
  console.log(`  -> finished t=${ttg.toFixed(1)}s`);
}

console.log('bot: picks an unfeatured pair (fox+bee -> honest wild result)');
{
  const { sim } = run(goodBot('fox', 'bee'));
  check('still ends goal', sim.state.endReason === 'goal');
  check('result is a wild pet', ['bunny', 'capybara', 'panda'].includes(sim.state.result ?? ''), `got ${sim.state.result}`);
}

console.log('bot: slow player (1.5s per action) still fits the cap');
{
  const { sim } = run(goodBot('husky', 'pom', 1.5));
  check('slow player still reaches goal', sim.state.endReason === 'goal', `got ${sim.state.endReason} t=${sim.state.t.toFixed(1)}`);
  check('slow result is huskipom', sim.state.result === 'huskipom');
}

console.log('bot: untouched viewer');
{
  const { sim } = run(() => {});
  check('bare endcard at idle timeout', sim.state.endReason === 'idle');
  check('no result for idle', sim.state.result === null);
}

console.log('bot: picks one pet then stops (stall mid-flow)');
{
  let once = false;
  const { sim } = run((s) => {
    if (!once && s.state.phase === 'wait') { s.input({ type: 'pick', pet: 'fox' }); once = true; }
  });
  check('stall ends at cap', sim.state.endReason === 'cap', `got ${sim.state.endReason}`);
}

console.log('sim properties');
{
  const kinds = new Set(run(goodBot('wizard', 'berry')).log.map((e) => e.kind));
  for (const k of ['pet-picked', 'fuse-ready', 'fuse-start', 'egg-ready', 'egg-crack', 'reveal-start', 'roam-start', 'endcard'])
    check(`event ${k}`, kinds.has(k));

  const sim = createSim();
  sim.input({ type: 'pick', pet: 'fox' });
  sim.input({ type: 'pick', pet: 'fox' });
  check('deselect works', sim.state.picks.length === 0);

  const results = new Set();
  let pairs = 0;
  for (const a of ROSTER) for (const b of ROSTER) {
    if (a >= b) continue;
    pairs++;
    const r1 = fusionResult(a, b);
    const r2 = fusionResult(b, a);
    results.add(r1);
    if (r1 !== r2) check(`pair ${a}+${b} deterministic`, false);
    if (!PETS[r1]) check(`pair ${a}+${b} result has art entry`, false);
  }
  check('all 28 pairs resolve order-independent', pairs === 28, `pairs=${pairs}`);
  console.log(`  -> ${results.size} distinct results across all pairs: ${[...results].join(', ')}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
