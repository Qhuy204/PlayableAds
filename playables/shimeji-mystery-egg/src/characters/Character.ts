/**
 * A rigged, animated character: the SDF sculpt as one SkinnedMesh on a light skeleton, a face on
 * the head bone, accessories as real garment geometry on their bones, and a clip library built
 * as keyframe tracks for an AnimationMixer (cross-faded, looping or once).
 */
import {
  AnimationClip, AnimationMixer, Bone, CanvasTexture, CylinderGeometry, Euler, Group, LatheGeometry, LoopOnce,
  LoopRepeat, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, QuaternionKeyframeTrack, RepeatWrapping,
  SRGBColorSpace, Skeleton, SkinnedMesh, SphereGeometry, TorusGeometry, Vector2, Vector3, VectorKeyframeTrack,
  type AnimationAction,
} from 'three';
import { DESIGNS, type Design } from './designs.ts';
import { Face, type Expression } from './face.ts';
import { sculpt, trace } from './sdf.ts';
import { applyProjection } from './projection.ts';
import { Box3 } from 'three';

export type CharacterId = keyof typeof DESIGNS;
export type ClipName =
  | 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'land' | 'celebrate' | 'wave' | 'laugh' | 'dance' | 'dragged' | 'released' | 'tap';

const LOOP: ClipName[] = ['idle', 'walk', 'run', 'dance', 'dragged', 'fall'];
/** The expression each clip wears. */
const MOOD: Record<ClipName, Expression> = {
  idle: 'neutral', walk: 'neutral', run: 'happy', jump: 'excited', fall: 'surprised', land: 'happy', celebrate: 'excited',
  wave: 'happy', laugh: 'laughing', dance: 'playful', dragged: 'surprised', released: 'surprised', tap: 'happy',
};

type Pose = { rot: Record<string, [number, number, number]>; pos?: [number, number, number]; scale?: [number, number, number] };
type PoseFn = (t: number, d: Design) => Pose;
const S = Math.sin, PI = Math.PI;

/** Clip library: pose functions sampled into keyframes. `dur` in seconds. */
function clipDefs(kind: Design['kind']): Record<ClipName, { dur: number; fn: PoseFn }> {
  const quad = kind === 'quadruped';
  const legs = (a: number, ph: number): Pose['rot'] => quad
    ? { legFL: [a * S(ph), 0, 0], legBR: [a * S(ph), 0, 0], legFR: [-a * S(ph), 0, 0], legBL: [-a * S(ph), 0, 0] }
    : { footL: [a * S(ph) * 0.6, 0, 0], footR: [-a * S(ph) * 0.6, 0, 0] };
  const tail = (a: number, ph: number): Pose['rot'] => quad ? { tail1: [0, 0, a * S(ph)], tail2: [0, 0, a * 1.2 * S(ph - 0.7)], tail3: [0, 0, a * 1.4 * S(ph - 1.4)] } : {};
  const flips = (a: number, ph: number): Pose['rot'] => quad ? {} : { flipL: [0, 0, -a * Math.abs(S(ph))], flipR: [0, 0, a * Math.abs(S(ph))] };
  const hop = (k: number, h: number) => Math.max(0, S(k * PI)) * h;
  return {
    idle: { dur: 2.4, fn: (t) => {
      const w = (t / 2.4) * PI * 2;
      return { rot: { body: [0.02 * S(w), 0, quad ? 0 : 0.04 * S(w)], head: [0.04 * S(w + 1), 0, 0.07 * S(w)], earL: [0, 0, 0.08 * Math.max(0, S(w * 2) - 0.7) * 4], earR: [0, 0, 0], ...tail(0.3, w), ...flips(0.12, w) },
        scale: [1, 1 + 0.018 * S(w * 2), 1] };
    } },
    walk: { dur: 0.8, fn: (t) => { const w = (t / 0.8) * PI * 2; return { rot: { ...legs(0.55, w), body: [0, 0, quad ? 0.03 * S(w) : 0.14 * S(w)], head: [0.04 * S(w * 2), 0, 0], ...tail(0.25, w) }, pos: [0, Math.abs(S(w)) * 0.04, 0] }; } },
    run: { dur: 0.5, fn: (t) => { const w = (t / 0.5) * PI * 2; return { rot: { ...legs(0.9, w), body: [0.08 * S(w), 0, 0], head: [-0.06 * S(w), 0, 0], ...tail(0.4, w * 2), ...flips(0.6, w) }, pos: [0, Math.abs(S(w)) * 0.09, 0] }; } },
    jump: { dur: 0.7, fn: (t) => {
      const k = t / 0.7;
      const crouch = k < 0.2 ? S((k / 0.2) * PI) : 0;
      const air = k >= 0.2 && k < 0.85 ? (k - 0.2) / 0.65 : 0;
      const tuck = air > 0 ? S(air * PI) : 0;
      return { rot: { ...(quad ? { legFL: [-0.6 * tuck, 0, 0], legFR: [-0.6 * tuck, 0, 0], legBL: [0.6 * tuck, 0, 0], legBR: [0.6 * tuck, 0, 0] } : {}), ...flips(1.2, air * PI), head: [-0.2 * tuck, 0, 0], ...tail(0.6 * tuck, 1.5) },
        pos: [0, hop(air, 0.55), 0], scale: [1 + crouch * 0.12, 1 - crouch * 0.2 + tuck * 0.08, 1 + crouch * 0.12] };
    } },
    fall: { dur: 0.6, fn: (t) => { const w = (t / 0.6) * PI * 2; return { rot: { ...legs(0.5, w * 1.5), head: [-0.25, 0, 0.1 * S(w)], ...flips(1.0, w), ...tail(0.5, w) }, scale: [0.96, 1.06, 0.96] }; } },
    land: { dur: 0.32, fn: (t) => { const k = t / 0.32; const sq = S(k * PI) * (1 - k * 0.5); return { rot: { head: [0.15 * sq, 0, 0] }, scale: [1 + sq * 0.18, 1 - sq * 0.24, 1 + sq * 0.18] }; } },
    celebrate: { dur: 1.3, fn: (t) => {
      const k = t / 1.3, w = k * PI * 2;
      const j = k < 0.5 ? hop(k * 2, 0.32) : hop((k - 0.5) * 2, 0.22);
      return { rot: { head: [-0.25 + 0.08 * S(w * 3), 0, 0.12 * S(w * 2)], ...tail(0.7, w * 4), ...flips(1.5, w * 3), ...(quad ? { legFL: [-0.5 * S(w * 2) ** 2, 0, 0], legFR: [-0.5 * S(w * 2 + 1) ** 2, 0, 0] } : {}) }, pos: [0, j, 0] };
    } },
    wave: { dur: 1.1, fn: (t) => {
      const k = Math.min(1, t / 0.25), w = (t / 1.1) * PI * 2;
      const r: Pose['rot'] = quad ? { legFR: [-1.5 * k, 0, 0.45 * S(w * 3) * k], body: [-0.12 * k, 0, 0.05 * k], head: [-0.08, 0, 0.12] } : { flipR: [0, 0, (1.9 + 0.4 * S(w * 3)) * k], body: [0, 0, -0.08 * k], head: [0, 0, 0.12] };
      return { rot: { ...r, ...tail(0.4, w * 2) } };
    } },
    laugh: { dur: 0.9, fn: (t) => { const w = (t / 0.9) * PI * 2; return { rot: { head: [-0.28, 0, 0.1 * S(w * 4)], body: [-0.06, 0, 0.04 * S(w * 4)], ...flips(0.5, w * 4), ...tail(0.5, w * 3) }, pos: [0, Math.abs(S(w * 2)) * 0.05, 0] }; } },
    dance: { dur: 2.0, fn: (t) => {
      const w = (t / 2.0) * PI * 2;
      return { rot: { root: [0, 0.6 * S(w), 0], body: [0, 0, 0.22 * S(w * 2)], head: [0, 0, -0.2 * S(w * 2)], ...legs(0.5, w * 2), ...flips(1.2, w * 2), ...tail(0.6, w * 2) }, pos: [0, Math.abs(S(w * 2)) * 0.1, 0] };
    } },
    dragged: { dur: 0.8, fn: (t) => { const w = (t / 0.8) * PI * 2; return { rot: { ...legs(0.45, w), head: [-0.2, 0, 0.12 * S(w)], body: [0.1, 0, 0.05 * S(w)], ...flips(0.9, w), ...tail(0.5, w) }, scale: [0.95, 1.08, 0.95] }; } },
    released: { dur: 0.4, fn: (t) => { const k = t / 0.4; return { rot: { head: [-0.3 * (1 - k), 0, 0], ...flips(1.4 * (1 - k), k * 4) }, scale: [0.96, 1.06, 0.96] }; } },
    tap: { dur: 0.5, fn: (t) => { const k = t / 0.5; const sq = S(k * PI); return { rot: { head: [0.1 * sq, 0, 0.25 * S(k * PI * 3) * (1 - k)], ...tail(0.6 * sq, k * 10), ...flips(0.8 * sq, k * 6) }, pos: [0, hop(k, 0.12), 0], scale: [1 + 0.1 * sq * (1 - k), 1 - 0.12 * sq * (1 - k), 1 + 0.1 * sq * (1 - k)] }; } },
  };
}

function buildClips(d: Design): Map<ClipName, AnimationClip> {
  const defs = clipDefs(d.kind);
  const out = new Map<ClipName, AnimationClip>();
  const names = d.bones.map((b) => b.name);
  const fps = 20;
  const q = new Quaternion(), e = new Euler();
  for (const [name, def] of Object.entries(defs) as [ClipName, { dur: number; fn: PoseFn }][]) {
    const n = Math.max(2, Math.round(def.dur * fps) + 1);
    const times = Array.from({ length: n }, (_, i) => (i / (n - 1)) * def.dur);
    const rot = new Map<string, number[]>(), pos: number[] = [], scl: number[] = [];
    for (const t of times) {
      const p = def.fn(t, d);
      for (const b of names) {
        const r = p.rot[b] ?? [0, 0, 0];
        q.setFromEuler(e.set(r[0], r[1], r[2]));
        if (!rot.has(b)) rot.set(b, []);
        rot.get(b)!.push(q.x, q.y, q.z, q.w);
      }
      pos.push(...(p.pos ?? [0, 0, 0]));
      scl.push(...(p.scale ?? [1, 1, 1]));
    }
    // Every bone gets a track (rest where the clip leaves it alone), so cross-fades never pop.
    const tracks = [...rot.entries()].map(([b, v]) => new QuaternionKeyframeTrack(`${d.id}_${b}.quaternion`, times, v));
    tracks.push(new VectorKeyframeTrack(`${d.id}_root.position`, times, pos), new VectorKeyframeTrack(`${d.id}_body.scale`, times, scl));
    out.set(name, new AnimationClip(name, def.dur, tracks));
  }
  return out;
}

/** Santa hat, scarf with tails and a bell: real garment geometry on the penguin's bones. */
function penguinWear(d: Design, bones: Bone[]): void {
  const red = new MeshPhysicalMaterial({ color: 0xd9262f, roughness: 0.6, sheen: 1, sheenColor: 0xff8a8a, sheenRoughness: 0.5 });
  const fur = new MeshPhysicalMaterial({ color: 0xfffaf2, roughness: 0.85, sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.7 });
  const head = bones[d.head], hp = d.bones[d.head].pos;
  const top = trace(d.prims, new Vector3(0, 2, 0.02), new Vector3(0, -1, 0));
  const hy = (top ? top.p.y : 1.46) - 0.08;
  const hat = new Group();
  const cone = new Mesh(new LatheGeometry([new Vector2(0.4, 0), new Vector2(0.38, 0.12), new Vector2(0.3, 0.3), new Vector2(0.18, 0.48), new Vector2(0.07, 0.62), new Vector2(0.01, 0.7)].map((v) => v), 28), red);
  cone.rotation.x = -0.42;
  cone.rotation.z = -0.18;
  const band = new Mesh(new TorusGeometry(0.4, 0.085, 12, 36).rotateX(PI / 2), fur);
  const pom = new Mesh(new SphereGeometry(0.11, 18, 12), fur);
  pom.position.set(0.12, 0.52, -0.42);
  hat.add(cone, band, pom);
  hat.position.set(0, hy - hp.y, -0.02);
  hat.rotation.x = -0.12;
  head.add(hat);
  // Scarf: a striped torus at the neck, a knot, two tails, a gold bell.
  const stripes = document.createElement('canvas');
  stripes.width = 64; stripes.height = 16;
  const g = stripes.getContext('2d')!;
  g.fillStyle = '#d9262f'; g.fillRect(0, 0, 64, 16);
  g.fillStyle = '#2e9a4a'; for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 5, 16);
  const st = new CanvasTexture(stripes);
  st.colorSpace = SRGBColorSpace;
  st.wrapS = st.wrapT = RepeatWrapping;
  st.repeat.set(6, 1);
  const scarfMat = new MeshPhysicalMaterial({ map: st, roughness: 0.7, sheen: 0.8, sheenColor: 0xffb0b0 });
  const body = bones[1], bp = d.bones[1].pos;
  const ring = new Mesh(new TorusGeometry(0.4, 0.075, 12, 40).rotateX(PI / 2).scale(1, 1, 0.92), scarfMat);
  ring.position.set(0, 0.88 - bp.y, 0.01);
  const tailA = new Mesh(new CylinderGeometry(0.07, 0.08, 0.36, 10).scale(1, 1, 0.45), scarfMat);
  tailA.position.set(0.2, 0.7 - bp.y, 0.36);
  tailA.rotation.set(0.25, 0, 0.18);
  const tailB = tailA.clone();
  tailB.position.set(0.3, 0.68 - bp.y, 0.3);
  tailB.rotation.set(0.2, 0, -0.1);
  const bell = new Mesh(new SphereGeometry(0.06, 16, 12), new MeshStandardMaterial({ color: 0xffc83a, metalness: 0.9, roughness: 0.25 }));
  bell.position.set(0.26, 0.82 - bp.y, 0.38);
  body.add(ring, tailA, tailB, bell);
}

export class Character {
  readonly id: CharacterId;
  readonly design: Design;
  readonly root = new Group();
  readonly mesh: SkinnedMesh;
  readonly face: Face;
  readonly triangles: number;
  private mixer: AnimationMixer;
  private clips: Map<ClipName, AnimationClip>;
  private current: AnimationAction | null = null;
  clip: ClipName = 'idle';
  private queue: ClipName[] = [];

  constructor(id: CharacterId, cells = 56) {
    this.id = id;
    const d = (this.design = DESIGNS[id]());
    const { geometry, triangles } = sculpt(d.prims, cells);
    this.triangles = triangles;
    // Skeleton from the rest positions (bones carry no rotation at rest).
    const bones = d.bones.map((b) => { const bone = new Bone(); bone.name = `${d.id}_${b.name}`; return bone; });
    d.bones.forEach((b, i) => {
      if (b.parent < 0) bones[i].position.copy(b.pos);
      else { bones[i].position.copy(b.pos).sub(d.bones[b.parent].pos); bones[b.parent].add(bones[i]); }
    });
    // Plush-toy look: soft sheen tinted down (a white sheen washes the colours out), faint clearcoat.
    const mat = new MeshPhysicalMaterial({ roughness: 0.7, sheen: 0, clearcoat: 0 });
    geometry.computeBoundingBox();
    applyProjection(mat, id, geometry.boundingBox ?? new Box3());
    this.mesh = new SkinnedMesh(geometry, mat);
    this.mesh.add(bones[0]);
    this.mesh.bind(new Skeleton(bones));
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.face = new Face(d.prims, d.face, d.bones[d.head].pos);
    bones[d.head].add(this.face.group);
    if (id === 'penguin') penguinWear(d, bones);
    this.root.add(this.mesh);
    this.root.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).castShadow = true; });
    this.mixer = new AnimationMixer(this.root);
    this.clips = buildClips(d);
    this.play('idle', 0);
  }

  /** Cross-fade to a clip. Once-clips return to the next queued clip, or idle. */
  play(name: ClipName, fade = 0.15, then: ClipName[] = []): void {
    const a = this.mixer.clipAction(this.clips.get(name)!);
    a.reset();
    const loop = LOOP.includes(name);
    a.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    a.clampWhenFinished = true;
    if (this.current && this.current !== a) a.crossFadeFrom(this.current, fade, false);
    a.play();
    this.current = a;
    this.clip = name;
    this.queue = then;
    this.face.setExpression(MOOD[name]);
  }

  /** Play once-clips in order, then settle into the last loop (idle by default). */
  sequence(names: ClipName[]): void {
    const [first, ...rest] = names;
    this.play(first, 0.12, rest);
  }

  update(dt: number): void {
    this.mixer.update(dt);
    this.face.update(dt);
    const a = this.current;
    if (a && !LOOP.includes(this.clip) && a.time >= a.getClip().duration - 1e-3) {
      const next = this.queue.shift() ?? 'idle';
      this.play(next, 0.18, this.queue);
    }
  }
}

export function characterHeight(c: Character): number { return c.design.height; }
