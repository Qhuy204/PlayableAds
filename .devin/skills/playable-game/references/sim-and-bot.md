# Simulation, determinism and the two bots

The rules of the slice live in one module with no DOM, no engine and no clock of its own. The ad
draws it; Node plays it. That split is what makes tuning fast and results honest.

## The simulation module

```ts
// src/sim.ts: no imports from pixi.js, phaser, gsap or the DOM
export interface Config { seed: number; timeCapSec: number; idleEndSec: number; /* tunables */ }
export type Action = { type: 'tap'; x: number; y: number } | { type: 'drag'; from: number; to: number };
export type Phase = 'wait' | 'play' | 'result' | 'endcard';
export type Outcome = 'win' | 'close' | 'timeout' | 'idle' | null;

export interface State {
  phase: Phase;
  clock: number;         // seconds of play, held at 0 until the first action
  idle: number;          // seconds since the last action
  progress: number;      // 0 until the first action, then grows with real play
  outcome: Outcome;
  events: Array<{ t: number; name: string; data?: unknown }>;   // what the renderer and QA read
  /* board, entities, counters */
}

export const STEP = 1 / 60;
export function create(config: Config): State { /* build the level from config.seed */ }
export function act(state: State, action: Action): boolean { /* apply a player move; false if illegal */ }
export function step(state: State): void { /* advance exactly STEP seconds */ }
export function hint(state: State): Action | null { /* a real good move, from the solver or level script */ }
export function resultLine(state: State): string { /* computed from the state, never a constant */ }
```

- **Fixed step.** The renderer accumulates frame time (clamped to 0.1 s) and calls `step` zero or
  more times per frame. Speed is then the same at 60 and 120 Hz and after a stall.
- **Seeded randomness.** No `Math.random` and no `Date.now` in the simulation:

```ts
export function rng(seed: number) {            // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

- **One rule, used everywhere.** The function that decides whether a move is legal and what it
  does is the same one the solver, the hint and the result text call.
- **Events, not callbacks.** The simulation appends `{ name: 'merge', data: { tier: 3 } }`; the
  renderer turns events into sound and effects. QA reads the same list.
- **Endings live in the simulation:** goal, time cap, idle. The renderer only shows them.

When Arcade or Matter physics decides outcomes, keep the level data, the tunables and the result
text in this module anyway, and run the bots in the browser.

## The two bots

A bot is a function from a snapshot to an action. Write both before tuning.

```ts
export type Bot = (state: State) => Action | null;      // null = do nothing this turn
export const good: Bot = (s) => hint(s);                // plays the hinted move, at a human pace
export const bad: Bot = (s) => /* a legal but poor move: the wrong gate, a useless pour */ null;
```

```ts
// tools/play.mjs: node tools/play.mjs  (run through the project's TypeScript loader or build)
for (const [name, bot] of [['good', good], ['bad', bad]]) {
  const s = create({ ...config, seed: 7 });
  let next = 0;
  while (s.phase !== 'endcard' && s.clock < 120) {
    if (s.clock >= next || s.phase === 'wait') { const a = bot(s); if (a) act(s, a); next = s.clock + 1.3; }
    step(s);
  }
  console.log(name, s.outcome, s.clock.toFixed(1), resultLine(s));
}
```

What the runs must show before any art is drawn:

| Run                 | Must                                                                            |
| ------------------- | ------------------------------------------------------------------------------- |
| good bot, 5 seeds   | win every time, with the end card inside the planned length (30 to 45 s)         |
| bad bot, 5 seeds    | never win; end as `close` or `timeout` with a result line that matches the state |
| no input            | `progress` stays 0; `outcome` is `idle` at `idleEndSec`                           |
| one tap, then none  | ends by idle or the time cap; no crash                                           |
| good bot at 0.7 s and 2.5 s per move | still fair: a quick player is not starved, a slow one is not doomed |

Tune the numbers until all five hold. If the good bot only wins with a number that also lets the
bad bot win, the design needs another rule, not another number. Never fix it by scripting the
ending.

## The QA hook in a game

`window.__qa()` as in playable-core `references/qa.md`, built from the simulation state, plus what
the browser bots need in client coordinates:

```ts
window.__qa = () => ({
  started, paused, audio,
  phase: sim.phase, progress: sim.progress, outcome: sim.outcome, clock: sim.clock,
  hint: toClient(hint(sim)),       // where the hand points
  bad: toClient(badMove(sim)),     // a poor move, for the losing bot
  cta, pill,
  events: sim.events.length,
});
```

Browser QA replays the same two bots through real pointer events, so the checks `active_run_ends`
and "the losing path does not win" cover input handling and rendering too.

## Feel, after the numbers hold

- Every action answers in the same frame: a squash, a flash, a number, a sound.
- Ease movement; snap nothing. Short shakes (under 0.2 s) on big hits only.
- Slow motion for the last moment of the payoff, 0.3 to 0.5 times speed for about a second.
- Duck the music under each payoff sound and bring it back after.
- Feel is the user's call. Offer two tunings rather than deciding silently.
