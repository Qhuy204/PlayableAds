/**
 * The egg's pre-fractured shell. Built once at boot from the same seeds and the same warp as the
 * crack shader, so the glowing crack lines are exactly where the shell comes apart.
 *
 * Every fragment has a curved outer face (the egg's own material, so the pattern, cracks, scorch
 * and frost carry over), a real inner face offset by the shell thickness (warm matte cream), and
 * jagged side walls along its fracture edges. Fragments are hidden until `breakOut`, then they
 * replace the intact shell at the same transform and run a small rigid-body simulation (gravity,
 * spin, bounce on the nest and the floor) or a scripted move (axe split, magic dissolve).
 */
import {
  BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D,
  Quaternion, Vector3, type Material,
} from 'three';
import { CONFIG } from '../config/spec.ts';
import { rng } from '../core/geo.ts';
import type { Egg } from './Egg.ts';

const E = CONFIG.egg;
const P = CONFIG.pedestal;

/** Must match `crackWarp` in the shell shader (Egg.ts). */
export function crackWarp(x: number, y: number, z: number, out: Vector3): Vector3 {
  // A low-frequency triangle wave: a few big, straight-sided zigzag teeth, like a real crack.
  const a = E.crack.warp;
  const tri = (v: number) => Math.abs(v - Math.floor(v) - 0.5) * 4 - 1;
  return out.set(x + a * tri(y * 3.1 + z * 1.7), y + a * tri(z * 2.9 + x * 2.1), z + a * tri(x * 2.7 + y * 3.3));
}

export type BreakMode = 'hatch' | 'magic' | 'split' | 'blast';

interface Piece {
  mesh: Mesh;
  /** Centroid in egg object space. */
  c: Vector3;
  radius: number;
  vel: Vector3;
  spin: Vector3;
  resting: boolean;
  /** Bottom pieces stay as the broken bowl. */
  bowl: boolean;
  start: { p: Vector3; q: Quaternion };
  target: { p: Vector3; q: Quaternion } | null;
  fade: number;
}

export class Fracture {
  readonly group = new Group();
  readonly pieces: Piece[] = [];
  broken = false;
  private egg: Egg;
  private starPiece = -1;
  private starNodes: Object3D[] = [];
  private mode: BreakMode = 'hatch';
  private t = 0;
  private r = rng(77);
  private chips: InstancedMesh;
  private chip: { p: Vector3; v: Vector3; s: number; life: number; rot: Vector3; spin: Vector3 }[] = [];
  private m4 = new Matrix4();
  private q = new Quaternion();
  private tmp = new Vector3();
  innerMat: MeshStandardMaterial;

  constructor(egg: Egg) {
    this.egg = egg;
    this.innerMat = new MeshStandardMaterial({ color: 0xfff0d8, roughness: 0.85, emissive: 0xffb860, emissiveIntensity: 0.18 });
    const edgeMat = new MeshStandardMaterial({ color: 0xfff6ea, roughness: 0.75 });
    this.build([egg.shellMaterial, this.innerMat, edgeMat]);
    // Small chips: instanced curved slivers of shell.
    const chipGeo = new BufferGeometry();
    chipGeo.setAttribute('position', new BufferAttribute(new Float32Array([0, 0.06, 0, -0.05, -0.04, 0.01, 0.05, -0.035, 0.01, 0, 0.06, -0.012, 0.05, -0.035, -0.002, -0.05, -0.04, -0.002]), 3));
    chipGeo.setIndex([0, 1, 2, 3, 4, 5, 0, 3, 1, 1, 3, 5, 1, 5, 2, 2, 5, 4, 2, 4, 0, 0, 4, 3]);
    chipGeo.computeVertexNormals();
    this.chips = new InstancedMesh(chipGeo, new MeshStandardMaterial({ color: 0xf7ecf6, roughness: 0.5 }), 40);
    this.chips.count = 0;
    this.chips.frustumCulled = false;
    const colors = [new Color(0xfff6f2), new Color(0xcd9cf4), new Color(0xa766ee)];
    for (let i = 0; i < 40; i++) this.chips.setColorAt(i, colors[i % 3]);
    this.group.add(this.chips);
    this.group.visible = false;
  }

  private build(mats: Material[]): void {
    const prof = this.egg.profile;
    const seeds = this.egg.crackSeeds;
    const th = E.crack.thickness;
    const NR = 80, NP = 60;
    // Grid of outer vertices with analytic normals; UVs match the lathe the marble was baked on.
    const vp: Vector3[] = [], vn: Vector3[] = [], vuv: [number, number][] = [];
    for (let j = 0; j <= NP; j++) {
      const t = (j / NP) * Math.PI;
      const y = prof.yAt(t), r = Math.max(prof.rAt(t), 1e-4);
      const dr = j === 0 || j === NP ? 0 : prof.dr(y);
      for (let i = 0; i <= NR; i++) {
        const phi = Math.PI + (i / NR) * Math.PI * 2;
        const s = Math.sin(phi), c = Math.cos(phi);
        vp.push(new Vector3(r * s, y, r * c));
        const n = j === 0 ? new Vector3(0, -1, 0) : j === NP ? new Vector3(0, 1, 0) : new Vector3(s, -dr, c).normalize();
        vn.push(n);
        vuv.push([i / NR, j / NP]);
      }
    }
    const id = (i: number, j: number) => j * (NR + 1) + i;
    // Distance of every grid vertex to every seed, through the crack warp.
    const w = new Vector3();
    const dist = (p: Vector3) => { crackWarp(p.x, p.y, p.z, w); return seeds.map((sd) => w.distanceTo(sd)); };
    const D = vp.map(dist);
    const nearest = (p: Vector3) => { const d = dist(p); let best = 0; for (let k = 1; k < d.length; k++) if (d[k] < d[best]) best = k; return best; };
    // f_k(v) <= 0 inside fragment k: its own distance minus the nearest other seed's.
    const field = (v: number, k: number) => { let m = 1e9; const d = D[v]; for (let j = 0; j < d.length; j++) if (j !== k && d[j] < m) m = d[j]; return d[k] - m; };
    // Each grid triangle is clipped exactly along the fracture line (Sutherland-Hodgman on the
    // linear field), so fragment edges are clean straight runs between the zigzag corners, not
    // the grid's staircase. Cut vertices are shared by both sides (keyed by edge and position).
    const own: number[][][] = seeds.map(() => []);
    const cut = new Map<string, number>();
    const cutVertex = (a: number, b: number, t: number) => {
      const lo = a < b ? a : b, hi = a < b ? b : a, tt = a < b ? t : 1 - t;
      const key = `${lo}_${hi}_${tt.toFixed(4)}`;
      let v = cut.get(key);
      if (v === undefined) {
        v = vp.length;
        vp.push(vp[lo].clone().lerp(vp[hi], tt));
        vn.push(vn[lo].clone().lerp(vn[hi], tt).normalize());
        vuv.push([vuv[lo][0] + (vuv[hi][0] - vuv[lo][0]) * tt, vuv[lo][1] + (vuv[hi][1] - vuv[lo][1]) * tt]);
        cut.set(key, v);
      }
      return v;
    };
    for (let j = 0; j < NP; j++) for (let i = 0; i < NR; i++) {
      const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
      for (const tri of [[a, b, d], [b, c, d]]) {
        const cand = new Set<number>();
        for (const v of tri) { let best = 0; for (let k = 1; k < D[v].length; k++) if (D[v][k] < D[v][best]) best = k; cand.add(best); }
        for (const k of cand) {
          if (cand.size === 1) { own[k].push(tri); continue; }
          const f = tri.map((v) => field(v, k));
          const poly: number[] = [];
          for (let e = 0; e < 3; e++) {
            const p0 = tri[e], p1 = tri[(e + 1) % 3], f0 = f[e], f1 = f[(e + 1) % 3];
            if (f0 <= 0) poly.push(p0);
            if ((f0 <= 0) !== (f1 <= 0)) poly.push(cutVertex(p0, p1, f0 / (f0 - f1)));
          }
          for (let q = 1; q + 1 < poly.length; q++) own[k].push([poly[0], poly[q], poly[q + 1]]);
        }
      }
    }
    // The star sits on the fragment that owns the shell point under its center.
    const yStar = E.height * E.starHeight;
    const starP = new Vector3(0, yStar, prof.r(yStar));
    this.starPiece = nearest(starP);

    own.forEach((tris, k) => {
      if (!tris.length) return;
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], obj: number[] = [];
      const g = new BufferGeometry();
      const centroid = new Vector3();
      const used = new Set<number>();
      for (const t of tris) for (const v of t) used.add(v);
      for (const v of used) centroid.add(vp[v]);
      centroid.multiplyScalar(1 / used.size);
      // aObj: the point's egg object-space position (w = 2 flags it), so the shell shader's cracks,
      // scorch and frost land on the fragment exactly where they were on the intact shell.
      const push = (p: Vector3, n: Vector3, u: [number, number]) => { pos.push(p.x - centroid.x, p.y - centroid.y, p.z - centroid.z); nor.push(n.x, n.y, n.z); uv.push(u[0], u[1]); obj.push(p.x, p.y, p.z, 2); };
      const inner = (v: number) => this.tmp.copy(vp[v]).addScaledVector(vn[v], -th);
      // Outer face.
      for (const t of tris) for (const v of t) push(vp[v], vn[v], vuv[v]);
      g.addGroup(0, tris.length * 3, 0);
      // Inner face: reversed winding, normals inward.
      const start1 = pos.length / 3;
      const ni = new Vector3();
      for (const t of tris) for (const v of [t[0], t[2], t[1]]) { ni.copy(vn[v]).negate(); push(inner(v).clone(), ni, vuv[v]); }
      g.addGroup(start1, tris.length * 3, 1);
      // Side walls along edges used by only one triangle of this fragment.
      const edges = new Map<string, [number, number]>();
      for (const t of tris) for (let e = 0; e < 3; e++) {
        const a = t[e], b = t[(e + 1) % 3];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        if (edges.has(key)) edges.delete(key); else edges.set(key, [a, b]);
      }
      const start2 = pos.length / 3;
      const fn = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
      for (const [a, b] of edges.values()) {
        const ao = vp[a], bo = vp[b];
        const ai = ao.clone().addScaledVector(vn[a], -th), bi = bo.clone().addScaledVector(vn[b], -th);
        e1.subVectors(bo, ao); e2.subVectors(ai, ao);
        fn.crossVectors(e1, e2).normalize();
        // Seam edges and the poles are not fracture edges of the egg: they still need walls only
        // if they border another fragment, which every remaining edge does.
        for (const p of [ao, bi, bo, ao, ai, bi]) push(p, fn, [0.5, 0.5]);
      }
      g.addGroup(start2, pos.length / 3 - start2, 2);
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      g.setAttribute('aObj', new BufferAttribute(new Float32Array(obj), 4));
      g.computeBoundingSphere();
      const mesh = new Mesh(g, mats);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      this.pieces.push({
        mesh, c: centroid, radius: g.boundingSphere!.radius, vel: new Vector3(), spin: new Vector3(), resting: false,
        bowl: centroid.y < E.height * E.crack.bowl, start: { p: new Vector3(), q: new Quaternion() }, target: null, fade: 1,
      });
      if (k === this.starPiece) this.starPiece = this.pieces.length - 1;
    });
  }

  /** Swap the intact shell for its fragments, at the shell's current transform, and set them moving. */
  /** The intact egg's profile (radius at a height above its base). */
  get eggProfile() { return this.egg.profile; }

  breakOut(mode: BreakMode, side = 1): void {
    if (this.broken) return;
    this.broken = true;
    this.mode = mode;
    this.t = 0;
    const body = this.egg.body;
    body.updateMatrixWorld(true);
    const bm = body.matrixWorld;
    const bq = new Quaternion();
    bm.decompose(this.tmp, bq, new Vector3());
    const center = new Vector3(0, E.height * 0.45, 0).applyMatrix4(bm);
    this.group.visible = true;
    // The star travels with its fragment.
    this.starNodes = [...body.children];
    const sp = this.pieces[this.starPiece];
    for (const p of this.pieces) {
      const m = p.mesh;
      m.visible = true;
      m.position.copy(p.c).applyMatrix4(bm);
      m.quaternion.copy(bq);
      m.scale.set(1, 1, E.depthScale);
      m.updateMatrixWorld(true);
      p.start.p.copy(m.position);
      p.start.q.copy(m.quaternion);
      p.resting = false;
      p.target = null;
      p.fade = 1;
      const out = this.tmp.copy(m.position).sub(center).setY(0).normalize();
      const r = this.r;
      if (mode === 'hatch' || mode === 'blast') {
        const k = mode === 'blast' ? 1.6 : 1;
        if (p.bowl) { p.vel.set(out.x * 0.25, 0.15, out.z * 0.25); p.spin.set(0, 0, 0); p.resting = true; }
        else {
          // Mostly sideways and up; never toward the lens (a piece landing at the camera reads as a glitch).
          // Pop up and out, landing mostly on the pedestal's top around the egg; never toward the lens.
          p.vel.set(out.x * (0.55 + r() * 0.6) * k, (2.6 + r() * 1.4) * k, Math.min(0.15, out.z * (0.4 + r() * 0.4) * k) - 0.15);
          p.spin.set((r() - 0.5) * 9, (r() - 0.5) * 9, (r() - 0.5) * 9).multiplyScalar(k);
        }
      } else if (mode === 'magic') {
        p.vel.set(out.x * 0.35, p.bowl ? 0 : 0.9 + r() * 0.6, out.z * 0.35);
        p.spin.set((r() - 0.5) * 2, (r() - 0.5) * 2, (r() - 0.5) * 2);
        if (p.bowl) p.resting = true;
      } else {
        // Axe: two halves tip apart about the base, each piece keeps its place in its half.
        const s = p.c.x < 0 ? -1 : 1;
        const pivot = new Vector3(s * 0.25, CONFIG.pedestal.seatY, 0);
        const rot = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -s * 0.42);
        const tp = m.position.clone().sub(pivot).applyQuaternion(rot).add(pivot).add(new Vector3(s * 0.28, 0, 0));
        p.target = { p: tp, q: rot.clone().multiply(m.quaternion) };
        p.resting = true;
      }
    }
    if (sp) for (const n of this.starNodes) { sp.mesh.attach(n); }
    body.visible = false;
    this.burstChips(center, mode === 'blast' ? 30 : mode === 'split' ? 14 : 22, side);
  }

  /** Chips flying off an impact point (world space), e.g. each hammer blow. */
  burstChips(at: Vector3, n: number, side = 0): void {
    for (let k = 0; k < n; k++) {
      const r = this.r;
      if (this.chip.length >= 40) this.chip.shift();
      const a = side === 0 ? r() * Math.PI * 2 : (side > 0 ? Math.PI : 0) + (r() - 0.5) * 1.8;
      this.chip.push({
        p: at.clone().add(new Vector3((r() - 0.5) * 0.3, (r() - 0.5) * 0.4, (r() - 0.5) * 0.3)),
        v: new Vector3(Math.cos(a) * (1 + r() * 2), 1.5 + r() * 2.5, Math.sin(a) * 0.6 + 0.2),
        s: 0.6 + r() * 0.9, life: 0, rot: new Vector3(r() * 6, r() * 6, r() * 6), spin: new Vector3(r() * 12, r() * 12, r() * 12),
      });
    }
    this.group.visible = true;
  }

  private ground(x: number, z: number): number {
    return Math.hypot(x, z) < P.radius - 0.05 ? (Math.hypot(x, z) < P.innerRadius ? P.seatY : P.topY) : 0;
  }

  update(dt: number): void {
    if (!this.group.visible) return;
    this.t += dt;
    const g = 7.5;
    if (this.dissolving) {
      this.dissolveT += dt;
      const f = Math.max(0.001, 1 - this.dissolveT / 1.1);
      for (const p of this.pieces) if (!p.target) p.mesh.scale.set(f, f, f * E.depthScale);
      if (this.dissolveT >= 1.15) { this.dissolving = false; this.group.visible = false; }
    }
    if (this.broken) for (const p of this.pieces) {
      const m = p.mesh;
      if (p.target) {
        const k = Math.min(1, this.t / 0.45);
        const e = 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2;
        m.position.lerpVectors(p.start.p, p.target.p, e);
        m.quaternion.slerpQuaternions(p.start.q, p.target.q, Math.min(1, e));
        continue;
      }
      if (this.mode === 'magic' && !p.bowl) {
        m.position.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(Math.exp(-dt * 0.6));
        if (p.spin.lengthSq() > 1e-6) m.quaternion.premultiply(this.q.setFromAxisAngle(this.tmp.copy(p.spin).normalize(), p.spin.length() * dt));
        p.fade = Math.max(0, p.fade - dt * 0.9);
        const f = Math.max(0.001, p.fade);
        m.scale.set(f, f, f * E.depthScale);
        continue;
      }
      if (p.resting) {
        // Bowl pieces lean out a touch and settle.
        if (p.bowl && this.t < 0.4) m.position.addScaledVector(p.vel, dt * (1 - this.t / 0.4));
        continue;
      }
      p.vel.y -= g * dt;
      m.position.addScaledVector(p.vel, dt);
      this.q.setFromAxisAngle(this.tmp.copy(p.spin).normalize(), p.spin.length() * dt);
      if (p.spin.lengthSq() > 1e-6) m.quaternion.premultiply(this.q);
      // A soft fence keeps every piece on stage, around the pedestal.
      const rr = Math.hypot(m.position.x, m.position.z);
      if (rr > 2.1) { const nx = m.position.x / rr, nz = m.position.z / rr; const vn = p.vel.x * nx + p.vel.z * nz; if (vn > 0) { p.vel.x -= 1.6 * vn * nx; p.vel.z -= 1.6 * vn * nz; } }
      if (m.position.z > 1.2) p.vel.z = -Math.abs(p.vel.z) * 0.5;
      const floor = this.ground(m.position.x, m.position.z) + p.radius * 0.25;
      if (m.position.y < floor) {
        m.position.y = floor;
        if (Math.abs(p.vel.y) < 0.6) { p.resting = true; p.vel.set(0, 0, 0); p.spin.set(0, 0, 0); }
        else { p.vel.y *= -0.32; p.vel.x *= 0.6; p.vel.z *= 0.6; p.spin.multiplyScalar(0.55); }
      }
    }
    // Chips.
    let n = 0;
    for (const c of this.chip) {
      c.life += dt;
      if (c.life > 1.6) continue;
      c.v.y -= g * dt;
      c.p.addScaledVector(c.v, dt);
      const fl = this.ground(c.p.x, c.p.z) + 0.01;
      if (c.p.y < fl) { c.p.y = fl; c.v.multiplyScalar(0.35); c.v.y = Math.abs(c.v.y) * 0.4; c.spin.multiplyScalar(0.5); }
      c.rot.addScaledVector(c.spin, dt);
      const s = c.s * (c.life > 1.2 ? Math.max(0, (1.6 - c.life) / 0.4) : 1);
      this.q.setFromAxisAngle(this.tmp.set(c.rot.x, c.rot.y, c.rot.z).normalize(), c.rot.length());
      this.m4.compose(c.p, this.q, this.tmp.set(s, s, s));
      this.chips.setMatrixAt(n++, this.m4);
    }
    this.chips.count = n;
    this.chips.instanceMatrix.needsUpdate = true;
  }

  private dissolving = false;
  private dissolveT = 0;

  /** The shell melts away (scale-shrink) so the stage belongs to the loose pet. */
  dissolve(): void { if (this.broken) { this.dissolving = true; this.dissolveT = 0; } }

  reset(): void {
    this.dissolving = false;
    const body = this.egg.body;
    if (this.broken) {
      const sp = this.pieces[this.starPiece];
      if (sp) for (const n of this.starNodes) body.attach(n);
      // Re-seat the star exactly as built (attach keeps world transforms, which drifted).
      for (const n of this.starNodes) { n.position.set(0, 0, 0); n.quaternion.identity(); n.scale.set(1, 1, 1); }
    }
    this.broken = false;
    this.chip.length = 0;
    this.chips.count = 0;
    for (const p of this.pieces) { p.mesh.visible = false; p.mesh.scale.set(1, 1, E.depthScale); }
    this.group.visible = false;
    body.visible = true;
  }
}
