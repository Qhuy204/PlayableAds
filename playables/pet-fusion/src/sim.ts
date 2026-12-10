/** Pet Fusion simulation: pure state machine, no rendering. Runs in Node and the browser. */
import { spec, FUSION_TABLE, WILD_RESULTS, ROSTER } from './spec.ts';

export type Phase = 'wait' | 'pick' | 'fuse' | 'hatch' | 'reveal' | 'roam' | 'endcard';
export type Ending = 'goal' | 'cap' | 'idle';

export interface SimEvent {
  t: number;
  kind:
    | 'pet-picked' | 'pet-deselected' | 'fuse-ready'
    | 'fuse-start' | 'egg-ready'
    | 'egg-crack' | 'reveal-start' | 'roam-start'
    | 'endcard';
  data?: Record<string, unknown>;
}

export interface SimState {
  t: number;
  phase: Phase;
  picks: string[];
  fuseT: number;
  cracks: number;
  revealT: number;
  roamT: number;
  result: string | null;
  resultName: string;
  endReason: Ending | null;
  idleT: number;
  interactions: number;
  done: boolean;
}

export function fusionResult(a: string, b: string): string {
  const key = [a, b].sort().join('+');
  const featured = FUSION_TABLE[key];
  if (featured) return featured;
  // Deterministic wild pick from the pair, so bots and browser always agree.
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return WILD_RESULTS[h % WILD_RESULTS.length];
}

export function createSim() {
  const events: SimEvent[] = [];
  const state: SimState = {
    t: 0, phase: 'wait', picks: [], fuseT: 0, cracks: 0, revealT: 0, roamT: 0,
    result: null, resultName: '', endReason: null, idleT: 0, interactions: 0, done: false,
  };
  const emit = (kind: SimEvent['kind'], data?: Record<string, unknown>) =>
    events.push({ t: state.t, kind, data });

  function toEndcard(reason: Ending) {
    if (state.phase === 'endcard') return;
    state.phase = 'endcard';
    state.endReason = reason;
    state.done = true;
    emit('endcard', { reason, result: state.result, interactions: state.interactions });
  }

  function input(evt: { type: 'pick'; pet: string } | { type: 'fuse' } | { type: 'tapEgg' }) {
    if (state.done) return;
    state.idleT = 0;
    state.interactions += 1;
    if (evt.type === 'pick' && (state.phase === 'wait' || state.phase === 'pick')) {
      if (!ROSTER.includes(evt.pet as never)) return;
      const i = state.picks.indexOf(evt.pet);
      if (i >= 0) {
        state.picks.splice(i, 1);
        emit('pet-deselected', { pet: evt.pet });
      } else if (state.picks.length < spec.slotCount) {
        state.picks.push(evt.pet);
        emit('pet-picked', { pet: evt.pet, slot: state.picks.length - 1 });
        if (state.picks.length === spec.slotCount) emit('fuse-ready');
      }
      state.phase = 'pick';
    } else if (evt.type === 'fuse' && state.phase === 'pick' && state.picks.length === spec.slotCount) {
      state.result = fusionResult(state.picks[0], state.picks[1]);
      state.phase = 'fuse';
      state.fuseT = 0;
      emit('fuse-start', { a: state.picks[0], b: state.picks[1], result: state.result });
    } else if (evt.type === 'tapEgg' && state.phase === 'hatch') {
      state.cracks += 1;
      emit('egg-crack', { cracks: state.cracks, total: spec.hatchTaps });
      if (state.cracks >= spec.hatchTaps) {
        state.phase = 'reveal';
        state.revealT = 0;
        emit('reveal-start', { result: state.result });
      }
    }
  }

  function step(dt: number) {
    if (state.done) return;
    state.t += dt;
    if (state.phase === 'wait') {
      state.idleT += dt;
      if (state.idleT >= spec.idleEndcardSec) toEndcard('idle');
    } else if (state.phase === 'fuse') {
      state.fuseT += dt;
      if (state.fuseT >= spec.fuseSec) {
        state.phase = 'hatch';
        emit('egg-ready');
      }
    } else if (state.phase === 'reveal') {
      state.revealT += dt;
      if (state.revealT >= spec.revealSec) {
        state.phase = 'roam';
        state.roamT = 0;
        emit('roam-start', { result: state.result });
      }
    } else if (state.phase === 'roam') {
      state.roamT += dt;
      if (state.roamT >= spec.roamSec) toEndcard('goal');
    }
    if (state.t >= spec.maxPlaySec) toEndcard('cap');
  }

  return {
    state, input, step,
    drainEvents(): SimEvent[] { const out = events.slice(); events.length = 0; return out; },
    peekEvents(): readonly SimEvent[] { return events; },
  };
}

export type Sim = ReturnType<typeof createSim>;
