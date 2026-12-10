/**
 * Boot, the one clock, input, and the bridge between the simulation, the 3D view, the HUD and
 * the network. Every network call goes through the adapter: see playable-core references/adapter.md.
 */
import { createAdapter } from './ad/adapter.ts';
import { STAR_GLB_B64 } from './assets/star-glb.ts';
import { Sound } from './audio.ts';
import { Hud } from './hud.ts';
import { STEP, create, drain, hint, step, swipe, touch } from './sim.ts';
import { spec } from './spec.ts';
import { RunnerView, createStage } from './view3d.ts';

function b64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

const hud = new Hud(spec);
const sound = new Sound(spec.audio.volume);
let state = create(spec);

const ad = createAdapter({
  store: { ios: spec.app.storeIos, android: spec.app.storeAndroid },
  onPause: pause,
  onResume: resume,
});

const world = document.getElementById('world') as HTMLElement;
const stage = createStage(world);
let view: RunnerView | null = null;

let started = false;
let running = false;
let last = 0;
let acc = 0;
let wallTime = 0;
let timeScale = 1;
let slowmoT = 0;
let pointer: number | null = null;
let anchorX = 0;

/** One swipe step per threshold crossing; dragging further swipes again. */
const SWIPE_PX = 26;

function frame(now: number): void {
  if (!running || !view) return;
  let dt = Math.min((now - last) / 1000, 0.1); // a stall must not jump the simulation
  last = now;

  if (slowmoT > 0) {
    slowmoT -= dt;
    timeScale = slowmoT > 0 ? 0.35 : 1;
  } else {
    timeScale = 1;
  }
  const simDt = dt * timeScale;
  wallTime += simDt;
  acc += simDt;
  while (acc >= STEP) {
    step(state);
    acc -= STEP;
  }
  react();
  hud.sync(state);
  if (state.phase === 'play' && state.idleT > spec.flow.hintDelaySec) hud.setNudge(hint(state));
  else hud.setNudge(0);
  view.sync(state, simDt, wallTime);
  view.render();
}

/** Turn new simulation events into sound and effects. */
function react(): void {
  for (const e of drain(state)) {
    switch (e.type) {
      case 'start':
        sound.play('start');
        break;
      case 'lane':
        sound.play('whoosh', 0.8);
        break;
      case 'star':
        sound.play('ding', 0.9 + Math.min(3, (e.n ?? 1) * 0.06));
        if (view) view.burst(state.x, 1.1, state.z + 0.6, 8);
        break;
      case 'stumble':
        sound.play('thud');
        if (view) {
          view.shake();
          view.burst(state.x, 0.8, state.z + 0.4, 10, 0.8);
        }
        break;
      case 'goal':
        sound.play('chord');
        slowmoT = spec.flow.slowmoSec;
        hud.showBanner(spec.copy.goalBanner);
        hud.showResult(spec.copy.resultGoal);
        if (view) view.celebrate();
        break;
      case 'cap':
        hud.showResult(spec.copy.resultCap.replace('{n}', String(state.stars)).replace('{goal}', String(spec.flow.starsToGoal)));
        break;
      case 'endcard':
        sound.play('endcard');
        hud.hideBanner();
        hud.hideResult();
        hud.setNudge(0);
        hud.showEndcard(state);
        ad.finish();
        break;
      default:
        break;
    }
  }
}

function resume(): void {
  if (running || !started || !view || !stage) return;
  running = true;
  last = performance.now();
  sound.resume();
  stage.renderer.setAnimationLoop(frame);
}

function pause(): void {
  running = false;
  if (stage) stage.renderer.setAnimationLoop(null);
  sound.suspend();
  // A finger that was down when the ad was hidden is gone when it comes back.
  pointer = null;
}

/** A gameplay touch: tell the adapter, and unlock sound inside the gesture. */
function touched(): void {
  ad.interaction();
  sound.unlock();
}

world.addEventListener('pointerdown', (e) => {
  if (!started || pointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
  if (state.phase !== 'wait' && state.phase !== 'play') return;
  touched();
  pointer = e.pointerId;
  anchorX = e.clientX;
  touch(state);
  try { world.setPointerCapture(e.pointerId); } catch { /* synthetic events have no capture */ }
});
world.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pointer) return;
  for (;;) {
    const dx = e.clientX - anchorX;
    if (Math.abs(dx) < SWIPE_PX) break;
    swipe(state, dx > 0 ? 1 : -1);
    anchorX += Math.sign(dx) * SWIPE_PX;
  }
});
const release = (e: PointerEvent): void => {
  if (e.pointerId !== pointer) return;
  pointer = null;
};
world.addEventListener('pointerup', release);
world.addEventListener('pointercancel', release);

/** Every install button. The adapter decides what the tap does on this network. */
function install(): void {
  ad.install();
}
for (const button of [hud.pill, hud.cta, hud.fbCta]) button.addEventListener('click', install);

hud.replay.addEventListener('click', () => {
  ad.retry();
  state = create(spec);
  slowmoT = 0;
  timeScale = 1;
  if (view) view.reset();
  hud.reset();
});

hud.mute.addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  hud.setMuted(sound.muted);
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

if (stage) {
  stage.canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    pause();
  });
  stage.canvas.addEventListener('webglcontextrestored', () => {
    resume();
  });
}

/** A snapshot for QA. See playable-core references/qa.md. */
(window as unknown as { __qa: () => unknown }).__qa = () => ({
  network: ad.network,
  webgl: stage !== null,
  started,
  paused: started && !running,
  phase: state.phase,
  outcome: state.outcome,
  stars: state.stars,
  stumbles: state.stumbles,
  clock: state.clock,
  idleT: state.idleT,
  time: wallTime,
  lane: state.targetLane,
  x: state.x,
  z: state.z,
  speed: state.speed,
  audio: sound.state,
  muted: sound.muted,
  gpu: view ? view.gpuStats() : null,
  ents: state.ents.filter((en) => !en.gone && en.z > state.z - 1 && en.z < state.z + 15).map((en) => ({ kind: en.kind, lane: en.lane, z: en.z })),
  cta: hud.centerOf(state.phase === 'endcard' ? hud.cta : hud.pill),
  pill: hud.centerOf(hud.pill),
  replay: hud.centerOf(hud.replay),
  mute: hud.centerOf(hud.mute),
  fbCta: hud.centerOf(hud.fbCta),
});

async function boot(): Promise<void> {
  if (!stage) {
    // No WebGL: the fallback is the whole ad. Install buttons still work.
    hud.showFallback();
    ad.whenReady(() => { started = true; });
    return;
  }
  view = new RunnerView(stage, spec);
  await view.loadStar(b64ToBytes(STAR_GLB_B64));
  hud.sync(state);
  view.sync(state, 0, 0);
  view.render();
  ad.whenReady(() => {
    started = true;
    stage.resize();
    resume();
  });
}

void boot();
