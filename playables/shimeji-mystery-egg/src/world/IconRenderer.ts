/**
 * Renders the real 3D tool models into small images for the inventory tray: same geometry and
 * materials as gameplay, one draw per slot instead of six live tools.
 *
 * Performance notes:
 *  - generation is incremental (one tool per task/frame) so it cannot monopolize boot;
 *  - medium/high tiers render into a small HDR target and tone-map in a tiny final pass, reusing
 *    the same render-target program variants as gameplay instead of compiling a second direct-
 *    canvas variant of every tool material just for icons;
 *  - copying still goes through a corner of the main canvas: no readback stall and no second
 *    WebGL context.
 */
import {
  Box3, DirectionalLight, HalfFloatType, HemisphereLight, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  Scene, ShaderMaterial, Vector3, WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three';
import type { Tool } from './Tools.ts';

export interface IconOptions {
  /** Render tool materials into an HDR target before tone mapping (the composer variant). */
  hdr: boolean;
  /** Progressive hook so the tray can update one slot at a time. */
  onIcon?: (id: string, dataUrl: string) => void;
  /**
   * Draws the full scene again. Each icon is drawn into a corner of the main canvas, and the
   * browser presents that canvas at the end of the frame: without a redraw, a frame the main
   * loop skipped (not started yet, or a 30 fps calm frame) shows only the icon on a blank page.
   */
  redraw?: () => void;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** The same ACES/sRGB transform the direct canvas path applies inside object materials. */
function makeOutputMaterial(exposure: number): ShaderMaterial {
  return new ShaderMaterial({
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    uniforms: { tMap: { value: null as Texture | null }, toneMappingExposure: { value: exposure } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform float toneMappingExposure; varying vec2 vUv;
      vec3 RRTAndODTFit(vec3 v) {
        vec3 a = v * (v + 0.0245786) - 0.000090537;
        vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
        return a / b;
      }
      vec3 ACESFilmicToneMapping(vec3 color) {
        const mat3 ACESInputMat = mat3(
          vec3(0.59719, 0.07600, 0.02840),
          vec3(0.35458, 0.90834, 0.13383),
          vec3(0.04823, 0.01566, 0.83777)
        );
        const mat3 ACESOutputMat = mat3(
          vec3(1.60475, -0.10208, -0.00327),
          vec3(-0.53108, 1.10813, -0.07276),
          vec3(-0.07367, -0.00605, 1.07602)
        );
        color *= toneMappingExposure / 0.6;
        color = ACESInputMat * color;
        color = RRTAndODTFit(color);
        color = ACESOutputMat * color;
        return clamp(color, 0.0, 1.0);
      }
      void main(){
        vec4 c = texture2D(tMap, vUv);
        c.rgb = ACESFilmicToneMapping(c.rgb);
        gl_FragColor = sRGBTransferOETF(c);
      }`,
  });
}

export async function renderIcons(
  renderer: WebGLRenderer,
  env: Texture | null,
  tools: Tool[],
  size: number,
  options: IconOptions,
): Promise<Record<string, string>> {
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

  const hdrTarget = options.hdr
    ? new WebGLRenderTarget(px, px, { type: HalfFloatType, depthBuffer: true, samples: 4 })
    : null;
  const output = hdrTarget ? makeOutputMaterial(renderer.toneMappingExposure) : null;
  const outputScene = new Scene();
  const outputCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  if (hdrTarget && output) {
    output.uniforms.tMap.value = hdrTarget.texture;
    const quad = new Mesh(new PlaneGeometry(2, 2), output);
    quad.frustumCulled = false;
    outputScene.add(quad);
  }

  try {
    for (const tool of tools) {
      // One icon per frame/task: even a slow driver can never turn all six into one boot-long block.
      await nextFrame();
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

      renderer.setClearColor(0x000000, 0);
      if (hdrTarget) {
        renderer.setRenderTarget(hdrTarget);
        renderer.clear();
        renderer.render(scene, cam);
        renderer.setRenderTarget(null);
      }
      renderer.setScissorTest(true);
      renderer.setViewport(0, 0, size, size);
      renderer.setScissor(0, 0, size, size);
      renderer.clear();
      renderer.render(hdrTarget ? outputScene : scene, hdrTarget ? outputCam : cam);
      g.clearRect(0, 0, px, px);
      g.drawImage(canvas, 0, canvas.height - px, px, px, 0, 0, px, px);
      out[tool.id] = c2.toDataURL('image/png');
      options.onIcon?.(tool.id, out[tool.id]);

      scene.remove(tool.root);
      if (parent) parent.add(tool.root);
      tool.root.position.copy(saved.p); tool.root.quaternion.copy(saved.q); tool.root.scale.copy(saved.s); tool.root.visible = saved.v;
      // Restore the renderer before yielding: the main loop renders between icons.
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, canvas.width / pr, canvas.height / pr);
      renderer.setClearColor(0x000000, prevClear);
      renderer.shadowMap.enabled = shadows;
      tool.root.updateMatrixWorld(true);
      options.redraw?.();
      renderer.shadowMap.enabled = false;
    }
  } finally {
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, canvas.width / pr, canvas.height / pr);
    renderer.setClearColor(0x000000, prevClear);
    renderer.shadowMap.enabled = shadows;
    hdrTarget?.dispose();
    output?.dispose();
  }
  return out;
}
