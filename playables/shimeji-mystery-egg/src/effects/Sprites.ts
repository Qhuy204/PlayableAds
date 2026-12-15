/**
 * A pooled, CPU-simulated camera-facing particle layer (one Points draw call). Each particle has
 * its own colour, size, rotation, gravity, drag, growth and fade, so smoke, fire, sparks and
 * sparkles are all the same machinery with different spawn settings and a different look:
 *  - 'smoke': a rotated soft cloud from a baked noise texture, normal blending;
 *  - 'glow':  a soft round blob, additive (fire, magic haze);
 *  - 'spark': a hard core with a four-point glint, additive (sparks, embers, glitter).
 * Fades are clamped: an expired particle can never produce NaN (bloom would spread it).
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, NormalBlending, Points, ShaderMaterial, Vector3,
} from 'three';
import { canvas2d, rng } from '../core/geo.ts';

export type SpriteLook = 'smoke' | 'glow' | 'spark';

export interface Spawn {
  p: Vector3;
  v: Vector3;
  color: Color;
  /** Colour at the end of life (e.g. fire cooling to soot). Defaults to `color`. */
  color2?: Color;
  size: number;
  /** Size multiplier reached at the end of life. */
  grow?: number;
  ttl: number;
  alpha?: number;
  gravity?: number;
  drag?: number;
  spin?: number;
  /** Fraction of life spent fading in (0..1). */
  fadeIn?: number;
}

let smokeTex: CanvasTexture | null = null;
function smokeTexture(): CanvasTexture {
  if (smokeTex) return smokeTex;
  // A lumpy cloud: overlapping soft blobs inside a radial falloff, baked once.
  const S = 128;
  const [cv, g] = canvas2d(S, S);
  const r = rng(9);
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2, d = r() * S * 0.22;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, rad = S * (0.12 + r() * 0.16);
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, `rgba(255,255,255,${0.35 + r() * 0.3})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  }
  smokeTex = new CanvasTexture(cv);
  return smokeTex;
}

export class Sprites {
  readonly points: Points;
  private n: number;
  private pos: Float32Array; private vel: Float32Array;
  private col: Float32Array; private c1: Float32Array; private c2: Float32Array;
  private alpha: Float32Array; private a0: Float32Array;
  private size: Float32Array; private s0: Float32Array; private grow: Float32Array;
  private rot: Float32Array; private spin: Float32Array;
  private life: Float32Array; private ttl: Float32Array;
  private grav: Float32Array; private drag: Float32Array; private fin: Float32Array;
  private next = 0;
  private mat: ShaderMaterial;
  private live = 0;

  constructor(n: number, look: SpriteLook, renderOrder = 6) {
    this.n = n;
    const f = () => new Float32Array(n);
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3); this.c1 = new Float32Array(n * 3); this.c2 = new Float32Array(n * 3);
    this.alpha = f(); this.a0 = f(); this.size = f(); this.s0 = f(); this.grow = f();
    this.rot = f(); this.spin = f(); this.life = f().fill(1); this.ttl = f().fill(1);
    this.grav = f(); this.drag = f(); this.fin = f();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new BufferAttribute(this.col, 3));
    g.setAttribute('aAlpha', new BufferAttribute(this.alpha, 1));
    g.setAttribute('aSize', new BufferAttribute(this.size, 1));
    g.setAttribute('aRot', new BufferAttribute(this.rot, 1));
    const frag = {
      smoke: /* glsl */ `
        vec2 q = rot * (gl_PointCoord - 0.5) + 0.5;
        float a = texture2D(uTex, q).a * vA;
        gl_FragColor = vec4(vC, a);`,
      glow: /* glsl */ `
        vec2 d = gl_PointCoord - 0.5;
        float a = exp(-dot(d, d) * 11.0) * vA;
        gl_FragColor = vec4(vC * a, a);`,
      spark: /* glsl */ `
        vec2 d = rot * (gl_PointCoord - 0.5);
        float core = exp(-dot(d, d) * 80.0);
        float rays = exp(-abs(d.x) * 36.0) * exp(-abs(d.y) * 6.0) + exp(-abs(d.y) * 36.0) * exp(-abs(d.x) * 6.0);
        float a = (core + rays * 0.65) * vA;
        gl_FragColor = vec4(mix(vC, vec3(1.0), core * 0.6) * a * 1.5, a);`,
    }[look];
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: look === 'smoke' ? NormalBlending : AdditiveBlending,
      uniforms: { uScale: { value: 800 }, uTex: { value: look === 'smoke' ? smokeTexture() : null } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aAlpha; attribute float aSize; attribute float aRot;
        uniform float uScale; varying vec3 vC; varying float vA; varying float vRot;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vC = aColor; vA = aAlpha; vRot = aRot;
          gl_PointSize = aAlpha > 0.0 ? aSize * uScale / max(0.1, -mv.z) : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; varying vec3 vC; varying float vA; varying float vRot;
        void main(){
          float cs = cos(vRot), sn = sin(vRot);
          mat2 rot = mat2(cs, -sn, sn, cs);
          ${frag}
        }`,
    });
    this.points = new Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = renderOrder;
    this.points.visible = false;
  }

  setViewportScale(px: number, fovDeg: number): void {
    this.mat.uniforms.uScale.value = px / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  spawn(o: Spawn): void {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos.set([o.p.x, o.p.y, o.p.z], i * 3);
    this.vel.set([o.v.x, o.v.y, o.v.z], i * 3);
    this.c1.set([o.color.r, o.color.g, o.color.b], i * 3);
    const c2 = o.color2 ?? o.color;
    this.c2.set([c2.r, c2.g, c2.b], i * 3);
    this.s0[i] = o.size; this.grow[i] = o.grow ?? 1;
    this.a0[i] = o.alpha ?? 1;
    this.ttl[i] = o.ttl; this.life[i] = 0;
    this.grav[i] = o.gravity ?? 0; this.drag[i] = o.drag ?? 0;
    this.spin[i] = o.spin ?? 0; this.rot[i] = Math.random() * Math.PI * 2;
    this.fin[i] = o.fadeIn ?? 0.1;
    this.live = this.n;
    this.points.visible = true;
  }

  update(dt: number): void {
    if (!this.live) { this.points.visible = false; return; }
    let any = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] >= this.ttl[i]) { this.alpha[i] = 0; continue; }
      any++;
      this.life[i] += dt;
      const k = Math.min(1, this.life[i] / this.ttl[i]);
      const dr = Math.exp(-dt * this.drag[i]);
      const j = i * 3;
      this.vel[j] *= dr; this.vel[j + 2] *= dr;
      this.vel[j + 1] = this.vel[j + 1] * dr - this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      for (let c = 0; c < 3; c++) this.col[j + c] = this.c1[j + c] + (this.c2[j + c] - this.c1[j + c]) * k;
      const fi = this.fin[i];
      const fadeIn = fi > 0 ? Math.min(1, k / fi) : 1;
      this.alpha[i] = this.a0[i] * fadeIn * Math.max(0, 1 - k) ** 1.2;
      this.size[i] = this.s0[i] * (1 + (this.grow[i] - 1) * Math.sqrt(k));
      this.rot[i] += this.spin[i] * dt;
    }
    if (!any) this.live = 0;
    this.points.visible = any > 0;
    const g = this.points.geometry;
    for (const a of ['position', 'aColor', 'aAlpha', 'aSize', 'aRot']) g.attributes[a].needsUpdate = true;
  }

  clear(): void { this.life.fill(1); this.alpha.fill(0); this.points.visible = false; this.points.geometry.attributes.aAlpha.needsUpdate = true; }
}
