/** A tiny tween runner on the game clock (pauses with it). Cancel all on state changes. */
export type Ease = (k: number) => number;
export const ease = {
  linear: (k: number) => k,
  outCubic: (k: number) => 1 - (1 - k) ** 3,
  inCubic: (k: number) => k ** 3,
  inOutCubic: (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
  outBack: (k: number) => { const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; },
  inBack: (k: number) => { const c = 1.7; return (c + 1) * k ** 3 - c * k ** 2; },
};

interface T { t: number; dur: number; delay: number; fn: (k: number) => void; ease: Ease; done?: () => void }

export class Tweens {
  private list: T[] = [];
  add(dur: number, fn: (k: number) => void, opt: { ease?: Ease; delay?: number; done?: () => void } = {}): void {
    this.list.push({ t: 0, dur: Math.max(dur, 1e-4), delay: opt.delay ?? 0, fn, ease: opt.ease ?? ease.outCubic, done: opt.done });
  }
  /** Run `fn` after `sec` on the game clock. */
  after(sec: number, fn: () => void): void { this.add(1e-4, () => {}, { delay: sec, done: fn }); }
  clear(): void { this.list.length = 0; }
  /** Running or scheduled tweens; the frame pacer keeps 60 fps while any exist. */
  get size(): number { return this.list.length; }
  update(dt: number): void {
    for (let i = 0; i < this.list.length; i++) {
      const w = this.list[i];
      if (w.delay > 0) { w.delay -= dt; continue; }
      w.t += dt;
      const k = Math.min(1, w.t / w.dur);
      w.fn(w.ease(k));
      if (k >= 1) { this.list.splice(i--, 1); w.done?.(); }
    }
  }
}
