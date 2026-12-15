/**
 * The hatched pet as a screen overlay, like the app's PetOverlayService: a sprite drawn over
 * the whole ad, driven by the ported state machine (game/shimeji.ts). The phone screen's edges
 * are the walls and the ceiling; the floor is the nest line handed in by the view.
 *
 * Hatch: the pet pops out of the egg, rises to the middle of the screen for a beat (JUMP pose),
 * then the state machine takes over in FALLING and it drops to the floor.
 * Touch: like the app, pressing on the pet grabs it right away (DRAGGING frames); releasing
 * throws it with the finger's velocity.
 */
import type { CharacterId } from '../characters/Character.ts';
import type { PetFramesMap } from '../config/creative-types.ts';
import { Shimeji } from '../game/shimeji.ts';

/** App pet width in device px: the machine's constants are tuned for it. */
const APP_PET = 350;

export class PetOverlay {
  readonly el: HTMLDivElement;
  private img: HTMLImageElement;
  private frames: Record<number, string> = {};
  private preparedId: CharacterId | null = null;
  private preparedFrames: HTMLImageElement[] = [];
  private brain: Shimeji | null = null;
  private id: CharacterId | null = null;
  /** CSS px per device px. */
  private f = 1;
  private size = 120;
  private floorCss = 0;
  /** Hero phase position (CSS px, pet top-left) and scale. */
  private hero: { x: number; y: number; y0: number; s: number; t: number } | null = null;
  private drag: { pid: number; lx: number; ly: number; trail: { x: number; y: number; t: number }[] } | null = null;
  private clock = 0;
  /** Called on every grab (the sim logs it as character interaction). */
  onGrab: () => void = () => {};

  constructor(private stage: HTMLElement, parent: HTMLElement, before?: Element, private petFrames: Partial<PetFramesMap> = {}) {
    this.el = document.createElement('div');
    this.el.className = 'pet';
    this.img = document.createElement('img');
    this.img.alt = '';
    this.img.draggable = false;
    this.el.appendChild(this.img);
    parent.insertBefore(this.el, before ?? null);
    this.bind();
  }

  get visible(): boolean { return this.id !== null; }
  get act(): string | null { return this.hero ? 'HERO' : this.brain?.act ?? null; }
  /** Pet centre in CSS px (QA). */
  center(): [number, number] | null {
    if (!this.id) return null;
    const r = this.rect();
    return [r.x + r.w / 2, r.y + r.h / 2];
  }

  private rect() {
    if (this.hero) { const s = this.size * this.hero.s; return { x: this.hero.x + (this.size - s) / 2, y: this.hero.y + (this.size - s), w: s, h: s }; }
    const b = this.brain!;
    return { x: b.x * this.f, y: b.y * this.f, w: this.size, h: this.size };
  }

  /** Size the pet and the machine's world to the stage; `floorY` is the floor line in CSS px. */
  layout(floorY: number): void {
    const W = this.stage.clientWidth, H = this.stage.clientHeight;
    this.size = Math.round(Math.min(W * 0.34, H * 0.2));
    this.f = this.size / APP_PET;
    this.floorCss = floorY;
    this.el.style.width = this.el.style.height = `${this.size}px`;
    this.brain?.configure(W / this.f, H / this.f, APP_PET, (H - floorY) / this.f);
  }

  /** Pop out at (cx, cy) CSS px — the egg's centre — then rise to the hero spot. */
  hatch(id: CharacterId, cx: number, cy: number, floorY: number): void {
    const frames = this.petFrames[id];
    if (!frames) return;
    this.id = id;
    this.frames = frames;
    this.shown = -1;
    this.brain = null;
    this.layout(floorY);
    this.hero = { x: cx - this.size / 2, y: cy - this.size / 2, y0: cy - this.size / 2, s: 0.05, t: 0 };
    this.el.classList.add('show');
    this.show(22);
  }

  reset(): void {
    this.id = null; this.brain = null; this.hero = null; this.drag = null;
    this.el.classList.remove('show');
  }

  prepare(id: CharacterId): void {
    if (this.preparedId === id && this.preparedFrames.length) return;
    const frames = this.petFrames[id];
    if (!frames) return;
    this.preparedId = id;
    // The reveal uses frame 22 first. Keep the decoded images alive through the hatch.
    this.preparedFrames = [frames[22], ...Object.entries(frames).filter(([n]) => n !== '22').map(([, src]) => src)].map((src) => {
      const img = new Image();
      img.src = src;
      void img.decode?.().catch(() => {});
      return img;
    });
  }

  update(dt: number): void {
    this.clock += dt;
    if (!this.id) return;
    const H = this.stage.clientHeight;
    if (this.hero) {
      const h = this.hero;
      h.t += dt;
      // 0-0.45 s pop, 0.1-0.75 s rise to ~38% of the screen, hold, 2.0 s let go.
      const pop = Math.min(1, h.t / 0.45);
      h.s = Math.max(0.05, 1 + 2.70158 * (pop - 1) ** 3 + 1.70158 * (pop - 1) ** 2) * (1 + 0.15 * Math.min(1, Math.max(0, (h.t - 0.6) / 1.2)));
      const rise = Math.min(1, Math.max(0, (h.t - 0.1) / 0.65));
      const e = 1 - (1 - rise) ** 3;
      const yHero = H * 0.36 - this.size;
      h.y = h.y0 + (yHero - h.y0) * e + Math.sin(h.t * 5) * 4 * e;
      this.place(h.x, h.y, h.s, 22, false);
      if (h.t >= 2.0) {
        const b = new Shimeji();
        this.brain = b;
        this.layout(this.floorCss);
        b.x = h.x / this.f;
        b.y = h.y / this.f;
        b.vx = 0; b.vy = 0;
        b.facingLeft = Math.random() < 0.5;
        this.hero = null;
      }
      return;
    }
    const b = this.brain!;
    b.update(dt);
    const wallMirror = b.act === 'CLIMB_WALL' ? b.x > b.maxX() / 2 : !b.facingLeft;
    this.place(b.x * this.f, b.y * this.f, 1, b.frame, wallMirror);
  }

  private place(x: number, y: number, s: number, frame: number, mirror: boolean): void {
    this.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(mirror ? -s : s).toFixed(3)}, ${s.toFixed(3)})`;
    this.show(frame);
  }

  private shown = -1;
  private show(frame: number): void {
    if (frame === this.shown) return;
    this.shown = frame;
    this.img.src = this.frames[frame] ?? this.frames[1];
  }

  private bind(): void {
    const el = this.el;
    el.addEventListener('pointerdown', (e) => {
      if (!this.brain || this.drag) return;
      e.stopPropagation();
      el.setPointerCapture?.(e.pointerId);
      this.drag = { pid: e.pointerId, lx: e.clientX, ly: e.clientY, trail: [{ x: e.clientX, y: e.clientY, t: this.clock }] };
      this.brain.beginDrag();
      this.onGrab();
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.pid || !this.brain) return;
      this.brain.dragBy((e.clientX - d.lx) / this.f, (e.clientY - d.ly) / this.f);
      d.lx = e.clientX; d.ly = e.clientY;
      d.trail.push({ x: e.clientX, y: e.clientY, t: this.clock });
      while (d.trail.length > 10) d.trail.shift();
    });
    const end = (e: PointerEvent, cancel: boolean) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.pid || !this.brain) return;
      this.drag = null;
      if (cancel) { this.brain.endDrag(); return; }
      // Release velocity over the last ~100 ms, like Android's VelocityTracker.
      const last = d.trail[d.trail.length - 1];
      let first = d.trail[0];
      for (const p of d.trail) if (p.t >= last.t - 0.1) { first = p; break; }
      const dt = last.t - first.t;
      const vx = dt > 0.008 ? (last.x - first.x) / dt : 0, vy = dt > 0.008 ? (last.y - first.y) / dt : 0;
      this.brain.endDrag(vx / this.f, vy / this.f);
    };
    el.addEventListener('pointerup', (e) => end(e, false));
    el.addEventListener('pointercancel', (e) => end(e, true));
    el.addEventListener('lostpointercapture', (e) => end(e, true));
  }
}
