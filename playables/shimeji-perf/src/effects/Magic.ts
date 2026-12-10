/**
 * Wand: ribbons of light stream out of the star and wind around the egg while the player holds,
 * more of them and brighter as the charge builds; glitter sheds from the star and the ribbon
 * heads. On the hatch the ribbons fling outward and dissolve in a burst of sparkles.
 *
 * Each ribbon is a trail: the head moves along its own orbit (a tilted, bobbing loop around the
 * egg) and every frame the strip is rebuilt as a camera-facing band through the head's recent
 * positions, tapering and fading toward the tail.
 */
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, NormalBlending, ShaderMaterial, Vector3, type Camera,
} from 'three';
import { CONFIG } from '../config/spec.ts';
import { rng } from '../core/geo.ts';
import { Sprites } from './Sprites.ts';

const M = 56; // trail points per ribbon
const NR = 3;
const E = CONFIG.egg;

class Ribbon {
  readonly mesh: Mesh;
  readonly mat: ShaderMaterial;
  trail: Vector3[] = Array.from({ length: M }, () => new Vector3());
  primed = false;
  private pos = new Float32Array(M * 2 * 3);
  private side = new Vector3(); private tan = new Vector3(); private view = new Vector3();

  constructor(a: Color, b: Color) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    const uv = new Float32Array(M * 2 * 2);
    for (let i = 0; i < M; i++) { uv.set([i / (M - 1), 0, i / (M - 1), 1], i * 4); }
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    const idx: number[] = [];
    for (let i = 0; i < M - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    g.setIndex(idx);
    // Normal blending keeps the ribbon's colour on the bright sky (additive went white);
    // the hot core is pushed over 1.0 so bloom still gives it a glow.
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending, side: DoubleSide,
      uniforms: { uA: { value: a }, uB: { value: b }, uAlpha: { value: 0 }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uA; uniform vec3 uB; uniform float uAlpha; uniform float uTime; varying vec2 vUv;
        void main(){
          float u = vUv.x;                       // 0 at the head, 1 at the tail
          float across = 1.0 - pow(abs(vUv.y * 2.0 - 1.0), 2.0);
          float core = pow(across, 6.0);         // a hot thin core inside a soft band
          float shimmer = 0.75 + 0.25 * sin(u * 40.0 - uTime * 12.0);
          float a = uAlpha * pow(max(0.0, 1.0 - u), 1.1) * (across * 0.8 + core * 0.7) * shimmer;
          vec3 c = mix(uA, uB, u) * (1.1 + core * 1.8) + core * 0.35;
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
        }`,
    });
    this.mesh = new Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }

  push(head: Vector3): void {
    if (!this.primed) { for (const p of this.trail) p.copy(head); this.primed = true; return; }
    const last = this.trail.pop()!;
    this.trail.unshift(last.copy(head));
  }

  build(camPos: Vector3, width: number): void {
    const t = this.trail;
    for (let i = 0; i < M; i++) {
      const a = t[Math.max(0, i - 1)], b = t[Math.min(M - 1, i + 1)];
      this.tan.subVectors(a, b);
      if (this.tan.lengthSq() < 1e-10) this.tan.set(1, 0, 0);
      this.view.subVectors(camPos, t[i]);
      this.side.crossVectors(this.tan, this.view).normalize();
      const w = width * (1 - (i / (M - 1)) * 0.75);
      this.pos.set([t[i].x + this.side.x * w, t[i].y + this.side.y * w, t[i].z + this.side.z * w,
        t[i].x - this.side.x * w, t[i].y - this.side.y * w, t[i].z - this.side.z * w], i * 6);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

export class Magic {
  readonly root = new Group();
  readonly sparkles = new Sprites(160, 'spark', 8);
  private ribbons: Ribbon[];
  private level = 0;           // 0..1 how strongly the magic is flowing now
  private progress = 0;
  private t = 0;
  private fling = -1;          // time since the hatch fling started
  private center = new Vector3();
  private star = new Vector3();
  private head = new Vector3();
  private v = new Vector3();
  private carry = 0;
  private r = rng(61);
  private cols = [new Color(1.0, 0.25, 0.8), new Color(1.0, 0.7, 0.15), new Color(0.55, 0.4, 1.0)];
  private orbit = Array.from({ length: NR }, (_, i) => ({ phase: (i / NR) * Math.PI * 2, w: 2.3 + i * 0.45, tilt: (i - 1) * 0.5, bob: 1.1 + i * 0.37 }));
  private pulled = Array.from({ length: NR }, () => 0);

  constructor() {
    this.ribbons = [
      new Ribbon(this.cols[0], this.cols[2]),
      new Ribbon(this.cols[1], this.cols[0]),
      new Ribbon(this.cols[2], this.cols[1]),
    ];
    this.root.add(...this.ribbons.map((r) => r.mesh), this.sparkles.points);
  }

  /** Every frame while the wand is out. `star` and `eggCenter` are world space. */
  drive(holding: boolean, progress: number, star: Vector3, eggCenter: Vector3): void {
    this.star.copy(star);
    this.center.copy(eggCenter);
    this.progress = progress;
    this.target = holding ? 1 : 0;
  }
  private target = 0;

  /** The egg hatches: the ribbons fling outward and burst into glitter. */
  release(): void {
    this.fling = 0;
    const r = this.r;
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2, e = (r() - 0.3) * 1.6, sp = 1.5 + r() * 2.5;
      this.v.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e) * 0.5).multiplyScalar(sp);
      this.sparkles.spawn({ p: this.center, v: this.v, color: this.cols[i % 3], size: 0.06 + r() * 0.06, ttl: 0.7 + r() * 0.8, drag: 1.6, gravity: 0.6 });
    }
  }

  update(dt: number, camera: Camera): void {
    this.t += dt;
    this.sparkles.update(dt);
    if (this.fling < 0) this.level += (this.target - this.level) * Math.min(1, dt * (this.target ? 5 : 3));
    else { this.fling += dt; this.level = Math.max(0, this.level - dt * 1.4); }
    // Clear of the shell all round (the egg is ~0.9 wide each side): front loops pass in front of it.
    const r = this.r;
    for (let i = 0; i < NR; i++) {
      const rb = this.ribbons[i], o = this.orbit[i];
      // Ribbons join one by one as the charge builds.
      const want = this.level * Math.min(1, Math.max(0, (this.progress + 0.15 - i * 0.22) / 0.2) + (i === 0 ? 1 : 0));
      const on = Math.min(1, want);
      rb.mat.uniforms.uAlpha.value = on;
      rb.mat.uniforms.uTime.value = this.t;
      rb.mesh.visible = on > 0.01 || this.fling >= 0 && this.fling < 1.2;
      if (!rb.mesh.visible) { rb.primed = false; this.pulled[i] = 0; continue; }
      // Head: starts at the star, is drawn onto its orbit around the egg.
      this.pulled[i] = Math.min(1, this.pulled[i] + dt * 2.2);
      const a = o.phase + this.t * o.w;
      const flingR = this.fling >= 0 ? 1 + this.fling * 3.5 : 1;
      const rr = E.width * 0.5 * 1.45 * flingR * (0.94 + 0.06 * Math.sin(this.t * 3 + i));
      this.head.set(Math.cos(a) * rr, Math.sin(this.t * o.bob + o.phase) * E.height * 0.3 + Math.sin(a) * o.tilt * 0.5, Math.sin(a) * rr)
        .add(this.center);
      const k = 1 - (1 - this.pulled[i]) ** 3;
      this.head.lerpVectors(this.star, this.head, k);
      rb.push(this.head);
      rb.build(camera.position, 0.19 * (0.6 + 0.4 * this.level) * (this.fling >= 0 ? Math.max(0, 1 - this.fling) : 1));
      // Glitter shed by the head.
      if (on > 0.3 && r() < dt * 22 * on) {
        this.sparkles.spawn({ p: this.head, v: this.v.set((r() - 0.5) * 0.3, -0.15 - r() * 0.2, (r() - 0.5) * 0.3), color: this.cols[i], size: 0.04 + r() * 0.04, ttl: 0.5 + r() * 0.5, drag: 1.2 });
      }
    }
    // Glitter pouring from the star while the magic flows.
    this.carry += dt * 34 * this.level * (this.fling < 0 ? 1 : 0);
    while (this.carry >= 1) {
      this.carry--;
      this.v.set((r() - 0.5) * 0.7, (r() - 0.3) * 0.6, (r() - 0.5) * 0.4);
      this.sparkles.spawn({ p: this.star, v: this.v, color: this.cols[Math.floor(r() * 3)], size: 0.04 + r() * 0.05, ttl: 0.4 + r() * 0.5, drag: 2, gravity: -0.3 });
    }
    if (this.fling > 1.4) this.fling = -1;
  }

  reset(): void {
    this.level = 0; this.target = 0; this.fling = -1; this.progress = 0;
    for (let i = 0; i < NR; i++) { this.ribbons[i].primed = false; this.ribbons[i].mesh.visible = false; this.pulled[i] = 0; }
    this.sparkles.clear();
  }
}
