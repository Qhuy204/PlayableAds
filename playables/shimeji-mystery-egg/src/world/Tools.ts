/**
 * The six tools, all procedural three.js geometry with beveled edges and shared materials.
 * Convention: each tool's origin is its pivot (handle grip for swung tools, center for the
 * bomb and the ice), +Y is "up the handle", the decorated side faces +Z.
 * `contact` is the local point that touches the egg; `update(t)` runs idle details (spark, glow).
 */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, Group, InstancedMesh, LatheGeometry,
  Matrix4, Mesh, Quaternion, Shape, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, TubeGeometry,
  Vector2, Vector3, AdditiveBlending, type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas2d, extrude, rng, starFrameShape, starShape, wrapToRevolution } from '../core/geo.ts';
import { materials } from './Materials.ts';

import type { ToolId } from '../config/tools.ts';
export { TOOL_ORDER, type ToolId } from '../config/tools.ts';

export interface Tool {
  id: ToolId;
  root: Group;
  contact: Vector3;
  /** Effect anchor in tool space: the bomb's fuse tip, the wand's star. */
  emitter?: Vector3;
  update(t: number): void;
}

const lathe = (pts: [number, number][], seg = 20) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg);

function mesh(geo: BufferGeometry, mat: Material, shadow = true): Mesh {
  const m = new Mesh(geo, mat);
  m.castShadow = shadow;
  return m;
}

/** Merge parts that share one material (drops attributes they do not all have). */
function merged(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
    n.clearGroups();
    return n;
  }));
}

let glowTex: CanvasTexture | null = null;
function glowSprite(color: number, size: number): Sprite {
  if (!glowTex) {
    const [cv, g] = canvas2d(128, 128);
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    glowTex = new CanvasTexture(cv);
    glowTex.colorSpace = SRGBColorSpace;
  }
  const s = new Sprite(new SpriteMaterial({ map: glowTex, color, blending: AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size);
  return s;
}

// ------------------------------------------------------------------------------------ hammer
function hammer(): Tool {
  const M = materials();
  const root = new Group();
  // Handle: rounded, slightly tapered, a gold collar and a gold end cap.
  const handle = lathe([[0, -0.02], [0.05, -0.02], [0.062, 0.02], [0.064, 0.4], [0.06, 0.9], [0.058, 1.08], [0, 1.08]], 16);
  const cap = lathe([[0, -0.13], [0.05, -0.125], [0.085, -0.095], [0.095, -0.05], [0.09, -0.01], [0.07, 0.01], [0, 0.01]], 16);
  const collar = lathe([[0, 0.96], [0.078, 0.96], [0.09, 0.975], [0.09, 1.02], [0.078, 1.035], [0, 1.035]], 16);
  // Head: purple barrel along X with silver striking faces, gold bands and a gold star.
  const L = 0.42, R = 0.26;
  const body = lathe([[0, -L], [0.2, -L], [0.245, -L + 0.02], [R, -L + 0.06], [R + 0.012, 0], [R, L - 0.06], [0.245, L - 0.02], [0.2, L], [0, L]], 28);
  const face = (s: number) => lathe([[0, L], [0.225, L], [0.232, L + 0.03], [0.222, L + 0.075], [0.19, L + 0.1], [0.11, L + 0.112], [0, L + 0.114]], 28)
    .scale(1, s, 1);
  const bands = [-0.27, 0.27].map((y) => new TorusGeometry(R + 0.008, 0.026, 6, 28).rotateX(Math.PI / 2).translate(0, y, 0));
  const star = wrapToRevolution(
    extrude(starFrameShape(0.16, 0.46, 0.035), { depth: 0.02, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.014, bevelSegments: 3, curveSegments: 3 }).rotateZ(-Math.PI / 2),
    { r: () => R + 0.008, dr: () => 0 }, 0, 0,
  );
  const starCore = wrapToRevolution(
    extrude(starShape(0.12, 0.46), { depth: 0.015, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.012, bevelSegments: 3, curveSegments: 3 }).rotateZ(-Math.PI / 2),
    { r: () => R + 0.008, dr: () => 0 }, 0, -0.01,
  );
  const head = new Group();
  head.add(mesh(body, M.purple), mesh(merged([face(1), face(-1)]), M.silver), mesh(merged([...bands, star]), M.gold), mesh(starCore, M.glowStar));
  // A second star on the back face of the barrel.
  const back = mesh(starCore.clone().rotateY(Math.PI), M.glowStar);
  head.add(back, mesh(star.clone().rotateY(Math.PI), M.gold));
  head.rotation.z = Math.PI / 2;
  head.position.y = 1.2;
  root.add(mesh(handle, M.purple), mesh(merged([cap, collar]), M.gold), head);
  return { id: 'hammer', root, contact: new Vector3(-L - 0.11, 1.2, 0), update: () => {} };
}

// --------------------------------------------------------------------------------------- axe
function axe(): Tool {
  const M = materials();
  const root = new Group();
  const handle = lathe([[0, -0.06], [0.05, -0.06], [0.078, -0.03], [0.08, 0.02], [0.062, 0.07], [0.058, 0.6], [0.054, 1.32], [0, 1.32]], 16);
  const goldBands = [0.1, 0.98].map((y) => lathe([[0, y - 0.03], [0.066, y - 0.03], [0.072, y - 0.015], [0.072, y + 0.015], [0.066, y + 0.03], [0, y + 0.03]], 24));
  // Red cord wrapped around the grip and below the head.
  const wrap = (y0: number, y1: number, turns: number) => {
    const pts: Vector3[] = [];
    for (let i = 0; i <= turns * 16; i++) {
      const k = i / (turns * 16), a = k * turns * Math.PI * 2;
      pts.push(new Vector3(Math.cos(a) * 0.064, y0 + (y1 - y0) * k, Math.sin(a) * 0.064));
    }
    return new TubeGeometry(new CatmullRomCurve3(pts), turns * 14, 0.017, 5, false);
  };
  // Head block and the curved blade.
  const block = new RoundedBoxGeometry(0.2, 0.34, 0.16, 3, 0.045).translate(0.02, 1.22, 0);
  const s = new Shape();
  s.moveTo(0.1, 0.12);
  s.quadraticCurveTo(0.3, 0.18, 0.44, 0.38);
  s.quadraticCurveTo(0.83, 0.02, 0.46, -0.42);
  s.quadraticCurveTo(0.3, -0.2, 0.1, -0.14);
  s.closePath();
  const blade = extrude(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.028, bevelSegments: 4, curveSegments: 16 })
    .translate(0, 1.22, -0.0175);
  // A thin brighter cutting edge.
  const e = new Shape();
  e.moveTo(0.44, 0.38);
  e.quadraticCurveTo(0.83, 0.02, 0.46, -0.42);
  e.quadraticCurveTo(0.72, 0.0, 0.44, 0.38);
  const edge = extrude(e, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.034, bevelSize: 0.008, bevelSegments: 2, curveSegments: 16 }).translate(0, 1.22, -0.002);
  const rivets = [0.1, -0.06].map((y) => new SphereGeometry(0.028, 12, 8).scale(1, 1, 0.5).translate(0.04, 1.22 + y, 0.085));
  root.add(
    mesh(handle, M.wood), mesh(merged([...goldBands, ...rivets]), M.gold), mesh(merged([wrap(0.2, 0.62, 6), wrap(1.0, 1.08, 2)]), M.red),
    mesh(block, M.red), mesh(blade, M.silver), mesh(edge, M.white),
  );
  return { id: 'axe', root, contact: new Vector3(0.62, 1.2, 0), update: () => {} };
}

// -------------------------------------------------------------------------------------- bomb
function skullShape(): Shape {
  const s = new Shape();
  // Cranium and jaw as one rounded outline, with eyes and a nose cut out.
  s.moveTo(0, 0.2);
  s.bezierCurveTo(0.15, 0.2, 0.19, 0.08, 0.17, -0.01);
  s.bezierCurveTo(0.16, -0.06, 0.11, -0.07, 0.1, -0.1);
  s.lineTo(0.1, -0.16);
  s.quadraticCurveTo(0.1, -0.19, 0.07, -0.19);
  s.lineTo(-0.07, -0.19);
  s.quadraticCurveTo(-0.1, -0.19, -0.1, -0.16);
  s.lineTo(-0.1, -0.1);
  s.bezierCurveTo(-0.11, -0.07, -0.16, -0.06, -0.17, -0.01);
  s.bezierCurveTo(-0.19, 0.08, -0.15, 0.2, 0, 0.2);
  const hole = (cx: number, cy: number, rx: number, ry: number) => {
    const h = new Shape();
    h.absellipse(cx, cy, rx, ry, 0, Math.PI * 2, true, 0);
    s.holes.push(h);
  };
  hole(-0.07, 0.02, 0.05, 0.055);
  hole(0.07, 0.02, 0.05, 0.055);
  const nose = new Shape();
  nose.moveTo(0, -0.03); nose.lineTo(0.022, -0.075); nose.lineTo(-0.022, -0.075); nose.closePath();
  s.holes.push(nose);
  return s;
}

function bomb(): Tool {
  const M = materials();
  const root = new Group();
  const R = 0.42;
  const sphere = { r: (y: number) => Math.sqrt(Math.max(R * R - y * y, 1e-4)), dr: (y: number) => -y / Math.sqrt(Math.max(R * R - y * y, 1e-4)) };
  const body = new SphereGeometry(R, 32, 20);
  const skull = wrapToRevolution(extrude(skullShape(), { depth: 0.008, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2, curveSegments: 6 }), sphere, -0.02, -0.004);
  const cap = lathe([[0, R - 0.04], [0.12, R - 0.04], [0.135, R - 0.02], [0.135, R + 0.07], [0.12, R + 0.09], [0.07, R + 0.095], [0, R + 0.095]], 16);
  const capRing = new TorusGeometry(0.135, 0.018, 8, 32).rotateX(Math.PI / 2).translate(0, R + 0.0, 0);
  const fuseCurve = new CatmullRomCurve3([
    new Vector3(0, R + 0.08, 0), new Vector3(0.02, R + 0.18, 0.01), new Vector3(0.08, R + 0.26, 0.02), new Vector3(0.17, R + 0.29, 0.02), new Vector3(0.23, R + 0.25, 0.01),
  ]);
  const fuse = new TubeGeometry(fuseCurve, 32, 0.026, 8, false);
  const tip = fuseCurve.getPoint(1);
  const spark = mesh(extrude(starShape(0.075, 0.42), { depth: 0.015, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 3 }).translate(0, 0, -0.007), M.spark, false);
  spark.position.copy(tip);
  const glow = glowSprite(0xffb340, 0.5);
  glow.position.copy(tip);
  root.add(mesh(body, M.purpleDeep), mesh(skull, M.white), mesh(merged([cap, capRing]), M.silver), mesh(fuse, M.rope), spark, glow);
  return {
    id: 'bomb', root, contact: new Vector3(0, -R, 0), emitter: tip.clone(),
    update: (t) => {
      const f = 0.75 + 0.25 * Math.sin(t * 31) * Math.sin(t * 17 + 1);
      spark.rotation.z = t * 4;
      spark.scale.setScalar(0.85 + 0.3 * f);
      glow.scale.setScalar(0.38 + 0.2 * f);
    },
  };
}

// -------------------------------------------------------------------------------------- wand
function wingShape(): Shape {
  // A small feathered wing with three scallops, root at the origin, pointing +X.
  const s = new Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.08, 0.16, 0.26, 0.2, 0.34, 0.14);
  s.quadraticCurveTo(0.3, 0.09, 0.32, 0.06);
  s.quadraticCurveTo(0.26, 0.03, 0.27, -0.01);
  s.quadraticCurveTo(0.19, -0.02, 0.18, -0.06);
  s.quadraticCurveTo(0.08, -0.06, 0, 0);
  return s;
}

function wand(): Tool {
  const M = materials();
  const root = new Group();
  const handle = lathe([[0, 0], [0.046, 0], [0.05, 0.03], [0.047, 0.5], [0.042, 0.98], [0, 0.98]], 14);
  const bands = [0.18, 0.5, 0.92].map((y) => lathe([[0, y - 0.025], [0.056, y - 0.025], [0.062, y], [0.056, y + 0.025], [0, y + 0.025]], 20));
  const knob = new SphereGeometry(0.075, 20, 14).translate(0, -0.04, 0);
  const tipBall = new SphereGeometry(0.03, 12, 8).translate(0, -0.125, 0);
  const sy = 1.28;
  const frame = extrude(starFrameShape(0.32, 0.46, 0.065), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.03, bevelSegments: 3, curveSegments: 3 }).translate(0, sy, -0.025);
  const core = extrude(starShape(0.25, 0.455), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.025, bevelSegments: 3, curveSegments: 3 }).translate(0, sy, -0.015);
  const wingGeo = extrude(wingShape(), { depth: 0.015, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 6 });
  const wings = [1, -1].map((s) => {
    const w = mesh(wingGeo, M.white);
    w.scale.set(s * 1.25, 1.25, 1);
    w.position.set(s * 0.1, sy - 0.18, -0.05);
    w.rotation.set(0, -s * 0.35, s * 0.25);
    return w;
  });
  // Ribbon bow at the star's base: two loops, a knot and two tails.
  const bow = new Group();
  for (const s of [1, -1]) {
    const loop = new Mesh(new TorusGeometry(0.075, 0.026, 8, 24).scale(1.25, 0.75, 0.5), M.satin);
    loop.position.set(s * 0.085, 0, 0);
    loop.rotation.z = s * 0.35;
    const ts = new Shape();
    ts.moveTo(0, 0); ts.lineTo(0.05, 0); ts.lineTo(0.075, -0.16); ts.lineTo(0.045, -0.13); ts.lineTo(0.02, -0.17); ts.closePath();
    const tail = new Mesh(extrude(ts, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 }), M.satin);
    tail.scale.x = s;
    tail.position.set(s * 0.005, -0.02, 0.01);
    bow.add(loop, tail);
  }
  bow.add(new Mesh(new SphereGeometry(0.04, 14, 10).scale(1, 0.9, 0.7), M.satin));
  bow.position.set(0, 0.99, 0.03);
  const glow = glowSprite(0xffd56a, 0.9);
  glow.position.set(0, sy, 0.08);
  const coreMesh = mesh(core, M.glowStar);
  root.add(mesh(handle, M.purple), mesh(merged([...bands, knob, tipBall, frame]), M.gold), coreMesh, ...wings, bow, glow);
  return {
    id: 'wand', root, contact: new Vector3(0, sy, 0), emitter: new Vector3(0, sy, 0.05),
    update: (t) => {
      glow.scale.setScalar(0.75 + 0.12 * Math.sin(t * 3));
      wings[0].rotation.y = -0.35 - 0.12 * Math.sin(t * 5);
      wings[1].rotation.y = 0.35 + 0.12 * Math.sin(t * 5);
    },
  };
}

// ----------------------------------------------------------------------------------- feather
function feather(): Tool {
  const M = materials();
  const root = new Group();
  const r = rng(17);
  const spine = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(-0.03, 0.4, 0.02), new Vector3(0.02, 0.85, 0.05), new Vector3(0.14, 1.3, 0.02), new Vector3(0.26, 1.55, -0.04)]);
  // Vane: a grid across the spine. Width rises then tapers; the edge is notched into barbs that
  // sweep toward the tip; the vane curls slightly; colour runs lavender to pastel blue.
  const NT = 44, NS = 10;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const cBase = [0.42, 0.22, 0.95], cTip = [0.16, 0.42, 1.0], cEdge = [0.72, 0.7, 1.0], cPink = [1.0, 0.42, 0.78];
  const notch: number[] = [];
  for (let i = 0; i <= NT; i++) notch.push(r());
  const P = new Vector3(), T = new Vector3(), N = new Vector3();
  for (let i = 0; i <= NT; i++) {
    const t = 0.16 + (i / NT) * 0.84;
    spine.getPointAt(t, P);
    spine.getTangentAt(t, T);
    N.set(-T.y, T.x, 0).normalize();
    const k = (t - 0.16) / 0.84;
    const w = 0.24 * Math.pow(Math.sin(Math.PI * Math.min(1, k * 1.05)), 0.55) * (1 - 0.25 * k) + 0.004;
    for (let j = 0; j <= NS; j++) {
      const s = (j / NS) * 2 - 1;
      const side = s < 0 ? 1.12 : 0.92;
      const cut = Math.abs(s) > 0.75 && notch[i] > 0.82 ? 0.82 : 1;
      const ww = w * side * cut * Math.abs(s);
      const sweep = -Math.abs(s) * w * 0.55;
      const x = P.x + N.x * ww * Math.sign(s) + T.x * sweep;
      const y = P.y + N.y * ww * Math.sign(s) + T.y * sweep;
      const z = P.z + s * s * 0.05 + Math.sin(k * 6 + s) * 0.008;
      pos.push(x, y, z);
      const a = Math.abs(s);
      const c = [0, 1, 2].map((q) => {
        let v = cBase[q] + (cTip[q] - cBase[q]) * k;
        v += (cEdge[q] - v) * a * a * 0.6;
        v += (cPink[q] - v) * Math.max(0, 0.3 - k) * 1.6;
        return v;
      });
      col.push(...c);
    }
  }
  for (let i = 0; i < NT; i++) for (let j = 0; j < NS; j++) {
    const a = i * (NS + 1) + j, b = a + NS + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const vane = new BufferGeometry();
  vane.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  vane.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  vane.setIndex(idx);
  vane.computeVertexNormals();
  const shaft = new TubeGeometry(spine, 64, 0.011, 6, false);
  const quill = lathe([[0, -0.02], [0.02, 0], [0.024, 0.08], [0.02, 0.24], [0, 0.26]], 12);
  const vaneMesh = mesh(vane, M.feather);
  root.add(vaneMesh, mesh(shaft, M.white), mesh(quill, M.gold));
  return {
    id: 'feather', root, contact: new Vector3(0.2, 1.45, 0),
    update: (t) => { vaneMesh.rotation.y = Math.sin(t * 1.4) * 0.06; },
  };
}

// --------------------------------------------------------------------------------------- ice
function snowflake(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const arm = (len: number, rad: number) => new CapsuleGeometry(rad, len, 2, 6).translate(0, len / 2 + rad, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a);
    const m = new Matrix4().makeRotationFromQuaternion(q);
    parts.push(arm(0.15, 0.016).applyMatrix4(m));
    for (const s of [1, -1]) {
      const b = arm(0.05, 0.012).rotateZ(s * 0.9).translate(0, 0.11, 0).applyMatrix4(m);
      parts.push(b);
    }
  }
  parts.push(new SphereGeometry(0.035, 12, 8));
  return merged(parts).scale(1, 1, 0.5);
}

function ice(highQuality: boolean): Tool {
  const M = materials();
  const root = new Group();
  const S = 0.6;
  const cube = mesh(new RoundedBoxGeometry(S, S, S, 3, 0.11), highQuality ? M.ice : M.iceLite);
  const core = mesh(new RoundedBoxGeometry(S * 0.62, S * 0.62, S * 0.62, 3, 0.1), M.iceCore, false);
  const r = rng(4);
  const bubbles = new InstancedMesh(new SphereGeometry(1, 10, 8), M.bubble, 14);
  const m4 = new Matrix4();
  for (let i = 0; i < 14; i++) {
    const s = 0.012 + r() * 0.026;
    m4.makeScale(s, s, s).setPosition((r() - 0.5) * S * 0.7, (r() - 0.5) * S * 0.7, (r() - 0.5) * S * 0.7);
    bubbles.setMatrixAt(i, m4);
  }
  const flake = mesh(snowflake(), M.snow, false);
  flake.position.z = S / 2 + 0.012;
  const glint = glowSprite(0xc8f2ff, 0.5);
  glint.position.set(-0.16, 0.18, S / 2 + 0.03);
  core.renderOrder = 1;
  bubbles.renderOrder = 2;
  cube.renderOrder = 3;
  root.add(core, bubbles, cube, flake, glint);
  return {
    id: 'ice', root, contact: new Vector3(0, -S / 2, 0),
    update: (t) => { glint.material.opacity = 0.5 + 0.5 * Math.max(0, Math.sin(t * 1.3)) ** 6; },
  };
}

export function createTools(highQuality: boolean): Record<ToolId, Tool> {
  return { hammer: hammer(), axe: axe(), bomb: bomb(), wand: wand(), feather: feather(), ice: ice(highQuality) };
}
