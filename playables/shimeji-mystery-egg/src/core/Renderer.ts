/**
 * WebGL2 renderer with three passes per frame on the high and medium tiers:
 *  1. Background (LAYER_BG: sky, arch, clouds, floor reflections) at a third of the resolution,
 *     blurred twice: cheap depth of field, and the glossy-floor blur for free.
 *  2. The sharp foreground over it, in HDR, with threshold bloom: the threshold sits above every
 *     lit surface, so only emissive parts glow.
 *  3. Output (tone mapping, sRGB) and a light grade: vignette and a touch of saturation.
 * The low tier renders everything sharp in one plain pass. Tiers follow measured frame time.
 */
import {
  ACESFilmicToneMapping, Camera, HalfFloatType, Mesh, PCFShadowMap, PerspectiveCamera, PlaneGeometry, SRGBColorSpace,
  Scene, ShaderMaterial, Vector2, WebGLRenderTarget, WebGLRenderer, type Texture,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CONFIG, LAYER_BG, type QualityTier } from '../config/spec.ts';

export function webglAvailable(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

const GRADE = {
  uniforms: { tDiffuse: { value: null as Texture | null }, uVig: { value: 0.42 }, uSat: { value: 1.08 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uVig; uniform float uSat; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      vec2 d = (vUv - 0.5) * vec2(1.0, 1.25);
      float v = smoothstep(0.35, 0.95, length(d));
      c.rgb *= mix(vec3(1.0), vec3(0.62, 0.5, 0.82), v * uVig);
      gl_FragColor = c;
    }`,
};

export class Renderer {
  readonly renderer: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly bloom: UnrealBloomPass;
  private composer: EffectComposer;
  private bgA: WebGLRenderTarget;
  private bgB: WebGLRenderTarget;
  private blur: ShaderMaterial;
  private quadScene = new Scene();
  private quadCam = new Camera();
  tier: QualityTier;
  private locked: boolean;
  private acc = 0;
  private frames = 0;
  private sinceChange = 0;
  private w = 1;
  private h = 1;
  onTierChange: (t: QualityTier) => void = () => {};

  constructor(container: HTMLElement, private scene: Scene, private camera: PerspectiveCamera, forced: QualityTier | null) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'gl';
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    container.prepend(this.canvas);
    const r = this.renderer;
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = CONFIG.lighting.exposure;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;

    this.composer = new EffectComposer(r, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(scene, camera));
    const B = CONFIG.bloom;
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), B.strength, B.radius, B.threshold);
    // Tight glow: the widest mips would spread a bright ring over the whole frame as a haze.
    this.bloom.compositeMaterial.uniforms.bloomFactors.value = [...B.mipFactors];
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass(GRADE));

    const opts = { type: HalfFloatType, depthBuffer: true };
    this.bgA = new WebGLRenderTarget(1, 1, opts);
    this.bgB = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    this.blur = new ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tMap: { value: null }, uStep: { value: new Vector2() } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap; uniform vec2 uStep; varying vec2 vUv;
        void main(){
          vec4 c = texture2D(tMap, vUv) * 0.2270270270;
          c += (texture2D(tMap, vUv + uStep * 1.3846153846) + texture2D(tMap, vUv - uStep * 1.3846153846)) * 0.3162162162;
          c += (texture2D(tMap, vUv + uStep * 3.2307692308) + texture2D(tMap, vUv - uStep * 3.2307692308)) * 0.0702702703;
          gl_FragColor = c;
        }`,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.blur);
    quad.frustumCulled = false;
    this.quadScene.add(quad);

    this.tier = forced ?? 'high';
    this.locked = forced !== null;
  }

  get settings() { return CONFIG.quality[this.tier]; }

  setSize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const pr = Math.min(window.devicePixelRatio || 1, this.settings.pixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    // Bloom at half resolution is visually identical and a quarter of the fill cost.
    this.bloom.resolution.set(Math.round((w * pr) / 2), Math.round((h * pr) / 2));
    const bw = Math.max(2, Math.round(w * pr * CONFIG.dof.scale)), bh = Math.max(2, Math.round(h * pr * CONFIG.dof.scale));
    this.bgA.setSize(bw, bh);
    this.bgB.setSize(bw, bh);
  }

  private blurPass(src: WebGLRenderTarget, dst: WebGLRenderTarget, dx: number, dy: number): void {
    this.blur.uniforms.tMap.value = src.texture;
    this.blur.uniforms.uStep.value.set(dx / src.width, dy / src.height);
    this.renderer.setRenderTarget(dst);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  render(): void {
    const r = this.renderer, cam = this.camera, s = this.settings;
    if (!s.dof) {
      cam.layers.set(0);
      cam.layers.enable(LAYER_BG);
      this.scene.background = null;
      if (s.bloom) this.composer.render(); else r.render(this.scene, cam);
      return;
    }
    // 1. Background, blurred.
    cam.layers.set(LAYER_BG);
    this.scene.background = null;
    const shadows = r.shadowMap.enabled;
    r.shadowMap.enabled = false;
    r.setRenderTarget(this.bgA);
    r.clear();
    r.render(this.scene, cam);
    r.shadowMap.enabled = shadows;
    const k = CONFIG.dof.spread;
    this.blurPass(this.bgA, this.bgB, k, 0);
    this.blurPass(this.bgB, this.bgA, 0, k);
    this.blurPass(this.bgA, this.bgB, k * 2.2, 0);
    this.blurPass(this.bgB, this.bgA, 0, k * 2.2);
    r.setRenderTarget(null);
    // 2-3. Sharp foreground over it.
    this.scene.background = this.bgA.texture;
    cam.layers.set(0);
    if (s.bloom) this.composer.render(); else r.render(this.scene, cam);
  }

  /** Feed real frame time; switches tier with hysteresis. */
  sample(dtMs: number): void {
    if (this.locked) return;
    this.acc += dtMs;
    this.frames++;
    this.sinceChange += dtMs;
    if (this.acc < CONFIG.quality.windowSec * 1000) return;
    const avg = this.acc / this.frames;
    this.acc = 0;
    this.frames = 0;
    if (this.sinceChange < 3000) return;
    const order: QualityTier[] = ['low', 'medium', 'high'];
    let i = order.indexOf(this.tier);
    if (avg > CONFIG.quality.downgradeAboveMs && i > 0) i--;
    else if (avg < CONFIG.quality.upgradeBelowMs && i < 2) i++;
    else return;
    this.tier = order[i];
    this.sinceChange = 0;
    this.setSize(this.w, this.h);
    this.onTierChange(this.tier);
  }
}
