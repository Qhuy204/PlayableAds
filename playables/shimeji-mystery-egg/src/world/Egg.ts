/**
 * The mystery egg: a custom asymmetric lathe profile, a hand-laid procedural pattern drawn in
 * UV space (corrected for the egg's circumference so shapes keep their proportions), and a
 * beveled gold star wrapped onto the shell.
 */
import {
  ClampToEdgeWrapping, Color, DataTexture, DoubleSide, Group, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, OrthographicCamera, RedFormat, RepeatWrapping, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
  type BufferGeometry, type Texture, type WebGLRenderer,
} from 'three';
import { CONFIG } from '../config/spec.ts';
import { extrude, rng, starFrameShape, starShape, wrapToRevolution, type Revolution } from '../core/geo.ts';
import { NOISE_GLSL } from '../shaders/noise.ts';

const E = CONFIG.egg;

/** The egg profile, sampled uniformly in t in [0, pi]: y = H/2 (1 - cos t). */
export class EggProfile implements Revolution {
  readonly H = E.height;
  private k: number;
  constructor() {
    let max = 0;
    for (let i = 0; i <= 400; i++) max = Math.max(max, this.raw((i / 400) * Math.PI));
    this.k = E.width / 2 / max;
  }
  private raw(t: number): number {
    // Wider below the middle, rounder at the base, a gently narrowed apex.
    return Math.sin(t) * (1 + E.asymmetry * Math.cos(t)) * (1 - 0.04 * Math.sin(t) ** 6);
  }
  rAt(t: number): number { return this.k * this.raw(t); }
  yAt(t: number): number { return (this.H / 2) * (1 - Math.cos(t)); }
  tOf(y: number): number { return Math.acos(Math.min(1, Math.max(-1, 1 - (2 * y) / this.H))); }
  r = (y: number): number => this.rAt(this.tOf(y));
  dr = (y: number): number => {
    const h = 0.002;
    const a = Math.max(0.0005, y - h), b = Math.min(this.H - 0.0005, y + h);
    return (this.r(b) - this.r(a)) / (b - a);
  };
  points(n: number): Vector2[] {
    const pts: Vector2[] = [];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI;
      pts.push(new Vector2(Math.max(this.rAt(t), 1e-4), this.yAt(t)));
    }
    return pts;
  }
  /** World units per unit of u (around) and v (along the profile) at a given v. */
  uvScale(v: number): { su: number; sv: number } {
    const t = Math.min(Math.max(v, 0.02), 0.98) * Math.PI;
    const dt = 1e-3;
    const dy = this.yAt(t + dt) - this.yAt(t - dt);
    const drr = this.rAt(t + dt) - this.rAt(t - dt);
    return { su: 2 * Math.PI * this.rAt(t), sv: (Math.hypot(dy, drr) / (2 * dt)) * Math.PI };
  }
}

/**
 * Bake the marble pattern once into a texture, in UV space, from 3D noise evaluated at each
 * point's real position on the shell: no seam, no stretching at the poles, no per-frame cost.
 */
export let bakedTarget: WebGLRenderTarget | null = null;

function bakeMarble(renderer: WebGLRenderer, geo: BufferGeometry, size: number): Texture {
  const rt = new WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const col = (hex: number) => new Color(hex);
  const M = E.marble;
  const mat = new ShaderMaterial({
    side: DoubleSide, depthTest: false, depthWrite: false,
    uniforms: {
      uCream: { value: col(M.cream) }, uLav: { value: col(M.lavender) }, uPurple: { value: col(M.purple) },
      uDeep: { value: col(M.deep) }, uPink: { value: col(M.pink) }, uH: { value: E.height },
      uFreq: { value: M.freq }, uWarp: { value: M.warp }, uSeed: { value: new Vector3(...M.seed) },
    },
    vertexShader: /* glsl */ `varying vec3 vP; void main(){ vP = position; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform vec3 uCream, uLav, uPurple, uDeep, uPink, uSeed; uniform float uH, uFreq, uWarp; varying vec3 vP;
      void main(){
        // Marbled swirl bands: stripes that wind around the egg, bent by low-frequency noise.
        float h = vP.y / uH;
        float th = atan(vP.x, vP.z);
        vec3 p = vP * uFreq + uSeed;
        float w = snoise(p * 0.55) * uWarp + snoise(p * 1.25) * 0.38;
        float w2 = snoise(p * 0.7 + vec3(4.0, 2.0, 9.0)) * uWarp;
        float f = max(sin(th * 3.0 + h * 4.6 + w), sin(-th * 2.0 + h * 7.5 + w2 + 1.3) - 0.25);
        float sw = smoothstep(0.02, 0.14, f);
        vec3 c = mix(uCream, uLav, sw);
        c = mix(c, uPurple, smoothstep(0.5, 0.92, f) * 0.85);
        c = mix(c, uDeep, smoothstep(0.9, 1.0, f) * 0.35);
        // Pink blush on the cream side of each edge, a pale seam just inside the band.
        c = mix(c, uPink, (1.0 - smoothstep(-0.3, 0.02, -f + 0.02)) * (1.0 - sw) * 0.0 + (1.0 - sw) * smoothstep(-0.35, 0.02, f) * 0.45);
        c = mix(c, vec3(0.97, 0.9, 1.0), sw * (1.0 - smoothstep(0.14, 0.3, f)) * 0.5);
        // Deeper toward the base, lighter on the crown.
        c *= mix(vec3(0.86, 0.8, 0.96), vec3(1.0), smoothstep(0.0, 0.45, h));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const scene = new Scene();
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(col(M.cream), 1);
  renderer.clear();
  renderer.render(scene, new OrthographicCamera());
  renderer.setRenderTarget(prev);
  renderer.setClearColor(0x000000, 0);
  mat.dispose();
  bakedTarget = rt;
  return rt.texture;
}

/** Fracture seeds spread over the shell surface (golden-angle spiral, jittered). Object space. */
function crackSeeds(profile: EggProfile, n: number): Vector3[] {
  const r = rng(29);
  const out: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const t = Math.acos(1 - 2 * k) + (r() - 0.5) * 0.25;
    const th = i * 2.39996 + (r() - 0.5) * 0.4;
    const rr = profile.rAt(t);
    out.push(new Vector3(Math.sin(th) * rr, profile.yAt(t), Math.cos(th) * rr));
  }
  return out;
}

/**
 * Frost mask: where the ice has touched the shell, painted on the CPU and only ever added to.
 * Laid out around the egg (u = angle about the axis) and along it (v = height), so a brush keeps
 * a round footprint after dividing by the local circumference. 256 x 128 bytes.
 */
const FROST_W = 256, FROST_H = 128;

const SHELL_STATE_GLSL = /* glsl */ `
uniform vec3 uRim;
uniform vec3 uSeeds[${E.crack.seeds}];
uniform vec4 uCrack;
uniform float uCrackGlow;
uniform vec4 uFrost;
uniform sampler2D uFrostMask;
uniform float uFreeze;
uniform float uScorch;
uniform float uTime;
varying vec3 vObj;
struct ShellState { float crackEdge; float frost; float frostHi; float soot; float ice; float thick; float frostCrack; vec3 glow; };
vec3 iceHash(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
// Cellular noise: x = distance to the nearest cell edge (F2 - F1), y = the nearest cell's id.
vec2 iceCells(vec3 x) {
  vec3 n = floor(x), f = fract(x);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 o = iceHash(n + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = o.x; } else if (d < d2) { d2 = d; }
  }
  return vec2(sqrt(d2) - sqrt(d1), id);
}
ShellState shellState(vec3 p) {
  ShellState s; s.crackEdge = 0.0; s.frost = 0.0; s.frostHi = 0.0; s.soot = 0.0; s.ice = 0.0; s.thick = 0.0; s.frostCrack = 0.0; s.glow = vec3(0.0);
  if (uCrack.w > 0.0) {
    // Jagged Voronoi edges: distance to the second-nearest seed minus the nearest.
    // Same warp as crackWarp() in Fracture.ts: the glow lines are the fragments' real edges.
    vec3 q = p + ${E.crack.warp.toFixed(4)} * (abs(fract(vec3(p.y * 3.1 + p.z * 1.7, p.z * 2.9 + p.x * 2.1, p.x * 2.7 + p.y * 3.3)) - 0.5) * 4.0 - 1.0);
    float d1 = 1e9, d2 = 1e9;
    for (int i = 0; i < ${E.crack.seeds}; i++) {
      float d = distance(q, uSeeds[i]);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    float e = d2 - d1;
    float reveal = smoothstep(uCrack.w, uCrack.w - 0.2, distance(p, uCrack.xyz));
    float core = (1.0 - smoothstep(0.004, 0.016, e)) * reveal;
    float edge = (1.0 - smoothstep(0.012, 0.034, e)) * reveal;
    float flick = 0.85 + 0.15 * sin(uTime * 9.0 + p.y * 7.0);
    s.crackEdge = edge * (1.0 - core);
    s.glow += vec3(1.0, 0.52, 0.1) * core * uCrackGlow * flick + vec3(1.0, 0.45, 0.12) * edge * 0.22 * uCrackGlow;
  }
  // Ice thickness T (0..1): what the ice cube has painted (it builds up with contact time and
  // creeps outward), and the full freeze front once the cube is dropped. A ragged dendritic
  // frontier eats into thin frost so the edge grows like crystals, not like a soft blob.
  float T = 0.0;
  // Broad low-frequency noise makes the front advance in fingers that fill in behind them.
  if (uFrost.w > 0.0) T = clamp((uFrost.w - distance(p, uFrost.xyz) + snoise(p * 1.6) * 0.5 + snoise(p * 4.0) * 0.2 + snoise(p * 10.0) * 0.08) / 1.3, 0.0, 1.0);
  vec2 fuv = vec2(atan(p.z, p.x) * 0.15915494 + 0.5, clamp(p.y / ${E.height.toFixed(3)}, 0.0, 1.0));
  float fm = texture2D(uFrostMask, fuv).r;
  if (fm > 0.0) {
    float dend = snoise(p * 9.0) * 0.5 + snoise(p * 23.0) * 0.3 + snoise(p * 51.0) * 0.2;
    T = max(T, clamp(fm + dend * 0.2 * (1.0 - fm), 0.0, 1.0));
  }
  s.ice = T;
  s.frost = smoothstep(0.08, 0.18, T);
  if (s.frost > 0.0) {
    // Thin frost is white feathery rime; with time it thickens into clear blue ice.
    s.thick = smoothstep(0.38, 0.95, T);
    float ridge = 1.0 - abs(snoise(p * 14.0 + vec3(2.0)));
    s.frostHi = smoothstep(0.82, 0.97, ridge) * s.frost * (1.0 - s.thick * 0.65);
    float glint = pow(max(snoise(p * 36.0), 0.0), 10.0) * s.frost;
    // Growing crystal rim along the frontier.
    float rimF = (1.0 - smoothstep(0.0, 0.06, abs(T - 0.16))) * step(0.1, T);
    // Frost cracks: cell edges, revealed cell by cell as the ice thickens and the freeze advances.
    vec2 c = iceCells(p * 5.5 + vec3(snoise(p * 2.0)) * 0.35);
    float amount = smoothstep(0.55, 1.0, T) * (0.3 + 0.7 * uFreeze);
    s.frostCrack = (1.0 - smoothstep(0.012, 0.045, c.x)) * step(c.y, amount) * s.frost;
    s.glow += vec3(0.55, 0.85, 1.0) * (glint * (3.0 + s.thick * 3.0) + rimF * 0.55 + s.frostHi * 0.2 + s.frostCrack * 0.7)
            + vec3(0.07, 0.18, 0.36) * s.frost * (0.6 + 0.7 * s.thick);
  }
  if (uScorch > 0.0) {
    // Patchy soot: dense blotches with burnt brown fringes, the pattern still showing between them.
    float n = snoise(p * 2.2) * 0.5 + 0.5 + snoise(p * 8.0) * 0.18;
    float k = n + uScorch * 0.3 - 0.62;
    s.soot = smoothstep(-0.04, 0.14, k) * 0.94 * min(1.0, uScorch * 1.4);
    s.glow += vec3(1.0, 0.32, 0.04) * (1.0 - smoothstep(0.0, 0.04, abs(k + 0.05))) * 1.6 * uScorch;
  }
  return s;
}
`;

export class Egg {
  readonly root = new Group();
  /** Rocks around the base point. */
  readonly pivot = new Group();
  readonly body: Mesh;
  readonly profile = new EggProfile();
  readonly shellMaterial: MeshPhysicalMaterial;
  readonly crackSeeds: Vector3[];
  /** Live shader state: crack (origin xyz, radius w), frost (origin, radius), scorch, glow power. */
  readonly uniforms = {
    uRim: { value: new Color(E.rim.color).multiplyScalar(E.rim.intensity) },
    uSeeds: { value: [] as Vector3[] },
    uCrack: { value: new Vector4(0, 1.2, 1, 0) },
    uCrackGlow: { value: E.crack.glow as number },
    uFrost: { value: new Vector4(0, 1.2, 1, 0) },
    uFrostMask: { value: Egg.makeFrostMask() },
    /** Overall freeze 0..1: reveals frost cracks; 1 = the whole egg is encased. */
    uFreeze: { value: 0 },
    uEncase: { value: 0 },
    uScorch: { value: 0 },
    uTime: { value: 0 },
  };
  /** 0..1 how hard the egg is wobbling now (drives the HUD motion marks). */
  wobble = 0;
  /** Called when the base knocks the nest: x offset of the contact (egg space), side (-1/0/1), power 0..1. */
  onContact: (x: number, side: number, power: number) => void = () => {};
  private prevRz = 0;
  private prevDrz = 0;
  private rand = rng(11);
  private nextEvent = 1.6;
  private event: { kind: 'wobble' | 'hop'; t: number; dir: number; amp: number } | null = null;
  /** Gameplay reactions: continuous shake 0..1, levitation in units, motion scale (frozen -> 0). */
  shake = 0;
  lift = 0;
  motion = 1;
  /** Extra squash from an impact, decays by itself. */
  private squash = 0;
  private time = 0;

  constructor(renderer: WebGLRenderer) {
    const geo = new LatheGeometry(this.profile.points(E.profileSegments), E.radialSegments, Math.PI);
    const tex = bakeMarble(renderer, geo, E.marble.size);
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.shellMaterial = new MeshPhysicalMaterial({
      map: tex,
      roughness: 0.3,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.8,
      sheen: 0.0,
    });
    // Shell shader states, all in object space so they stick to the shell while it wobbles:
    //  - rim: light scattering through the shell at grazing angles;
    //  - cracks: Voronoi edges between the same seeds that M6 uses to cut the fragments, so the
    //    glowing cracks are the real fracture lines; revealed outward from the impact point;
    //  - frost: an icy mask with crystal glints, spreading from a contact point;
    //  - scorch: soot for the bomb failure.
    this.crackSeeds = crackSeeds(this.profile, E.crack.seeds);
    const U = this.uniforms;
    U.uSeeds.value = this.crackSeeds;
    this.shellMaterial.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', 'varying vec3 vObj;\nattribute vec4 aObj;\nvoid main() {')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = aObj.w > 1.5 ? aObj.xyz : position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', `${NOISE_GLSL}
${SHELL_STATE_GLSL}
void main() {
  ShellState st = shellState(vObj);`)
        .replace('#include <map_fragment>', `#include <map_fragment>
// Rime is white and opaque-ish; thick ice is cold blue glass with the shell faintly beneath.
vec3 rimeC = mix(vec3(0.80, 0.88, 0.98), vec3(0.97, 0.99, 1.0), st.frostHi);
vec3 iceC = mix(diffuseColor.rgb * vec3(0.5, 0.7, 0.95) + vec3(0.06, 0.13, 0.24), vec3(0.6, 0.8, 0.98), 0.55);
// Thin frost is a translucent veil over the marble; it only turns opaque as it thickens.
diffuseColor.rgb = mix(diffuseColor.rgb, mix(rimeC, iceC, st.thick), st.frost * mix(0.3, 0.95, smoothstep(0.12, 0.75, st.ice)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), st.frostCrack * 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.04, 0.05), st.soot);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.17, 0.1), st.crackEdge * 0.85);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, mix(0.72, 0.05, st.thick), st.frost);
roughnessFactor = mix(roughnessFactor, 0.9, st.soot);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (st.frost > 0.0) {
  // Crystal facets: a faceted normal jitter that catches the light as tiny reflections.
  vec3 fq = floor(vObj * 26.0);
  vec3 fj = iceHash(fq) - 0.5;
  normal = normalize(normal + fj * st.frost * mix(0.5, 0.22, st.thick));
}`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoatRoughness = mix(material.clearcoatRoughness, mix(0.55, 0.015, st.thick), st.frost);
#endif`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += st.glow;`)
        .replace('#include <opaque_fragment>', `float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${E.rim.power.toFixed(2)});
outgoingLight += uRim * fr * (1.0 - st.soot);
outgoingLight += vec3(0.6, 0.85, 1.0) * fr * st.frost * (0.35 + 0.9 * st.thick);
#include <opaque_fragment>`);
    };
    this.body = new Mesh(geo, this.shellMaterial);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.body.scale.set(1, 1, E.depthScale);

    // Star emblem: gold frame + glowing yellow core, wrapped onto the shell.
    const yStar = E.height * E.starHeight;
    const frameGeo = wrapToRevolution(
      extrude(starFrameShape(E.starOuter, E.starInnerRatio, 0.07), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.032, bevelSegments: 5 }),
      this.profile, yStar, -0.012,
    );
    const coreGeo = wrapToRevolution(
      extrude(starShape(E.starOuter - 0.1, E.starInnerRatio * 0.99), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.03, bevelSegments: 6 }),
      this.profile, yStar, -0.03,
    );
    const gold = new MeshStandardMaterial({ color: 0xf6b73c, metalness: 0.92, roughness: 0.26, emissive: 0x5a2a00, emissiveIntensity: 0.25 });
    const core = new MeshPhysicalMaterial({ color: 0xffe066, metalness: 0.0, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0xffb72e, emissiveIntensity: E.starGlow });
    const frame = new Mesh(frameGeo, gold);
    const coreMesh = new Mesh(coreGeo, core);
    frame.castShadow = true;
    this.body.add(frame, coreMesh);

    // Encasing ice: the shell surface pushed out into an uneven, thick glassy layer. It grows
    // outward with uEncase and stays see-through at the centre, bright at grazing angles.
    const encaseMat = new MeshPhysicalMaterial({
      color: 0xd8efff, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02,
      transparent: true, depthWrite: false, envMapIntensity: 1.6,
    });
    encaseMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', `uniform float uEncase;
${NOISE_GLSL}
varying vec3 vIce;
void main() {`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vIce = position;
float lump = 0.65 + 0.35 * snoise(position * 2.3) + 0.15 * snoise(position * 6.0);
transformed += normal * uEncase * (0.03 + 0.085 * lump);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', `uniform float uEncase;
${NOISE_GLSL}
varying vec3 vIce;
void main() {`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(normal + (vec3(snoise(vIce * 4.0), snoise(vIce * 4.0 + 5.0), snoise(vIce * 4.0 + 9.0))) * 0.12);`)
        .replace('#include <opaque_fragment>', `float fe = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0);
float streak = smoothstep(0.55, 0.95, abs(snoise(vIce * vec3(3.0, 9.0, 3.0))));
diffuseColor.a = uEncase * (0.14 + 0.62 * fe + 0.12 * streak);
outgoingLight += vec3(0.55, 0.82, 1.0) * (fe * 0.55 + streak * 0.12) * uEncase;
#include <opaque_fragment>`);
    };
    this.encase = new Mesh(geo, encaseMat);
    this.encase.renderOrder = 5;
    this.encase.visible = false;
    this.body.add(this.encase);

    this.pivot.add(this.body);
    this.root.add(this.pivot);
  }
  private encase: Mesh;

  /** 0..1 crack spread from an impact point (object space; default: the front). */
  setCrack(amount: number, origin?: Vector3): void {
    const u = this.uniforms.uCrack.value;
    if (origin) u.set(origin.x, origin.y, origin.z, u.w);
    u.w = amount <= 0 ? 0 : 0.15 + amount * 3.2;
  }
  setFrost(amount: number, origin?: Vector3): void {
    const u = this.uniforms.uFrost.value;
    if (origin) u.set(origin.x, origin.y, origin.z, u.w);
    u.w = amount <= 0 ? 0 : amount * 4.6;
  }
  setScorch(amount: number): void { this.uniforms.uScorch.value = amount; }

  private static makeFrostMask(): DataTexture {
    const t = new DataTexture(new Uint8Array(FROST_W * FROST_H), FROST_W, FROST_H, RedFormat);
    t.wrapS = RepeatWrapping;
    t.wrapT = ClampToEdgeWrapping;
    t.magFilter = t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  }
  private frostLast = new Vector3();
  private frostDwell = 0;

  /**
   * Ice held against the shell at `p` (object space) for `dt` seconds. Frost starts at the exact
   * contact point: a thin rime the moment the ice touches, thickening into clear ice the longer
   * it stays. The brush widens with dwell time and stamps along the path since the last frame,
   * so a fast stroke leaves an unbroken trail. Paint only accumulates.
   */
  frostAt(p: Vector3, dt: number): void {
    const step = p.distanceTo(this.frostLast);
    if (step > 0.12) this.frostDwell = Math.max(0, this.frostDwell - step);
    this.frostDwell += dt;
    const R = 0.14 + 0.46 * Math.min(1, this.frostDwell / 4.5); // brush radius, shell units
    const n = this.frostHasLast && step < 0.6 ? Math.max(1, Math.ceil(step / (R * 0.3))) : 1;
    const a = this.frostLast.clone();
    for (let k = 1; k <= n; k++) this.frostStamp(a.clone().lerp(p, k / n), R, dt / n);
    this.frostLast.copy(p);
    this.frostHasLast = true;
    this.frostActive = true;
    this.uniforms.uFrostMask.value.needsUpdate = true;
  }
  private frostHasLast = false;
  private frostActive = false;
  private frostClock = 0;
  private frostScratch = new Uint8Array(FROST_W * FROST_H);
  private facing = Float32Array.from({ length: FROST_W / 2 }, (_, i) => Math.sin(((i + 0.5) / (FROST_W / 2)) * Math.PI));
  /** 0..1: how much of the camera-facing half of the egg is frozen solid (measured, ~15 Hz). */
  freezeProgress = 0;
  /** End of a press: the next touch starts a fresh stroke instead of joining the old one. */
  frostLift(): void { this.frostHasLast = false; this.frostDwell = 0; }

  private frostStamp(p: Vector3, R: number, dt: number): void {
    const data = this.uniforms.uFrostMask.value.image.data as Uint8Array;
    const H = E.height, y = Math.min(H, Math.max(0, p.y));
    const circ = Math.max(0.05, 2 * Math.PI * this.profile.r(y));
    const cu = (Math.atan2(p.z, p.x) / (2 * Math.PI) + 0.5) * FROST_W, cv = (y / H) * FROST_H;
    const ru = Math.min(FROST_W / 2, (R / circ) * FROST_W), rv = (R / H) * FROST_H;
    for (let j = Math.floor(cv - rv); j <= Math.ceil(cv + rv); j++) {
      if (j < 0 || j >= FROST_H) continue;
      for (let i = Math.floor(cu - ru); i <= Math.ceil(cu + ru); i++) {
        const du = (i - cu) / ru, dv = (j - cv) / rv, d2 = du * du + dv * dv;
        if (d2 >= 1) continue;
        const idx = j * FROST_W + (((i % FROST_W) + FROST_W) % FROST_W);
        const fall = (1 - d2) * (1 - d2);
        // A faint rime the moment the ice touches, then a slow build-up: ~2.5 s of contact for
        // solid ice under the cube, longer toward the edge of its footprint.
        let v = Math.max(data[idx], 60 * Math.min(1, fall * 1.6));
        v += dt * 100 * fall;
        data[idx] = Math.min(255, Math.round(v));
      }
    }
  }

  /**
   * Cold spreads: frozen cells slowly freeze their neighbours, losing strength with distance, so
   * frost creeps a little beyond where the ice touched and then stops. Also measures progress.
   */
  private stepFrost(dt: number): void {
    if (!this.frostActive) return;
    this.frostClock += dt;
    if (this.frostClock < 1 / 15) return;
    this.frostClock = 0;
    const tex = this.uniforms.uFrostMask.value, d = tex.image.data as Uint8Array, o = this.frostScratch;
    o.set(d);
    let sum = 0, wsum = 0;
    for (let j = 0; j < FROST_H; j++) {
      const row = j * FROST_W, up = j > 0 ? row - FROST_W : row, dn = j < FROST_H - 1 ? row + FROST_W : row;
      const w = this.profile.r((j + 0.5) / FROST_H * E.height);
      for (let i = 0; i < FROST_W; i++) {
        const l = row + ((i + FROST_W - 1) % FROST_W), r = row + ((i + 1) % FROST_W);
        const nmax = Math.max(o[l], o[r], o[up + i], o[dn + i]);
        const target = nmax * 0.9 - 6;
        const cur = o[row + i];
        if (target > cur) d[row + i] = Math.round(cur + (target - cur) * 0.08 + 0.5);
        // Camera-facing half (angle in (0, pi), u in (0.5, 1)), weighted by its projected area
        // as the player sees it: the silhouette edges count for little.
        if (i >= FROST_W / 2) { const f = w * this.facing[i - FROST_W / 2]; sum += f * Math.min(1, d[row + i] / 160); wsum += f; }
      }
    }
    tex.needsUpdate = true;
    this.freezeProgress = wsum > 0 ? sum / wsum : 0;
  }

  /** Painted frost coverage, 0..1 of the mask (QA probe). */
  frostCoverage(): number {
    const data = this.uniforms.uFrostMask.value.image.data as Uint8Array;
    let n = 0;
    for (let i = 0; i < data.length; i++) if (data[i] > 40) n++;
    return n / data.length;
  }
  /** Mean painted thickness at a shell point's neighbourhood, 0..1 (QA probe). */
  frostThicknessAt(p: Vector3): number {
    const data = this.uniforms.uFrostMask.value.image.data as Uint8Array;
    const i = Math.floor((Math.atan2(p.z, p.x) / (2 * Math.PI) + 0.5) * FROST_W) % FROST_W;
    const j = Math.min(FROST_H - 1, Math.max(0, Math.floor((p.y / E.height) * FROST_H)));
    return data[j * FROST_W + i] / 255;
  }
  clearFrostMask(): void {
    const tex = this.uniforms.uFrostMask.value;
    (tex.image.data as Uint8Array).fill(0);
    tex.needsUpdate = true;
    this.frostLift();
    this.frostActive = false;
    this.freezeProgress = 0;
    this.uniforms.uFreeze.value = 0;
    this.setEncase(0);
  }

  /** 0..1: the thick outer layer of ice that encases the whole egg at the end of the freeze. */
  setEncase(k: number): void {
    this.uniforms.uEncase.value = k;
    this.encase.visible = k > 0.001;
  }


  /** An impact or a tickle: a wobble of `power` (1 = idle wobble, 3 = a hammer blow) toward `dir`. */
  kick(power: number, dir: number): void {
    this.event = { kind: 'wobble', t: 0, dir: dir || 1, amp: power };
    this.prevDrz = 0;
    this.squash = Math.min(1, this.squash + power * 0.12);
    this.nextEvent = 2.5;
  }

  update(dt: number, t: number, reducedMotion: boolean): void {
    this.uniforms.uTime.value = t;
    this.stepFrost(dt);
    this.time += dt * this.motion;
    t = this.time;
    dt *= this.motion;
    const I = E.idle;
    const m = reducedMotion ? 0.35 : 1;
    const breathe = Math.sin(t * 2.1) * I.breathe * m;
    let sy = 1 + breathe, sxz = 1 - breathe * 0.5;
    let y = Math.max(0, Math.sin(t * 1.3)) ** 2 * I.bounce * 0.4 * m;
    let rz = 0;
    let rx = 0;

    this.wobble = 0;
    this.nextEvent -= dt;
    if (!this.event && this.nextEvent <= 0 && this.shake < 0.05) {
      this.event = { kind: this.rand() < 0.62 ? 'wobble' : 'hop', t: 0, dir: this.rand() < 0.5 ? -1 : 1, amp: 1 };
      this.nextEvent = I.wobbleEvery[0] + this.rand() * (I.wobbleEvery[1] - I.wobbleEvery[0]);
    }
    if (this.event) {
      const ev = this.event;
      ev.t += dt;
      if (ev.kind === 'wobble') {
        const d = 0.95, tau = ev.t / d;
        const a = (I.wobbleDeg * Math.PI) / 180 * ev.amp;
        rz = ev.dir * a * Math.sin(Math.PI * 2 * 2.6 * tau) * (1 - tau) ** 2 * m;
        this.wobble = (1 - tau) * 1.2;
        rx = a * 0.25 * Math.sin(Math.PI * 2 * 1.3 * tau) * (1 - tau) * m;
        // Each swing peak is a knock of the base on the nest: dust on the side it tips to.
        const drz = rz - this.prevRz;
        if (drz * this.prevDrz < 0 && Math.abs(rz) > a * 0.25) this.onContact(Math.sign(rz) * -0.42, -Math.sign(rz), Math.min(1, Math.abs(rz) / a));
        this.prevDrz = drz;
        if (tau >= 1) this.event = null;
      } else {
        const d = 0.7, tau = ev.t / d;
        if (tau < 0.22) { const k = Math.sin((tau / 0.22) * Math.PI); sy -= 0.07 * k * m; sxz += 0.04 * k * m; }
        else if (tau < 0.72) { const k = (tau - 0.22) / 0.5; y += Math.sin(k * Math.PI) * I.bounce * 3.2 * m; sy += 0.03 * Math.sin(k * Math.PI) * m; sxz -= 0.015 * Math.sin(k * Math.PI) * m; }
        else {
          if (ev.t - dt < d * 0.72) this.onContact(0, 0, 1);
          const k = Math.sin(((tau - 0.72) / 0.28) * Math.PI); sy -= 0.05 * k * m; sxz += 0.03 * k * m;
        }
        if (tau >= 1) this.event = null;
      }
    }
    this.prevRz = rz;
    // Impact squash (decays) and continuous nervous shake.
    if (this.squash > 0) {
      sy -= this.squash * 0.09; sxz += this.squash * 0.05;
      this.squash = Math.max(0, this.squash - dt * 4);
    }
    if (this.shake > 0) {
      const k = this.shake;
      rz += (Math.sin(t * 47) * 0.6 + Math.sin(t * 31 + 1) * 0.4) * 0.05 * k;
      rx += Math.sin(t * 39 + 2) * 0.025 * k;
      y += Math.abs(Math.sin(t * 23)) * 0.04 * k;
    }
    this.root.position.y = CONFIG.pedestal.seatY + y + this.lift;
    this.pivot.rotation.set(rx, 0, rz);
    this.body.rotation.y = Math.sin(t * 0.45) * I.yaw * m;
    this.body.scale.set(sxz, sy, sxz * E.depthScale);
  }
}
