/**
 * Renders the real 3D tool models into small images for the inventory tray, once at boot:
 * same geometry and materials as gameplay, one draw per slot instead of six live tools.
 * Draws into a corner of the main canvas and copies it out at once (no readback stall, no
 * second WebGL context, tone mapping identical to the scene).
 */
import { Box3, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, type Texture, type WebGLRenderer } from 'three';
import type { Tool } from './Tools.ts';

export function renderIcons(renderer: WebGLRenderer, env: Texture | null, tools: Tool[], size: number): Record<string, string> {
  const scene = new Scene();
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  const key = new DirectionalLight(0xfff0d5, 2.6);
  key.position.set(-2, 3, 4);
  const rim = new DirectionalLight(0xc9b0ff, 1.6);
  rim.position.set(2, 1, -3);
  scene.add(key, rim, new HemisphereLight(0xd8d0ff, 0x6a4ab0, 0.9));
  const cam = new PerspectiveCamera(30, 1, 0.1, 50);
  const pr = renderer.getPixelRatio();
  const px = Math.round(size * pr);
  const canvas = renderer.domElement;
  const out: Record<string, string> = {};
  const c2 = document.createElement('canvas');
  c2.width = c2.height = px;
  const g = c2.getContext('2d')!;
  const prevClear = renderer.getClearAlpha();
  const shadows = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false;
  for (const tool of tools) {
    const parent = tool.root.parent;
    const saved = { p: tool.root.position.clone(), q: tool.root.quaternion.clone(), s: tool.root.scale.clone(), v: tool.root.visible };
    scene.add(tool.root);
    tool.root.position.set(0, 0, 0);
    tool.root.scale.setScalar(1);
    tool.root.visible = true;
    // Three-quarter showcase angle, like an inventory card.
    tool.root.rotation.set(0.12, -0.5, tool.id === 'bomb' || tool.id === 'ice' ? 0 : -0.62);
    tool.update(0.4);
    tool.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(tool.root);
    const c = box.getCenter(new Vector3());
    const r = box.getSize(new Vector3()).length() / 2;
    cam.position.set(c.x, c.y + r * 0.15, c.z + r / Math.tan((cam.fov * Math.PI) / 360) * 0.74);
    cam.lookAt(c);
    cam.updateProjectionMatrix();
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, size, size);
    renderer.setScissor(0, 0, size, size);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    g.clearRect(0, 0, px, px);
    g.drawImage(canvas, 0, canvas.height - px, px, px, 0, 0, px, px);
    out[tool.id] = c2.toDataURL('image/png');
    scene.remove(tool.root);
    if (parent) parent.add(tool.root);
    tool.root.position.copy(saved.p); tool.root.quaternion.copy(saved.q); tool.root.scale.copy(saved.s); tool.root.visible = saved.v;
  }
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, canvas.width / pr, canvas.height / pr);
  renderer.setClearColor(0x000000, prevClear);
  renderer.shadowMap.enabled = shadows;
  return out;
}
