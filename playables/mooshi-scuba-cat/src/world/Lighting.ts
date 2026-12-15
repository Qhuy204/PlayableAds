/** Studio rig: warm key with soft shadows, cool lavender fill, warm and pink rims, PMREM room env. */
import { DirectionalLight, HemisphereLight, PMREMGenerator, PointLight, type Scene, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CONFIG } from '../config/spec.ts';

const L = CONFIG.lighting;

export class Lighting {
  readonly key: DirectionalLight;
  readonly ringGlow: PointLight;

  constructor(scene: Scene, renderer: WebGLRenderer) {
    const pm = new PMREMGenerator(renderer);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    scene.environment = env;
    scene.environmentIntensity = L.envIntensity;

    this.key = new DirectionalLight(L.key.color, L.key.intensity);
    this.key.position.set(...L.key.pos);
    this.key.target.position.set(0, 1.2, 0);
    this.key.castShadow = true;
    const s = this.key.shadow;
    s.mapSize.set(1024, 1024);
    s.camera.left = -3.4; s.camera.right = 3.4; s.camera.top = 4; s.camera.bottom = -2.2;
    s.camera.near = 2; s.camera.far = 20;
    s.bias = -0.0004;
    s.normalBias = 0.025;
    s.radius = 5;
    s.blurSamples = 12;

    const fill = new HemisphereLight(L.fill.sky, L.fill.ground, L.fill.intensity);
    const rim = new DirectionalLight(L.rim.color, L.rim.intensity);
    rim.position.set(...L.rim.pos);
    const rim2 = new DirectionalLight(L.rim2.color, L.rim2.intensity);
    rim2.position.set(...L.rim2.pos);
    this.ringGlow = new PointLight(L.ringGlow.color, L.ringGlow.intensity, L.ringGlow.distance, 2);
    this.ringGlow.position.set(0, 0.95, 0.9);

    scene.add(this.key, this.key.target, fill, rim, rim2, this.ringGlow);
  }

  setShadows(on: boolean, size: number): void {
    this.key.castShadow = on;
    if (on && this.key.shadow.mapSize.x !== size) {
      this.key.shadow.mapSize.set(size, size);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null;
    }
  }

  update(t: number): void {
    this.ringGlow.intensity = L.ringGlow.intensity * (0.85 + 0.15 * Math.sin(t * 2.4));
  }
}
