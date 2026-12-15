/**
 * Glue between the pointer, the simulation and the 3D scene:
 *  - turns pointer events into the sim's abstract gestures (tap, swipe, drop, hold, rub stroke),
 *    with hit tests against the egg's screen ellipse;
 *  - moves the tools (fly-in from the tray, swings, drags, hover) and makes the egg react;
 *  - drives the HUD (instruction bubble, glove hints, progress, result lines, buttons).
 * No rules live here: what is allowed and what happens next is the sim's decision.
 */
import { Euler, Group, Plane, Quaternion, Raycaster, Vector2, Vector3, type Scene } from 'three';
import { COPY } from '../config/copy.ts';
import { TRENDING_FRAMES } from '../assets/trending/index.ts';
import { CONFIG } from '../config/spec.ts';
import { PREFERRED_HINT_TOOL } from '../config/hint.ts';
import { GAME, TOOL_ORDER, TOOL_RULES, type ToolId } from '../config/tools.ts';
import type { CameraManager } from '../core/CameraManager.ts';
import { Tweens, ease } from '../core/Tween.ts';
import type { ContactPuffs } from '../effects/ContactPuffs.ts';
import type { IceFx } from '../effects/IceFx.ts';
import type { Vfx } from '../effects/Vfx.ts';
import type { Hud } from '../ui/Hud.ts';
import type { Egg } from '../world/Egg.ts';
import type { Fracture } from '../world/Fracture.ts';
import type { Pedestal } from '../world/Pedestal.ts';
import type { Tool } from '../world/Tools.ts';
import { Analytics } from '../analytics/Analytics.ts';
import { PetOverlay } from '../ui/PetOverlay.ts';
import { Sim, type SimEvent, type State } from './sim.ts';
import { ShellContact } from './contact.ts';
import type { CharacterId } from '../characters/Character.ts';
import type { SoundFx } from '../audio/SoundFx.ts';
import { HatchVideo } from './HatchVideo.ts';
import { CREATIVE } from '../config/creative.ts';
import type { SuccessTool } from '../config/creative-types.ts';

interface Pose { x: number; y: number; z: number; rz: number; ry?: number }
type Rect = { x: number; y: number; w: number; h: number };

const SEAT = CONFIG.pedestal.seatY;
const EH = CONFIG.egg.height;
const S = 0.85; // tool scale in play

/** Angle that turns local vector (lx, ly) to point along world vector (wx, wy), about Z. */
const aim = (lx: number, ly: number, wx: number, wy: number) => Math.atan2(wy, wx) - Math.atan2(ly, lx);

/** Hover, wind-up and strike poses per tool, solved from the contact points. */
function poses() {
  // Hammer: pivot low-left; the head center (0, 1.2) swings onto the egg's left flank.
  const hp = { x: -1.42, y: 0.92 };
  const hStrike = aim(0, 1.2 * S, -0.98 - hp.x, SEAT + EH * 0.5 - hp.y);
  // Axe: the grip is up and to the right, so the head comes down onto the crown like a chop;
  // the cutting edge (0.62, 1.22) lands just inside the top of the shell.
  const ap = { x: 1.5, y: SEAT + EH * 0.97 };
  // The chop rotates the head counterclockwise about the grip, so the cutting side must face
  // down-right of the head: the model is mirrored in play (blade on local -X).
  const aStrike = aim(-0.62 * S, 1.22 * S, 0.12 - ap.x, SEAT + EH * 0.93 - ap.y);
  // Wand: the star tip kisses the shell on the upper-right flank. The wand lives in the z = 0.55
  // plane, so the touch point sits on the egg's ellipsoid cross-section there (radii shrink by
  // the z-slice), aimed 4% inside it: the wand presses into the egg and ShellContact stops it on
  // the true surface. The grip pivot sits one wand-length down the tilt axis from that point.
  const wz = 0.55;
  const wk = Math.sqrt(1 - (wz / 0.9) ** 2);
  const wAng = (55 * Math.PI) / 180; // from vertical, toward +x
  const wtx = 0.9 * wk * Math.sin(wAng) * 0.96;
  const wty = SEAT + EH / 2 + 1.3 * wk * Math.cos(wAng) * 0.96;
  const wRz = 0.7; // tilt of the wand axis from vertical, tip leaning left onto the egg
  const wLen = (1.28 + 0.4) * S; // pivot to the star's top point, in play scale
  const wp = { x: wtx + Math.sin(wRz) * wLen, y: wty - Math.cos(wRz) * wLen };
  const wandTouch: Pose = { x: wp.x, y: wp.y, z: wz, rz: wRz };
  return {
    hover: {
      hammer: { x: hp.x, y: hp.y, z: 0.55, rz: hStrike + 0.3 },
      axe: { x: ap.x, y: ap.y, z: 0.55, rz: aStrike - 0.5 },
      bomb: { x: -1.5, y: 1.15, z: 0.9, rz: 0.15 },
      wand: { x: wp.x + 0.1, y: wp.y + 0.06, z: wz + 0.15, rz: wRz - 0.25 },
      feather: { x: 1.35, y: 1.05, z: 0.85, rz: 0.55 },
      ice: { x: -1.48, y: 1.3, z: 0.9, rz: -0.1, ry: 0.5 },
    } as Record<ToolId, Pose>,
    /** Wand pressed to the shell while charging; the grip rides up with the levitating egg. */
    wandTouch,
    windup: { hammer: hStrike + 1.0, axe: aStrike - 1.1 },
    recoil: { hammer: hStrike + 0.55, axe: aStrike - 0.4 },
    strike: { hammer: hStrike, axe: aStrike },
    /** Where a dropped bomb/ice settles, next to the egg on the nest. */
    settle: {
      bomb: { x: -1.02, y: CONFIG.pedestal.topY + 0.42 * S - 0.04, z: 0.72, rz: 0.1 },
      ice: { x: -0.98, y: CONFIG.pedestal.topY + 0.3 * S + 0.02, z: 0.62, rz: 0.12, ry: 0.4 },
    } as Record<'bomb' | 'ice', Pose>,
  };
}

export interface ViewDeps {
  scene: Scene;
  cam: CameraManager;
  egg: Egg;
  pedestal: Pedestal;
  tools: Record<ToolId, Tool>;
  puffs: ContactPuffs;
  iceFx: IceFx;
  vfx: Vfx;
  fracture: Fracture;
  hud: Hud;
  tray: HTMLElement;
  stage: HTMLElement;
  /** Opens the store through the network adapter. The only exit. */
  install: () => void;
  /** Container lifecycle callbacks, kept out of feature-specific event handling. */
  interaction: () => void;
  finish: () => void;
  retry: () => void;
  sound: SoundFx;
  hatchVideo: HatchVideo;
}

export class GameView {
  readonly sim = new Sim();
  readonly analytics = new Analytics();
  private d: ViewDeps;
  private rigs = {} as Record<ToolId, Group>;
  private P = poses();
  private tweens = new Tweens();
  private ray = new Raycaster();
  private ndc = new Vector2();
  private plane = new Plane(new Vector3(0, 0, 1), 0);
  private hit = new Vector3();
  private v3 = new Vector3();
  // Pointer state.
  private pointerId: number | null = null;
  private down = { x: 0, y: 0, t: 0, onEgg: false };
  private last = { x: 0, y: 0 };
  private rub = { len: 0, dir: 0 };
  private dragging = false;
  private toolBusy = false;
  private hintKey = '';
  /** The axe already chopped during this press (it fires mid-move). */
  private swiped = false;
  private lureClock = 0;
  private hintTarget: ToolId | null = null;
  private flash: HTMLElement;
  private crackOrigin = new Vector3(-0.85, EH * 0.55, 0.15);
  private hoverT = 0;
  private wandK = 0;
  /** The bomb is on the egg and counting down: the fuse fizzes hard. */
  private fuseLit = false;
  private fx = new Vector3();
  private fx2 = new Vector3();
  /** Ice on the shell this frame, and the last spot it touched (shell object space). */
  private iceTouch = false;
  private iceHit = new Vector3();
  /** Contact in world space this frame and last, the shell normal there, and the cube's target attitude. */
  private iceW = new Vector3();
  private iceWPrev = new Vector3();
  private iceNW = new Vector3(0, 0, 1);
  private iceQ = new Quaternion();
  private iceE = new Euler();
  private static readonly Z = new Vector3(0, 0, 1);
  /** Tools in hand collide with the shell instead of passing through it. */
  private contact!: ShellContact;
  /** The hatched pet: a screen overlay driven by the app's state machine. */
  private pet: PetOverlay;
  private charShown = false;
  private petLayoutKey = '';

  constructor(d: ViewDeps) {
    this.d = d;
    for (const id of TOOL_ORDER) {
      const rig = new Group();
      const t = d.tools[id];
      t.root.position.set(0, 0, 0);
      t.root.rotation.set(0, 0, 0);
      if (id === 'axe') t.root.scale.x = -1;
      rig.add(t.root);
      rig.scale.setScalar(S);
      rig.visible = false;
      d.scene.add(rig);
      this.rigs[id] = rig;
    }
    this.contact = new ShellContact(d.egg);
    this.flash = document.createElement('div');
    this.flash.className = 'flash';
    d.hud.root.appendChild(this.flash);
    this.pet = new PetOverlay(d.stage, d.hud.root, d.hud.ctaBox, CREATIVE.mode === 'shimeji' ? CREATIVE.frames : {});
    this.pet.onGrab = () => this.sim.characterInteraction('drag');
    this.bindInput();
    d.hud.showHeadline(true);
    d.hud.showBubble(COPY.chooseTool);
    this.sim.ready();
  }

  // ------------------------------------------------------------------ geometry helpers

  private toScreen(x: number, y: number, z: number): [number, number] {
    this.v3.set(x, y, z).project(this.d.cam.camera);
    return [(this.v3.x * 0.5 + 0.5) * this.d.stage.clientWidth, (-this.v3.y * 0.5 + 0.5) * this.d.stage.clientHeight];
  }
  eggRect(): Rect {
    const e = this.d.egg.root.position.y;
    const W = CONFIG.egg.width;
    const [, top] = this.toScreen(0, e + EH, 0);
    const [, bot] = this.toScreen(0, e, 0);
    const [l] = this.toScreen(-W / 2, e + EH * 0.42, 0);
    const [r] = this.toScreen(W / 2, e + EH * 0.42, 0);
    return { x: l, y: top, w: r - l, h: bot - top };
  }
  /** Inside the egg's screen ellipse, scaled by `k` (1.25 = forgiving target for drops). */
  onEgg(x: number, y: number, k = 1.1): boolean {
    const r = this.eggRect();
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    return ((x - cx) / (r.w / 2 * k)) ** 2 + ((y - cy) / (r.h / 2 * k)) ** 2 <= 1;
  }
  private petFloor(): number { return this.toScreen(0, SEAT, 0.9)[1]; }

  private toPlane(x: number, y: number, z: number): Vector3 {
    const W = this.d.stage.clientWidth, H = this.d.stage.clientHeight;
    this.ndc.set((x / W) * 2 - 1, -(y / H) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.d.cam.camera);
    this.plane.constant = -z;
    this.ray.ray.intersectPlane(this.plane, this.hit);
    return this.hit;
  }
  /** Whether a stage y (CSS px) is over the tool tray. */
  private overTray(y: number): boolean {
    const t = this.d.tray.getBoundingClientRect(), s = this.d.stage.getBoundingClientRect();
    return y >= t.top - s.top;
  }
  slotCenter(id: ToolId): [number, number] {
    const b = this.d.tray.querySelector<HTMLElement>(`[data-tool="${id}"]`)!.getBoundingClientRect();
    const s = this.d.stage.getBoundingClientRect();
    return [b.left - s.left + b.width / 2, b.top - s.top + b.height / 2];
  }
  toolScreen(id: ToolId): [number, number] {
    const r = this.rigs[id];
    return this.toScreen(r.position.x, r.position.y + (id === 'bomb' || id === 'ice' ? 0 : 0.6), r.position.z);
  }

  // ------------------------------------------------------------------ input

  private bindInput(): void {
    const { stage, tray } = this.d;
    tray.addEventListener('pointerdown', (e) => {
      const slot = (e.target as HTMLElement).closest<HTMLElement>('.slot');
      if (!slot) return;
      e.stopPropagation();
      e.preventDefault();
      const id = slot.dataset.tool as ToolId;
      this.d.sound.unlock();
      if (!this.sim.selectTool(id)) return;
      this.d.interaction();
      // A drag tool can be dragged straight out of its slot.
      if (TOOL_RULES[id].mechanic === 'drag') {
        this.pointerId = e.pointerId;
        stage.setPointerCapture?.(e.pointerId);
        const s = stage.getBoundingClientRect();
        this.startPointer(e.clientX - s.left, e.clientY - s.top, true);
      }
    });
    // The end-card button: TRY AGAIN replays, INSTALL NOW goes to the store (sim-guarded, once).
    this.d.hud.cta.addEventListener('click', (e) => {
      e.stopPropagation();
      const kind = this.d.hud.cta.dataset.kind;
      if (kind === 'retry') {
        this.d.retry();
        this.sim.replay();
      }
      else if (kind === 'postinstall') this.d.install();
      else this.sim.cta();
    });
    // The small TRY AGAIN under the final card's store button replays; it never opens the store.
    this.d.hud.cta2.addEventListener('click', (e) => { e.stopPropagation(); this.d.retry(); this.sim.replay(); });
    // iOS Safari: with a page (or the page around an iframe) that can still scroll, bounce, zoom
    // or open the long-press callout, it takes over a drag, swipe or hold and sends pointercancel.
    // Cancelling the touch events (not on buttons: that would cancel their click) stops it.
    const noScroll = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    for (const t of ['touchstart', 'touchmove'] as const) stage.addEventListener(t, noScroll, { passive: false });
    stage.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button, .slot')) return;
      if (this.pointerId !== null) return;
      this.pointerId = e.pointerId;
      stage.setPointerCapture?.(e.pointerId);
      const s = stage.getBoundingClientRect();
      this.startPointer(e.clientX - s.left, e.clientY - s.top, false);
    });
    stage.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointerId) return;
      const s = stage.getBoundingClientRect();
      this.movePointer(e.clientX - s.left, e.clientY - s.top);
    });
    const end = (e: PointerEvent, cancel: boolean) => {
      if (e.pointerId !== this.pointerId) return;
      const s = stage.getBoundingClientRect();
      this.endPointer(e.clientX - s.left, e.clientY - s.top, cancel);
      this.pointerId = null;
    };
    stage.addEventListener('pointerup', (e) => end(e, false));
    stage.addEventListener('pointercancel', (e) => end(e, true));
    stage.addEventListener('lostpointercapture', (e) => end(e, true));
  }

  private startPointer(x: number, y: number, fromSlot: boolean): void {
    const sim = this.sim;
    this.d.sound.unlock();
    if (!fromSlot) this.d.interaction();
    this.down = { x, y, t: sim.time, onEgg: this.onEgg(x, y) };
    this.last = { x, y };
    this.rub = { len: 0, dir: 0 };
    this.swiped = false;
    const id = sim.session.selectedTool;
    if (!fromSlot && !id) sim.pokePlayable();
    if (!id || (sim.state !== 'INTERACTION' && sim.state !== 'TOOL_SELECTED')) return;
    const m = TOOL_RULES[id].mechanic;
    // Touch anywhere: a gesture on the stage counts wherever it lands, not only on the egg.
    if (m === 'tap') sim.tap(true);
    if (m === 'hold') sim.hold(true, true);
    if (m === 'drag' || m === 'rub') {
      this.dragging = true;
      this.tweens.clear();
      if (fromSlot) this.rigs[id].visible = true;
      this.followPointer(x, y, true);
    }
  }

  private movePointer(x: number, y: number): void {
    const sim = this.sim;
    const id = sim.session.selectedTool;
    const dx = x - this.last.x;
    const playing = sim.state === 'INTERACTION' || sim.state === 'TOOL_SELECTED';
    if (this.dragging && id) {
      this.followPointer(x, y, false);
      if (TOOL_RULES[id].mechanic === 'rub' && playing) {
        // Rubbing counts in any direction, anywhere on the stage: every stroke length of finger
        // travel is one stroke (back-and-forth, up-and-down, circles all work).
        this.rub.len += Math.hypot(dx, y - this.last.y);
        const stroke = GAME.rubStrokeMinVh * this.d.stage.clientHeight * 1.05;
        if (this.rub.len >= stroke) { this.sim.rubStroke(this.rub.len / this.d.stage.clientHeight); this.rub = { len: 0, dir: 0 }; }
      }
    }
    // The axe chops the moment the finger has travelled far enough, without waiting for the lift.
    if (id && playing && !this.swiped && TOOL_RULES[id].mechanic === 'swipe' && this.pointerId !== null) {
      const H = this.d.stage.clientHeight;
      if (Math.hypot(x - this.down.x, y - this.down.y) >= GAME.swipeMinVh * H) {
        this.swiped = true;
        sim.swipe((x - this.down.x) / H, (y - this.down.y) / H, true);
      }
    }
    this.last = { x, y };
  }

  private flushRub(): void {
    // A leftover shorter than a stroke is dropped quietly (no jitter rejection to log).
    if (this.rub.len >= GAME.rubStrokeMinVh * this.d.stage.clientHeight) this.sim.rubStroke(this.rub.len / this.d.stage.clientHeight);
    this.rub = { len: 0, dir: 0 };
  }

  private endPointer(x: number, y: number, cancel: boolean): void {
    const sim = this.sim;
    // The system took the touch (pointercancel) after the finger had clearly moved: the player
    // meant the gesture, so finish it where the finger last was instead of throwing it away.
    if (cancel && Math.hypot(this.last.x - this.down.x, this.last.y - this.down.y) > 24) { x = this.last.x; y = this.last.y; cancel = false; }
    const id = sim.session.selectedTool;
    if (!id) { this.dragging = false; return; }
    const m = TOOL_RULES[id].mechanic;
    const H = this.d.stage.clientHeight;
    if (m === 'hold') sim.hold(false);
    const playing = sim.state === 'INTERACTION' || sim.state === 'TOOL_SELECTED';
    if (!cancel && m === 'swipe' && playing && !this.swiped) {
      sim.swipe((x - this.down.x) / H, (y - this.down.y) / H, true);
    }
    if (m === 'rub') { if (!cancel) this.flushRub(); }
    if (m === 'drag' && playing && this.dragging) {
      // Released anywhere on the stage counts. Released back over the tray (a tap on the slot,
      // or a drag that ends on the tray) does not: the tool floats back to its hover spot.
      if (!cancel && !this.overTray(y)) sim.drop(true);
      // A miss (or a cancelled drag) floats the tool back to its hover spot.
      if (sim.state === 'INTERACTION' || sim.state === 'TOOL_SELECTED') this.toPose(id, this.P.hover[id], 0.3);
    }
    if (this.dragging && m === 'rub' && (sim.state === 'INTERACTION' || sim.state === 'TOOL_SELECTED')) this.toPose(id, this.P.hover[id], 0.35);
    this.dragging = false;
  }

  /** Tools under the finger: the bomb and ice sit under it, the feather tip touches it. */
  private followPointer(x: number, y: number, snap: boolean): void {
    const id = this.sim.session.selectedTool!;
    const rig = this.rigs[id];
    // Over the egg, the ice is pressed into the shell and ShellContact slides it along the
    // surface, so it touches (and frosts) wherever the finger goes; off the egg it floats.
    const press = id === 'ice' && this.onEgg(x, y, 1.05);
    const zt = id === 'feather' ? 0.95 : press ? 0.35 : 0.9;
    const z = snap ? zt : rig.position.z + (zt - rig.position.z) * 0.35;
    const p = this.toPlane(x, y, z);
    const off = id === 'feather' ? { x: -0.2 * S, y: -1.4 * S } : { x: 0, y: 0.05 };
    const k = snap ? 1 : 0.55;
    const tx = p.x + off.x, ty = p.y + off.y;
    const vx = tx - rig.position.x;
    rig.position.x += vx * k;
    rig.position.y += (ty - rig.position.y) * k;
    rig.position.z = z;
    // Lean into the motion: the feather sweeps, the bomb swings a little.
    const lean = Math.max(-0.6, Math.min(0.6, vx * (id === 'feather' ? 2.2 : 1.2)));
    // The ice's attitude is set every frame from the shell under it (see update()).
    if (id === 'ice') return;
    rig.rotation.z = (id === 'feather' ? 0.45 : 0) - lean;
    rig.rotation.y = 0;
  }

  // ------------------------------------------------------------------ tool motion

  private toPose(id: ToolId, p: Pose, dur: number, e = ease.outCubic, done?: () => void): void {
    const r = this.rigs[id];
    const a = { x: r.position.x, y: r.position.y, z: r.position.z, rz: r.rotation.z, ry: r.rotation.y, rx: r.rotation.x };
    this.tweens.add(dur, (k) => {
      r.position.set(a.x + (p.x - a.x) * k, a.y + (p.y - a.y) * k, a.z + (p.z - a.z) * k);
      r.rotation.z = a.rz + (p.rz - a.rz) * k;
      r.rotation.x = a.rx * (1 - k); // a tilt picked up on the shell eases out
      r.rotation.y = a.ry + ((p.ry ?? 0) - a.ry) * k;
    }, { ease: e, done });
  }

  private flyIn(id: ToolId): void {
    for (const t of TOOL_ORDER) this.rigs[t].visible = t === id;
    const rig = this.rigs[id];
    const [sx, sy] = this.slotCenter(id);
    const p = this.toPlane(sx, sy, 1.2);
    rig.position.set(p.x, p.y, 1.2);
    rig.rotation.set(0, 0, 0);
    rig.scale.setScalar(S * 0.5);
    this.tweens.clear();
    const hp = this.P.hover[id];
    this.toPose(id, hp, GAME.toolSelectSec + 0.1, ease.outBack);
    this.tweens.add(GAME.toolSelectSec + 0.1, (k) => { rig.scale.setScalar(S * (0.5 + 0.5 * k)); rig.rotation.y = (hp.ry ?? 0) + (1 - k) * Math.PI * 2; });
  }

  /** Hammer and axe: wind up, strike, recoil. `onHit` fires at contact. */
  private swing(id: 'hammer' | 'axe', onHit: () => void, final = false): void {
    const r = this.rigs[id];
    this.toolBusy = true;
    const from = r.rotation.z, wind = this.P.windup[id], hit = this.P.strike[id], back = this.P.hover[id].rz;
    const tw = id === 'hammer' ? 0.12 : 0.16, ts = id === 'hammer' ? 0.09 : 0.12;
    this.tweens.add(tw, (k) => { r.rotation.z = from + (wind - from) * k; }, { ease: ease.outCubic });
    this.tweens.add(ts, (k) => { r.rotation.z = wind + (hit - wind) * k; }, {
      delay: tw, ease: ease.inCubic,
      done: () => {
        onHit();
        // Always come back off the shell: a tool never rests inside the egg.
        const to = final ? this.P.recoil[id] : back;
        this.tweens.add(final ? 0.3 : 0.22, (k) => { r.rotation.z = hit + (to - hit) * k; }, { ease: ease.outBack, done: () => { this.toolBusy = false; } });
      },
    });
  }

  private hammerHit(step: number): void {
    const { egg, cam, puffs } = this.d;
    const k = step / TOOL_RULES.hammer.required;
    egg.setCrack(0.12 + k * 0.5, this.crackOrigin);
    egg.kick(1.6 + step * 0.7, 1);
    cam.shake(0.025 + step * 0.015);
    this.v3.set(-0.86, SEAT + EH * 0.5, 0.35);
    puffs.emit(this.v3, 0.08, -1, 0.8);
    this.d.fracture.burstChips(this.v3, 3 + step * 2, -1);
  }

  // ------------------------------------------------------------------ sim events

  private onEvent(ev: SimEvent): void {
    this.analytics.consume(ev, this.sim);
    const { hud, egg, tray, pedestal } = this.d;
    if (ev.type === 'tool_selected') {
      if (ev.tool === 'hammer' || ev.tool === 'wand' || ev.tool === 'feather') {
        if (CREATIVE.mode === 'video') this.d.hatchVideo.prepare(CREATIVE.clips[ev.tool].key);
        else { const id = GameView.HATCH[ev.tool]; if (id) this.pet.prepare(id); }
      }
      this.d.sound.select(ev.tool);
      hud.showHeadline(false);
      hud.hideAll();
      tray.querySelectorAll<HTMLElement>('.slot').forEach((s) => s.classList.toggle('selected', s.dataset.tool === ev.tool));
      hud.showBubble(COPY.instruction[ev.tool], TOOL_RULES[ev.tool].mechanic === 'hold' ? 'mid' : 'top');
      if (TOOL_RULES[ev.tool].mechanic === 'hold') hud.setProgress(0);
      if (!this.dragging) this.flyIn(ev.tool);
      else for (const t of TOOL_ORDER) this.rigs[t].visible = t === ev.tool;
      this.hintKey = '';
    }
    if (ev.type === 'interaction_started') tray.classList.add('locked');
    if (ev.type === 'interaction_progress') {
      const tool = ev.tool;
      if (tool === 'hammer') {
        this.d.sound.tap(ev.step);
        this.swing('hammer', () => this.hammerHit(ev.step), ev.step >= TOOL_RULES.hammer.required);
      }
      if (tool === 'feather') {
        egg.kick(1.2 + ev.step * 0.45, ev.step % 2 ? 1 : -1);
        egg.setCrack(ev.step >= 3 ? (ev.step - 2) * 0.15 : 0, new Vector3(0.6, EH * 0.6, 0.6));
        hud.setProgress(ev.progress);
      }
      if (tool === 'wand') hud.setProgress(ev.progress);
    }
    if (ev.type === 'interaction_completed') this.resolveAnimation(ev.tool);
    if (ev.type === 'state') this.onState(ev.to);
    if (ev.type === 'hatch_success') {
      this.d.sound.success(ev.rarity === 'secret');
      hud.hideAll();
      if (CREATIVE.mode === 'video') {
        this.d.sound.duckMusic(true);
        const clip = CREATIVE.clips[ev.tool as SuccessTool];
        hud.showBanner(clip.title, 'title', clip.subtitle, true);
      } else {
        const ch = ev.character, rar = ev.rarity;
        const sub = `${COPY.charName[ch]} <span class="chip ${rar}">${COPY.rarity[rar]}</span>`;
        hud.showBanner(COPY.result[ev.tool], 'title', sub, true);
      }
    }
    if (ev.type === 'hatch_failure') {
      this.d.sound.fail();
      hud.hideAll();
      hud.showBurst(COPY.result[ev.tool]);
      tray.querySelector(`[data-tool="${ev.tool}"]`)?.classList.add('used');
    }
    if (ev.type === 'store_redirect_requested') {
      // Swap to the next-egg discovery screen before leaving for the store. If the ad container
      // returns to this webview, the player lands on the big mystery egg instead of the old CTA.
      this.showPostInstallDiscovery();
      this.d.install();
    }
    void pedestal;
  }

  private showPostInstallDiscovery(): void {
    const { hud, egg, cam, pedestal } = this.d;
    this.d.hatchVideo.stop();
    pedestal.setBeam(0);
    pedestal.setWave(0);
    this.d.sound.duckMusic(false);
    cam.push = 0;
    hud.hideAll();
    hud.showHeadline(false);
    this.hideCharacters();
    hud.showBanner('DISCOVER MORE!', 'title');
    hud.showMystery(TRENDING_FRAMES, COPY.fail2.sub, COPY.fail2.line);
    hud.showCta(COPY.success.cta, 'postinstall');
    if (!cam.landscape) {
      this.tweens.add(0.45, (k) => { egg.root.scale.setScalar(Math.max(0.001, 1 - k)); }, { ease: ease.inOutCubic });
    }
  }

  /** The outcome animation, during OUTCOME_RESOLVING (input locked). */
  private resolveAnimation(tool: ToolId): void {
    const { egg, cam, pedestal, hud } = this.d;
    const T = TOOL_RULES[tool].resolveSec;
    hud.setProgress(null);
    hud.hideHand();
    if (tool === 'hammer' || tool === 'feather' || tool === 'wand') {
      // Cinematic anticipation: camera leans in, egg trembles & glows, 3D light motes draw inward,
      // and the pedestal's 3D volumetric light column rises smoothly.
      this.tweens.add(T * 0.9, (k) => {
        egg.shake = 0.3 + k * 0.9;
        egg.setCrack(0.6 + k * 0.4, this.crackOrigin);
        egg.uniforms.uCrackGlow.value = CONFIG.egg.crack.glow * (1 + k * 2.3);
        pedestal.ringMaterial.uniforms.uPower.value = 1 + k * 2.1;
        cam.push = 0.55 * k;
        if (k > 0.48) pedestal.setBeam(((k - 0.48) / 0.52) * 0.62);
      }, { ease: ease.inOutCubic });
      this.tweens.after(T * 0.46, () => {
        this.d.vfx.magic.implode(this.v3.set(0, SEAT + EH * 0.62, 0.1), 28);
      });
      this.tweens.after(T * 0.92, () => {
        this.d.tray.classList.add('away');
        this.doFlash(0.55);
        cam.shake(0.065);
        egg.shake = 0;
        cam.push = 1.15;
        this.tweens.add(0.68, (k) => { cam.push = 1.15 - 0.15 * k; }, { ease: ease.outCubic });
        pedestal.setBeam(1.65);
        this.tweens.add(1.25, (k) => { pedestal.setBeam(1.65 - 1.02 * k); }, { ease: ease.outCubic });
        this.tweens.add(0.62, (k) => { pedestal.setWave(k); }, { ease: ease.outCubic, done: () => pedestal.setWave(0) });
        this.tweens.add(0.95, (k) => { pedestal.ringMaterial.uniforms.uPower.value = 3.5 - 2.1 * k; }, { ease: ease.outCubic });
        this.d.fracture.breakOut(tool === 'wand' ? 'magic' : 'hatch');
        const burstPos = this.v3.set(0, SEAT + EH * 0.82, 0.1);
        if (tool === 'wand') this.d.vfx.magic.release();
        else this.d.vfx.magic.burst(burstPos, 60);
        this.d.vfx.confetti.burst(burstPos, 'secret');
        this.tweens.after(0.28, () => this.d.vfx.confetti.burst(this.v3.set(0, SEAT + EH * 1.05, 0.15), 'rare'));
        this.hideCharacters();
        const r = this.eggRect(), st = this.d.stage;
        if (CREATIVE.mode === 'video') {
          const clip = CREATIVE.clips[tool];
          const bottom = clip.bottom ?? 39;
          const riseFrom = r.y + r.h * 0.68 - st.clientHeight * (1 - bottom / 100);
          void this.d.hatchVideo.play(clip.key, riseFrom);
          this.tweens.after(2.8, () => this.d.fracture.dissolve());
        } else {
          this.d.hatchVideo.markReveal();
          this.revealCharacter(tool);
        }
      });
    }
    if (tool === 'axe') {
      this.swing('axe', () => {
        egg.setCrack(1, new Vector3(0.1, EH * 0.98, 0.1));
        cam.shake(0.09);
        this.d.fracture.breakOut('split');
        this.d.vfx.slime.burst(this.v3.set(0.1, SEAT + EH * 0.92, 0.3));
        this.v3.set(0.15, SEAT + EH, 0.3);
        this.d.puffs.emit(this.v3, 0.15, 0, 1);
      }, true);
    }
    if (tool === 'bomb') {
      const rig = this.rigs.bomb;
      this.toPose('bomb', this.P.settle.bomb, 0.25, ease.outBack);
      this.fuseLit = true;
      this.tweens.add(1.0, (k) => { egg.shake = k * 0.7; rig.scale.setScalar(S * (1 + Math.sin(k * 30) * 0.04 * k)); }, { delay: 0.25, ease: ease.linear });
      this.tweens.after(1.25, () => {
        this.fuseLit = false;
        rig.visible = false;
        rig.updateMatrixWorld(true);
        this.d.vfx.blast.explode(this.v3.set(-0.85, SEAT + 0.55, 0.55));
        this.doFlash(1);
        cam.shake(0.16);
        egg.shake = 0;
        egg.setScorch(1);
        egg.setCrack(1, new Vector3(-0.8, EH * 0.4, 0.3));
        this.d.fracture.breakOut('blast');
        this.v3.set(-0.7, SEAT + 0.2, 0.5);
        this.d.puffs.emit(this.v3, 0.5, 0, 1);
      });
    }
    if (tool === 'ice') {
      // Dropped while pressed on the shell: the ice stays where it is and the freeze spreads
      // from that spot. Dropped from the air over the egg: it lands beside it on the nest.
      const pressed = this.iceTouch;
      if (!pressed) this.toPose('ice', this.P.settle.ice, 0.25, ease.outBack);
      const origin = pressed ? this.iceHit.clone() : new Vector3(-0.85, EH * 0.35, 0.3);
      // The freeze completes from the contact spot outward, the frost cracks spread with it, and
      // then a thick layer of ice grows over the whole egg with a burst of crystals and vapor.
      const f0 = egg.uniforms.uFreeze.value, m0 = egg.motion;
      // Slow on purpose: the frost creeps out from the contact spot over ~6 s, the solid ice
      // following well behind its edge, and only then does the encasing layer grow.
      this.tweens.add(6.0, (k) => {
        // The front starts slowly over the visible face and speeds up around the back.
        egg.setFrost(k ** 1.5, origin);
        egg.uniforms.uFreeze.value = f0 + (1 - f0) * k;
        egg.motion = m0 + (0.08 - m0) * k;
      }, { delay: 0.1, ease: ease.linear });
      this.tweens.add(1.4, (k) => egg.setEncase(k), { delay: 5.7, ease: ease.inOutCubic });
      this.tweens.after(5.9, () => {
        egg.root.updateMatrixWorld(true);
        this.v3.set(0, EH * 0.5, 0).applyMatrix4(egg.body.matrixWorld);
        this.d.iceFx.burst(this.v3, 0.95);
      });
    }
    if (tool === 'wand') {
      const r = this.rigs.wand;
      const a = r.position.clone();
      const rz0 = r.rotation.z;
      this.tweens.add(T * 0.9, (k) => { r.position.set(a.x - k * 0.25, a.y + k * 0.5, a.z); r.rotation.z = rz0 + k * 0.5; }, { ease: ease.outCubic });
    }
  }

  /** Which pet hatches for each success tool (Shimeji catalog: common, rare, secret). */
  private static readonly HATCH: Partial<Record<ToolId, CharacterId>> = { hammer: 'tabby', wand: 'husky', feather: 'penguin' };

  /** The hatching moment (Shimeji mode): the pet pops out of the shell, rises to the hero spot,
   *  then the app's state machine drops it to the floor and it lives there like on a phone. */
  private revealCharacter(tool: ToolId): void {
    const id = GameView.HATCH[tool];
    if (!id) return;
    this.charShown = true;
    const r = this.eggRect();
    this.pet.hatch(id, r.x + r.w / 2, r.y + r.h * 0.55, this.petFloor());
    this.tweens.after(2.8, () => this.d.fracture.dissolve());
  }

  private hideCharacters(): void {
    this.charShown = false;
    this.pet.reset();
  }

  private doFlash(power: number): void {
    const f = this.flash;
    f.style.transition = 'none';
    f.style.opacity = String(power);
    void f.offsetWidth;
    f.style.transition = 'opacity .45s ease-out';
    f.style.opacity = '0';
  }

  private onState(to: State): void {
    const { hud, egg, cam, tray, pedestal } = this.d;
    if (to === 'CHARACTER_INTERACTION' || to === 'FIRST_FAILURE_END_CARD' || to === 'FINAL_END_CARD') {
      this.d.finish();
    }
    if (to === 'INITIAL') { hud.showHeadline(true); hud.showBubble(COPY.chooseTool); }
    const endCard = to === 'HATCH_SUCCESS' || to === 'CHARACTER_INTERACTION' || to === 'FIRST_FAILURE_END_CARD' || to === 'FINAL_END_CARD' || to === 'STORE_REDIRECT';
    tray.classList.toggle('away', endCard);
    // End cards: the tool in hand bows out (scales away), the scene belongs to the result.
    const held = this.sim.session.selectedTool;
    if (endCard && held && this.rigs[held].visible) {
      const r = this.rigs[held], s0 = r.scale.x;
      this.tweens.add(0.3, (k) => r.scale.setScalar(Math.max(0.001, s0 * (1 - k))), { ease: ease.inBack, done: () => { r.visible = false; r.scale.setScalar(S); } });
    }
    if (to === 'CHARACTER_INTERACTION') {
      // The pet plays loose for a while before the store button appears.
      this.tweens.after(4.6, () => {
        if (this.sim.state !== 'CHARACTER_INTERACTION') return;
        hud.showTrendingTease(COPY.discoverMore);
        hud.showCta(COPY.success.cta, 'install');
      });
    }
    if (to === 'FIRST_FAILURE_END_CARD') {
      hud.hideAll();
      hud.showBanner(`${COPY.fail1.title.replace('FAILED!', '*FAILED!*')}`, 'title');
      hud.showFailSub(COPY.fail1.sub);
      hud.showCta(COPY.fail1.cta, 'retry');
    }
    if (to === 'FINAL_END_CARD') {
      hud.hideAll();
      const r = this.sim.endReason;
      // Idle or timeout: the opening headline itself (its own style reads better than a ribbon).
      hud.showHeadline(r !== 'second_failure');
      if (r === 'second_failure') hud.showBanner(`${COPY.fail2.title.replace('CLOSE!', '*CLOSE!*')}`, 'title');
      hud.showMystery(TRENDING_FRAMES, COPY.fail2.sub, COPY.fail2.line);
      // Portrait: the mystery egg stands in for the real egg, which would otherwise poke out
      // underneath it — shrink the real one away. Landscape keeps it: the mystery sits beside it.
      if (!cam.landscape) this.tweens.add(0.5, (k) => { egg.root.scale.setScalar(Math.max(0.001, 1 - k)); }, { ease: ease.inOutCubic });
      hud.showCta(r === 'second_failure' ? COPY.fail2.cta : COPY.success.cta, r === 'second_failure' ? 'continue' : 'install', true);
      tray.classList.add('locked');
    }
    if (to === 'REPLAY_RESET') {
      hud.hideAll();
      hud.showHeadline(false);
      this.d.hatchVideo.stop();
      this.d.sound.duckMusic(false);
      this.tweens.clear();
      this.doFlash(0.55);
      this.tweens.after(GAME.replaySec * 0.55, () => this.doFlash(0.4));
      this.tweens.add(GAME.replaySec, (k) => { egg.root.scale.setScalar(1 - Math.sin(k * Math.PI) * 0.15); });
      this.tweens.after(GAME.replaySec * 0.5, () => {
        this.hideCharacters();
        this.d.fracture.reset();
        egg.setCrack(0); egg.setFrost(0); egg.setScorch(0); egg.clearFrostMask();
        this.d.vfx.reset(); this.fuseLit = false;
        egg.shake = 0; egg.lift = 0; egg.motion = 1;
        egg.uniforms.uCrackGlow.value = CONFIG.egg.crack.glow;
        pedestal.ringMaterial.uniforms.uPower.value = 1;
        pedestal.setBeam(0);
        pedestal.setWave(0);
        for (const t of TOOL_ORDER) this.rigs[t].visible = false;
        cam.push = 0;
      });
    }
    if (to === 'TOOL_SELECTION') {
      tray.classList.remove('locked');
      tray.querySelectorAll('.slot').forEach((s) => s.classList.remove('selected'));
      hud.showBubble(COPY.chooseTool);
    }
  }

  // ------------------------------------------------------------------ frame

  /** Something is moving fast (a tween, a drag, a held tool): render at the active frame rate. */
  get busy(): boolean { return this.tweens.size > 0 || this.dragging || this.pointerId !== null; }

  update(dt: number): void {
    const sim = this.sim;
    for (const t of TOOL_ORDER) this.contact.release(this.rigs[t]);
    sim.tick(dt);
    const evs = sim.events.splice(0);
    for (const e of evs) this.onEvent(e);
    this.tweens.update(dt);
    this.d.fracture.update(dt);
    const { egg, pedestal, hud } = this.d;
    const id = sim.session.selectedTool;

    // Wand: continuous charge drives levitation, cracks, ring power and the camera push.
    if (id === 'wand' && (sim.state === 'INTERACTION' || sim.state === 'TOOL_SELECTED')) {
      const p = sim.session.interactionProgress;
      egg.lift += ((p * 0.35) - egg.lift) * Math.min(1, dt * 6);
      egg.setCrack(p * 0.55, new Vector3(0, EH * 0.5, 0.9));
      pedestal.ringMaterial.uniforms.uPower.value = 1 + p * 1.4;
      this.d.cam.push = p * 0.6;
      egg.shake = sim.holding ? 0.15 + p * 0.25 : 0;
      const r = this.rigs.wand;
      if (!this.toolBusy) {
        // Glide between the hover pose and the touch pose; while pressed, the wand rides up
        // with the levitating egg so the star tip keeps kissing the shell instead of clipping in.
        this.wandK += ((sim.holding ? 1 : 0) - this.wandK) * Math.min(1, dt * 9);
        const k = this.wandK, h = this.P.hover.wand, t = this.P.wandTouch;
        r.position.set(
          h.x + (t.x - h.x) * k,
          h.y + (t.y - h.y) * k + Math.sin(sim.time * 3) * 0.05 * (1 - k) + egg.lift * k,
          h.z + (t.z - h.z) * k,
        );
        r.rotation.z = h.rz + (t.rz - h.rz) * k + (sim.holding ? Math.sin(sim.time * 6) * 0.03 : 0);
      }
    }
    // Gentle hover bob for an idle tool in hand.
    this.hoverT += dt;
    if (id && sim.state === 'INTERACTION' && !this.dragging && !this.toolBusy && id !== 'wand') {
      const r = this.rigs[id];
      r.position.y += Math.sin(this.hoverT * 2.4) * 0.0015;
    }
    // A finger on the screen is activity for the inactivity timeout — a long careful drag
    // must never read as walking away. Not a gesture: no rules progress, just liveness.
    if (this.pointerId !== null) sim.poke();
    // Ice in hand: one face settles flat against the shell under it, following its curvature;
    // off the egg it eases back upright.
    if (this.dragging && id === 'ice') {
      const r = this.rigs.ice;
      if (this.iceTouch) this.iceQ.setFromUnitVectors(GameView.Z, this.iceNW);
      else this.iceQ.setFromEuler(this.iceE.set(0, 0.5, 0));
      r.quaternion.slerp(this.iceQ, 1 - Math.exp(-dt * 14));
    }
    for (const t of TOOL_ORDER) {
      const touching = this.contact.resolve(this.rigs[t], t === 'hammer' || t === 'axe' ? this.P.hover[t].rz : undefined);
      // Ice pressed against the shell freezes the spot it touches, and only that spot.
      if (t === 'ice') {
        this.iceTouch = touching && this.dragging && (sim.state === 'INTERACTION' || sim.state === 'TOOL_SELECTED');
        if (this.iceTouch) {
          const was = this.iceW.lengthSq() > 0;
          this.iceWPrev.copy(this.iceW);
          egg.frostAt(this.contact.hit, dt);
          this.iceHit.copy(this.contact.hit);
          this.iceW.copy(this.contact.hit).applyMatrix4(egg.body.matrixWorld);
          this.iceNW.copy(this.contact.hitN).transformDirection(egg.body.matrixWorld);
          const speed = was && dt > 0 ? this.iceW.distanceTo(this.iceWPrev) / dt : 0;
          this.d.iceFx.emit(this.iceW, this.iceNW, dt, speed);
        } else { egg.frostLift(); this.iceW.set(0, 0, 0); }
        // The cold takes hold: frost cracks open up and the egg calms as it freezes.
        if (this.dragging && id === 'ice') {
          egg.uniforms.uFreeze.value = Math.max(egg.uniforms.uFreeze.value, egg.freezeProgress);
          egg.motion = 1 - 0.75 * egg.freezeProgress;
          // Frozen through by dragging alone: the freeze completes as if the ice were dropped.
          if (egg.freezeProgress >= 0.78 && (sim.state === 'INTERACTION' || sim.state === 'TOOL_SELECTED')) { this.dragging = false; sim.drop(true); }
        }
      }
    }
    // Effects that follow tools: fuse sparks on the bomb, magic ribbons from the wand's star.
    const bomb = this.rigs.bomb, bt = this.d.tools.bomb;
    if (bomb.visible && bt.emitter) this.d.vfx.blast.fuse(bomb.localToWorld(this.fx.copy(bt.emitter)), dt, this.fuseLit ? 1 : 0.25);
    const wand = this.rigs.wand, wt = this.d.tools.wand;
    if (wand.visible && wt.emitter && id === 'wand' && (sim.state === 'INTERACTION' || sim.state === 'TOOL_SELECTED' || sim.state === 'OUTCOME_RESOLVING')) {
      this.fx2.set(0, EH * 0.5, 0).applyMatrix4(egg.body.matrixWorld);
      const charging = sim.state === 'OUTCOME_RESOLVING' || sim.holding;
      this.d.vfx.magic.drive(charging, sim.state === 'OUTCOME_RESOLVING' ? 1 : sim.session.interactionProgress, wand.localToWorld(this.fx.copy(wt.emitter)), this.fx2);
    } else this.d.vfx.magic.drive(false, 0, this.fx, this.fx2);
    if (this.charShown) {
      const key = `${this.d.stage.clientWidth}x${this.d.stage.clientHeight}`;
      if (key !== this.petLayoutKey) { this.petLayoutKey = key; this.pet.layout(this.petFloor()); }
    }
    this.pet.update(dt);
    this.updateHint(dt);
    void hud;
  }

  /** Idle egg motion starts with a gentle wobble and escalates at stage 4, independently of the glove. */
  private updateLure(dt: number, stage: number, key: string, prevStage: number): void {
    if (!key.startsWith('tray:') || stage < 2) { this.lureClock = 0; return; }
    if (stage >= 4 && prevStage < 4) this.lureClock = 0;
    const was = this.lureClock;
    this.lureClock += dt;
    const per = stage >= 4 ? 0.75 : 1.7;
    const beat = Math.floor(this.lureClock / per);
    if (was === 0 || Math.floor(was / per) !== beat) this.d.egg.kick(stage >= 4 ? 1.25 : 0.45, beat % 2 ? 1 : -1);
  }

  /** Point at one tray slot while idle; teach the specific gesture only after a pick. */
  private updateHint(dt: number): void {
    const sim = this.sim, hud = this.d.hud;
    const show = sim.hintVisible && !this.dragging && this.pointerId === null;
    const id = sim.session.selectedTool;
    const trayTarget = sim.available(PREFERRED_HINT_TOOL) ? PREFERRED_HINT_TOOL
      : TOOL_ORDER.find((tool) => !!TOOL_RULES[tool].character && sim.available(tool));
    const stage = sim.idleStage;
    // The resize event can switch the tray to two rows after the viewport dimensions change.
    const layout = `${window.innerWidth}x${window.innerHeight}:${this.d.cam.landscape}`;
    const key = show
      ? id ? `${id}` : trayTarget ? `tray:${trayTarget}:${layout}:${stage}` : ''
      : '';
    const prevStage = Number(/^tray:.*:(\d)$/.exec(this.hintKey)?.[1] ?? 0);
    this.updateLure(dt, stage, key, prevStage);
    if (key === this.hintKey) return;
    this.hintKey = key;
    const onTray = !!trayTarget && key.startsWith('tray:');
    this.d.tray.classList.toggle('idle-pointing', onTray && stage > 0);
    // Stage 3+: highlight the suggested tool. Stage 5 adds the tease above the same prompt.
    const nudging = onTray && stage >= 3;
    this.d.tray.classList.toggle('nudge', nudging);
    this.d.tray.querySelectorAll<HTMLElement>('.slot').forEach((s) => s.classList.toggle('lure', nudging && s.dataset.tool === trayTarget));
    if (nudging) hud.showIdlePrompt(stage >= 5, this.d.stage.clientHeight - this.d.tray.offsetTop);
    const r = this.eggRect();
    const hidden = TOOL_ORDER.map((t) => TOOL_RULES[t].character).filter((c): c is NonNullable<typeof c> => !!c);
    hud.showLure(onTray && stage >= 5 ? 2 : onTray && stage >= 4 ? 1 : 0, hidden, r.x, r.y, r.w, r.h);
    if (!key) { this.hintTarget = null; hud.hideHand(); return; }
    const ex = r.x + r.w / 2, ey = r.y + r.h * 0.5;
    if (onTray && trayTarget) {
      this.hintTarget = trayTarget;
      const { tray, stage: stageEl } = this.d;
      const slot = tray.querySelector<HTMLElement>(`[data-tool="${trayTarget}"]`)!;
      const t = tray.getBoundingClientRect(), s = stageEl.getBoundingClientRect();
      // Use the slot's layout box so its glow animation cannot nudge the glove.
      hud.showHand('point', t.left - s.left + tray.clientLeft + slot.offsetLeft + slot.offsetWidth / 2,
        t.top - s.top + tray.clientTop + slot.offsetTop + slot.offsetHeight * 0.28);
      return;
    }
    this.hintTarget = id;
    const m = TOOL_RULES[id!].mechanic;
    if (m === 'tap') hud.showHand('tap', ex + r.w * 0.12, ey + r.h * 0.05);
    if (m === 'hold') hud.showHand('hold', ex + r.w * 0.1, ey);
    if (m === 'swipe') hud.showHand('swipe-down', ex + r.w * 0.05, r.y - r.h * 0.05, 0, r.h * 0.6);
    if (m === 'rub') hud.showHand('swipe-side', ex - r.w * 0.3, ey, r.w * 0.6, 0);
    if (m === 'drag') {
      const [tx, ty] = this.toolScreen(id!);
      hud.showHand('drag', tx, ty, ex - tx, ey - ty);
    }
  }

  /** State for the QA harness. */
  qa() {
    const sim = this.sim;
    const r = this.eggRect();
    const slots = Object.fromEntries(TOOL_ORDER.map((t) => [t, this.slotCenter(t)]));
    const id = sim.session.selectedTool;
    return {
      state: sim.state, session: { ...sim.session, previousFailedTools: [...sim.session.previousFailedTools] }, endReason: sim.endReason,
      egg: { x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h, top: r.y }, slots,
      tool: id ? this.toolScreen(id) : null, hint: sim.hintVisible, hintTool: this.hintTarget, steps: sim.steps,
      hatchVideo: this.d.hatchVideo.debug(),
      visibleTools: TOOL_ORDER.filter((t) => this.rigs[t].visible),
      contactWorst: this.contact.worst,
      floorWorst: this.contact.floorWorst,
      contactPush: this.contact.maxPush,
      contactBlocked: this.contact.blocked,
      iceTouch: this.iceTouch,
      stateTime: this.sim.stateTime,
      slime: this.d.vfx.slime.stats(),
      freezeProgress: this.d.egg.freezeProgress,
      encase: this.d.egg.uniforms.uEncase.value,
      frostCoverage: this.d.egg.frostCoverage(),
      character: this.pet.visible,
      pet: this.pet.center(),
      petMode: this.pet.act,
      analytics: this.analytics.log.map((e) => e.name),
    };
  }
}
