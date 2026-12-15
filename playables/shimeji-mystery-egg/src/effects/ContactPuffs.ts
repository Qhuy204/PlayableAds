/**
 * Soft sparkle dust kicked up where the egg's base meets the nest when it rocks or lands.
 * One pooled Points object, CPU-updated, no per-frame allocation.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import { rng } from '../core/geo.ts';

const N = 72;

export class ContactPuffs {
  readonly points: Points;
  private pos = new Float32Array(N * 3);
  private vel = new Float32Array(N * 3);
  private life = new Float32Array(N);
  private ttl = new Float32Array(N).fill(1);
  private alpha = new Float32Array(N);
  private size = new Float32Array(N);
  private base = new Float32Array(N);
  private next = 0;
  private r = rng(41);
  private mat: ShaderMaterial;

  constructor(scale: number) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aAlpha', new BufferAttribute(this.alpha, 1));
    g.setAttribute('aSize', new BufferAttribute(this.size, 1));
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uScale: { value: 800 * scale }, uColor: { value: new Color(0xffe2a8) }, uColor2: { value: new Color(0xffb6ee) } },
      vertexShader: /* glsl */ `
        attribute float aAlpha; attribute float aSize; uniform float uScale; varying float vA; varying float vM;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vA = aAlpha; vM = fract(position.x * 13.1 + position.z * 7.7);
          gl_PointSize = aSize * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform vec3 uColor2; varying float vA; varying float vM;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float soft = exp(-dot(d, d) * 14.0);
          float core = exp(-dot(d, d) * 70.0);
          float rays = (exp(-abs(d.x) * 38.0) * exp(-abs(d.y) * 7.0) + exp(-abs(d.y) * 38.0) * exp(-abs(d.x) * 7.0)) * step(0.72, vM);
          float a = (soft * 0.45 + core + rays * 0.8) * vA;
          gl_FragColor = vec4(mix(uColor, uColor2, step(0.5, vM)) * a * 1.4, a);
        }`,
    });
    this.points = new Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  setViewportScale(px: number, fovDeg: number): void {
    this.mat.uniforms.uScale.value = px / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  /**
   * Kick dust around the egg's base: particles start on a ring of `radius` around `center`
   * (world space) on the camera-facing half, and fly outward and up. `side` -1/1 biases them to
   * the side the egg tips to; 0 spreads them along the whole front (a landing). `power` 0..1.
   */
  emit(center: Vector3, radius: number, side: number, power: number): void {
    this.points.visible = true;
    const n = Math.round(10 + power * 14);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % N;
      const th = side === 0 ? (this.r() - 0.5) * 2.8 : side * (0.75 + (this.r() - 0.5) * 1.1);
      const sx = Math.sin(th), sz = Math.cos(th);
      const sp = (0.3 + this.r() * 0.5) * (0.6 + power * 0.7);
      this.pos[i * 3] = center.x + sx * radius;
      this.pos[i * 3 + 1] = center.y + this.r() * 0.05;
      this.pos[i * 3 + 2] = center.z + sz * radius;
      this.vel[i * 3] = sx * sp;
      this.vel[i * 3 + 1] = 0.3 + this.r() * 0.6;
      this.vel[i * 3 + 2] = sz * sp;
      this.life[i] = 0;
      this.ttl[i] = 0.5 + this.r() * 0.45;
      this.base[i] = 0.09 + this.r() * 0.11;
    }
  }

  update(dt: number): void {
    let any = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i] >= this.ttl[i]) { this.alpha[i] = 0; continue; }
      any = true;
      this.life[i] += dt;
      // Clamp: past the end (1 - k) goes negative and ** 1.5 is NaN, which bloom spreads to the whole frame.
      const k = Math.min(1, this.life[i] / this.ttl[i]);
      const drag = Math.exp(-dt * 3.2);
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag - dt * 0.35;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = Math.sin(Math.min(1, k * 4) * Math.PI * 0.5) * (1 - k) ** 1.5;
      this.size[i] = this.base[i] * (0.6 + k * 0.9);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    this.points.visible = any;
  }
}

