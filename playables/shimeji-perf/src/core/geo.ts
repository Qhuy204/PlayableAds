/** Shared procedural geometry helpers. */
import { BufferGeometry, ExtrudeGeometry, Shape, Vector3, type ExtrudeGeometryOptions } from 'three';

/** A five-pointed star outline with softly rounded tips, centered at the origin, tip up. */
export function starShape(outer: number, innerRatio = 0.46, round = 0.18): Shape {
  const s = new Shape();
  starPath(s, outer, innerRatio, round, false);
  return s;
}

function starPath(p: { moveTo: (x: number, y: number) => unknown; lineTo: (x: number, y: number) => unknown; quadraticCurveTo: (a: number, b: number, c: number, d: number) => unknown }, outer: number, innerRatio: number, round: number, reverse: boolean): void {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5 * (reverse ? -1 : 1);
    const r = i % 2 === 0 ? outer : outer * innerRatio;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  // Round each corner: stop short of it and curve through it.
  const n = pts.length;
  const lerp = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const t = i % 2 === 0 ? round : round * 0.5;
    const a = lerp(cur, prev, t);
    const b = lerp(cur, next, t);
    if (i === 0) p.moveTo(a[0], a[1]);
    else p.lineTo(a[0], a[1]);
    p.quadraticCurveTo(cur[0], cur[1], b[0], b[1]);
  }
}

/** A star ring: outer star with an inner star-shaped hole (for gold frames). */
export function starFrameShape(outer: number, innerRatio: number, frame: number): Shape {
  const s = starShape(outer, innerRatio);
  const hole = new Shape();
  starPath(hole, outer - frame, innerRatio * 0.98, 0.2, true);
  s.holes.push(hole);
  return s;
}

export function extrude(shape: Shape, opts: ExtrudeGeometryOptions): BufferGeometry {
  return new ExtrudeGeometry(shape, { curveSegments: 10, steps: 1, ...opts });
}

/**
 * A surface of revolution around +Y: radius r(y) and its slope dr/dy.
 * Geometry built flat in XY (with depth along +Z) is wrapped around it: x becomes arc length
 * around the surface, y becomes height (plus y0), z becomes the offset along the surface normal.
 * Normals are rotated by the same local frame, so beveled edges stay smooth.
 */
export interface Revolution {
  r: (y: number) => number;
  dr: (y: number) => number;
}

export function wrapToRevolution(geo: BufferGeometry, surf: Revolution, y0: number, lift = 0, angle0 = 0): BufferGeometry {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const n = new Vector3();
  const t = new Vector3();
  const b = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = y0 + pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.max(surf.r(y), 1e-3);
    const th = angle0 + x / r;
    const s = Math.sin(th);
    const c = Math.cos(th);
    n.set(s, -surf.dr(y), c).normalize();
    t.set(c, 0, -s);
    b.crossVectors(n, t).normalize();
    const d = z + lift;
    pos.setXYZ(i, r * s + n.x * d, y + n.y * d, r * c + n.z * d);
    if (nor) {
      const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
      const ox = t.x * nx + b.x * ny + n.x * nz;
      const oy = t.y * nx + b.y * ny + n.y * nz;
      const oz = t.z * nx + b.z * ny + n.z * nz;
      const l = Math.hypot(ox, oy, oz) || 1;
      nor.setXYZ(i, ox / l, oy / l, oz / l);
    }
  }
  pos.needsUpdate = true;
  if (nor) nor.needsUpdate = true;
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/** Deterministic random for layout (same scene every run). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Make a canvas for procedural textures. */
export function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}
