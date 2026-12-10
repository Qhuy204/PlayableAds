/**
 * The three.js layer: it only draws the simulation and plays feedback for its events.
 * No game rules here. Setup follows .devin/skills/playable-3d/references/three-setup.md.
 */
import {
  ACESFilmicToneMapping, AdditiveBlending, AmbientLight, BoxGeometry, CapsuleGeometry, CircleGeometry,
  Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry, WebGLRenderer,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Ent, Sim } from './sim.ts';
import { laneX } from './sim.ts';
import type { Spec } from './spec.ts';

export interface Stage {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  canvas: HTMLCanvasElement;
  resize: () => void;
}

/** Boot the renderer, or null when WebGL is unavailable: the caller shows the fallback. */
export function createStage(container: HTMLElement): Stage | null {
  // Probe first: the renderer constructor console.errors when context creation fails, and a
  // playable must fail silently. No probe, no noise.
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2') && !probe.getContext('webgl')) return null;
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    canvas.remove();
    return null;
  }
  container.appendChild(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new Scene();
  const camera = new PerspectiveCamera(62, 1, 0.1, 120);

  function resize(): void {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);
  return { renderer, scene, camera, canvas, resize };
}

interface Particle {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  vx: number; vy: number; vz: number;
  life: number; ttl: number;
}

const TILE_LEN = 4;
const TILES = 20;
const STAR_POOL = 40;
const BARRIER_POOL = 24;
const PARTICLE_POOL = 96;

export class RunnerView {
  private stage: Stage;
  private scene: Scene;
  private camera: PerspectiveCamera;

  private tiles: Mesh[] = [];
  private clouds: Group[] = [];
  private character: Group;
  private charBody: Mesh;
  private charFeet: Mesh[] = [];
  private starPool: Mesh[] = [];
  private barrierPool: Group[] = [];
  private assigned = new Map<Ent, Mesh | Group>();
  private particles: Particle[] = [];
  private particlePool: Array<Mesh<PlaneGeometry, MeshBasicMaterial>> = [];
  private shakeT = 0;
  private celebrateT = -1;
  private gltfLoaded = false;

  constructor(stage: Stage, spec: Spec) {
    this.stage = stage;
    this.scene = stage.scene;
    this.camera = stage.camera;

    const sky = new Color(spec.theme.sky);
    this.scene.background = sky;
    this.scene.fog = new Fog(new Color(spec.theme.fog), 22, 58);

    this.scene.add(new HemisphereLight(0xeaf6ff, 0x6a86c8, 1.15));
    const sun = new DirectionalLight(0xfff4e0, 2.1);
    sun.position.set(-4, 8, -3);
    this.scene.add(sun);
    this.scene.add(new AmbientLight(0xffffff, 0.25));

    // Track tiles: pooled boxes recycled ahead of the run.
    const tileGeo = new BoxGeometry(4.9, 0.5, TILE_LEN);
    const matA = new MeshStandardMaterial({ color: new Color(spec.theme.trackA), roughness: 0.9 });
    const matB = new MeshStandardMaterial({ color: new Color(spec.theme.trackB), roughness: 0.9 });
    for (let i = 0; i < TILES; i++) {
      const tile = new Mesh(tileGeo, i % 2 === 0 ? matA : matB);
      tile.position.y = -0.25;
      this.scene.add(tile);
      this.tiles.push(tile);
    }

    // Clouds: squashed sphere clusters drifting at the sides.
    const cloudMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    const cloudGeo = new SphereGeometry(1, 10, 8);
    for (let i = 0; i < 8; i++) {
      const cloud = new Group();
      for (let j = 0; j < 3; j++) {
        const puff = new Mesh(cloudGeo, cloudMat);
        puff.position.set(j * 0.9 - 0.9, (j % 2) * 0.25, 0);
        puff.scale.setScalar(0.7 + (j % 2) * 0.35);
        puff.scale.y *= 0.62;
        cloud.add(puff);
      }
      cloud.position.set((i % 2 === 0 ? -1 : 1) * (6.5 + (i % 3) * 2.5), 3.2 + (i % 4) * 1.4, i * 12);
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }

    // The runner: capsule body, hopping feet, eyes facing forward (seen at the celebration).
    this.character = new Group();
    const bodyMat = new MeshStandardMaterial({ color: 0x35d0ba, roughness: 0.55 });
    this.charBody = new Mesh(new CapsuleGeometry(0.34, 0.42, 6, 14), bodyMat);
    this.charBody.position.y = 0.72;
    this.character.add(this.charBody);
    const footMat = new MeshStandardMaterial({ color: 0x1d8f80, roughness: 0.7 });
    const footGeo = new SphereGeometry(0.13, 8, 6);
    for (const side of [-1, 1]) {
      const foot = new Mesh(footGeo, footMat);
      foot.position.set(side * 0.18, 0.13, 0);
      foot.scale.y = 0.7;
      this.character.add(foot);
      this.charFeet.push(foot);
    }
    const eyeWhite = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    const pupil = new MeshStandardMaterial({ color: 0x1a1a2e, roughness: 0.3 });
    const mkEye = (side: number) => {
      const eye = new Group() as unknown as Mesh;
      const white = new Mesh(new SphereGeometry(0.1, 10, 8), eyeWhite);
      const dot = new Mesh(new SphereGeometry(0.05, 8, 6), pupil);
      dot.position.z = 0.06;
      eye.add(white, dot);
      eye.position.set(side * 0.15, 0.86, 0.3);
      this.character.add(eye);
      return eye;
    };
    mkEye(-1);
    mkEye(1);

    // Blob shadow: a dark disc, no shadow maps anywhere.
    const shadow = new Mesh(
      new CircleGeometry(0.42, 20),
      new MeshBasicMaterial({ color: 0x12306e, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    this.character.add(shadow);
    this.scene.add(this.character);

    // Barrier prototype: striped box on two posts, built once and cloned into the pool.
    for (let i = 0; i < BARRIER_POOL; i++) {
      const barrier = new Group();
      const board = new Mesh(new BoxGeometry(1.16, 0.42, 0.22), new MeshStandardMaterial({ color: 0xff5544, roughness: 0.6 }));
      board.position.y = 0.62;
      const stripe = new Mesh(new BoxGeometry(1.18, 0.13, 0.24), new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
      stripe.position.y = 0.62;
      const postMat = new MeshStandardMaterial({ color: 0xdddddd, roughness: 0.5 });
      for (const side of [-1, 1]) {
        const post = new Mesh(new BoxGeometry(0.09, 0.5, 0.09), postMat);
        post.position.set(side * 0.48, 0.25, 0);
        barrier.add(post);
      }
      barrier.add(board, stripe);
      barrier.visible = false;
      this.scene.add(barrier);
      this.barrierPool.push(barrier);
    }

    // Pickup particles: small additive gold quads from one pool.
    const pGeo = new PlaneGeometry(0.16, 0.16);
    const pMat = new MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false });
    for (let i = 0; i < PARTICLE_POOL; i++) {
      const p = new Mesh(pGeo, pMat.clone());
      p.visible = false;
      this.scene.add(p);
      this.particlePool.push(p);
    }
  }

  /** Parse the embedded GLB and build the star pool. Async once at boot. */
  async loadStar(glbBytes: ArrayBuffer): Promise<void> {
    const loader = new GLTFLoader();
    const gltf = await new Promise<GLTF>((resolve, reject) => {
      loader.parse(glbBytes, '', resolve, reject);
    });
    let proto: Mesh | undefined;
    gltf.scene.traverse((obj) => {
      if (!proto && (obj as Mesh).isMesh) proto = obj as Mesh;
    });
    if (!proto) throw new Error('star glb has no mesh');
    const found: Mesh = proto;
    const geometry = found.geometry;
    const material = found.material;
    for (let i = 0; i < STAR_POOL; i++) {
      const star = new Mesh(geometry, material);
      star.visible = false;
      star.scale.setScalar(0.85);
      this.scene.add(star);
      this.starPool.push(star);
    }
    this.gltfLoaded = true;
  }

  get ready(): boolean {
    return this.gltfLoaded;
  }

  /** Particles burst at a world position. count/color scaled for pickups vs the payoff. */
  burst(x: number, y: number, z: number, count: number, power = 1): void {
    let spawned = 0;
    for (const mesh of this.particlePool) {
      if (spawned >= count) break;
      if (mesh.visible) continue;
      spawned += 1;
      mesh.visible = true;
      mesh.position.set(x, y, z);
      mesh.material.opacity = 1;
      mesh.scale.setScalar(1);
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      this.particles.push({
        mesh,
        vx: Math.cos(a) * (1.6 + Math.random() * 2.2) * power,
        vy: (2 + up * 3.2) * power,
        vz: Math.sin(a) * (1.6 + Math.random() * 2.2) * power,
        life: 0,
        ttl: 0.45 + Math.random() * 0.25,
      });
    }
  }

  shake(): void {
    this.shakeT = 0.35;
  }

  celebrate(): void {
    this.celebrateT = 0;
    const c = this.character.position;
    this.burst(c.x, 1.2, c.z + 1, 40, 1.7);
  }

  /** Draw one frame from the simulation. dt is wall-clock seconds for effect animation only. */
  sync(s: Sim, dt: number, timeSec: number): void {
    const px = s.x, pz = s.z;
    const playing = s.phase === 'play';

    // Camera rig: behind and above, swaying gently toward the lane. Frozen in 'wait' at the start line.
    const waiting = s.phase === 'wait';
    const sway = waiting ? Math.sin(timeSec * 0.6) * 0.3 : 0;
    const cx = px * 0.55 + sway;
    const cy = 3.1 + (waiting ? Math.sin(timeSec * 0.9) * 0.08 : 0);
    const cz = pz - 5.4;
    this.camera.position.set(cx, cy, cz);
    const shake = this.shakeT > 0 ? this.shakeT : 0;
    if (shake > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      this.camera.position.x += (Math.random() - 0.5) * shake * 0.5;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.4;
    }
    this.camera.lookAt(px * 0.7, 0.7, pz + 6.5);

    // The runner: squash on lane switches, bob while running, feet alternating, tilt into motion.
    const bobRate = playing ? Math.max(4, s.speed * 1.35) : 2.2;
    const bobAmp = playing ? 0.05 : 0.055;
    const bob = Math.abs(Math.sin(timeSec * bobRate)) * bobAmp;
    const targetTx = laneX(s.spec, s.targetLane);
    const lateral = targetTx - px;
    this.character.position.set(px, bob, pz);
    this.character.rotation.z = -lateral * 0.35;
    this.character.rotation.x = playing ? 0.06 : 0;
    if (this.celebrateT >= 0) {
      this.celebrateT += dt;
      const t = Math.min(1, this.celebrateT * 2.4);
      this.character.rotation.y = Math.PI * t;          // turn to face the camera
      this.character.position.y = bob + Math.abs(Math.sin(this.celebrateT * 9)) * 0.22 * (1 - t * 0.5);
    } else {
      this.character.rotation.y = 0;
    }
    for (let i = 0; i < 2; i++) {
      const foot = this.charFeet[i];
      foot.position.y = 0.13 + (playing ? Math.max(0, Math.sin(timeSec * bobRate + i * Math.PI)) * 0.16 : 0);
    }
    const squash = 1 - Math.min(0.22, Math.abs(lateral) * 0.3);
    this.charBody.scale.set(1 + (1 - squash) * 0.6, squash, 1 + (1 - squash) * 0.6);

    // Track tiles recycle ahead of the camera.
    const baseZ = Math.floor((pz - 14) / TILE_LEN) * TILE_LEN;
    for (let i = 0; i < TILES; i++) {
      this.tiles[i].position.z = baseZ + i * TILE_LEN + TILE_LEN / 2;
    }

    // Clouds drift and recycle further out.
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 0.5 * (cloud.position.x > 0 ? 1 : -1);
      if (cloud.position.z < pz - 18) cloud.position.z += 96;
      if (Math.abs(cloud.position.x) > 13) cloud.position.x = Math.sign(cloud.position.x) * 6.5;
    }

    // Entities: assign pool meshes to sim entities inside the visible window.
    const z0 = pz - 8, z1 = pz + 64;
    const wanted = new Set<Ent>();
    for (const e of s.ents) {
      if (e.z < z0 || e.z > z1) continue;
      if (e.gone) continue;
      wanted.add(e);
      if (!this.assigned.has(e)) {
        const pool = e.kind === 'star' ? this.starPool : this.barrierPool;
        const free = pool.find((m) => !m.visible && ![...this.assigned.values()].includes(m));
        if (free) {
          this.assigned.set(e, free);
          free.visible = true;
        }
      }
    }
    for (const [e, mesh] of this.assigned) {
      const still = wanted.has(e);
      if (!still) {
        mesh.visible = false;
        this.assigned.delete(e);
      } else {
        mesh.position.set(laneX(s.spec, e.lane), e.kind === 'star' ? 0.85 + Math.sin(timeSec * 2.4 + e.z) * 0.12 : 0, e.z);
        if (e.kind === 'star') mesh.rotation.y = timeSec * 3.4 + e.z * 0.4;
      }
    }

    // Particles.
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.ttl) {
        p.mesh.visible = false;
        this.particles.splice(i, 1);
        continue;
      }
      const k = p.life / p.ttl;
      p.vy -= 9 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(1 - k * 0.7);
      p.mesh.material.opacity = 1 - k;
      p.mesh.rotation.z += dt * 6;
    }
  }

  render(): void {
    this.stage.renderer.render(this.scene, this.camera);
  }

  /** Replay: clear transient effects and re-sync from scratch. Geometries and materials stay. */
  reset(): void {
    this.celebrateT = -1;
    this.shakeT = 0;
    for (const p of this.particles) p.mesh.visible = false;
    this.particles = [];
    for (const mesh of this.assigned.values()) mesh.visible = false;
    this.assigned.clear();
    this.character.rotation.set(0, 0, 0);
  }

  /** GPU memory stats for the replay-leak check in QA. */
  gpuStats(): { geometries: number; textures: number } {
    const info = this.stage.renderer.info;
    return { geometries: info.memory.geometries, textures: info.memory.textures };
  }
}
