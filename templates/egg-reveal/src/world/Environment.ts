/**
 * The magical courtyard: sky dome, plaza floor with a baked contact shadow and glow, a stone arch
 * on two columns with gold accents, vines and leaves, soft clouds and floating sparkles.
 * Repeated parts are instanced; static parts merged per material.
 */
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color,
  DoubleSide, Fog, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PlaneGeometry, Points, Quaternion, RepeatWrapping, SRGBColorSpace, Scene, ShaderMaterial,
  Shape, ShapeGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG, LAYER_BG, PALETTE } from '../config/spec.ts';
import { canvas2d, extrude, rng, starShape } from '../core/geo.ts';

const EN = CONFIG.environment;

function clean(g: BufferGeometry): BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') ng.deleteAttribute(k);
  ng.clearGroups();
  return ng;
}

function skyDome(): Mesh {
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new Color(EN.sky.top) },
      mid: { value: new Color(EN.sky.mid) },
      low: { value: new Color(EN.sky.low) },
    },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vW = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vW;
      void main(){
        float h = vW.y;
        vec3 c = mix(low, mid, smoothstep(-0.04, 0.16, h));
        c = mix(c, top, smoothstep(0.14, 0.5, h));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return new Mesh(new SphereGeometry(60, 32, 16), mat);
}

function floorTexture(): CanvasTexture {
  const S = 1024;
  const [cv, g] = canvas2d(S, S);
  const r = rng(21);
  // One texture repeat covers 4 x 4 tiles; each tile is a softly veined purple marble slab.
  const n = 4, T = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const l = 0.9 + r() * 0.16;
    const base = `rgb(${Math.round(148 * l)},${Math.round(118 * l)},${Math.round(222 * l)})`;
    const grad = g.createLinearGradient(i * T, j * T, (i + 1) * T, (j + 1) * T);
    grad.addColorStop(0, base);
    grad.addColorStop(1, `rgb(${Math.round(128 * l)},${Math.round(98 * l)},${Math.round(206 * l)})`);
    g.fillStyle = grad;
    g.fillRect(i * T, j * T, T, T);
    // Veins.
    g.strokeStyle = 'rgba(235,220,255,0.22)';
    g.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      let x = i * T + r() * T, y = j * T;
      g.moveTo(x, y);
      for (let q = 0; q < 8; q++) { x += (r() - 0.5) * T * 0.3; y += T / 8; g.lineTo(x, y); }
      g.stroke();
    }
  }
  // Grout lines with a light bevel edge.
  for (let k = 0; k <= n; k++) {
    g.fillStyle = 'rgba(70,40,140,0.55)';
    g.fillRect(k * T - 3, 0, 6, S); g.fillRect(0, k * T - 3, S, 6);
    g.fillStyle = 'rgba(240,228,255,0.35)';
    g.fillRect(k * T + 3, 0, 2, S); g.fillRect(0, k * T + 3, S, 2);
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(EN.floorRadius / 3.2, EN.floorRadius / 3.2);
  t.anisotropy = 8;
  return t;
}

function radialTexture(stops: [number, string][]): CanvasTexture {
  const [cv, g] = canvas2d(256, 256);
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function columnGeometry(h: number): { stone: BufferGeometry; gold: BufferGeometry } {
  const r = 0.34;
  const pts = [
    new Vector2(0, 0), new Vector2(r + 0.2, 0), new Vector2(r + 0.2, 0.16), new Vector2(r + 0.13, 0.2),
    new Vector2(r + 0.08, 0.3), new Vector2(r, 0.36),
    new Vector2(r * 0.96, h * 0.5), new Vector2(r * 0.9, h - 0.42),
    new Vector2(r + 0.05, h - 0.34), new Vector2(r + 0.14, h - 0.2), new Vector2(r + 0.24, h - 0.16),
    new Vector2(r + 0.26, h), new Vector2(0, h),
  ];
  const stone = new LatheGeometry(pts, 40);
  const gold = mergeGeometries([
    clean(new TorusGeometry(r + 0.045, 0.035, 8, 40).rotateX(Math.PI / 2).translate(0, 0.38, 0)),
    clean(new TorusGeometry(r * 0.92 + 0.03, 0.035, 8, 40).rotateX(Math.PI / 2).translate(0, h - 0.44, 0)),
    clean(new TorusGeometry(r + 0.26, 0.03, 8, 48).rotateX(Math.PI / 2).translate(0, h - 0.17, 0)),
  ]);
  return { stone, gold };
}

function archGeometry(R: number, thick: number, depth: number): BufferGeometry {
  const s = new Shape();
  const n = 48;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; const x = Math.cos(a) * (R + thick), y = Math.sin(a) * (R + thick); if (i === 0) s.moveTo(x, y); else s.lineTo(x, y); }
  for (let i = n; i >= 0; i--) { const a = (i / n) * Math.PI; s.lineTo(Math.cos(a) * R, Math.sin(a) * R); }
  s.closePath();
  const g = extrude(s, { depth, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function leafGeometry(): BufferGeometry {
  const s = new Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.12, 0.08, 0.12, 0.26, 0, 0.36);
  s.bezierCurveTo(-0.12, 0.26, -0.12, 0.08, 0, 0);
  const g = new ShapeGeometry(s, 6);
  // Cup the leaf: bend along its width, curl along its length.
  const p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, -x * x * 2.2 + y * y * 0.5);
  }
  g.computeVertexNormals();
  return g;
}

export class Environment {
  readonly root = new Group();
  private sparkMat: ShaderMaterial;
  private cloudT = -1;
  private clouds: InstancedMesh;
  private cloudBase: { pos: Vector3; s: number; ph: number }[] = [];
  private tmp = new Object3D();

  constructor(scene: Scene, renderer: WebGLRenderer, particleScale: number) {
    scene.fog = new Fog(EN.fog.color, EN.fog.near, EN.fog.far);
    this.root.add(skyDome());

    // Floor.
    // Glossy marble: translucent so the blurred reflection drawn in the background pass shows through.
    const floorMat = new MeshStandardMaterial({ map: floorTexture(), roughness: 0.22, metalness: 0.05, color: 0xffffff, transparent: true, opacity: CONFIG.floor.nearOpacity, depthWrite: true });
    floorMat.map!.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const F = CONFIG.floor;
    floorMat.opacity = F.nearOpacity;
    floorMat.alphaMap = radialTexture([[0, '#fff'], [F.fadeStart / EN.floorRadius, '#fff'], [F.fadeEnd / EN.floorRadius, '#000'], [1, '#000']]);
    floorMat.alphaMap.colorSpace = '';
    const floor = new Mesh(new CircleGeometry(EN.floorRadius, 96).rotateX(-Math.PI / 2), floorMat);
    floor.receiveShadow = true;
    // The full floor in the blurred background pass, over the reflections.
    const farMat = floorMat.clone();
    farMat.alphaMap = null;
    farMat.opacity = F.farOpacity;
    const farFloor = new Mesh(floor.geometry, farMat);
    this.root.add(farFloor);
    // Baked contact shadow and a soft magical glow pool under the pedestal.
    const shadow = new Mesh(
      new PlaneGeometry(5.6, 5.6).rotateX(-Math.PI / 2).translate(0, 0.004, 0),
      new MeshBasicMaterial({ map: radialTexture([[0, 'rgba(60,20,110,0.55)'], [0.55, 'rgba(70,30,120,0.38)'], [0.72, 'rgba(80,40,130,0.12)'], [1, 'rgba(80,40,130,0)']]), transparent: true, depthWrite: false }),
    );
    const glow = new Mesh(
      new PlaneGeometry(8, 8).rotateX(-Math.PI / 2).translate(0, 0.006, 0),
      new MeshBasicMaterial({ map: radialTexture([[0, 'rgba(255,200,120,0)'], [0.42, 'rgba(255,190,150,0)'], [0.5, 'rgba(255,170,235,0.08)'], [0.72, 'rgba(200,150,255,0.03)'], [1, 'rgba(200,160,255,0)']]), transparent: true, depthWrite: false, blending: AdditiveBlending }),
    );
    this.root.add(floor, shadow, glow);

    // Arch and columns.
    const stone = new MeshStandardMaterial({ color: 0xf3e2ea, roughness: 0.55, metalness: 0.0 });
    const gold = new MeshStandardMaterial({ color: 0xf2b03a, metalness: 0.88, roughness: 0.3 });
    const H = EN.columnHeight;
    const X = EN.columnX;
    const Z = EN.archZ;
    const col = columnGeometry(H);
    const archR = X - 0.06;
    const stoneParts: BufferGeometry[] = [];
    const goldParts: BufferGeometry[] = [];
    for (const sx of [-1, 1]) {
      stoneParts.push(clean(col.stone.clone().translate(sx * X, 0, Z)));
      goldParts.push(clean(col.gold.clone().translate(sx * X, 0, Z)));
    }
    stoneParts.push(clean(archGeometry(archR - 0.26, 0.62, 0.62).translate(0, H, Z)));
    goldParts.push(clean(new TorusGeometry(archR + 0.05, 0.035, 8, 72, Math.PI).translate(0, H, Z + 0.4)));
    goldParts.push(clean(new TorusGeometry(archR - 0.33, 0.03, 8, 72, Math.PI).translate(0, H, Z + 0.4)));
    // Keystone star.
    const key = extrude(starShape(0.3, 0.46), { depth: 0.08, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3 });
    goldParts.push(clean(key.translate(0, H + archR + 0.05, Z + 0.36)));
    // A low back wall segment with balustrade posts, behind the columns, for depth.
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) < 3) continue;
      const post = new LatheGeometry([new Vector2(0, 0), new Vector2(0.16, 0), new Vector2(0.12, 0.12), new Vector2(0.17, 0.42), new Vector2(0.1, 0.7), new Vector2(0.16, 0.78), new Vector2(0, 0.8)], 12);
      stoneParts.push(clean(post.translate(i * 0.72, 0, Z - 0.6)));
    }
    for (const sx of [-1, 1]) {
      const railGeo = extrude(roundRect(2.9, 0.16, 0.06), { depth: 0.4, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
      stoneParts.push(clean(railGeo.translate(sx * 3.4, 0.82, Z - 0.8)));
    }
    const stoneMesh = new Mesh(mergeGeometries(stoneParts), stone);
    const goldMesh = new Mesh(mergeGeometries(goldParts), gold);
    stoneMesh.receiveShadow = true;
    this.root.add(stoneMesh, goldMesh);

    // Vines: tubes winding up the columns and along the arch, with instanced leaves.
    const r = rng(3);
    const vineParts: BufferGeometry[] = [];
    const leafPoints: { p: Vector3; n: Vector3 }[] = [];
    for (const sx of [-1, 1]) {
      const pts: Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const k = i / 24;
        const a = k * Math.PI * 3.2 + (sx > 0 ? 0.6 : 2.2);
        pts.push(new Vector3(sx * X + Math.cos(a) * 0.39, 0.4 + k * (H - 0.6), Z + Math.sin(a) * 0.39));
      }
      // Continue along the arch toward its top.
      for (let i = 1; i <= 10; i++) {
        const a = (sx > 0 ? 0 : Math.PI) + sx * (i / 10) * 1.05;
        pts.push(new Vector3(Math.cos(a) * (archR + 0.1), H + Math.sin(a) * (archR + 0.1), Z + 0.42 + Math.sin(i * 1.3) * 0.04));
      }
      const curve = new CatmullRomCurve3(pts);
      vineParts.push(clean(new TubeGeometry(curve, 120, 0.028, 5, false)));
      for (let i = 0; i < 46; i++) {
        const k = 0.04 + (i / 46) * 0.95;
        const p = curve.getPointAt(k);
        const n = p.clone().sub(new Vector3(sx * X, p.y, Z)).setY(0.25 * (r() - 0.3)).normalize();
        if (p.y > H) n.set(p.x, p.y - H, 0).normalize().add(new Vector3(0, 0, 0.6)).normalize();
        leafPoints.push({ p, n });
      }
    }
    const vineMat = new MeshStandardMaterial({ color: PALETTE.leafDark, roughness: 0.6 });
    this.root.add(new Mesh(mergeGeometries(vineParts), vineMat));
    const leafMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, side: DoubleSide });
    const leaves = new InstancedMesh(leafGeometry(), leafMat, leafPoints.length * 2);
    const q = new Quaternion();
    const m4 = new Matrix4();
    const cA = new Color(PALETTE.leaf), cB = new Color(PALETTE.leafDark), cC = new Color(0x8fd46a);
    let li = 0;
    for (const { p, n } of leafPoints) {
      for (let j = 0; j < 2; j++) {
        const dir = n.clone().add(new Vector3((r() - 0.5) * 1.2, (r() - 0.2) * 0.9, (r() - 0.5) * 1.2)).normalize();
        q.setFromUnitVectors(new Vector3(0, 1, 0), dir);
        const s = 0.55 + r() * 0.55;
        m4.compose(p, q, new Vector3(s, s, s));
        leaves.setMatrixAt(li, m4);
        leaves.setColorAt(li, [cA, cB, cC][Math.floor(r() * 3)].clone());
        li++;
      }
    }
    this.root.add(leaves);

    // Bushes at the column bases.
    const bushGeo = new IcosahedronGeometry(1, 2);
    const bushMat = new MeshStandardMaterial({ color: PALETTE.leaf, roughness: 0.75, flatShading: false });
    const bushes = new InstancedMesh(bushGeo, bushMat, 14);
    let bi = 0;
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const pos = new Vector3(sx * (X + 0.3 + (k % 3) * 0.45 - 0.2) + (r() - 0.5) * 0.3, 0.15 + r() * 0.15, Z + 0.45 - Math.floor(k / 3) * 0.5 + (r() - 0.5) * 0.2);
        const s = 0.28 + r() * 0.2;
        m4.compose(pos, q.identity(), new Vector3(s * 1.2, s, s));
        bushes.setMatrixAt(bi, m4);
        bushes.setColorAt(bi, [cA, cB, cC][bi % 3].clone());
        bi++;
      }
    }
    this.root.add(bushes);

    // Clouds: clusters of soft spheres in the distance.
    const cloudMat = new MeshStandardMaterial({ color: 0xf6dcf6, emissive: 0x8d74e0, emissiveIntensity: 0.35, roughness: 1, metalness: 0 });
    const clusters: [number, number, number, number][] = [
      [-7.5, 2.2, -14, 2.2], [7.8, 3.4, -15, 2.4], [-3.5, 7.4, -18, 2.6], [4.5, 8.4, -19, 2.0], [-10, 5.5, -17, 2.2],
      [10.5, 6.2, -18, 2.4], [0.5, 4.6, -22, 2.6], [-6, 0.8, -11, 1.5], [6.4, 1, -11.5, 1.6],
    ];
    const puffs = 9;
    this.clouds = new InstancedMesh(new SphereGeometry(1, 12, 8), cloudMat, clusters.length * puffs);
    let ci = 0;
    for (const [cx, cy, cz, cs] of clusters) {
      for (let k = 0; k < puffs; k++) {
        const ox = (k / (puffs - 1) - 0.5) * cs * 2.4;
        const oy = Math.cos((k / (puffs - 1) - 0.5) * Math.PI) * cs * 0.35 + r() * 0.2;
        const s = cs * (0.42 + Math.cos((k / (puffs - 1) - 0.5) * Math.PI) * 0.4 + r() * 0.12);
        this.cloudBase.push({ pos: new Vector3(cx + ox, cy + oy, cz + (r() - 0.5) * 0.8), s, ph: r() * 6 });
        ci++;
      }
    }
    this.clouds.count = ci;
    this.root.add(this.clouds);

    // Floating sparkles: one Points cloud with a star-shaped sprite shader.
    const nNear = Math.round(CONFIG.sparkles.near * particleScale);
    const nFar = Math.round(CONFIG.sparkles.far * particleScale);
    const total = nNear + nFar;
    const pos = new Float32Array(total * 3);
    const seed = new Float32Array(total);
    const size = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const near = i < nNear;
      const a = r() * Math.PI * 2;
      const rad = near ? 1.1 + r() * 1.3 : 3 + r() * 6;
      pos[i * 3] = Math.cos(a) * rad;
      pos[i * 3 + 1] = near ? 0.6 + r() * 3.2 : 0.5 + r() * 7;
      pos[i * 3 + 2] = Math.sin(a) * rad * (near ? 1 : 0.6) - (near ? 0 : 3);
      seed[i] = r() * 100;
      size[i] = near ? 0.09 + r() * 0.1 : 0.06 + r() * 0.08;
    }
    const pg = new BufferGeometry();
    pg.setAttribute('position', new BufferAttribute(pos, 3));
    pg.setAttribute('aSeed', new BufferAttribute(seed, 1));
    pg.setAttribute('aSize', new BufferAttribute(size, 1));
    this.sparkMat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: 800 }, uColor: { value: new Color(0xffd77a) }, uColor2: { value: new Color(0xffb8f2) } },
      vertexShader: /* glsl */ `
        attribute float aSeed; attribute float aSize; uniform float uTime; uniform float uScale; varying float vTw; varying float vMix;
        void main(){
          vec3 p = position;
          p.y += sin(uTime * 0.6 + aSeed) * 0.18 + mod(uTime * 0.08 + aSeed * 0.37, 1.0) * 0.3;
          p.x += sin(uTime * 0.4 + aSeed * 1.7) * 0.12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float tw = abs(sin(uTime * 1.6 + aSeed * 3.1));
          vTw = 0.45 + 0.55 * tw * tw * tw;
          vMix = fract(aSeed * 0.731);
          gl_PointSize = aSize * uScale / -mv.z * (0.6 + 0.6 * vTw);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform vec3 uColor2; varying float vTw; varying float vMix;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float core = exp(-dot(d, d) * 60.0);
          float rays = exp(-abs(d.x) * 40.0) * exp(-abs(d.y) * 6.0) + exp(-abs(d.y) * 40.0) * exp(-abs(d.x) * 6.0);
          float a = (core + rays * 0.6) * vTw;
          vec3 c = mix(uColor, uColor2, step(0.7, vMix));
          gl_FragColor = vec4(c * (a * 1.4 + core * vTw * 3.4), a);
        }`,
    });
    const near = new Points(pg, this.sparkMat);
    near.geometry.setDrawRange(0, nNear);
    const fg = pg.clone();
    fg.setDrawRange(nNear, nFar);
    const far = new Points(fg, this.sparkMat);
    near.frustumCulled = far.frustumCulled = false;
    this.root.add(near, far);
    // Everything but the floor, its decals and the near sparkles goes to the blurred background.
    const sharp = new Set<Object3D>([floor, shadow, glow, near]);
    for (const o of this.root.children) if (!sharp.has(o)) o.traverse((c) => c.layers.set(LAYER_BG));
    this.update(0);
  }

  setViewportHeight(px: number, fovDeg: number): void {
    this.sparkMat.uniforms.uScale.value = px / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  update(t: number): void {
    this.sparkMat.uniforms.uTime.value = t;
    // Cloud drift is extremely slow; 15 Hz matrix writes are visually continuous here and
    // avoid uploading 81 instance matrices on every display frame.
    if (this.cloudT >= 0 && t - this.cloudT < 1 / 15) return;
    this.cloudT = t;
    for (let i = 0; i < this.cloudBase.length; i++) {
      const c = this.cloudBase[i];
      this.tmp.position.set(c.pos.x + Math.sin(t * 0.05 + c.ph) * 0.3, c.pos.y + Math.sin(t * 0.3 + c.ph) * 0.05, c.pos.z);
      this.tmp.scale.setScalar(c.s);
      this.tmp.updateMatrix();
      this.clouds.setMatrixAt(i, this.tmp.matrix);
    }
    this.clouds.instanceMatrix.needsUpdate = true;
  }
}

function roundRect(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

