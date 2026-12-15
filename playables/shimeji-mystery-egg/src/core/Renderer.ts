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
  ACESFilmicToneMapping, BufferGeometry, Camera, Float32BufferAttribute, HalfFloatType, Mesh, MeshDepthMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, SRGBColorSpace,
  Scene, ShaderMaterial, Vector2, BackSide, DoubleSide, FrontSide, WebGLRenderTarget, WebGLRenderer, type Object3D, type Texture,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CONFIG, LAYER_BG, type QualityTier } from '../config/spec.ts';

export function webglAvailable(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    // Release the probe at once: iOS counts every live context against the page.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

// Tone mapping, sRGB conversion and the final grade in one fullscreen pass. This is exactly
// OutputPass followed by the old grade shader, fused so medium/high tiers pay one less pass.
// The tone-mapping functions are embedded (rather than relying on three.js' auto-injected
// chunks) because this pass must compile identically whether or not a render target is active.
function makeFinishMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: null as Texture | null },
      toneMappingExposure: { value: CONFIG.lighting.exposure },
      uVig: { value: 0.42 },
      uSat: { value: 1.08 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float toneMappingExposure; uniform float uVig; uniform float uSat;
      varying vec2 vUv;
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
        vec4 c = texture2D(tDiffuse, vUv);
        float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        c.rgb = (lum >= 0.0 && lum <= 65000.0) ? clamp(c.rgb, 0.0, 64.0) : vec3(0.0);
        c.rgb = ACESFilmicToneMapping(c.rgb);
        c = sRGBTransferOETF(vec4(c.rgb, 1.0));
        float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
        c.rgb = mix(vec3(l), c.rgb, uSat);
        vec2 d = (vUv - 0.5) * vec2(1.0, 1.25);
        float v = smoothstep(0.35, 0.95, length(d));
        c.rgb *= mix(vec3(1.0), vec3(0.62, 0.5, 0.82), v * uVig);
        gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), 1.0);
      }`,
  });
}


/**
 * Run the UnrealBloomPass mip chain only as far as the configured weights need it. The stock
 * pass always renders all five mips even when the last composite weight is zero. Because mip i
 * only depends on mips below i, skipping trailing zero-weight mips is bit-for-bit equivalent.
 */
const BLUR_X = new Vector2(1, 0);
const BLUR_Y = new Vector2(0, 1);

/** Phones and tablets: touch-first devices or a mobile user agent (iPadOS reports a Mac UA). */
export function isMobileDevice(): boolean {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua)
    || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    || matchMedia('(pointer: coarse)').matches;
}

/** Conservative first guess for adaptive quality. Phones never start in high: a recent iPhone can
 * hold 60 fps there, but only by running the GPU flat out, which heats the device within a minute
 * and then thermal throttling makes it lag. Phones are capped at CONFIG.quality.mobileMaxTier. */
function detectInitialTier(): QualityTier {
  if (!isMobileDevice()) return 'high';
  const nav = navigator as Navigator & { deviceMemory?: number };
  // Safari hides deviceMemory and may round hardwareConcurrency down; every WebGL2-capable
  // iPhone (A12 and later) handles medium comfortably.
  if (/iPhone|iPad|iPod|Macintosh/.test(nav.userAgent)) return 'medium';
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory || 4;
  return cores <= 4 || memory <= 3 ? 'low' : 'medium';
}

function trimBloomMips(bloom: UnrealBloomPass, activeMips: number): void {
  const pass = bloom as unknown as Record<string, any>;
  pass.render = (renderer: WebGLRenderer, _writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget, _deltaTime: number, maskActive: boolean): void => {
    renderer.getClearColor(pass._oldClearColor);
    pass._oldClearAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    renderer.setClearColor(pass.clearColor, 0);
    if (maskActive) renderer.state.buffers.stencil.setTest(false);

    if (pass.renderToScreen) {
      pass._fsQuad.material = pass._basic;
      pass._basic.map = readBuffer.texture;
      renderer.setRenderTarget(null);
      renderer.clear();
      pass._fsQuad.render(renderer);
    }

    pass.highPassUniforms.tDiffuse.value = readBuffer.texture;
    pass.highPassUniforms.luminosityThreshold.value = pass.threshold;
    pass._fsQuad.material = pass.materialHighPassFilter;
    renderer.setRenderTarget(pass.renderTargetBright);
    renderer.clear();
    pass._fsQuad.render(renderer);

    let inputRenderTarget = pass.renderTargetBright as WebGLRenderTarget;
    for (let i = 0; i < activeMips; i++) {
      pass._fsQuad.material = pass.separableBlurMaterials[i];
      pass.separableBlurMaterials[i].uniforms.colorTexture.value = inputRenderTarget.texture;
      pass.separableBlurMaterials[i].uniforms.direction.value = BLUR_X;
      renderer.setRenderTarget(pass.renderTargetsHorizontal[i]);
      renderer.clear();
      pass._fsQuad.render(renderer);

      pass.separableBlurMaterials[i].uniforms.colorTexture.value = pass.renderTargetsHorizontal[i].texture;
      pass.separableBlurMaterials[i].uniforms.direction.value = BLUR_Y;
      renderer.setRenderTarget(pass.renderTargetsVertical[i]);
      renderer.clear();
      pass._fsQuad.render(renderer);
      inputRenderTarget = pass.renderTargetsVertical[i];
    }

    pass._fsQuad.material = pass.compositeMaterial;
    pass.compositeMaterial.uniforms.bloomStrength.value = pass.strength;
    pass.compositeMaterial.uniforms.bloomRadius.value = pass.radius;
    pass.compositeMaterial.uniforms.bloomTintColors.value = pass.bloomTintColors;
    renderer.setRenderTarget(pass.renderTargetsHorizontal[0]);
    renderer.clear();
    pass._fsQuad.render(renderer);

    pass._fsQuad.material = pass.blendMaterial;
    pass.copyUniforms.tDiffuse.value = pass.renderTargetsHorizontal[0].texture;
    if (maskActive) renderer.state.buffers.stencil.setTest(true);

    if (pass.renderToScreen) {
      renderer.setRenderTarget(null);
      pass._fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(readBuffer);
      pass._fsQuad.render(renderer);
    }

    renderer.setClearColor(pass._oldClearColor, pass._oldClearAlpha);
    renderer.autoClear = oldAutoClear;
  };
}


/** Compile only renderables whose layers match the camera pass. renderer.compile(scene) ignores
 * object layers while enumerating materials, so using it directly creates expensive lit variants
 * for blurred-background materials that will only ever render in the unlit background pass. */
function compileLayerPass(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
  scene.traverse((object) => {
    const renderable = object as Mesh;
    if (!(renderable.isMesh || (renderable as unknown as { isPoints?: boolean }).isPoints || (renderable as unknown as { isLine?: boolean }).isLine || (renderable as unknown as { isSprite?: boolean }).isSprite)) return;
    if (!object.layers.test(camera.layers)) return;
    renderer.compile(object, camera, scene);
  });
}


/** Create the same MeshDepthMaterial program variants the shadow map will later use, without
 * drawing the shadow map during shader warmup (drawing would force immediate compilation). */
function compileShadowDepthVariants(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
  const depthBack = new MeshDepthMaterial({ side: BackSide });
  const depthFront = new MeshDepthMaterial({ side: FrontSide });
  const depthDouble = new MeshDepthMaterial({ side: DoubleSide });
  const swapped: { mesh: Mesh; material: Mesh['material'] }[] = [];
  scene.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.castShadow || Array.isArray(mesh.material)) return;
    const side = mesh.material.side;
    swapped.push({ mesh, material: mesh.material });
    mesh.material = side === DoubleSide ? depthDouble : side === BackSide ? depthFront : depthBack;
  });
  renderer.compile(scene, camera);
  for (const { mesh, material } of swapped) mesh.material = material;
  depthBack.dispose(); depthFront.dispose(); depthDouble.dispose();
}


export class Renderer {
  readonly renderer: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly bloom: UnrealBloomPass;
  private finishMaterial: ShaderMaterial;
  private composer: EffectComposer;
  private bgA: WebGLRenderTarget;
  private bgB: WebGLRenderTarget;
  private blur: ShaderMaterial;
  private quadScene = new Scene();
  private quadCam = new Camera();
  tier: QualityTier;
  private locked: boolean;
  private pendingTier: QualityTier | null = null;
  private readyTier: QualityTier | null = null;
  /** Highest tier the adaptive loop may reach on this device. */
  private maxTier: QualityTier;
  private acc = 0;
  private frames = 0;
  private ratioAcc = 0;
  private sinceChange = 0;
  /** Upgrades stay blocked for a while after a downgrade, so the tier cannot ping-pong. */
  private upgradeBlockMs = 0;
  private w = 1;
  private h = 1;
  onTierChange: (t: QualityTier) => void = () => {};
  lastCompileDebug: { issueMs: number; waitMs: number; programs: number } | null = null;

  constructor(container: HTMLElement, private scene: Scene, private camera: PerspectiveCamera, forced: QualityTier | null) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'gl';
    // Never pay for default-framebuffer MSAA: medium/high already use an MSAA composer
    // target, and low uses the same target without bloom/DOF. Canvas AA would double-pay on
    // every composer frame (a costly mistake on tiled mobile GPUs).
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
    this.bloom.materialHighPassFilter.fragmentShader = /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec3 defaultColor;
      uniform float defaultOpacity;
      uniform float luminosityThreshold;
      uniform float smoothWidth;
      varying vec2 vUv;
      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        float luma = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
        bool ok = (luma >= 0.0) && (luma <= 65000.0);
        vec3 safe = ok ? clamp(texel.rgb, 0.0, 64.0) : vec3(0.0);
        float v = ok ? luma : 0.0;
        vec4 outputColor = vec4(defaultColor.rgb, defaultOpacity);
        float alpha = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, v);
        gl_FragColor = mix(outputColor, vec4(safe, 1.0), alpha);
      }`;
    this.bloom.materialHighPassFilter.needsUpdate = true;
    // Tight glow: the widest mips would spread a bright ring over the whole frame as a haze.
    this.bloom.compositeMaterial.uniforms.bloomFactors.value = [...B.mipFactors];
    // The fifth configured mip has weight zero. Skip its two blur passes exactly, saving fill
    // without altering the composite image.
    trimBloomMips(this.bloom, 4);
    this.composer.addPass(this.bloom);
    this.finishMaterial = makeFinishMaterial();
    this.composer.addPass(new ShaderPass(this.finishMaterial));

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

    this.tier = forced ?? detectInitialTier();
    this.locked = forced !== null;
    this.maxTier = forced ?? (isMobileDevice() ? CONFIG.quality.mobileMaxTier : 'high');
  }

  get settings() { return CONFIG.quality[this.tier]; }

  setSize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    let pr = Math.min(window.devicePixelRatio || 1, this.settings.pixelRatio);
    // Pixel budget: a 6.7" phone at DPR 1.5 is already ~0.9 MP through an MSAA HDR target, bloom
    // and DOF. Larger viewports (tablets, landscape) lower the ratio instead of growing the fill.
    const maxPx = CONFIG.quality.maxPixels[this.tier];
    if (w * h * pr * pr > maxPx) pr = Math.max(1, Math.sqrt(maxPx / (w * h)));
    // One reallocation per buffer. three's setPixelRatio() resizes at the old size and then
    // setSize() resizes again; each canvas resize reallocates the backbuffer, and the
    // composer's MSAA HDR targets likewise. CSS size is left to the stylesheet.
    this.renderer.setDrawingBufferSize(w, h, pr);
    (this.composer as unknown as { _pixelRatio: number })._pixelRatio = pr;
    this.composer.setSize(w, h);
    // Bloom at half resolution is visually identical and a quarter of the fill cost.
    this.bloom.resolution.set(Math.round((w * pr) / 2), Math.round((h * pr) / 2));
    const bw = Math.max(2, Math.round(w * pr * this.settings.dofScale)), bh = Math.max(2, Math.round(h * pr * this.settings.dofScale));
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
    r.setRenderTarget(null);
    this.bloom.enabled = s.bloom;
    // The low tier used to render straight to the canvas, which made AA impossible without a
    // costly supersample or a multisampled default framebuffer. It now uses the same MSAA HDR
    // target with bloom disabled and the cosmetic grade neutralized, preserving the old low-tier
    // look while smoothing geometry edges.
    this.finishMaterial.uniforms.uVig.value = s.dof ? 0.42 : 0;
    this.finishMaterial.uniforms.uSat.value = s.dof ? 1.08 : 1;
    if (!s.dof) {
      cam.layers.set(0);
      cam.layers.enable(LAYER_BG);
      this.scene.background = null;
      this.composer.render();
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
    if (s.dofPasses >= 4) {
      this.blurPass(this.bgA, this.bgB, k * 2.2, 0);
      this.blurPass(this.bgB, this.bgA, 0, k * 2.2);
    }
    r.setRenderTarget(null);
    // 2-3. Sharp foreground over it.
    this.scene.background = this.bgA.texture;
    cam.layers.set(0);
    this.composer.render();
  }

  /**
   * Precompile scene materials and the post-processing chain without blocking on the driver.
   * Hidden gameplay objects are temporarily made visible by the caller before invoking this:
   * compile() uses visibility traversal, but no pixels are drawn here.
   */
  async compileAsync(backgroundObjects: Object3D[] = [], tier: QualityTier = this.tier): Promise<void> {
    void backgroundObjects;
    const postScene = new Scene();
    // Same position/uv-only triangle shape as three.js' internal FullscreenTriangleGeometry:
    // even an unused normal attribute would produce different program cache keys.
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    geo.setAttribute('uv', new Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    const materials = new Set<ShaderMaterial>();
    for (const pass of this.composer.passes) {
      const material = (pass as unknown as { material?: ShaderMaterial }).material;
      if (material && material !== this.finishMaterial) materials.add(material);
    }
    const b = this.bloom as unknown as Record<string, any>;
    for (const m of [b.materialHighPassFilter, b.compositeMaterial, b.blendMaterial, ...(b.separableBlurMaterials ?? [])]) {
      if (m) materials.add(m as ShaderMaterial);
    }
    for (const material of materials) {
      const mesh = new Mesh(geo, material);
      mesh.frustumCulled = false;
      postScene.add(mesh);
    }
    // The DOF blur really runs on a PlaneGeometry (which has normals), unlike the fullscreen
    // triangle used by EffectComposer. Geometry attributes are part of the program cache key.
    const blurGeo = new PlaneGeometry(2, 2);
    const blurMesh = new Mesh(blurGeo, this.blur);
    blurMesh.frustumCulled = false;
    postScene.add(blurMesh);
    // The fused finish pass is the only post pass rendered to the null target. Compile that
    // output-color-space variant explicitly; all other post materials render into HDR targets.
    const screenScene = new Scene();
    const finishMesh = new Mesh(geo, this.finishMaterial);
    finishMesh.frustumCulled = false;
    screenScene.add(finishMesh);

    // Material programs differ when rendering into an HDR target: tone mapping is only in the
    // null-target variant. compile() inherits the current target, so compile the variant the
    // active tier will really use; otherwise the first composer frame recompiles everything.
    const compileT0 = performance.now();
    const previousTarget = this.renderer.getRenderTarget();
    const previousShadows = this.renderer.shadowMap.enabled;
    const compileSettings = CONFIG.quality[tier];
    // Every tier now renders the scene into the composer's HDR MSAA target.
    try {
      const layerMask = this.camera.layers.mask;
      try {
        const hdrTarget = this.composer.readBuffer;
        this.renderer.setRenderTarget(hdrTarget);
        this.renderer.compile(postScene, this.quadCam);
        this.renderer.setRenderTarget(null);
        this.renderer.compile(screenScene, this.quadCam);
        this.renderer.setRenderTarget(hdrTarget);
        if (compileSettings.dof && compileSettings.shadows) {
          // The DOF background uses unlit, shadowless variants on LAYER_BG.
          this.camera.layers.set(LAYER_BG);
          this.renderer.shadowMap.enabled = false;
          compileLayerPass(this.renderer, this.scene, this.camera);
          this.camera.layers.set(0);
          this.renderer.shadowMap.enabled = true;
          compileLayerPass(this.renderer, this.scene, this.camera);
          compileShadowDepthVariants(this.renderer, this.scene, this.camera);
        } else {
          this.camera.layers.set(0);
          this.camera.layers.enable(LAYER_BG);
          this.renderer.shadowMap.enabled = compileSettings.shadows;
          compileLayerPass(this.renderer, this.scene, this.camera);
          if (compileSettings.shadows) compileShadowDepthVariants(this.renderer, this.scene, this.camera);
        }
      } finally {
        // Release shared GL state before yielding to the live render loop.
        this.camera.layers.mask = layerMask;
        this.renderer.shadowMap.enabled = previousShadows;
        this.renderer.setRenderTarget(previousTarget);
      }

      const compileIssueMs = performance.now() - compileT0;
      // compileAsync() cannot be used for both shadow variants: materialProperties.currentProgram
      // is overwritten by the second variant, so the first batch would no longer be tracked.
      // WebGLProgram.isReady() is non-blocking with KHR_parallel_shader_compile. Wait for every
      // program in the renderer cache; at boot all of them belong to this compile batch.
      const waitT0 = performance.now();
      await new Promise<void>((resolve) => {
        const check = () => {
          const programs = (this.renderer.info.programs ?? []) as unknown as { isReady?: () => boolean }[];
          if (programs.every((p) => !p.isReady || p.isReady())) resolve();
          else setTimeout(check, 10);
        };
        check();
      });
      this.lastCompileDebug = {
        issueMs: compileIssueMs,
        waitMs: performance.now() - waitT0,
        programs: (this.renderer.info.programs ?? []).length,
      };
    } finally {
      postScene.clear();
      screenScene.clear();
      geo.dispose();
      blurGeo.dispose();
    }
  }

  applyPendingTier(): void {
    if (!this.readyTier) return;
    this.tier = this.readyTier;
    this.readyTier = this.pendingTier = null;
    this.sinceChange = 0;
    this.setSize(this.w, this.h);
    this.onTierChange(this.tier);
  }

  /**
   * Feed the interval between two rendered frames and the interval the frame pacer aimed for.
   * Mobile WebGL is asynchronous, so CPU time says little about the GPU; a GPU that cannot keep
   * up shows as rendered frames arriving later than the target. Switches tier with hysteresis.
   */
  sample(intervalMs: number, targetMs: number): void {
    if (this.locked) return;
    const Q = CONFIG.quality;
    this.acc += intervalMs;
    this.frames++;
    this.sinceChange += intervalMs;
    this.upgradeBlockMs = Math.max(0, this.upgradeBlockMs - intervalMs);
    this.ratioAcc += Math.min(4, intervalMs / targetMs);
    if (this.acc < Q.windowSec * 1000) return;
    const ratio = this.ratioAcc / this.frames;
    this.acc = 0;
    this.frames = 0;
    this.ratioAcc = 0;
    if (this.sinceChange < 3000 || this.pendingTier) return;
    const order: QualityTier[] = ['low', 'medium', 'high'];
    let i = order.indexOf(this.tier);
    const ceiling = order.indexOf(this.maxTier);
    if (i > ceiling) i = ceiling;
    else if (ratio > Q.downgradeAboveRatio && i > 0) { i--; this.upgradeBlockMs = Q.upgradeBlockSec * 1000; }
    else if (ratio < Q.upgradeBelowRatio && i < ceiling && this.upgradeBlockMs <= 0) i++;
    else return;
    // Compile the destination variant before switching. Low renders to the null target while
    // medium/high render into HDR targets; switching first would otherwise turn the adaptation
    // itself into a multi-hundred-millisecond shader-compile hitch.
    const next = order[i];
    this.pendingTier = next;
    void this.compileAsync([], next).then(() => {
      if (this.pendingTier !== next) return;
      // Resizing clears the canvas. Apply only in a frame that will immediately redraw it.
      this.readyTier = next;
    }, () => { this.pendingTier = null; });
  }
}
