/**
 * Cold at the ice's contact point: glittering ice crystals flicked off the surface (they fall
 * under gravity and twinkle) and soft cold vapor that rolls off, rises and thins out.
 * One pooled Points object, CPU-updated, no per-frame allocation.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three';
import { rng } from '../core/geo.ts';

const N = 220;
const CRYSTAL = 0, VAPOR = 1;

export class IceFx {
  readonly points: Points;
  private pos = new Float32Array(N * 3);
  private vel = new Float32Array(N * 3);
  private life = new Float32Array(N);
  private ttl = new Float32Array(N).fill(1);
  private alpha = new Float32Array(N);
  private size = new Float32Array(N);
  private kind = new Float32Array(N);
  private base = new Float32Array(N);
  private next = 0;
  private r = rng(77);
  private carry = { crystal: 0, vapor: 0 };
  private mat: ShaderMaterial;
  private t1 = new Vector3();
  private t2 = new Vector3();

  constructor() {
    this.life.fill(1);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aAlpha', new BufferAttribute(this.alpha, 1));
    g.setAttribute('aSize', new BufferAttribute(this.size, 1));
    g.setAttribute('aKind', new BufferAttribute(this.kind, 1));
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uScale: { value: 800 } },
      vertexShader: /* glsl */ `
        attribute float aAlpha; attribute float aSize; attribute float aKind; uniform float uScale;
        varying float vA; varying float vK; varying float vR;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vA = aAlpha; vK = aKind; vR = fract(position.x * 17.3 + position.y * 5.1);
          gl_PointSize = aSize * uScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vK; varying float vR;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float r2 = dot(d, d);
          if (vK < 0.5) {
            // Crystal: a hard bright core with a four-point glint.
            float core = exp(-r2 * 90.0);
            float rays = exp(-abs(d.x) * 40.0) * exp(-abs(d.y) * 6.0) + exp(-abs(d.y) * 40.0) * exp(-abs(d.x) * 6.0);
            float a = (core + rays * 0.7 * step(0.4, vR)) * vA;
            gl_FragColor = vec4(mix(vec3(0.75, 0.92, 1.0), vec3(1.0), core) * a * 1.6, a);
          } else {
            // Vapor: a soft, faint cold mist puff.
            float a = exp(-r2 * 9.0) * vA;
            gl_FragColor = vec4(vec3(0.62, 0.8, 1.0) * a, a);
          }
        }`,
    });
    this.points = new Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.visible = false;
  }

  setViewportScale(px: number, fovDeg: number): void {
    this.mat.uniforms.uScale.value = px / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  /**
   * Ice in contact at `p` with surface normal `n` (world) for `dt` seconds, sliding at `speed`
   * units/s: crystals scale with motion (scraping), vapor is steady while it touches.
   */
  emit(p: Vector3, n: Vector3, dt: number, speed: number): void {
    this.carry.crystal += dt * (14 + Math.min(4, speed) * 40);
    this.carry.vapor += dt * 9;
    while (this.carry.crystal >= 1) { this.carry.crystal--; this.spawn(CRYSTAL, p, n, 1); }
    while (this.carry.vapor >= 1) { this.carry.vapor--; this.spawn(VAPOR, p, n, 1); }
  }

  /** A burst when the freeze completes and the egg is encased. */
  burst(p: Vector3, radius: number): void {
    const n = this.t2;
    for (let k = 0; k < 70; k++) {
      const th = this.r() * Math.PI * 2, ph = (this.r() - 0.3) * 2.2;
      n.set(Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.abs(Math.sin(th)) * Math.cos(ph)).normalize();
      this.t1.copy(p).addScaledVector(n, radius);
      this.spawn(k % 3 === 0 ? VAPOR : CRYSTAL, this.t1, n, 1.6);
    }
  }

  private spawn(kind: number, p: Vector3, n: Vector3, power: number): void {
    this.points.visible = true;
    const i = this.next;
    this.next = (this.next + 1) % N;
    const r = this.r;
    const j = 0.09;
    this.pos[i * 3] = p.x + (r() - 0.5) * j * 2;
    this.pos[i * 3 + 1] = p.y + (r() - 0.5) * j * 2;
    this.pos[i * 3 + 2] = p.z + (r() - 0.5) * j * 2;
    this.kind[i] = kind;
    this.life[i] = 0;
    if (kind === CRYSTAL) {
      const sp = (0.35 + r() * 0.6) * power;
      this.vel[i * 3] = n.x * sp + (r() - 0.5) * 0.7;
      this.vel[i * 3 + 1] = n.y * sp + 0.25 + r() * 0.5;
      this.vel[i * 3 + 2] = n.z * sp + (r() - 0.5) * 0.4;
      this.ttl[i] = 0.45 + r() * 0.55;
      this.base[i] = 0.025 + r() * 0.035;
    } else {
      const sp = (0.08 + r() * 0.12) * power;
      this.vel[i * 3] = n.x * sp + (r() - 0.5) * 0.12;
      this.vel[i * 3 + 1] = n.y * sp + 0.12 + r() * 0.12;
      this.vel[i * 3 + 2] = n.z * sp + 0.05;
      this.ttl[i] = 1.1 + r() * 0.9;
      this.base[i] = 0.16 + r() * 0.14;
    }
  }

  update(dt: number): void {
    let any = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i] >= this.ttl[i]) { this.alpha[i] = 0; continue; }
      any = true;
      this.life[i] += dt;
      // Clamped so the fades below never see a negative base (NaN would bloom across the frame).
      const k = Math.min(1, this.life[i] / this.ttl[i]);
      const crystal = this.kind[i] === CRYSTAL;
      const drag = Math.exp(-dt * (crystal ? 1.4 : 2.2));
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag + dt * (crystal ? -2.4 : 0.06);
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (crystal) {
        const tw = 0.6 + 0.4 * Math.sin(this.life[i] * 40 + i);
        this.alpha[i] = Math.min(1, k * 8) * (1 - k) * tw;
        this.size[i] = this.base[i];
      } else {
        this.alpha[i] = 0.16 * Math.sin(k * Math.PI);
        this.size[i] = this.base[i] * (0.7 + k * 1.6);
      }
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aKind.needsUpdate = true;
    this.points.visible = any;
  }
}
