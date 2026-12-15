/**
 * Sculpting characters from signed distance fields, at boot, with zero asset bytes.
 *
 * A character is a set of primitives (ellipsoids and round cones) blended with a smooth union,
 * so heads, cheeks, bodies and limbs flow into one another like a sculpt rather than meeting as
 * separate spheres. The field is meshed with surface nets (one smooth, closed, indexed mesh),
 * normals come from the field's gradient, and each primitive also carries a paint function and a
 * bone: vertex colors and skin weights are blended from the primitives nearest each vertex, so
 * colors fade softly across seams and joints bend smoothly.
 */
import { BufferAttribute, BufferGeometry, Color, Quaternion, Vector3 } from 'three';

export type Paint = (p: Vector3, n: Vector3, out: Color) => void;

export interface Prim {
  kind: 'ellipsoid' | 'cone';
  /** ellipsoid: center a, radii r3. cone: segment a -> b, radii ra -> rb. */
  a: Vector3;
  b?: Vector3;
  r3?: Vector3;
  ra?: number;
  rb?: number;
  /** Ellipsoid local rotation (for tilted/flattened parts like ears). */
  rot?: Quaternion;
  /** Cached inverse of rot (filled on first use). */
  rotInv?: Quaternion;
  /** Smooth-union radius with what came before (0 = hard union). */
  k: number;
  /** Subtract instead of add (eye sockets, mouth corners). */
  sub?: boolean;
  bone: number;
  paint: Paint;
}

const v = new Vector3(), w = new Vector3(), pl = new Vector3();

/** Signed distance to one primitive (ellipsoid: the cheap first-order approximation). */
export function primDist(pr: Prim, p: Vector3): number {
  if (pr.kind === 'ellipsoid') {
    const r = pr.r3!;
    let px = p.x - pr.a.x, py = p.y - pr.a.y, pz = p.z - pr.a.z;
    if (pr.rot) {
      const qi = pr.rotInv ?? (pr.rotInv = pr.rot.clone().invert());
      pl.set(px, py, pz).applyQuaternion(qi);
      px = pl.x; py = pl.y; pz = pl.z;
    }
    const x = px / r.x, y = py / r.y, z = pz / r.z;
    const k0 = Math.sqrt(x * x + y * y + z * z);
    const k1 = Math.sqrt((x * x) / (r.x * r.x) + (y * y) / (r.y * r.y) + (z * z) / (r.z * r.z));
    return k1 < 1e-9 ? -Math.min(r.x, r.y, r.z) : (k0 * (k0 - 1)) / k1;
  }
  // Round cone: capsule with linearly varying radius.
  v.subVectors(p, pr.a);
  w.subVectors(pr.b!, pr.a);
  const h = Math.max(0, Math.min(1, v.dot(w) / w.lengthSq()));
  v.addScaledVector(w, -h);
  return v.length() - (pr.ra! + (pr.rb! - pr.ra!) * h);
}

const smin = (a: number, b: number, k: number) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

export function field(prims: Prim[], p: Vector3): number {
  let d = 1e9;
  for (const pr of prims) {
    const di = primDist(pr, p);
    d = pr.sub ? smax(d, -di, pr.k) : smin(d, di, pr.k);
  }
  return d;
}

/** Sphere-trace from `from` along `dir` to the surface (for placing eyes, nose, clothes). */
export function trace(prims: Prim[], from: Vector3, dir: Vector3, max = 3): { p: Vector3; n: Vector3 } | null {
  const p = from.clone();
  let t = 0;
  for (let i = 0; i < 128 && t < max; i++) {
    const d = field(prims, p);
    if (d < 1e-4) return { p, n: gradient(prims, p, 0.002) };
    t += d * 0.9;
    p.copy(from).addScaledVector(dir, t);
  }
  return null;
}

export function gradient(prims: Prim[], p: Vector3, e: number): Vector3 {
  const q = p.clone();
  const fx = (dx: number, dy: number, dz: number) => { q.set(p.x + dx, p.y + dy, p.z + dz); return field(prims, q); };
  return new Vector3(fx(e, 0, 0) - fx(-e, 0, 0), fx(0, e, 0) - fx(0, -e, 0), fx(0, 0, e) - fx(0, 0, -e)).normalize();
}

export interface Sculpt { geometry: BufferGeometry; triangles: number }

/**
 * Mesh the field with surface nets over a grid of `cells` along the longest axis, then paint
 * and skin each vertex. `bones` is the bone count (for the skin arrays).
 */
export function sculpt(prims: Prim[], cells: number): Sculpt {
  // Bounds from the primitives.
  const lo = new Vector3(1e9, 1e9, 1e9), hi = new Vector3(-1e9, -1e9, -1e9);
  for (const pr of prims) {
    if (pr.sub) continue;
    const pts = pr.kind === 'ellipsoid' ? [pr.a] : [pr.a, pr.b!];
    const r = pr.kind === 'ellipsoid' ? Math.max(pr.r3!.x, pr.r3!.y, pr.r3!.z) : Math.max(pr.ra!, pr.rb!);
    for (const q of pts) { lo.min(new Vector3(q.x - r, q.y - r, q.z - r)); hi.max(new Vector3(q.x + r, q.y + r, q.z + r)); }
  }
  const size = hi.clone().sub(lo);
  const hcell = Math.max(size.x, size.y, size.z) / cells;
  lo.addScalar(-hcell * 2);
  const nx = Math.ceil(size.x / hcell) + 4, ny = Math.ceil(size.y / hcell) + 4, nz = Math.ceil(size.z / hcell) + 4;
  const F = new Float32Array((nx + 1) * (ny + 1) * (nz + 1));
  const at = (i: number, j: number, k: number) => (k * (ny + 1) + j) * (nx + 1) + i;
  const p = new Vector3();
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    p.set(lo.x + i * hcell, lo.y + j * hcell, lo.z + k * hcell);
    F[at(i, j, k)] = field(prims, p);
  }
  // One vertex per sign-changing cell, at the mean of its edge crossings.
  const cellV = new Int32Array(nx * ny * nz).fill(-1);
  const cid = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const pos: number[] = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { cv[c] = F[at(i + corner[c][0], j + corner[c][1], k + corner[c][2])]; if (cv[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue;
      const t = cv[a] / (cv[a] - cv[b]);
      sx += corner[a][0] + (corner[b][0] - corner[a][0]) * t;
      sy += corner[a][1] + (corner[b][1] - corner[a][1]) * t;
      sz += corner[a][2] + (corner[b][2] - corner[a][2]) * t;
      n++;
    }
    cellV[cid(i, j, k)] = pos.length / 3;
    pos.push(lo.x + (i + sx / n) * hcell, lo.y + (j + sy / n) * hcell, lo.z + (k + sz / n) * hcell);
  }
  // A quad across every sign-changing grid edge, joining the four cells around it.
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
    if ((F[at(i, j, k)] < 0) !== (F[at(i + 1, j, k)] < 0)) quad(cellV[cid(i, j - 1, k - 1)], cellV[cid(i, j, k - 1)], cellV[cid(i, j, k)], cellV[cid(i, j - 1, k)]);
  }
  for (let k = 1; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) {
    if ((F[at(i, j, k)] < 0) !== (F[at(i, j + 1, k)] < 0)) quad(cellV[cid(i - 1, j, k - 1)], cellV[cid(i, j, k - 1)], cellV[cid(i, j, k)], cellV[cid(i - 1, j, k)]);
  }
  for (let k = 0; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
    if ((F[at(i, j, k)] < 0) !== (F[at(i, j, k + 1)] < 0)) quad(cellV[cid(i - 1, j - 1, k)], cellV[cid(i, j - 1, k)], cellV[cid(i, j, k)], cellV[cid(i - 1, j, k)]);
  }
  // Taubin smoothing (shrink-free): irons out the grid's small ripples, keeps the volume.
  const nV = pos.length / 3;
  {
    const nb: number[][] = Array.from({ length: nV }, () => []);
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + (e + 1) % 3]; nb[a].push(b); nb[b].push(a); }
    const tmp = new Float32Array(pos.length);
    for (let it = 0; it < 6; it++) {
      const lam = it % 2 === 0 ? 0.5 : -0.53;
      for (let q = 0; q < nV; q++) {
        const l = nb[q];
        let x = 0, y = 0, z = 0;
        for (const o of l) { x += pos[o * 3]; y += pos[o * 3 + 1]; z += pos[o * 3 + 2]; }
        const n = l.length || 1;
        tmp[q * 3] = pos[q * 3] + lam * (x / n - pos[q * 3]);
        tmp[q * 3 + 1] = pos[q * 3 + 1] + lam * (y / n - pos[q * 3 + 1]);
        tmp[q * 3 + 2] = pos[q * 3 + 2] + lam * (z / n - pos[q * 3 + 2]);
      }
      for (let q = 0; q < pos.length; q++) pos[q] = tmp[q];
    }
  }
  // Normals from the field; triangle winding fixed to agree with them.
  const nor = new Float32Array(nV * 3);
  for (let q = 0; q < nV; q++) {
    p.set(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]);
    const g = gradient(prims, p, hcell * 0.5);
    nor[q * 3] = g.x; nor[q * 3 + 1] = g.y; nor[q * 3 + 2] = g.z;
  }
  const A = new Vector3(), B = new Vector3(), C = new Vector3(), fn = new Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    A.fromArray(pos, idx[t] * 3); B.fromArray(pos, idx[t + 1] * 3); C.fromArray(pos, idx[t + 2] * 3);
    fn.subVectors(B, A).cross(w.subVectors(C, A));
    const g = nor[idx[t] * 3] + nor[idx[t + 1] * 3] + nor[idx[t + 2] * 3];
    const gy = nor[idx[t] * 3 + 1] + nor[idx[t + 1] * 3 + 1] + nor[idx[t + 2] * 3 + 1];
    const gz = nor[idx[t] * 3 + 2] + nor[idx[t + 1] * 3 + 2] + nor[idx[t + 2] * 3 + 2];
    if (fn.x * g + fn.y * gy + fn.z * gz < 0) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  }
  // Paint and skin: blend over the primitives nearest each vertex.
  const col = new Float32Array(nV * 3);
  const si = new Uint16Array(nV * 4), sw = new Float32Array(nV * 4);
  const c = new Color(), acc = new Color(), nn = new Vector3();
  const d = new Float32Array(prims.length);
  for (let q = 0; q < nV; q++) {
    p.set(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]);
    nn.set(nor[q * 3], nor[q * 3 + 1], nor[q * 3 + 2]);
    let dmin = 1e9;
    for (let i = 0; i < prims.length; i++) { d[i] = prims[i].sub ? 1e9 : primDist(prims[i], p); if (d[i] < dmin) dmin = d[i]; }
    acc.setRGB(0, 0, 0);
    let wsum = 0;
    const bw = new Map<number, number>();
    for (let i = 0; i < prims.length; i++) {
      if (prims[i].sub) continue;
      const e = d[i] - dmin;
      const wc = Math.exp(-e * 60);
      if (wc > 0.01) { prims[i].paint(p, nn, c); acc.r += c.r * wc; acc.g += c.g * wc; acc.b += c.b * wc; wsum += wc; }
      const wb = Math.exp(-e * 14);
      if (wb > 0.02) bw.set(prims[i].bone, (bw.get(prims[i].bone) ?? 0) + wb);
    }
    col[q * 3] = acc.r / wsum; col[q * 3 + 1] = acc.g / wsum; col[q * 3 + 2] = acc.b / wsum;
    const top = [...bw.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
    const tw = top.reduce((s, x) => s + x[1], 0);
    top.forEach(([bone, wt], k) => { si[q * 4 + k] = bone; sw[q * 4 + k] = wt / tw; });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return { geometry: g, triangles: idx.length / 3 };
}

/** Helpers for building designs. */
export const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const solid = (hex: number): Paint => { const k = new Color(hex); return (_p, _n, out) => { out.copy(k); }; };
