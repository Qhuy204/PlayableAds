/**
 * Bomb failure. Before: the fuse spits sparks (harder once it is lit on the egg). The blast: a
 * white-hot flash core, a fireball of additive puffs cooling from yellow to deep red, rolling
 * dark smoke that billows out, slows, rises and lightens, embers thrown out under gravity, and a
 * shockwave ring racing across the nest. After: thin smoke keeps curling off the scorched shell.
 */
import { AdditiveBlending, Color, DoubleSide, Group, Mesh, RingGeometry, ShaderMaterial, Vector3 } from 'three';
import { CONFIG } from '../config/spec.ts';
import { rng } from '../core/geo.ts';
import { Sprites } from './Sprites.ts';

const P = CONFIG.pedestal;

export class Blast {
  readonly root = new Group();
  readonly layers: Sprites[];
  private smoke = new Sprites(90, 'smoke', 7);
  private fire = new Sprites(48, 'glow', 8);
  private sparks = new Sprites(120, 'spark', 9);
  private ring: Mesh;
  private ringMat: ShaderMaterial;
  private ringT = -1;
  private center = new Vector3();
  private linger = 0;
  private carry = 0;
  private fuseCarry = 0;
  private r = rng(29);
  private p = new Vector3(); private v = new Vector3();
  private C = {
    hot: new Color(1.0, 0.95, 0.7), fire: new Color(1.0, 0.55, 0.12), ember: new Color(1.0, 0.35, 0.05), deep: new Color(0.45, 0.06, 0.02),
    // Linear values: on screen these read as near-black soot, mid-grey ash, pale wisps.
    soot: new Color(0.035, 0.028, 0.04), ash: new Color(0.2, 0.18, 0.24), wisp: new Color(0.38, 0.36, 0.44), gold: new Color(1.0, 0.8, 0.3),
  };

  constructor() {
    this.layers = [this.smoke, this.fire, this.sparks];
    this.ringMat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      uniforms: { uK: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uK; varying vec2 vUv;
        void main(){
          // Bright leading edge on the outside of the band, a soft wake inside.
          float e = smoothstep(0.0, 0.85, vUv.y) * (1.0 - smoothstep(0.85, 1.0, vUv.y));
          float a = e * (1.0 - uK) * (1.0 - uK);
          gl_FragColor = vec4(vec3(1.0, 0.72, 0.4) * a * 1.6, a);
        }`,
    });
    // uv.y runs from the inner to the outer radius of the band.
    const rg = new RingGeometry(0.75, 1, 96, 1).rotateX(-Math.PI / 2);
    const uv = rg.getAttribute('uv'), pos = rg.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setY(i, (Math.hypot(pos.getX(i), pos.getZ(i)) - 0.75) / 0.25);
    this.ring = new Mesh(rg, this.ringMat);
    this.ring.visible = false;
    this.ring.renderOrder = 6;
    this.root.add(this.ring, ...this.layers.map((l) => l.points));
  }

  /** Fuse sparks at `tip` (world). `lit` 0..1: idle crackle in hand -> fizzing countdown. */
  fuse(tip: Vector3, dt: number, lit: number): void {
    const r = this.r;
    this.fuseCarry += dt * (10 + lit * 55);
    while (this.fuseCarry >= 1) {
      this.fuseCarry--;
      const sp = 0.5 + r() * (0.8 + lit * 1.6);
      const a = r() * Math.PI * 2;
      this.sparks.spawn({
        p: tip, v: this.v.set(Math.cos(a) * sp * 0.6, 0.4 + r() * sp, Math.sin(a) * sp * 0.4 + 0.1),
        color: this.C.gold, color2: this.C.ember, size: 0.035 + r() * 0.03 + lit * 0.02, ttl: 0.25 + r() * 0.3, gravity: 3.2, drag: 1.5,
      });
    }
  }

  explode(at: Vector3): void {
    const r = this.r, C = this.C;
    this.center.copy(at);
    // Flash core.
    for (let i = 0; i < 4; i++) this.fire.spawn({ p: at, v: this.v.set(0, 0, 0), color: C.hot, color2: C.fire, size: 1.1 + i * 0.25, grow: 1.8, ttl: 0.18 + i * 0.05, fadeIn: 0 });
    // Fireball.
    for (let i = 0; i < 26; i++) {
      this.dir(this.v, 1.6 + r() * 2.4);
      this.fire.spawn({
        p: this.p.copy(at).addScaledVector(this.v, 0.05), v: this.v, color: C.fire, color2: C.deep,
        size: 0.45 + r() * 0.35, grow: 2.4, ttl: 0.4 + r() * 0.35, drag: 4.5, gravity: -0.8, fadeIn: 0.02,
      });
    }
    // Rolling smoke: pushed out fast, then it slows, rises and lightens.
    for (let i = 0; i < 44; i++) {
      this.dir(this.v, 0.9 + r() * 2.0);
      this.v.y += 0.4;
      this.smoke.spawn({
        p: this.p.copy(at).addScaledVector(this.v, 0.12), v: this.v, color: C.soot, color2: C.ash,
        size: 0.65 + r() * 0.45, grow: 3.4, ttl: 2.2 + r() * 1.4, alpha: 1, drag: 2.4, gravity: -0.35, spin: (r() - 0.5) * 1.2, fadeIn: 0.04,
      });
    }
    // Embers.
    for (let i = 0; i < 46; i++) {
      this.dir(this.v, 2.8 + r() * 3.6);
      this.v.y += 1.2;
      this.sparks.spawn({ p: at, v: this.v, color: C.gold, color2: C.ember, size: 0.05 + r() * 0.05, ttl: 0.6 + r() * 0.7, gravity: 5, drag: 1.1 });
    }
    this.ringT = 0;
    this.ring.visible = true;
    this.ring.position.set(0, P.topY + 0.02, 0);
    this.linger = 3.2;
  }

  /** A random direction biased sideways and up, away from the lens' near side. */
  private dir(out: Vector3, speed: number): Vector3 {
    const r = this.r;
    const a = r() * Math.PI * 2, e = (r() - 0.25) * 1.4;
    return out.set(Math.cos(a) * Math.cos(e), Math.sin(e) * 0.8 + 0.2, Math.sin(a) * Math.cos(e) * 0.6).normalize().multiplyScalar(speed);
  }

  update(dt: number): void {
    for (const l of this.layers) l.update(dt);
    if (this.ringT >= 0) {
      this.ringT += dt;
      const k = Math.min(1, this.ringT / 0.55);
      this.ring.scale.setScalar(0.3 + 3.6 * (1 - (1 - k) ** 2));
      this.ringMat.uniforms.uK.value = k;
      if (k >= 1) { this.ringT = -1; this.ring.visible = false; }
    }
    if (this.linger > 0) {
      this.linger -= dt;
      const r = this.r;
      this.carry += dt * 7 * Math.min(1, this.linger / 1.5);
      while (this.carry >= 1) {
        this.carry--;
        this.p.set(this.center.x + (r() - 0.5) * 1.4, P.seatY + 0.1 + r() * 0.6, (r() - 0.5) * 0.9);
        this.smoke.spawn({
          p: this.p, v: this.v.set((r() - 0.5) * 0.15, 0.35 + r() * 0.3, 0), color: this.C.ash, color2: this.C.wisp,
          size: 0.2 + r() * 0.15, grow: 3, ttl: 1.8 + r() * 1.2, alpha: 0.32, drag: 0.6, spin: (r() - 0.5) * 0.8, fadeIn: 0.2,
        });
      }
    }
  }

  reset(): void {
    for (const l of this.layers) l.clear();
    this.ringT = -1; this.ring.visible = false; this.linger = 0;
  }
}
