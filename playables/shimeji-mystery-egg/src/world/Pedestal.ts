/**
 * The magical pedestal: a gold plinth with warm lights, a ring of beveled stone blocks with
 * per-block tint, a recessed nest with a glowing energy ring, and a purple cloth banner that
 * lies on the top, rolls over the rounded edge and hangs with folds and a scalloped gold hem.
 * Static parts are merged per material to keep draw calls low.
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group,
  LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, RingGeometry, SRGBColorSpace, ShaderMaterial,
  Shape, TorusGeometry, Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG, PALETTE } from '../config/spec.ts';
import { canvas2d, extrude, rng, starShape, wrapToRevolution } from '../core/geo.ts';

const P = CONFIG.pedestal;
const BASE = 0.14;

function sectorShape(r0: number, r1: number, a0: number, a1: number): Shape {
  const s = new Shape();
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    if (i === 0) s.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    else s.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
  }
  for (let i = n; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / n;
    s.lineTo(Math.cos(a) * r0, Math.sin(a) * r0);
  }
  return s;
}

/** Non-indexed, no groups, only position/normal/uv (+ a flat vertex color when given). */
function clean(g: BufferGeometry, tint?: Color): BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') ng.deleteAttribute(k);
  ng.clearGroups();
  if (tint) {
    const n = ng.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = tint.r; c[i * 3 + 1] = tint.g; c[i * 3 + 2] = tint.b; }
    ng.setAttribute('color', new BufferAttribute(c, 3));
  }
  return ng;
}

function roundRect(w: number, h: number, r: number): Shape {
  const s = new Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r);
  s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r);
  s.quadraticCurveTo(-w, -h, -w + r, -h);
  return s;
}

/** Banner cloth: purple fabric with a gold border that follows the scalloped hem. */
function bannerTextures(): { map: CanvasTexture; metal: CanvasTexture } {
  const S = 512;
  const [cv, g] = canvas2d(S, S);
  const [mv, m] = canvas2d(S, S);
  const grad = g.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#6d30cf');
  grad.addColorStop(1, '#5320b0');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  // Woven texture: faint vertical and horizontal threads.
  for (let x = 0; x < S; x += 3) { g.fillStyle = `rgba(255,255,255,${0.02 + (x % 9 === 0 ? 0.02 : 0)})`; g.fillRect(x, 0, 1, S); }
  for (let y = 0; y < S; y += 4) { g.fillStyle = 'rgba(0,0,0,0.035)'; g.fillRect(0, y, S, 1); }
  m.fillStyle = '#000';
  m.fillRect(0, 0, S, S);
  const gold = g.createLinearGradient(0, 0, S, 0);
  gold.addColorStop(0, '#ffcf55'); gold.addColorStop(0.5, '#ffe08a'); gold.addColorStop(1, '#f0a52a');
  const band = (x: number, y: number, w: number, h: number) => {
    g.fillStyle = gold; g.fillRect(x, y, w, h);
    m.fillStyle = '#fff'; m.fillRect(x, y, w, h);
  };
  const bw = S * 0.075;
  band(0, 0, bw, S); band(S - bw, 0, bw, S); band(0, S * 0.9, S, S * 0.1);
  // Inner thin gold piping.
  g.strokeStyle = 'rgba(255,214,110,0.9)'; g.lineWidth = 3;
  g.strokeRect(bw + 10, -10, S - 2 * bw - 20, S * 0.9 - 4);
  const map = new CanvasTexture(cv);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return { map, metal: new CanvasTexture(mv) };
}

/** Nest floor stone: a light grey-lavender marble, clearly distinct from the purple floor tiles
 *  so the nest reads as a solid slab once the egg is gone. The lathe's v axis follows the
 *  profile radius, so the radial polish bands fall where the slab meets the seat rim. */
function nestTexture(): CanvasTexture {
  const S = 512;
  const [cv, g] = canvas2d(S, S);
  const r = rng(31);
  const grad = g.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#cfc6e2');
  grad.addColorStop(0.5, '#bfb4d8');
  grad.addColorStop(1, '#a99dc6');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  // Marble veins, drifting mostly around the circumference (u axis).
  for (let k = 0; k < 26; k++) {
    const light = r() < 0.45;
    g.strokeStyle = light ? 'rgba(240,236,252,0.30)' : 'rgba(112,94,150,0.22)';
    g.lineWidth = 0.8 + r() * 1.6;
    g.beginPath();
    let x = r() * S, y = r() * S;
    g.moveTo(x, y);
    for (let q = 0; q < 7; q++) { x += 24 + r() * 42; y += (r() - 0.5) * 30; g.lineTo(x, y); }
    g.stroke();
  }
  // Speckle.
  for (let k = 0; k < 900; k++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(80,60,120,0.05)';
    g.fillRect(r() * S, r() * S, 1.6, 1.6);
  }
  // Radial polish bands (v axis = radius on the lathe): soft darkening toward the rim.
  const shade = g.createLinearGradient(0, 0, 0, S);
  shade.addColorStop(0, 'rgba(255,255,255,0.10)');
  shade.addColorStop(0.75, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(60,40,100,0.28)');
  g.fillStyle = shade;
  g.fillRect(0, 0, S, S);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The draped banner as a grid surface: top strip, the roll over the edge, the hanging part. */
function bannerGeometry(): BufferGeometry {
  const R = P.radius, top = P.topY;
  const NS = 28, NT = 36;
  const A0 = 0.42, A1 = 0.52; // half-angle at the top and at the hem
  const rIn = R - 0.36, rc = 0.075; // inner start, edge roll radius
  const cr = R - rc + 0.012, cy = top - rc + 0.012; // roll center
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= NS; i++) {
    const s = (i / NS) * 2 - 1;
    const hem = 0.08 + 0.05 * (1 - Math.cos(Math.PI * s * 2.5)) * 0.5 + 0.06 * Math.abs(s);
    const L1 = cr - rIn, L2 = (Math.PI / 2) * rc, L3 = cy - hem;
    const L = L1 + L2 + L3;
    for (let j = 0; j <= NT; j++) {
      const t = j / NT;
      const d = t * L;
      let r: number, y: number;
      if (d <= L1) { r = rIn + d; y = top + 0.012; }
      else if (d <= L1 + L2) { const a = (d - L1) / rc; r = cr + Math.sin(a) * rc; y = cy + Math.cos(a) * rc; }
      else { r = cr + rc; y = cy - (d - L1 - L2); }
      const hang = Math.max(0, (d - L1 - L2) / L3);
      r += 0.014 * Math.sin(s * Math.PI * 3.5 + 0.6) * hang * hang + 0.004;
      // Flare out over the plinth lip.
      if (y < BASE + 0.03) r += (BASE + 0.03 - y) * 1.3;
      const th = s * (A0 + (A1 - A0) * hang);
      pos.push(Math.sin(th) * r, y, Math.cos(th) * r);
      uv.push((s + 1) / 2, 1 - t);
    }
  }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) {
    const a = i * (NT + 1) + j, b = a + NT + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class Pedestal {
  readonly root = new Group();
  readonly ringMaterial: ShaderMaterial;
  private beamMaterial: ShaderMaterial;
  private coreBeamMaterial: ShaderMaterial;
  private beamGroup = new Group();
  private waveMaterial: ShaderMaterial;
  private waveMesh: Mesh;
  private lightMaterial: MeshStandardMaterial;
  private ringCore: MeshStandardMaterial;

  constructor() {
    const stone = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.66, metalness: 0.0 });
    const gold = new MeshStandardMaterial({ color: 0xd39532, metalness: 0.8, roughness: 0.38 });
    this.lightMaterial = new MeshStandardMaterial({ color: 0xffe3a0, emissive: 0xffb840, emissiveIntensity: 4.2, roughness: 0.3 });
    this.ringCore = new MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffa83a, emissiveIntensity: 5.5, roughness: 0.3 });

    const R = P.radius, top = P.topY, base = BASE;
    const rand = rng(5);
    const stoneA = new Color(PALETTE.stone), stoneB = new Color(PALETTE.stoneDark);

    // Gold plinth.
    const plinth = new LatheGeometry([
      new Vector2(0, 0), new Vector2(R + 0.07, 0), new Vector2(R + 0.11, 0.025), new Vector2(R + 0.115, 0.08),
      new Vector2(R + 0.09, 0.125), new Vector2(R + 0.04, base), new Vector2(R - 0.1, base),
    ], 80);

    // Stone blocks with a slight per-block tint and rounded bevels.
    const blocks: BufferGeometry[] = [];
    const n = P.blocks, gap = P.blockGap;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + gap / 2 + Math.PI / n;
      const a1 = ((i + 1) / n) * Math.PI * 2 - gap / 2 + Math.PI / n;
      const bev = 0.075;
      const g = extrude(sectorShape(P.innerRadius + bev, R - bev, a0, a1), {
        depth: top - base - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 2,
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, base + bev, 0);
      blocks.push(clean(g, stoneA.clone().lerp(stoneB, 0.15 + rand() * 0.35)));
    }

    // Nest: the recessed floor inside the blocks, with a raised seat for the egg.
    // Profile runs from the rim inward: LatheGeometry faces point to the left of the profile
    // direction, so center-outward would face down and be culled (the nest looked see-through).
    const nest = new LatheGeometry([
      new Vector2(P.innerRadius + 0.02, top - 0.2), new Vector2(P.innerRadius + 0.02, top - 0.085),
      new Vector2(0.84, top - 0.085), new Vector2(0.78, top - 0.07), new Vector2(0.72, top - 0.09), new Vector2(0, top - 0.09),
    ], 72);

    const trims: BufferGeometry[] = [
      new TorusGeometry(P.innerRadius + 0.01, 0.028, 10, 96).rotateX(Math.PI / 2).translate(0, top - 0.02, 0),
      new TorusGeometry(R - 0.01, 0.024, 10, 96).rotateX(Math.PI / 2).translate(0, base + 0.01, 0),
      new TorusGeometry(0.78, 0.02, 8, 64).rotateX(Math.PI / 2).translate(0, top - 0.07, 0),
    ];
    // Banner star, on the hanging part of the cloth.
    trims.push(wrapToRevolution(
      extrude(starShape(0.12, 0.46), { depth: 0.02, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.016, bevelSegments: 4 }),
      { r: () => R + 0.036, dr: () => 0 }, top - 0.21, 0,
    ));

    // Warm lights on the plinth, two per side, clear of the banner.
    const lights: BufferGeometry[] = [];
    const cyl = { r: () => R + 0.115, dr: () => 0 };
    for (const th of [-2.05, -1.05, 1.05, 2.05, Math.PI]) {
      const g = extrude(roundRect(0.13, 0.03, 0.025), { depth: 0.01, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
      lights.push(clean(wrapToRevolution(g, cyl, 0.075, -0.005, th)));
    }

    const { map, metal } = bannerTextures();
    const cloth = new MeshPhysicalMaterial({
      map, metalnessMap: metal, metalness: 1, roughness: 0.55, side: DoubleSide,
      sheen: 0.6, sheenColor: 0xc994ff, sheenRoughness: 0.5,
    });
    const banner = new Mesh(bannerGeometry(), cloth);

    const stoneMesh = new Mesh(mergeGeometries(blocks), stone);
    // The nest slab is its own mesh: mapped marble, so it reads as solid stone once the egg is gone.
    const nestMesh = new Mesh(clean(nest), new MeshStandardMaterial({ map: nestTexture(), roughness: 0.62, metalness: 0.0 }));
    const plinthMesh = new Mesh(clean(plinth), gold);
    const goldMesh = new Mesh(mergeGeometries(trims.map((g) => clean(g))), gold);
    const lightMesh = new Mesh(mergeGeometries(lights), this.lightMaterial);

    // Energy ring: an emissive core torus plus a tinting halo with a pulse shader.
    const ringTorus = new Mesh(new TorusGeometry(P.ringRadius, 0.026, 10, 120).rotateX(Math.PI / 2).translate(0, top - 0.075, 0), this.ringCore);
    this.ringMaterial = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uColor: { value: new Color(0xffa42a) }, uColor2: { value: new Color(PALETTE.magicPink) } },
      vertexShader: /* glsl */ `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uPower; uniform vec3 uColor; uniform vec3 uColor2; varying vec3 vP;
        void main(){
          float r = length(vP.xz);
          float a = atan(vP.z, vP.x);
          // x * x, not pow(x, 2.0): pow of a negative base is undefined in GLSL (NaN on some GPUs).
          float dr = r - ${P.ringRadius.toFixed(3)};
          float band = exp(-(dr * dr) / 0.0036);
          float wide = exp(-(dr * dr) / 0.04) * 0.4;
          float runes = 0.55 + 0.45 * sin(a * 18.0 - uTime * 2.2);
          float pulse = 0.78 + 0.22 * sin(uTime * 2.4);
          vec3 col = mix(uColor, uColor2, 0.2 + 0.2 * sin(a * 3.0 + uTime));
          float k = (band * (0.7 + 0.3 * runes) + wide) * pulse * uPower;
          gl_FragColor = vec4(col * (1.2 + band * band * pulse * uPower * 2.2), clamp(k * 0.9, 0.0, 0.95));
        }`,
    });
    const halo = new Mesh(new RingGeometry(P.ringRadius - 0.3, P.ringRadius + 0.3, 128, 1).rotateX(-Math.PI / 2).translate(0, top - 0.08, 0), this.ringMaterial);
    halo.renderOrder = 2;

    // 3D volumetric light column rising out of the golden pedestal ring during hatch reveal.
    // HDR color values feed UnrealBloomPass directly for soft, cinematic volumetric bloom.
    const beamH = 4.9;
    const beamVert = /* glsl */ `
      varying vec2 vUv; varying vec3 vNv;
      void main(){
        vUv = uv;
        vNv = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`;
    const outerGeo = new CylinderGeometry(P.ringRadius * 1.48, P.ringRadius * 0.94, beamH, 48, 1, true);
    outerGeo.translate(0, top - 0.08 + beamH * 0.5, 0);
    this.beamMaterial = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
      vertexShader: beamVert,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uLevel; varying vec2 vUv; varying vec3 vNv;
        void main(){
          float y = clamp(vUv.y, 0.0, 1.0);
          float edge = abs(clamp(vNv.z, -1.0, 1.0));
          edge = edge * edge;
          float vFade = smoothstep(0.0, 0.08, y) * smoothstep(1.0, 0.06, y);
          float silk = 0.68 + 0.20 * sin(vUv.x * 18.8495 - uTime * 0.85) + 0.12 * sin(vUv.x * 31.4159 + uTime * 0.55);
          float baseGlow = smoothstep(0.36, 0.0, y) * 0.85;
          vec3 col = mix(vec3(2.15, 1.72, 0.96), vec3(1.35, 1.15, 2.05), y * 0.72);
          float k = (vFade * silk + baseGlow * edge) * edge * uLevel * 0.52;
          gl_FragColor = vec4(col * k, clamp(k, 0.0, 0.92));
        }`,
    });
    const coreGeo = new CylinderGeometry(P.ringRadius * 0.66, P.ringRadius * 0.44, beamH * 0.92, 36, 1, true);
    coreGeo.translate(0, top - 0.06 + beamH * 0.46, 0);
    this.coreBeamMaterial = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
      vertexShader: beamVert,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uLevel; varying vec2 vUv; varying vec3 vNv;
        void main(){
          float y = clamp(vUv.y, 0.0, 1.0);
          float edge = abs(clamp(vNv.z, -1.0, 1.0));
          edge = edge * edge * edge;
          float vFade = smoothstep(0.0, 0.05, y) * smoothstep(0.95, 0.04, y);
          float shimmer = 0.84 + 0.16 * sin(vUv.x * 12.5664 + uTime * 1.1);
          vec3 col = mix(vec3(3.1, 2.65, 1.65), vec3(2.0, 1.85, 2.5), y * 0.6);
          float k = vFade * shimmer * edge * uLevel * 0.58;
          gl_FragColor = vec4(col * k, clamp(k, 0.0, 0.95));
        }`,
    });
    const outerMesh = new Mesh(outerGeo, this.beamMaterial);
    const coreMesh = new Mesh(coreGeo, this.coreBeamMaterial);
    outerMesh.renderOrder = 3;
    coreMesh.renderOrder = 4;
    this.beamGroup.add(outerMesh, coreMesh);
    this.beamGroup.visible = false;

    // 3D ground light ripple lying physically in the XZ plane on the pedestal top.
    const waveGeo = new RingGeometry(0.76, 1.0, 64, 1).rotateX(-Math.PI / 2);
    this.waveMaterial = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { uAlpha: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha; varying vec2 vP;
        void main(){
          float r = length(vP);
          float band = smoothstep(0.76, 0.93, r) * smoothstep(1.0, 0.94, r);
          vec3 col = vec3(2.8, 2.3, 1.35);
          float a = band * uAlpha;
          gl_FragColor = vec4(col * a, clamp(a, 0.0, 0.95));
        }`,
    });
    this.waveMesh = new Mesh(waveGeo, this.waveMaterial);
    this.waveMesh.position.y = top - 0.04;
    this.waveMesh.visible = false;
    this.waveMesh.renderOrder = 4;

    for (const m of [stoneMesh, nestMesh, plinthMesh, goldMesh, banner]) { m.castShadow = true; m.receiveShadow = true; }
    this.root.add(plinthMesh, stoneMesh, nestMesh, goldMesh, lightMesh, banner, ringTorus, halo, this.beamGroup, this.waveMesh);
  }

  private beamLevel = 0;

  /** Set the 3D reveal light column intensity (0 = off, ~1.65 = burst peak, ~0.63 = soft hero backlight). */
  setBeam(level: number): void {
    this.beamLevel = Math.max(0, level);
    this.beamMaterial.uniforms.uLevel.value = this.beamLevel;
    this.coreBeamMaterial.uniforms.uLevel.value = this.beamLevel;
    this.beamGroup.visible = this.beamLevel > 0.004;
  }

  /** Animate the 3D ground light ripple on the pedestal (progress 0..1; <=0 or >=1 hides it). */
  setWave(k: number): void {
    if (k <= 0.001 || k >= 0.999) {
      this.waveMesh.visible = false;
      this.waveMaterial.uniforms.uAlpha.value = 0;
      return;
    }
    this.waveMesh.visible = true;
    const s = 0.9 + k * 2.9;
    this.waveMesh.scale.set(s, 1, s);
    const fade = (1 - k) * (1 - k);
    this.waveMaterial.uniforms.uAlpha.value = fade * 0.95;
  }

  update(t: number): void {
    this.ringMaterial.uniforms.uTime.value = t;
    this.beamMaterial.uniforms.uTime.value = t;
    this.coreBeamMaterial.uniforms.uTime.value = t;
    if (this.beamLevel > 0.004) {
      const breathe = this.beamLevel * (0.94 + 0.08 * Math.sin(t * 2.3));
      this.beamMaterial.uniforms.uLevel.value = breathe;
      this.coreBeamMaterial.uniforms.uLevel.value = breathe;
    }
    const p = 0.85 + 0.15 * Math.sin(t * 2.4);
    this.ringCore.emissiveIntensity = 5.5 * p * this.ringMaterial.uniforms.uPower.value;
    this.lightMaterial.emissiveIntensity = 4.0 + 0.5 * Math.sin(t * 1.7 + 1);
  }
}

/**
 * Height of the pedestal's top surface at world (x, z), for resting tools on it. The pedestal
 * is radially symmetric, so the surface is a piecewise profile in radius matching the nest
 * lathe and the rim blocks: the flat nest floor, the raised seat ring, the outer nest floor,
 * then the rim blocks at topY, then the plinth flare, then the floor.
 */
export function pedestalSurfaceY(x: number, z: number): number {
  const P = CONFIG.pedestal;
  const r = Math.hypot(x, z), top = P.topY;
  if (r < 0.72) return top - 0.09;
  if (r < 0.78) return top - 0.09 + ((r - 0.72) / 0.06) * 0.02;
  if (r < 0.84) return top - 0.07 - ((r - 0.78) / 0.06) * 0.015;
  if (r < P.innerRadius + 0.02) return top - 0.085;
  if (r < P.radius - 0.08) return top;
  if (r < P.radius + 0.12) return 0.1;
  return 0;
}
