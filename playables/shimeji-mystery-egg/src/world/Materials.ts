/** Shared materials: one instance each, reused by every tool (fewer programs, fewer uploads). */
import { CanvasTexture, Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { canvas2d, rng } from '../core/geo.ts';

function woodTexture(): CanvasTexture {
  const [cv, g] = canvas2d(256, 64);
  const r = rng(9);
  g.fillStyle = '#b8743c';
  g.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 26; i++) {
    const y = r() * 64;
    g.strokeStyle = `rgba(${90 + r() * 40},${45 + r() * 20},${20},${0.25 + r() * 0.3})`;
    g.lineWidth = 1 + r() * 2.5;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 2.5);
    g.stroke();
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Rim (fresnel) term added to a lit material, for glassy and glossy edges. */
export function addRim(m: MeshStandardMaterial, color: number, strength: number, power = 2.5): void {
  const rim = new Color(color).multiplyScalar(strength);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRimC = { value: rim };
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform vec3 uRimC;\nvoid main() {')
      .replace('#include <opaque_fragment>', `float rf = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
outgoingLight += uRimC * (rf > 1e-4 ? pow(rf, ${power.toFixed(2)}) : 0.0);\n#include <opaque_fragment>`);
  };
}

let cache: ReturnType<typeof build> | null = null;

function build() {
  const wood = woodTexture();
  return {
    gold: new MeshStandardMaterial({ color: 0xf2b23e, metalness: 0.9, roughness: 0.26, envMapIntensity: 1.8 }),
    silver: new MeshStandardMaterial({ color: 0xe8ecf8, metalness: 0.85, roughness: 0.24, envMapIntensity: 3.2 }),
    purple: new MeshPhysicalMaterial({ color: 0x7a3ad6, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
    purpleDeep: new MeshPhysicalMaterial({ color: 0x3a1d74, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12 }),
    red: new MeshPhysicalMaterial({ color: 0xe0333b, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
    wood: new MeshStandardMaterial({ map: wood, color: 0xffffff, roughness: 0.62 }),
    rope: new MeshStandardMaterial({ color: 0xd9b27c, roughness: 0.85 }),
    white: new MeshPhysicalMaterial({ color: 0xfdfbff, roughness: 0.35, clearcoat: 0.4 }),
    satin: new MeshPhysicalMaterial({ color: 0x8e48e8, roughness: 0.4, sheen: 1, sheenColor: 0xe0b8ff, sheenRoughness: 0.35, side: DoubleSide }),
    glowStar: new MeshPhysicalMaterial({ color: 0xffe066, roughness: 0.25, clearcoat: 1, emissive: 0xffb72e, emissiveIntensity: 1.6 }),
    spark: new MeshStandardMaterial({ color: 0xfff1a0, emissive: 0xffc23a, emissiveIntensity: 6 }),
    feather: new MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, sheen: 0.35, sheenColor: 0xd8e6ff, sheenRoughness: 0.5, side: DoubleSide }),
    ice: new MeshPhysicalMaterial({
      color: 0xc9f1ff, roughness: 0.08, metalness: 0, transmission: 0.9, ior: 1.31, thickness: 0.55,
      attenuationColor: 0x6cc8ff, attenuationDistance: 0.9, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 1,
    }),
    iceLite: new MeshPhysicalMaterial({ color: 0x9fe3ff, roughness: 0.1, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false }),
    iceCore: new MeshStandardMaterial({ color: 0xe9fbff, emissive: 0x7fd8ff, emissiveIntensity: 0.35, transparent: true, opacity: 0.35, depthWrite: false }),
    snow: new MeshStandardMaterial({ color: 0xffffff, emissive: 0xcdeeff, emissiveIntensity: 0.6, roughness: 0.3 }),
    bubble: new MeshStandardMaterial({ color: 0xffffff, emissive: 0xc8f0ff, emissiveIntensity: 0.4, transparent: true, opacity: 0.55, depthWrite: false }),
  };
}

export function materials() {
  if (!cache) {
    cache = build();
    addRim(cache.iceLite, 0xe8fbff, 1.1, 2.2);
    addRim(cache.ice, 0xe8fbff, 0.5, 2.4);
    addRim(cache.purpleDeep, 0x9a6bff, 0.6, 3);
  }
  return cache;
}

export type Materials = ReturnType<typeof materials>;
