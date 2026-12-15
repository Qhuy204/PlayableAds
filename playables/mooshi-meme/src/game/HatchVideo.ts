/**
 * Low-resolution chroma-keyed success videos. Each mp4 is inlined as base64 and prepared when the
 * player selects its tool, before the hatch animation.
 * Drawn by the ad's own WebGL renderer after the 3D scene as a single screen quad so only one
 * WebGL context is ever alive on iOS. The `.hatch-video` element is a pure layout/animation proxy.
 */
import {
  Camera, CustomBlending, Mesh, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Scene,
  ShaderMaterial, Vector2, Vector4, VideoTexture, type WebGLRenderer,
} from 'three';

const FRAG = /* glsl */ `
uniform sampler2D tVideo; uniform vec4 uCrop; uniform vec2 uShadow; uniform float uAlpha; uniform float uFlash; varying vec2 vLocal;
vec4 keyed(vec2 p){
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return vec4(0.0);
  vec3 c = texture2D(tVideo, uCrop.xy + p * uCrop.zw).rgb;
  float m = max(c.r, c.b), e = c.g - m, a = 1.0;
  if (c.g > 0.2745 && e > 0.0941) { a = clamp(1.0 - (e - 0.0941) / 0.1647, 0.0, 1.0); if (a < 0.98) c.g = m; }
  c = mix(c, vec3(1.0, 0.98, 0.92), uFlash * 0.36);
  return vec4(c * a, a);
}
void main(){
  vec4 c = keyed(vLocal);
  vec2 s = vLocal + vec2(0.0, uShadow.x);
  float b = uShadow.y;
  float sh = (keyed(s).a * 2.0 + keyed(s + vec2(b, 0.0)).a + keyed(s - vec2(b, 0.0)).a
    + keyed(s + vec2(0.0, b)).a + keyed(s - vec2(0.0, b)).a) / 6.0 * 0.42;
  vec4 shadow = vec4(vec3(0.11, 0.03, 0.27) * sh, sh);
  gl_FragColor = (c + shadow * (1.0 - c.a)) * uAlpha;
}`;

const VERT = /* glsl */ `
uniform vec4 uRect; uniform vec4 uBox; varying vec2 vLocal;
void main(){
  vec2 t = position.xy * 0.5 + 0.5;
  vec2 ndc = mix(uRect.xy, uRect.zw, t);
  vLocal = (ndc - uBox.xy) / max(uBox.zw - uBox.xy, vec2(0.0001));
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

type Crop = [number, number, number, number];
type Clip = { data: string; crop?: Crop; size?: number; bottom?: number };

export class HatchVideo {
  /** Layout and animation proxy; never gets a drawing context. */
  readonly canvas = document.createElement('canvas');
  private video: HTMLVideoElement | null = null;
  private material: ShaderMaterial | null = null;
  private scene = new Scene();
  private camera = new Camera();
  private playing = false;
  private revealTime = 0;
  private fxMode: 'none' | 'reveal' = 'none';
  private clips: Record<string, Clip>;
  /** Blob URLs made so far, by clip key. */
  private urls: Record<string, string> = {};
  private current = '';

  constructor(parent: HTMLElement, private renderer: WebGLRenderer, clips: Record<string, Clip> | string = {}) {
    this.clips = typeof clips === 'string' ? { main: { data: clips } } : clips;
    if (Object.keys(this.clips).length > 0) {
      this.canvas.className = 'hatch-video';
      this.canvas.setAttribute('aria-hidden', 'true');
      const video = this.video = document.createElement('video');
      video.playsInline = true;
      video.preload = 'none';
      video.loop = true;
      const texture = new VideoTexture(video);
      texture.colorSpace = NoColorSpace;
      texture.generateMipmaps = false;
      this.material = new ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
        blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        uniforms: {
          tVideo: { value: texture }, uCrop: { value: new Vector4(0, 0, 1, 1) }, uShadow: { value: new Vector2() },
          uAlpha: { value: 0 }, uFlash: { value: 0 }, uRect: { value: new Vector4() }, uBox: { value: new Vector4() },
        },
      });
      const quad = new Mesh(new PlaneGeometry(2, 2), this.material);
      quad.frustumCulled = false;
      this.scene.add(quad);
      video.addEventListener('loadedmetadata', () => {
        const [, , cw, ch] = this.crop();
        const w = video.videoWidth * cw, h = video.videoHeight * ch;
        const scale = Math.min(1, 480 / w, 720 / h);
        this.canvas.width = Math.max(1, Math.round(w * scale));
        this.canvas.height = Math.max(1, Math.round(h * scale));
        this.canvas.style.aspectRatio = `${this.canvas.width} / ${this.canvas.height}`;
        this.canvas.style.setProperty('--meme-ratio', String(w / h));
        this.applyClipStyle();
      });
      video.addEventListener('error', () => this.stop());
      parent.appendChild(this.canvas);
    }
  }

  /** Compile the keying program at boot, so the hatch never waits on the driver. */
  compile(): void { if (this.material) this.renderer.compile(this.scene, this.camera); }

  setMuted(muted: boolean): void { if (this.video) this.video.muted = muted; }

  debug() {
    const v = this.video;
    return { clip: this.current, playing: this.playing, paused: v ? v.paused : true, ready: v ? v.readyState : 0, duration: v ? v.duration : 0, width: v ? v.videoWidth : 0, height: v ? v.videoHeight : 0, muted: v ? v.muted : false, gpu: true, fx: this.fxMode };
  }

  private crop(): Crop { return this.clips[this.current]?.crop ?? [0, 0, 1, 1]; }

  private applyClipStyle(): void {
    const clip = this.clips[this.current];
    const sz = clip?.size ?? 28;
    this.canvas.style.setProperty('--meme-h', `${sz}vh`);
    this.canvas.style.setProperty('--meme-h-land', `${(sz * 1.18).toFixed(2)}vh`);
    this.canvas.style.setProperty('--meme-bottom', `${clip?.bottom ?? 39}%`);
  }

  prepare(key = Object.keys(this.clips)[0]): void {
    const data = this.clips[key]?.data;
    if (!data || !this.video || !this.material || this.current === key) return;
    let url = this.urls[key];
    if (!url) {
      const bin = atob(data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      url = this.urls[key] = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    }
    this.current = key;
    const [x, y, w, h] = this.crop();
    this.material.uniforms.uCrop.value.set(x, 1 - y - h, w, h);
    this.applyClipStyle();
    this.video.preload = 'auto';
    this.video.src = url;
    this.video.load();
  }

  /** Mark reveal active (used by Shimeji mode alongside the 3D pedestal light column). */
  markReveal(): void { this.fxMode = 'reveal'; this.revealTime = 0; }

  async play(key = Object.keys(this.clips)[0], riseFrom = 0): Promise<void> {
    if (!this.clips[key] || !this.video) return;
    this.stop();
    this.prepare(key);
    this.playing = true;
    this.fxMode = 'reveal';
    this.revealTime = 0;
    this.applyClipStyle();
    this.canvas.style.setProperty('--meme-start-y', `${riseFrom}px`);
    try { await this.video.play(); }
    catch {
      // Some ad webviews refuse audible autoplay even after gameplay input; keep the visual.
      this.video.muted = true;
      try { await this.video.play(); } catch { this.stop(); return; }
    }
    if (this.playing) this.canvas.classList.add('show');
  }

  stop(): void {
    this.playing = false;
    this.fxMode = 'none';
    this.revealTime = 0;
    if (this.video) {
      this.video.pause();
      if (this.video.currentTime > 0) this.video.currentTime = 0;
      this.canvas.classList.remove('show');
    }
  }

  /** Draw the keyed video over the finished scene frame, in the same WebGL context. */
  render(dt = 0): void {
    if (!this.playing || !this.video || !this.material || this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    this.revealTime += dt;
    const alpha = Number(getComputedStyle(this.canvas).opacity);
    if (!(alpha > 0.001)) return;
    const stage = this.renderer.domElement.getBoundingClientRect(), b = this.canvas.getBoundingClientRect();
    if (b.width < 1 || b.height < 1 || stage.width < 1) return;
    const nx = (px: number) => ((px - stage.left) / stage.width) * 2 - 1;
    const ny = (py: number) => 1 - ((py - stage.top) / stage.height) * 2;
    const u = this.material.uniforms;
    u.uShadow.value.set((0.008 * innerHeight) / b.height, (0.006 * innerHeight) / b.height);
    const m = 0.025 * innerHeight;
    u.uBox.value.set(nx(b.left), ny(b.bottom), nx(b.right), ny(b.top));
    u.uRect.value.set(nx(b.left - m), ny(b.bottom + m * 1.5), nx(b.right + m), ny(b.top - m));
    u.uAlpha.value = Math.min(1, alpha);
    const fl = Math.max(0, 1 - this.revealTime / 0.24);
    u.uFlash.value = fl * fl;
    const r = this.renderer, autoClear = r.autoClear;
    r.setRenderTarget(null);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    r.autoClear = autoClear;
  }
}
