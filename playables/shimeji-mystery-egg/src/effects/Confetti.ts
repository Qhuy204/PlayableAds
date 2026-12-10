/**
 * Success: a confetti burst out of the hatching egg. Each piece is a small two-sided paper card
 * with its own tumble; air drag is strongest when it falls face-on, so pieces flutter and drift
 * sideways instead of dropping like stones. They settle flat on the nest, the pedestal and the
 * floor and stay there until replay. Rarer pets get more confetti and a richer palette.
 */
import {
  Color, DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';
import { rng } from '../core/geo.ts';
import { groundAt } from './ground.ts';

const N = 180;

interface Piece { p: Vector3; v: Vector3; q: Quaternion; w: Vector3; on: boolean; landed: boolean; phase: number; flat: Quaternion }

const PALETTES: Record<'common' | 'rare' | 'secret', number[]> = {
  common: [0xffd34d, 0xff8fd8, 0xb998ff, 0x7fd3ff, 0x8ff0b4, 0xfff3df],
  rare: [0x7fb8ff, 0xb998ff, 0xffd34d, 0xe8f2ff, 0xff8fd8, 0x9fe8ff],
  secret: [0xffd34d, 0xf2a92b, 0xfff3df, 0xff6b6b, 0x6fd18c, 0xffe9a8],
};

export class Confetti {
  readonly mesh: InstancedMesh;
  private ps: Piece[] = [];
  private next = 0;
  private r = rng(83);
  private m = new Matrix4(); private dq = new Quaternion(); private n = new Vector3(); private s = new Vector3(1, 1, 1);
  private col = new Color();
  private pending: { t: number; at: Vector3; n: number; rarity: keyof typeof PALETTES; dir: number }[] = [];
  private active = false;

  constructor() {
    const mat = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.42, metalness: 0.3, emissive: 0x221a33, emissiveIntensity: 0.25 });
    this.mesh = new InstancedMesh(new PlaneGeometry(0.12, 0.17), mat, N);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    for (let i = 0; i < N; i++) {
      this.ps.push({ p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), on: false, landed: false, phase: 0, flat: new Quaternion() });
      this.mesh.setColorAt(i, this.col.set(0xffffff));
    }
  }

  /** Burst from `at` (world). A second, smaller wave follows for the rare and secret pets. */
  burst(at: Vector3, rarity: 'common' | 'rare' | 'secret'): void {
    const n = rarity === 'common' ? 110 : rarity === 'rare' ? 130 : 140;
    this.pending.push({ t: 0, at: at.clone(), n, rarity, dir: 0 });
    // Two party poppers from the pedestal's rim, crossing over the egg.
    for (const s of [-1, 1]) this.pending.push({ t: 0.18, at: new Vector3(s * 1.55, at.y - 1.5, 0.7), n: rarity === 'common' ? 30 : 38, rarity, dir: -s });
    if (rarity !== 'common') this.pending.push({ t: 0.45, at: at.clone(), n: 40, rarity, dir: 0 });
    this.active = true;
  }

  /** `dir` 0: a fountain straight up; -1/1: a popper aimed up and across toward that side. */
  private emit(at: Vector3, n: number, rarity: keyof typeof PALETTES, dir: number): void {
    const r = this.r, pal = PALETTES[rarity];
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % N;
      const c = this.ps[i];
      // A cone opening upward; a little toward the lens, never at it.
      const a = r() * Math.PI * 2, spread = 0.3 + r() * 0.9, sp = (dir ? 5.2 : 5.6) + r() * 3.4;
      c.p.copy(at).add(this.n.set((r() - 0.5) * 0.3, r() * 0.2, (r() - 0.5) * 0.3));
      if (dir) c.v.set(dir * (0.45 + r() * 0.3) * sp + (r() - 0.5) * 0.8, sp * (0.75 + r() * 0.2), (r() - 0.5) * 1.2);
      else c.v.set(Math.cos(a) * spread * sp * 0.7, sp, Math.sin(a) * spread * sp * 0.4 + 0.3);
      c.q.setFromAxisAngle(this.n.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), r() * Math.PI * 2);
      c.w.set((r() - 0.5) * 16, (r() - 0.5) * 16, (r() - 0.5) * 16);
      c.flat.setFromAxisAngle(this.n.set(1, 0, 0), -Math.PI / 2).premultiply(this.dq.setFromAxisAngle(this.n.set(0, 1, 0), r() * Math.PI * 2));
      c.on = true; c.landed = false; c.phase = r() * 10;
      this.mesh.setColorAt(i, this.col.set(pal[Math.floor(r() * pal.length)]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    if (!this.active) return;
    for (const w of this.pending) w.t -= dt;
    while (this.pending.length && this.pending[0].t <= 0) { const w = this.pending.shift()!; this.emit(w.at, w.n, w.rarity, w.dir); }
    let count = 0;
    for (let i = 0; i < N; i++) {
      const c = this.ps[i];
      if (!c.on) continue;
      count = i + 1;
      if (!c.landed) {
        c.phase += dt;
        // Face-on drag: the card's normal against its velocity sets how much air it catches.
        this.n.set(0, 0, 1).applyQuaternion(c.q);
        const sp = c.v.length();
        const face = sp > 1e-4 ? Math.abs(this.n.dot(c.v) / sp) : 1;
        const drag = 1.1 + 5 * face;
        c.v.multiplyScalar(Math.exp(-dt * drag));
        c.v.y -= 5 * dt;
        // Flutter: a sideways sway that grows as the card slows.
        const sway = Math.max(0, 1 - sp / 4);
        c.v.x += Math.sin(c.phase * 7.3) * 2.2 * sway * dt;
        c.v.z += Math.cos(c.phase * 5.9) * 1.2 * sway * dt;
        c.p.addScaledVector(c.v, dt);
        const wl = c.w.length();
        if (wl > 1e-4) { this.dq.setFromAxisAngle(this.n.copy(c.w).divideScalar(wl), wl * dt); c.q.premultiply(this.dq); }
        const g = groundAt(c.p.x, c.p.z);
        if (c.p.y <= g + 0.006 && c.v.y < 0) { c.landed = true; c.p.y = g + 0.006; }
      } else {
        // Settle flat on whatever it landed on.
        c.q.slerp(c.flat, Math.min(1, dt * 12));
      }
      this.m.compose(c.p, c.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  reset(): void {
    for (const c of this.ps) c.on = false;
    this.pending = [];
    this.mesh.count = 0;
    this.active = false;
  }
}
