/**
 * The three Shimeji characters chosen from the app's catalog, as SDF sculpt recipes:
 * Brown Tabby Cat (#376, common), Husky (#380, rare), Penguin Noel (#540, secret).
 * Coordinates: +Y up, the character faces +Z, feet at y = 0. Each design lists its bones (rest
 * positions in character space), its primitives, its face placement and its accessories.
 */
import { Color, Euler, Quaternion, Vector3 } from 'three';
import { V, solid, type Paint, type Prim } from './sdf.ts';

export interface BoneDef { name: string; parent: number; pos: Vector3 }
export interface FaceDef {
  eyeY: number; eyeX: number; eyeR: number; iris: string; irisRim: string;
  mouthY: number; nose: 'cat' | 'dog' | 'beak'; noseColor: number; blush: number;
}
export interface Design {
  id: 'tabby' | 'husky' | 'penguin';
  name: string;
  kind: 'quadruped' | 'penguin';
  height: number;
  bones: BoneDef[];
  prims: Prim[];
  face: FaceDef;
  /** Head bone index (face parts attach to it). */
  head: number;
}

const c = (hex: number) => new Color(hex);
const mix = (a: Color, b: Color, t: number, out: Color) => out.copy(a).lerp(b, Math.max(0, Math.min(1, t)));

function ell(a: Vector3, r: Vector3, bone: number, paint: Paint, k = 0): Prim { return { kind: 'ellipsoid', a, r3: r, bone, paint, k }; }
function cone(a: Vector3, b: Vector3, ra: number, rb: number, bone: number, paint: Paint, k = 0): Prim { return { kind: 'cone', a, b, ra, rb, bone, paint, k }; }

/** Quadruped skeleton: root, body, head, ears, 3 tail bones, 4 legs. */
function quadBones(s: { head: Vector3; body: Vector3; earX: number; earY: number; tail: Vector3[]; legs: [number, number][] }): BoneDef[] {
  const b: BoneDef[] = [
    { name: 'root', parent: -1, pos: V(0, 0, 0) },
    { name: 'body', parent: 0, pos: s.body },
    { name: 'head', parent: 1, pos: s.head },
    { name: 'earL', parent: 2, pos: V(-s.earX, s.earY, 0.04) },
    { name: 'earR', parent: 2, pos: V(s.earX, s.earY, 0.04) },
    { name: 'tail1', parent: 1, pos: s.tail[0] },
    { name: 'tail2', parent: 5, pos: s.tail[1] },
    { name: 'tail3', parent: 6, pos: s.tail[2] },
  ];
  const names = ['legFL', 'legFR', 'legBL', 'legBR'];
  s.legs.forEach(([x, z], i) => b.push({ name: names[i], parent: 1, pos: V(x, 0.46, z) }));
  return b;
}

// -------------------------------------------------------------------------------- tabby
// Proportions measured from the generated turnaround sheet (units: total height ~1.6):
// the head is huge (width ~0.7x height), the torso small, legs short, the tail thick and
// curling up beside the head. Ears are flattened rotated ellipsoids.
function tabby(): Design {
  const base = c(0xb07e52), dark = c(0x5a3920), cream = c(0xf6e2c6), pink = c(0xf3a2b4);
  const stripe = (v: number, w = 0.55) => Math.max(0, Math.min(1, (Math.sin(v) - w) / 0.12));
  const head: Paint = (p, n, out) => {
    mix(base, cream, (0.96 - p.y) * 7 * Math.max(0, n.z), out);
    if (p.y > 1.1 && n.z > 0.1) out.lerp(dark, stripe(p.x * 34 + 1.6, 0.6) * Math.min(1, (p.y - 1.1) * 8));
    if (Math.abs(p.x) > 0.3 && n.z < 0.6) out.lerp(dark, stripe(p.y * 30 + Math.abs(p.x) * 6, 0.62) * 0.9);
  };
  const body: Paint = (p, n, out) => {
    const belly = Math.max(0, -n.y * 1.6 - 0.2) + Math.max(0, (p.z + 0.02) * 5) * Math.max(0, 0.75 - p.y) * 3;
    mix(base, cream, belly, out);
    out.lerp(dark, stripe(p.z * 20 + Math.sin(p.y * 8) * 1.4, 0.5) * Math.max(0, n.y + 0.35) * (1 - Math.min(1, belly)));
  };
  const leg: Paint = (p, _n, out) => {
    if (p.y < 0.13) { out.copy(cream); return; }
    out.copy(base).lerp(dark, stripe(p.y * 34, 0.55) * 0.85);
  };
  const tail: Paint = (p, _n, out) => { out.copy(base).lerp(dark, stripe((p.y + p.z * 0.5) * 30, 0.2)); if (p.y > 1.25) out.copy(dark); };
  const ear: Paint = (_p, n, out) => { out.copy(base); if (n.z > 0.35) out.lerp(pink, Math.min(1, (n.z - 0.35) * 4)); };
  const rotL = new Quaternion().setFromEuler(new Euler(-0.32, 0, 0.34));
  const rotR = new Quaternion().setFromEuler(new Euler(-0.32, 0, -0.34));
  const ellR = (a: Vector3, r: Vector3, rot: Quaternion, bone: number, paint: Paint, k = 0): Prim => ({ kind: 'ellipsoid', a, r3: r, rot, bone, paint, k });
  const legs: [number, number][] = [[-0.13, 0.15], [0.13, 0.15], [-0.2, -0.21], [0.2, -0.21]];
  const prims: Prim[] = [
    // Torso, chest ruff, haunches.
    ell(V(0, 0.5, -0.12), V(0.3, 0.23, 0.42), 1, body),
    ell(V(0, 0.46, 0.14), V(0.24, 0.22, 0.16), 1, body, 0.12),
    ellR(V(-0.19, 0.44, -0.3), V(0.15, 0.19, 0.23), new Quaternion().setFromEuler(new Euler(0, 0, -0.15)), 1, body, 0.1),
    ellR(V(0.19, 0.44, -0.3), V(0.15, 0.19, 0.23), new Quaternion().setFromEuler(new Euler(0, 0, 0.15)), 1, body, 0.1),
    // Front legs: short straight columns, cream paws.
    cone(V(-0.13, 0.42, 0.15), V(-0.12, 0.09, 0.17), 0.095, 0.088, 8, leg, 0.08),
    cone(V(0.13, 0.42, 0.15), V(0.12, 0.09, 0.17), 0.095, 0.088, 9, leg, 0.08),
    ell(V(-0.12, 0.05, 0.2), V(0.095, 0.055, 0.12), 8, leg, 0.04),
    ell(V(0.12, 0.05, 0.2), V(0.095, 0.055, 0.12), 9, leg, 0.04),
    // Back legs: thicker, slightly angled.
    cone(V(-0.2, 0.4, -0.21), V(-0.19, 0.09, -0.19), 0.105, 0.092, 10, leg, 0.08),
    cone(V(0.2, 0.4, -0.21), V(0.19, 0.09, -0.19), 0.105, 0.092, 11, leg, 0.08),
    ell(V(-0.19, 0.05, -0.15), V(0.1, 0.055, 0.125), 10, leg, 0.04),
    ell(V(0.19, 0.05, -0.15), V(0.1, 0.055, 0.125), 11, leg, 0.04),
    // Tail: thick, rising behind the body, swinging out to +x and curling forward at the tip.
    cone(V(0.04, 0.55, -0.44), V(0.12, 0.82, -0.52), 0.085, 0.085, 5, tail, 0.07),
    cone(V(0.12, 0.82, -0.52), V(0.24, 1.06, -0.48), 0.085, 0.082, 6, tail, 0.04),
    cone(V(0.24, 1.06, -0.5), V(0.34, 1.26, -0.42), 0.082, 0.072, 7, tail, 0.04),
    cone(V(0.34, 1.26, -0.42), V(0.38, 1.38, -0.3), 0.072, 0.048, 7, tail, 0.03),
    // Head: dominant, wide and flat-ish, big cheek tufts, cream muzzle.
    ell(V(0, 0.98, 0.08), V(0.46, 0.36, 0.29), 2, head, 0.13),
    ell(V(-0.3, 0.84, 0.16), V(0.19, 0.17, 0.17), 2, head, 0.1),
    ell(V(0.3, 0.84, 0.16), V(0.19, 0.17, 0.17), 2, head, 0.1),
    ell(V(0, 0.75, 0.38), V(0.16, 0.11, 0.12), 2, solid(0xf6e2c6), 0.06),
    // Ears: flattened ellipsoids tilted outward (pink inner ear comes from the texture).
    ellR(V(-0.31, 1.33, -0.06), V(0.14, 0.2, 0.05), rotL, 3, ear, 0.05),
    ellR(V(0.31, 1.33, -0.06), V(0.14, 0.2, 0.05), rotR, 4, ear, 0.05),
  ];
  return {
    id: 'tabby', name: 'Tabby', kind: 'quadruped', height: 1.55, head: 2,
    bones: quadBones({ head: V(0, 0.78, 0.05), body: V(0, 0.5, -0.1), earX: 0.28, earY: 1.24, tail: [V(0.04, 0.55, -0.44), V(0.12, 0.82, -0.52), V(0.24, 1.06, -0.5)], legs }),
    prims,
    face: { eyeY: 1.0, eyeX: 0.2, eyeR: 0.11, iris: '#f0a92e', irisRim: '#8a4b10', mouthY: 0.82, nose: 'cat', noseColor: 0xf08aa0, blush: 0xff9ab0 },
  };
}

// -------------------------------------------------------------------------------- husky
// Same chibi frame as the tabby, but: bigger upright ears, pointier white muzzle, shorter
// legs, and a thick tail that curls in a ring close over the back instead of swinging out.
function husky(): Design {
  const grey = c(0x7f8d9c), greyD = c(0x5f6b7a), white = c(0xfbfbff);
  const head: Paint = (p, n, out) => {
    const sm = (x: number, w: number) => Math.max(0, Math.min(1, x / w + 0.5));
    const blaze = sm(0.06 + Math.max(0, 1.05 - p.y) * 1.2 - Math.abs(p.x), 0.05);
    const lower = sm(0.99 - Math.abs(p.x) * 0.25 - p.y, 0.05);
    const front = sm(n.z - 0.05, 0.25);
    mix(grey, white, front * Math.max(blaze, lower), out);
    out.lerp(greyD, Math.max(0, p.y - 1.25) * 2 * (1 - front * Math.max(blaze, lower)));
  };
  const body: Paint = (p, n, out) => { const w = Math.max(0, -n.y * 1.8 - 0.15) + Math.max(0, (p.z - 0.02) * 6) * Math.max(0, 0.8 - p.y) * 4; mix(grey, white, w, out); };
  const leg: Paint = (p, _n, out) => { mix(white, grey, (p.y - 0.22) * 8, out); };
  const tail: Paint = (p, n, out) => { mix(grey, white, Math.max(0, n.z * 1.4 + (p.y - 1.05) * 3), out); };
  const ear: Paint = (_p, n, out) => { out.copy(grey); if (n.z > 0.35) out.lerp(white, Math.min(1, (n.z - 0.35) * 4)); };
  const rotL = new Quaternion().setFromEuler(new Euler(-0.22, 0, 0.15));
  const rotR = new Quaternion().setFromEuler(new Euler(-0.22, 0, -0.15));
  const ellR = (a: Vector3, r: Vector3, rot: Quaternion, bone: number, paint: Paint, k = 0): Prim => ({ kind: 'ellipsoid', a, r3: r, rot, bone, paint, k });
  const legs: [number, number][] = [[-0.13, 0.15], [0.13, 0.15], [-0.2, -0.21], [0.2, -0.21]];
  const prims: Prim[] = [
    ell(V(0, 0.5, -0.12), V(0.3, 0.23, 0.42), 1, body),
    ell(V(0, 0.46, 0.14), V(0.26, 0.24, 0.17), 1, body, 0.12),
    ellR(V(-0.19, 0.44, -0.3), V(0.15, 0.19, 0.23), new Quaternion().setFromEuler(new Euler(0, 0, -0.15)), 1, body, 0.1),
    ellR(V(0.19, 0.44, -0.3), V(0.15, 0.19, 0.23), new Quaternion().setFromEuler(new Euler(0, 0, 0.15)), 1, body, 0.1),
    cone(V(-0.13, 0.42, 0.15), V(-0.12, 0.09, 0.17), 0.095, 0.088, 8, leg, 0.08),
    cone(V(0.13, 0.42, 0.15), V(0.12, 0.09, 0.17), 0.095, 0.088, 9, leg, 0.08),
    ell(V(-0.12, 0.05, 0.2), V(0.095, 0.055, 0.12), 8, leg, 0.04),
    ell(V(0.12, 0.05, 0.2), V(0.095, 0.055, 0.12), 9, leg, 0.04),
    cone(V(-0.2, 0.4, -0.21), V(-0.19, 0.09, -0.19), 0.105, 0.092, 10, leg, 0.08),
    cone(V(0.2, 0.4, -0.21), V(0.19, 0.09, -0.19), 0.105, 0.092, 11, leg, 0.08),
    ell(V(-0.19, 0.05, -0.15), V(0.1, 0.055, 0.125), 10, leg, 0.04),
    ell(V(0.19, 0.05, -0.15), V(0.1, 0.055, 0.125), 11, leg, 0.04),
    // Tail: a thick fluffy ring curl close over the back, near the center plane.
    cone(V(0.02, 0.55, -0.44), V(0.04, 0.82, -0.56), 0.09, 0.095, 5, tail, 0.07),
    cone(V(0.04, 0.82, -0.56), V(0.06, 1.04, -0.5), 0.095, 0.09, 6, tail, 0.04),
    cone(V(0.06, 1.04, -0.5), V(0.07, 1.1, -0.34), 0.09, 0.08, 7, tail, 0.04),
    cone(V(0.07, 1.1, -0.34), V(0.06, 1.0, -0.24), 0.08, 0.05, 7, tail, 0.03),
    // Head: slightly narrower than the cat's, rounder, with a pointier white snout.
    ell(V(0, 0.98, 0.08), V(0.42, 0.36, 0.3), 2, head, 0.13),
    ell(V(-0.26, 0.84, 0.16), V(0.17, 0.16, 0.16), 2, head, 0.1),
    ell(V(0.26, 0.84, 0.16), V(0.17, 0.16, 0.16), 2, head, 0.1),
    ell(V(0, 0.76, 0.36), V(0.13, 0.1, 0.13), 2, solid(0xfbfbff), 0.06),
    // Ears: big upright triangles.
    ellR(V(-0.24, 1.34, -0.04), V(0.13, 0.22, 0.05), rotL, 3, ear, 0.05),
    ellR(V(0.24, 1.34, -0.04), V(0.13, 0.22, 0.05), rotR, 4, ear, 0.05),
  ];
  return {
    id: 'husky', name: 'Husky', kind: 'quadruped', height: 1.55, head: 2,
    bones: quadBones({ head: V(0, 0.78, 0.05), body: V(0, 0.5, -0.1), earX: 0.24, earY: 1.26, tail: [V(0.02, 0.55, -0.44), V(0.04, 0.82, -0.56), V(0.06, 1.04, -0.5)], legs }),
    prims,
    face: { eyeY: 1.0, eyeX: 0.18, eyeR: 0.1, iris: '#6ec0ff', irisRim: '#1d5fa8', mouthY: 0.82, nose: 'dog', noseColor: 0x1c1c24, blush: 0xffb0c8 },
  };
}

// ------------------------------------------------------------------------------ penguin
// One pear-shaped blob for body and head; Santa hat (with white brim and pompom), scarf ring
// and tails, flippers and feet are all sculpted in, so the projected reference texture paints
// them like everything else. Accessories use small smooth-unions to keep crisp-ish edges.
function penguin(): Design {
  const black = c(0x262433), white = c(0xfffaf0);
  const soft = (e: number, w = 0.12) => Math.max(0, Math.min(1, (1 - e) / w));
  const body: Paint = (p, _n, out) => {
    const e = Math.sqrt((p.x / 0.34) ** 2 + ((p.y - 0.52) / 0.4) ** 2);
    mix(black, white, soft(e) * Math.min(1, Math.max(0, p.z * 8)), out);
  };
  const head: Paint = (p, _n, out) => {
    const e = Math.sqrt((p.x / 0.32) ** 2 + ((p.y - 1.02) / 0.23) ** 2);
    mix(black, white, soft(e, 0.1) * Math.min(1, Math.max(0, (p.z - 0.1) * 6)), out);
  };
  const red: Paint = (_p, _n, out) => { out.setHex(0xd9262f); };
  const fur: Paint = (_p, _n, out) => { out.setHex(0xfffaf2); };
  // A ring of small ellipsoids; smooth-unioned they read as one band.
  const ringOf = (cy: number, radius: number, r: number, count: number, bone: number, paint: Paint, k: number): Prim[] => {
    const out: Prim[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      out.push(ell(V(Math.cos(a) * radius, cy, Math.sin(a) * radius * 0.92), V(r, r * 0.85, r), bone, paint, i === 0 ? k : 0.05));
    }
    return out;
  };
  const prims: Prim[] = [
    // Pear body: wide belly low, head continuous on top.
    ell(V(0, 0.48, 0), V(0.44, 0.44, 0.4), 1, body),
    ell(V(0, 0.98, 0.02), V(0.38, 0.35, 0.34), 2, head, 0.24),
    // Flippers: flattened ellipsoids angled down-out.
    { kind: 'ellipsoid', a: V(-0.44, 0.58, -0.02), r3: V(0.07, 0.24, 0.045), rot: new Quaternion().setFromEuler(new Euler(0, 0, 0.35)), bone: 3, paint: solid(0x262433), k: 0.05 },
    { kind: 'ellipsoid', a: V(0.44, 0.58, -0.02), r3: V(0.07, 0.24, 0.045), rot: new Quaternion().setFromEuler(new Euler(0, 0, -0.35)), bone: 4, paint: solid(0x262433), k: 0.05 },
    // Feet: flat orange ovals protruding forward.
    ell(V(-0.16, 0.045, 0.14), V(0.13, 0.045, 0.17), 5, solid(0xff9b2f), 0.02),
    ell(V(0.16, 0.045, 0.14), V(0.13, 0.045, 0.17), 6, solid(0xff9b2f), 0.02),
    // Scarf: ring at the neck + two tails hanging in front-right + the bell lump.
    ...ringOf(0.68, 0.35, 0.095, 8, 1, red, 0.03),
    ell(V(0.14, 0.44, 0.3), V(0.075, 0.2, 0.05), 1, red, 0.02),
    ell(V(0.26, 0.47, 0.24), V(0.075, 0.19, 0.05), 1, red, 0.02),
    ell(V(0.19, 0.62, 0.33), V(0.06, 0.06, 0.06), 1, solid(0xffc83a), 0.01),
    // Santa hat: white brim ring, red cone flopping backward-right, white pompom.
    ...ringOf(1.16, 0.36, 0.1, 8, 2, fur, 0.04),
    cone(V(0, 1.28, -0.02), V(0.08, 1.44, -0.16), 0.3, 0.2, 2, red, 0.05),
    cone(V(0.08, 1.44, -0.16), V(0.2, 1.42, -0.38), 0.2, 0.1, 2, red, 0.04),
    ell(V(0.26, 1.34, -0.5), V(0.1, 0.1, 0.1), 2, fur, 0.03),
  ];
  return {
    id: 'penguin', name: 'Penguin Noel', kind: 'penguin', height: 1.5, head: 2,
    bones: [
      { name: 'root', parent: -1, pos: V(0, 0, 0) },
      { name: 'body', parent: 0, pos: V(0, 0.45, 0) },
      { name: 'head', parent: 1, pos: V(0, 0.85, 0) },
      { name: 'flipL', parent: 1, pos: V(-0.38, 0.72, 0) },
      { name: 'flipR', parent: 1, pos: V(0.38, 0.72, 0) },
      { name: 'footL', parent: 0, pos: V(-0.16, 0.06, 0.1) },
      { name: 'footR', parent: 0, pos: V(0.16, 0.06, 0.1) },
    ],
    prims,
    face: { eyeY: 1.02, eyeX: 0.15, eyeR: 0.095, iris: '#4a2a1a', irisRim: '#1a0d06', mouthY: 0.9, nose: 'beak', noseColor: 0xff9b2f, blush: 0xff8fa8 },
  };
}

export const DESIGNS = { tabby, husky, penguin };
