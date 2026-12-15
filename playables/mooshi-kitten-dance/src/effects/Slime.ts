/**
 * Axe failure: the egg is full of slime, and the chop splits it open.
 *
 * The slime is simulated as a viscoelastic particle body, and drawn as one continuous metaball
 * surface (marching cubes) so it merges, necks and pinches like real goo instead of reading as
 * separate spheres and tubes:
 *  - particles fill the egg's middle around the cut; the outer ones stick to the inner walls of
 *    the two shell halves and ride with their actual fragments;
 *  - neighbours are joined by springs that yield (their rest length creeps when stretched, so the
 *    goo flows and sags instead of bouncing back) and snap when stretched too far;
 *  - short-range pressure keeps the body from collapsing, a weak cohesion re-merges blobs that
 *    touch, pair viscosity damps relative motion, gravity pulls it down;
 *  - as the halves tip apart the goo stretches into strands between them; an over-stretched
 *    bond is subdivided with a new, smaller particle, so a strand stays continuous and gets
 *    thinner as it lengthens, until it is too thin and pinches off
 *    into drops that fall, land, slump and spread into a puddle; stuck goo slowly lets go and
 *    drips down the inner walls.
 * The material is a glossy lime jelly. Translucency is faked in the shader (thin silhouette
 * edges glow where light passes through, the thick core deepens), because real transmission
 * re-renders the scene and tripled the frame time.
 */
import { Color, Group, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';
import { CONFIG } from '../config/spec.ts';
import { rng } from '../core/geo.ts';
import type { Fracture } from '../world/Fracture.ts';
import { groundAt } from './ground.ts';

const SEAT = CONFIG.pedestal.seatY, EH = CONFIG.egg.height;
const N = 420;
const SP = 0.145;          // particle spacing at rest
const RV = 0.112;         // visible radius of one particle's blob
const RES = 44;           // marching cubes grid
// Thinnest strand blob: below about one grid cell the surface would break up into nothing.
const PR_MIN = 0.58;
// The metaball volume (a cube, world space) around the egg.
const BOX = { x: 0, y: SEAT + 1.2, z: 0.2, h: 1.38 };

interface Pin { piece: { mesh: { position: Vector3; quaternion: Quaternion } }; local: Vector3 }

export class Slime {
  readonly root = new Group();
  private mc: MarchingCubes;
  private px = new Float32Array(N * 3);
  private pv = new Float32Array(N * 3);
  /** Blob size per particle (1 = full); strands thin as they are subdivided. */
  private pr = new Float32Array(N);
  private pin: (Pin | null)[] = [];
  private n = 0;
  // Springs: pairs, rest lengths.
  private sa: number[] = []; private sb: number[] = []; private sr: number[] = [];
  private t = -1;
  private r = rng(13);
  private tmp = new Vector3(); private tq = new Quaternion();
  private strength: number;
  private subtract = 12;
  private acc = 0;
  private surfaceInterval = 1 / 60;
  private sincePolygonize = Infinity;
  // Fixed-size spatial hash used by the short-range pressure/cohesion pass. It keeps the exact
  // same pair force but avoids the O(n²) scan (about 350k pair tests per frame at 60 fps).
  private heads = new Int16Array(1024);
  private next = new Int16Array(N);
  private cell = new Int16Array(N * 3);

  constructor(private fracture: Fracture, resolution = RES) {
    // High keeps the glassy clearcoat. Medium/low use the same colour, lighting response and
    // custom translucency rim in a cheaper standard PBR material; at those tiers the saved
    // fragment work is worth far more than the subtle second specular lobe.
    const slimeParams = {
      color: new Color(0x8fe84a), roughness: 0.05, metalness: 0,
      emissive: new Color(0x154a06), emissiveIntensity: 0.3, specularIntensity: 1,
    };
    const mat = resolution >= RES
      ? new MeshPhysicalMaterial({ ...slimeParams, clearcoat: 1, clearcoatRoughness: 0.02 })
      : new MeshStandardMaterial(slimeParams);
    this.surfaceInterval = resolution >= RES ? 1 / 60 : 1 / 30;
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float slimeF = max(0.0, 1.0 - abs(dot(normal, normalize(vViewPosition))));
// Thick core: deeper, more saturated green; thin edges: light passing through.
diffuseColor.rgb *= mix(0.55, 1.05, slimeF);
totalEmissiveRadiance += vec3(0.42, 0.95, 0.12) * (slimeF > 1e-4 ? pow(slimeF, 2.2) : 0.0) * 0.75;`);
    };
    this.mc = new MarchingCubes(resolution, mat, false, false, 60000);
    this.mc.isolation = 80;
    this.mc.position.set(BOX.x, BOX.y, BOX.z);
    this.mc.scale.setScalar(BOX.h);
    this.mc.castShadow = true;
    this.mc.receiveShadow = true;
    this.mc.frustumCulled = false;
    // Visible radius r (normalised to the box): field(r) = isolation  =>  strength = r^2 (subtract + isolation).
    const rn = RV / (2 * BOX.h);
    this.strength = rn * rn * (this.subtract + this.mc.isolation);
    this.root.add(this.mc);
    this.reset();
  }

  /** The egg splits (call right after `fracture.breakOut('split')`). `crown`: the cut, world. */
  burst(crown: Vector3): void {
    this.reset();
    this.t = 0;
    this.root.visible = true;
    const r = this.r;
    const prof = this.fracture.eggProfile;
    // Fill a slab of the egg's inside around the cut plane, the part the opening reveals, from
    // low in the egg up to just under the crown.
    for (let y = SEAT + 0.4; y < SEAT + EH * 0.86 && this.n < N - 14; y += SP) {
      const half = prof.r(y - SEAT) * 0.8;
      for (let x = -SP * 2.5; x <= SP * 2.5 + 1e-4 && this.n < N - 14; x += SP) {
        for (let z = 0.18; z <= 0.18 + SP * 2 + 1e-4 && this.n < N - 14; z += SP) {
          if (x * x + z * z > half * half) continue;
          const i = this.n++;
          this.px.set([x + (r() - 0.5) * 0.03, y + (r() - 0.5) * 0.03, z + (r() - 0.5) * 0.03], i * 3);
          this.pv.set([(r() - 0.5) * 0.6, 0.4 + r() * 0.6, 0.9 + r() * 0.9], i * 3);
          this.pr[i] = 1;
          // The outer goo sticks to the inner wall of the nearest fragment.
          this.pin[i] = Math.abs(x) > 0.2 ? this.pinTo(i) : null;
        }
      }
    }
    // Springs between near neighbours.
    for (let i = 0; i < this.n; i++) for (let j = i + 1; j < this.n; j++) {
      const d = this.dist(i, j);
      if (d < SP * 1.55) { this.sa.push(i); this.sb.push(j); this.sr.push(d); }
    }
    // A splash out of the cut.
    for (let k = 0; k < 12 && this.n < N; k++) {
      const i = this.n++;
      this.px.set([crown.x + (r() - 0.5) * 0.25, crown.y - 0.15 - r() * 0.25, crown.z + (r() - 0.5) * 0.2], i * 3);
      this.pv.set([(r() - 0.5) * 3.6, 2.2 + r() * 2.2, 0.4 + r() * 1.0], i * 3);
      this.pr[i] = 0.7 + r() * 0.3;
      this.pin[i] = null;
    }
  }

  private pinTo(i: number): Pin | null {
    const p = this.tmp.set(this.px[i * 3], this.px[i * 3 + 1], this.px[i * 3 + 2]);
    let best = null, bd = 1e9;
    for (const pc of this.fracture.pieces) {
      if (Math.sign(pc.start.p.x) !== Math.sign(p.x)) continue;
      const d = pc.start.p.distanceToSquared(p);
      if (d < bd) { bd = d; best = pc; }
    }
    if (!best) return null;
    const local = p.clone().sub(best.start.p).applyQuaternion(this.tq.copy(best.start.q).invert());
    return { piece: best, local };
  }

  private dist(i: number, j: number): number {
    const a = i * 3, b = j * 3;
    return Math.hypot(this.px[a] - this.px[b], this.px[a + 1] - this.px[b + 1], this.px[a + 2] - this.px[b + 2]);
  }

  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t > 5) return; // settled: keep the last surface
    // Fixed 60 Hz simulation independent of display refresh. Previously a high-refresh or
    // uncapped frame loop paid the whole four-substep cost every frame; a 120 Hz display did
    // twice the necessary physics work. At 60 Hz the integration steps are exactly as before.
    const FIXED = 1 / 60;
    this.acc += dt;
    const t0 = performance.now();
    let iterations = 0;
    while (this.acc >= FIXED && iterations < 3) {
      for (let s = 0; s < 4; s++) this.step(FIXED / 4);
      this.subdivide();
      this.acc -= FIXED;
      iterations++;
    }
    // Do not spiral into catch-up work after a long GC/driver hiccup; goo simply continues
    // from the current state on the next frame.
    if (this.acc >= FIXED) this.acc = 0;
    if (!iterations) return;
    this.sincePolygonize += iterations * FIXED;
    const t1 = performance.now();
    let mcElapsed = 0;
    if (this.sincePolygonize >= this.surfaceInterval) {
      const m0 = performance.now();
      this.polygonize();
      mcElapsed = performance.now() - m0;
      this.sincePolygonize = 0;
    }
    this.simMs += (t1 - t0 - this.simMs) * 0.1; this.mcMs += (mcElapsed - this.mcMs) * 0.1;
  }

  private hashCell(x: number, y: number, z: number): number {
    return (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) & 1023;
  }

  private step(h: number): void {
    const X = this.px, V = this.pv, n = this.n, r = this.r;
    // Pinned goo rides its fragment; with time it lets go and drips.
    for (let i = 0; i < n; i++) {
      const pn = this.pin[i];
      if (!pn) continue;
      if (this.t > 0.35 && r() < h * 0.9) { this.pin[i] = null; continue; }
      const m = pn.piece.mesh;
      const w = this.tmp.copy(pn.local).applyQuaternion(m.quaternion).add(m.position);
      const j = i * 3;
      V[j] = (w.x - X[j]) / h; V[j + 1] = (w.y - X[j + 1]) / h; V[j + 2] = (w.z - X[j + 2]) / h;
    }
    // Springs: yielding, breaking.
    for (let k = this.sa.length - 1; k >= 0; k--) {
      const a = this.sa[k] * 3, b = this.sb[k] * 3;
      const dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2];
      const len = Math.hypot(dx, dy, dz) || 1e-6;
      let rest = this.sr[k];
      // Too thin to hold together any more: the strand pinches off here.
      if (len > rest * 3.5 || (len > SP * 2.2 && Math.min(this.pr[this.sa[k]], this.pr[this.sb[k]]) < PR_MIN * 1.04)) { this.drop(k); continue; }
      // Plastic creep: a stretched bond relaxes toward its new length (the goo flows), slowly,
      // so it hangs in strands under gravity before it gives way.
      // ...and a squashed one gives way too, so a column of goo slumps instead of standing.
      else if (len < rest * 0.8) { rest -= (rest - len) * Math.min(1, h * 6); this.sr[k] = rest; }
      if (len > rest * 1.3) { rest += (len - rest) * Math.min(1, h * (1.6 + 4 * Math.max(0, len / rest - 2))); this.sr[k] = rest; }
      const nx = dx / len, ny = dy / len, nz = dz / len;
      const rv = (V[b] - V[a]) * nx + (V[b + 1] - V[a + 1]) * ny + (V[b + 2] - V[a + 2]) * nz;
      const f = (len - rest) * 100 + rv * 6;
      const fx = nx * f * h, fy = ny * f * h, fz = nz * f * h;
      V[a] += fx; V[a + 1] += fy; V[a + 2] += fz;
      V[b] -= fx; V[b + 1] -= fy; V[b + 2] -= fz;
    }
    // Pressure (no overlap), cohesion (blobs that touch merge), pair viscosity.
    // Uniform spatial hash with the interaction radius as its cell size. Only pairs inside one
    // cell or a neighbouring cell can interact, which is exactly the old `d <= s2` set but
    // costs O(n) instead of O(n²). The chains are validated against their cell coordinates:
    // hash collisions must not create false attraction between distant blobs.
    const s2 = SP * 1.7;
    this.heads.fill(-1);
    for (let i = 0; i < n; i++) {
      const a = i * 3;
      const cx = Math.floor(X[a] / s2), cy = Math.floor(X[a + 1] / s2), cz = Math.floor(X[a + 2] / s2);
      this.cell[a] = cx; this.cell[a + 1] = cy; this.cell[a + 2] = cz;
      const hsh = this.hashCell(cx, cy, cz);
      this.next[i] = this.heads[hsh];
      this.heads[hsh] = i;
    }
    for (let i = 0; i < n; i++) {
      const a = i * 3;
      const cx = this.cell[a], cy = this.cell[a + 1], cz = this.cell[a + 2];
      for (let oz = -1; oz <= 1; oz++) for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const tx = cx + ox, ty = cy + oy, tz = cz + oz;
        for (let j = this.heads[this.hashCell(tx, ty, tz)]; j !== -1; j = this.next[j]) {
          if (j <= i) continue;
          const b = j * 3;
          if (this.cell[b] !== tx || this.cell[b + 1] !== ty || this.cell[b + 2] !== tz) continue;
          const dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2];
          const d = Math.hypot(dx, dy, dz) || 1e-6;
          if (d > s2) continue;
          const nx = dx / d, ny = dy / d, nz = dz / d;
          let f = d < SP * 0.92 ? (SP * 0.92 - d) * -180 : (d - SP * 0.92) * 9;
          f *= h;
          V[a] += nx * f; V[a + 1] += ny * f; V[a + 2] += nz * f;
          V[b] -= nx * f; V[b + 1] -= ny * f; V[b + 2] -= nz * f;
          const vis = Math.min(0.5, h * 3);
          const ex = (V[b] - V[a]) * vis, ey = (V[b + 1] - V[a + 1]) * vis, ez = (V[b + 2] - V[a + 2]) * vis;
          V[a] += ex; V[a + 1] += ey; V[a + 2] += ez;
          V[b] -= ex; V[b + 1] -= ey; V[b + 2] -= ez;
        }
      }
    }
    // Integrate free particles; collide with the nest, the pedestal and the floor.
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      if (this.pin[i]) { X[j] += V[j] * h; X[j + 1] += V[j + 1] * h; X[j + 2] += V[j + 2] * h; continue; }
      V[j + 1] -= 15 * h;
      const damp = Math.exp(-h * 0.3);
      V[j] *= damp; V[j + 1] *= damp; V[j + 2] *= damp;
      X[j] += V[j] * h; X[j + 1] += V[j + 1] * h; X[j + 2] += V[j + 2] * h;
      const g = groundAt(X[j], X[j + 2]) + RV * 0.45;
      if (X[j + 1] < g) {
        X[j + 1] = g;
        if (V[j + 1] < 0) V[j + 1] *= -0.05;
        // Sticky floor: the goo grips and spreads slowly.
        const fr = Math.exp(-h * 4);
        V[j] *= fr; V[j + 2] *= fr;
      }
    }
  }

  /** Split over-stretched bonds with a new, smaller particle: strands lengthen and thin. */
  private subdivide(): void {
    const X = this.px, V = this.pv, R = this.pr;
    for (let k = this.sa.length - 1; k >= 0 && this.n < N; k--) {
      const ia = this.sa[k], ib = this.sb[k], a = ia * 3, b = ib * 3;
      const len = Math.hypot(X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]);
      // Only bonds really drawn out into a strand (not the jiggle of the body).
      if (len < SP * 2.2 || len < this.sr[k] * 1.5) continue;
      const ra = R[ia], rb = R[ib];
      if (Math.min(ra, rb) < PR_MIN * 1.04) continue;
      const m = this.n++, c = m * 3;
      for (let d = 0; d < 3; d++) { X[c + d] = (X[a + d] + X[b + d]) / 2; V[c + d] = (V[a + d] + V[b + d]) / 2; }
      // Volume moves into the new middle: the ends thin a little, the middle is thinner still.
      R[ia] = Math.max(PR_MIN, ra * 0.95); R[ib] = Math.max(PR_MIN, rb * 0.95);
      R[m] = Math.max(PR_MIN, Math.min(ra, rb) * 0.88);
      this.pin[m] = null;
      const rest = this.sr[k] * 0.55;
      this.sb[k] = m; this.sr[k] = rest;
      this.sa.push(m); this.sb.push(ib); this.sr.push(rest);
    }
  }

  private drop(k: number): void {
    const last = this.sa.length - 1;
    this.sa[k] = this.sa[last]; this.sb[k] = this.sb[last]; this.sr[k] = this.sr[last];
    this.sa.pop(); this.sb.pop(); this.sr.pop();
  }

  private polygonize(): void {
    const mc = this.mc, X = this.px, inv = 1 / (2 * BOX.h);
    mc.reset();
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      const x = (X[j] - BOX.x) * inv + 0.5, y = (X[j + 1] - BOX.y) * inv + 0.5, z = (X[j + 2] - BOX.z) * inv + 0.5;
      if (x < 0.02 || x > 0.98 || y < 0.02 || y > 0.98 || z < 0.02 || z > 0.98) continue;
      mc.addBall(x, y, z, this.strength * this.pr[i] * this.pr[i], this.subtract);
    }
    mc.update();
  }

  /** QA probe: particles, live bonds, pinned particles, lowest/highest particle. */
  private simMs = 0; private mcMs = 0;
  stats() {
    let pins = 0, lo = 1e9, hi = -1e9, pinHi = -1e9, freeHi = -1e9, pinX = 0;
    for (let i = 0; i < this.n; i++) {
      const y = this.px[i * 3 + 1];
      if (this.pin[i]) { pins++; pinHi = Math.max(pinHi, y); pinX = Math.max(pinX, Math.abs(this.px[i * 3])); } else freeHi = Math.max(freeHi, y);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return { pinHi: +pinHi.toFixed(2), freeHi: +freeHi.toFixed(2), pinX: +pinX.toFixed(2), n: this.n, bonds: this.sa.length, pins, lo: +lo.toFixed(2), hi: +hi.toFixed(2), t: +this.t.toFixed(2), simMs: +this.simMs.toFixed(2), mcMs: +this.mcMs.toFixed(2) };
  }

  reset(): void {
    this.t = -1;
    this.n = 0;
    this.sa = []; this.sb = []; this.sr = [];
    this.pin = [];
    this.sincePolygonize = Infinity;
    this.mc.reset();
    this.mc.update();
    this.root.visible = false;
  }
}
