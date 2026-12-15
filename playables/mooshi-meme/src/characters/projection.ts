/**
 * Triplanar projection of the reference turnaround textures onto the sculpt.
 *
 * The mesh has no UVs and does not need any: the three cut-outs ARE orthographic renders
 * along the same axes. In the fragment shader the surface point (in bind pose, so the
 * texture sticks to the skin like a tattoo during animation) is projected onto the front
 * or back view by |normal.z| and onto the side view by |normal.x|, weighted smoothly.
 * Points whose normal is mostly vertical sample the top/bottom edge pixels of the views —
 * fur colours continue there, which reads fine on vinyl-toy sculpts.
 *
 * Calibration: content rows [y0,y1] of every view span the sculpt's height [0,H] (they were
 * extracted on one shared scale). Front view: image columns grow with +x as seen by the
 * viewer. Back view: mirrored. Side view: the nose (max z) sits at the content's left edge.
 */
import { Box3, MeshPhysicalMaterial, SRGBColorSpace, TextureLoader, Vector4 } from 'three';
import { REFS, REF_IMG } from './refs.ts';

const loader = new TextureLoader();
const texCache = new Map<string, ReturnType<typeof loader.load>>();
function tex(url: string) {
  let t = texCache.get(url);
  if (!t) {
    t = loader.load(url);
    t.colorSpace = SRGBColorSpace;
    t.flipY = true;
    texCache.set(url, t);
  }
  return t;
}

export function projectionUniforms(id: keyof typeof REFS, bb: Box3) {
  const H = bb.max.y - bb.min.y;
  const noseZ = bb.max.z;
  const out: Record<string, { value: number[] }> = {};
  const affs: Record<string, number[]> = {};
  for (const view of ['front', 'side', 'back'] as const) {
    const r = REFS[id][view];
    const upr = H / (r.y1 - r.y0); // model units per texture pixel
    const kv = 1 / (upr * r.h);
    const offV = 1 - r.y1 / r.h - bb.min.y * kv;
    let ku: number, offU: number;
    if (view === 'front') {
      // Measured on the textures: the face centre sits within 1.5 px of the texture centre
      // for all three characters, and unlike the bbox centre the tail cannot skew it.
      ku = 1 / (upr * r.w);
      offU = 0.5;
    } else if (view === 'back') {
      ku = -1 / (upr * r.w);
      offU = 0.5;
    } else {
      // u from z: nose (max z) at the content left edge column x0.
      ku = -1 / (upr * r.w);
      offU = (r.x0 + noseZ / upr) / r.w;
    }
    affs[view] = [ku, offU, kv, offV];
  }
  out.uAffF = { value: affs.front };
  out.uAffB = { value: affs.back };
  out.uAffS = { value: affs.side };
  return out;
}

/** Replace a material's diffuse with the triplanar-projected reference textures. */
export function applyProjection(mat: MeshPhysicalMaterial, id: keyof typeof REFS, bb: Box3): void {
  const imgs = REF_IMG[id];
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTexF = { value: tex(imgs.front) };
    shader.uniforms.uTexB = { value: tex(imgs.back) };
    shader.uniforms.uTexS = { value: tex(imgs.side) };
    const aff = projectionUniforms(id, bb);
    for (const [u, key] of [['uAffF', 'uAffF'], ['uAffB', 'uAffB'], ['uAffS', 'uAffS']] as const) {
      const a = aff[key].value;
      shader.uniforms[u] = { value: new Vector4(a[0], a[1], a[2], a[3]) };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vProjPos;\nvarying vec3 vProjNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvProjPos = position;\nvProjNormal = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vProjPos;
varying vec3 vProjNormal;
uniform sampler2D uTexF;
uniform sampler2D uTexB;
uniform sampler2D uTexS;
uniform vec4 uAffF;
uniform vec4 uAffB;
uniform vec4 uAffS;`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( diffuse, opacity );
{
  vec3 bn = normalize(vProjNormal);
  vec2 uvF = vec2(vProjPos.x * uAffF.x + uAffF.y, vProjPos.y * uAffF.z + uAffF.w);
  vec2 uvB = vec2(vProjPos.x * uAffB.x + uAffB.y, vProjPos.y * uAffB.z + uAffB.w);
  vec2 uvS = vec2(vProjPos.z * uAffS.x + uAffS.y, vProjPos.y * uAffS.z + uAffS.w);
  vec3 cF = texture2D(uTexF, uvF).rgb;
  vec3 cB = texture2D(uTexB, uvB).rgb;
  vec3 cS = texture2D(uTexS, uvS).rgb;
  float wf = max(bn.z, 0.0); wf *= wf;
  float wb = max(-bn.z, 0.0); wb *= wb;
  float ws = abs(bn.x); ws *= ws;
  diffuseColor.rgb = (cF * wf + cB * wb + cS * ws) / (wf + wb + ws + 1e-4);
}`);
  };
  mat.needsUpdate = true;
}
