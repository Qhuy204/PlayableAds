/**
 * Rigid contact between a tool in hand and the egg shell, solved every frame.
 *
 * Each tool carries a cloud of collision points sampled from its own mesh vertices (star frame,
 * wings, bow, handle...). Every frame the points are brought into the shell's object space,
 * which already holds the egg's live lift, shake, wobble and squash, and tested against the
 * true lathe profile r(y). The deepest penetrating point pushes the tool out along the shell
 * normal; a few iterations settle multiple contacts. The correction is undone at the start of
 * the next frame, so animated poses never accumulate drift and a tool pressed into the egg
 * comes to rest exactly on its surface.
 */
import { Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import type { Egg } from '../world/Egg.ts';
import { pedestalSurfaceY } from '../world/Pedestal.ts';

export class ShellContact {
  private pts = new Map<Object3D, Float32Array>();
  private push = new Map<Object3D, Vector3>();
  private after = new Map<Object3D, Vector3>();
  private hitTmp = new Vector3();
  private inv = new Matrix4();
  private m = new Matrix4();
  private p = new Vector3();
  private n = new Vector3();
  private bestN = new Vector3();
  /** Deepest penetration left after the last solve and the worst seen so far (QA probes). */
  residual = 0;
  worst = 0;
  /** Penetration into the pedestal surface after the last solve / worst seen (QA probes). */
  floorResidual = 0;
  floorWorst = 0;
  /** Largest correction applied in one frame: proves contacts really happen (QA). */
  maxPush = 0;
  /** Largest swing angle stopped by the shell, in radians (QA). */
  blocked = 0;
  /** After the last resolve: whether the tool rests on the shell, and where (shell object space, on the surface). */
  touching = false;
  readonly hit = new Vector3();
  /** Outward shell normal at `hit` (shell object space). */
  readonly hitN = new Vector3();

  /** `margin`: air gap kept between tool and shell, in shell units. */
  constructor(private egg: Egg, private margin = 0.018, private maxPts = 320) {}

  /**
   * Undo last frame's correction so poses and tweens work on the uncorrected position. If
   * something else moved the tool since (a drag follows the finger from where the tool really
   * is), that write is the new base and the old correction must not be subtracted again:
   * doing so yanked a dragged tool back into the shell every frame and made it jitter.
   */
  release(rig: Object3D): void {
    const v = this.push.get(rig), a = this.after.get(rig);
    if (v) { if (a && rig.position.equals(a)) rig.position.sub(v); v.set(0, 0, 0); }
  }

  /**
   * Push the tool out of the shell. Call after every pose for this frame is set.
   * `swingFrom`: for swinging tools (hammer, axe), a rotation.z known to be clear of the shell.
   * A swing that would bury the head is stopped at the first-contact angle instead (bisection
   * between that angle and the requested one), like a real blow landing on a hard shell; any
   * residual overlap is then pushed out by translation. Returns whether the tool now rests on
   * the shell (`hit` holds the spot).
   */
  resolve(rig: Object3D, swingFrom?: number): boolean {
    const body = this.egg.body;
    this.touching = false;
    if (!rig.visible || !body.visible) return false;
    const pts = this.pts.get(rig) ?? this.sample(rig);
    let total = this.push.get(rig);
    if (!total) this.push.set(rig, (total = new Vector3()));
    this.egg.root.updateMatrixWorld(true);
    const toShell = this.inv.copy(body.matrixWorld).invert();
    const prof = this.egg.profile, H = prof.H, margin = this.margin;
    const deepest = (gap: number): number => {
      rig.updateMatrixWorld(true);
      this.m.multiplyMatrices(toShell, rig.matrixWorld);
      let best = 1e-4;
      for (let i = 0; i < pts.length; i += 3) {
        const p = this.p.set(pts[i], pts[i + 1], pts[i + 2]).applyMatrix4(this.m);
        if (p.y <= 0.002 || p.y >= H - 0.002) continue;
        const rho = Math.hypot(p.x, p.z);
        const r = prof.r(p.y) + gap;
        if (rho >= r) continue;
        const slope = prof.dr(p.y);
        const depth = (r - rho) / Math.sqrt(1 + slope * slope);
        if (depth <= best) continue;
        best = depth;
        // The contact spot on the surface, straight out from the penetrating point.
        this.hitTmp.set(rho < 1e-4 ? 0 : (p.x / rho) * (r - gap), p.y, rho < 1e-4 ? 0 : (p.z / rho) * (r - gap));
        if (rho < 1e-4) this.bestN.set(0, 1, 0);
        else this.bestN.set(p.x / rho, -slope, p.z / rho).normalize();
      }
      return best > 1e-4 ? best : 0;
    };
    if (swingFrom !== undefined && deepest(margin)) {
      const want = rig.rotation.z;
      let lo = 0, hi = 1; // fraction of the way from swingFrom to want
      rig.rotation.z = swingFrom;
      if (!deepest(margin)) {
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          rig.rotation.z = swingFrom + (want - swingFrom) * mid;
          if (deepest(margin)) hi = mid; else lo = mid;
        }
        rig.rotation.z = swingFrom + (want - swingFrom) * lo;
        this.blocked = Math.max(this.blocked, Math.abs(want - rig.rotation.z));
      } else rig.rotation.z = want;
    }
    for (let iter = 0; iter < 8; iter++) {
      const best = deepest(margin);
      if (!best) break;
      // Shell space -> world: the body's scale is near-uniform, so the direction transform is
      // enough for the normal; the depth is scaled by the shell's world scale.
      const s = body.matrixWorld.getMaxScaleOnAxis();
      this.n.copy(this.bestN).transformDirection(body.matrixWorld).multiplyScalar(best * s + 1e-4);
      rig.position.add(this.n);
      total.add(this.n);
    }
    // Pedestal floor pass: the same point cloud against the pedestal's radial surface, so a
    // tool dragged low or settled beside the egg rests on the stone instead of sinking into it.
    // Purely vertical: a few iterations settle a tool wedged between shell and nest.
    const floorMargin = 0.012;
    const floorPen = (): number => {
      rig.updateMatrixWorld(true);
      let worstFloor = 1e-4;
      for (let i = 0; i < pts.length; i += 3) {
        const p = this.p.set(pts[i], pts[i + 1], pts[i + 2]).applyMatrix4(rig.matrixWorld);
        const pen = pedestalSurfaceY(p.x, p.z) + floorMargin - p.y;
        if (pen > worstFloor) worstFloor = pen;
      }
      return worstFloor > 1e-4 ? worstFloor : 0;
    };
    for (let iter = 0; iter < 6; iter++) {
      const pen = floorPen();
      if (!pen) break;
      rig.position.y += pen;
      total.y += pen;
      // Wedged against the shell: one more shell pushout, then re-test the floor.
      const back = deepest(margin);
      if (back) {
        const s = body.matrixWorld.getMaxScaleOnAxis();
        this.n.copy(this.bestN).transformDirection(body.matrixWorld).multiplyScalar(back * s + 1e-4);
        rig.position.add(this.n);
        total.add(this.n);
      }
    }
    // QA probe: penetration into the pedestal left after solving.
    this.floorResidual = floorPen();
    this.floorWorst = Math.max(this.floorWorst, this.floorResidual);
    this.maxPush = Math.max(this.maxPush, total.length());
    // Resting contact: within a small skin of the surface counts as touching.
    if (deepest(margin + 0.03)) { this.touching = true; this.hit.copy(this.hitTmp); this.hitN.copy(this.bestN); }
    // Probe against the bare shell (no air gap): anything left is a visible intersection.
    this.residual = deepest(0);
    this.worst = Math.max(this.worst, this.residual);
    let a = this.after.get(rig);
    if (!a) this.after.set(rig, (a = new Vector3()));
    a.copy(rig.position);
    return this.touching;
  }

  /** Collision points in rig space, from the rest pose of every mesh in the tool. */
  private sample(rig: Object3D): Float32Array {
    rig.updateMatrixWorld(true);
    const toRig = new Matrix4().copy(rig.matrixWorld).invert();
    const all: number[] = [];
    const v = new Vector3(), m = new Matrix4();
    rig.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      m.multiplyMatrices(toRig, mesh.matrixWorld);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m); all.push(v.x, v.y, v.z); }
    });
    const n = all.length / 3, step = Math.max(1, Math.ceil(n / this.maxPts));
    const out: number[] = [];
    for (let i = 0; i < n; i += step) out.push(all[i * 3], all[i * 3 + 1], all[i * 3 + 2]);
    const arr = new Float32Array(out);
    this.pts.set(rig, arr);
    return arr;
  }
}
