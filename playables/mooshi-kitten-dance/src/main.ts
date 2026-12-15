/** M1 entry: scene, egg, pedestal, environment, lighting, framing and the render loop. */
import { Box3, FloatType, Group, Scene, Timer, Vector3, WebGLRenderTarget, type Object3D } from 'three';
import { CONFIG, LAYER_BG, type QualityTier } from './config/spec.ts';
import { CameraManager } from './core/CameraManager.ts';
import { Renderer, webglAvailable } from './core/Renderer.ts';
import { Egg, bakedTarget } from './world/Egg.ts';
import { Environment } from './world/Environment.ts';
import { Lighting } from './world/Lighting.ts';
import { IceFx } from './effects/IceFx.ts';
import { Vfx } from './effects/Vfx.ts';
import { ContactPuffs } from './effects/ContactPuffs.ts';
import { Pedestal } from './world/Pedestal.ts';
import { Fracture } from './world/Fracture.ts';
import { renderIcons } from './world/IconRenderer.ts';
import { BAKED_ICONS } from './assets/icons/index.ts';
import { TOOL_ORDER, createTools } from './world/Tools.ts';
import { buildTray } from './ui/Tray.ts';
import { Hud } from './ui/Hud.ts';
import { COPY } from './config/copy.ts';
import type { ToolId } from './world/Tools.ts';
import { GameView } from './game/GameView.ts';
import { Character, type ClipName } from './characters/Character.ts';
import { setupFit, type FitState } from './characters/fitmode.ts';
import { createAdapter } from './ad/adapter.ts';
import { SoundFx } from './audio/SoundFx.ts';
import { HatchVideo } from './game/HatchVideo.ts';
import { CREATIVE } from './config/creative.ts';
import { hideLoader, nextPaint, setLoad } from './ui/Loader.ts';

/** Boot phase timestamps (ms since navigation), read by qa/bootprof.mjs. */
const bootMarks: Record<string, number> = ((window as unknown as { __bootMarks?: Record<string, number> }).__bootMarks ??= {});
const mark = (name: string) => { bootMarks[name] = Math.round(performance.now()); };
mark('script');
const stage = document.getElementById('stage')!;
const params = new URLSearchParams(location.search);
/** QA only: run the game clock faster (software WebGL renders a frame or two per second). */
const simSpeed = Math.min(8, Math.max(1, Number(params.get('simspeed')) || 1));
const forced = (['high', 'medium', 'low'] as const).find((q) => q === params.get('q')) ?? null;

async function boot(): Promise<void> {
  // Let the loading screen paint before the scene is built: everything below is CPU-heavy.
  await nextPaint(2);
  if (!webglAvailable()) {
    hideLoader();
    document.getElementById('fallback')!.hidden = false;
    return;
  }
  const scene = new Scene();
  const cam = new CameraManager();
  cam.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const view = new Renderer(stage, scene, cam.camera, forced);
  mark('renderer');
  setLoad(0.15);
  await nextPaint();
  const lights = new Lighting(scene, view.renderer);
  mark('lights');
  const env = new Environment(scene, view.renderer, CONFIG.quality[view.tier].particles);
  const pedestal = new Pedestal();
  mark('env');
  const egg = new Egg(view.renderer, CONFIG.quality[view.tier].marbleSize);
  mark('egg');
  setLoad(0.4);
  await nextPaint();
  scene.add(env.root, pedestal.root, egg.root);

  // Floor reflection: mirrored clones (shared geometry and materials) drawn in the background
  // pass, so they come out blurred like a glossy floor and cost no extra full-resolution pass.
  const mirror = new Group();
  mirror.scale.y = -1;
  const pedClone = pedestal.root.clone(true);
  const eggClone = egg.root.clone(true);
  mirror.add(pedClone, eggClone);
  mirror.traverse((o) => { o.layers.set(LAYER_BG); o.castShadow = false; o.receiveShadow = false; });
  scene.add(mirror);
  const eggNodes: Object3D[] = [], eggCloneNodes: Object3D[] = [];
  egg.root.traverse((o) => eggNodes.push(o));
  eggClone.traverse((o) => eggCloneNodes.push(o));
  const syncMirror = () => {
    for (let i = 0; i < eggNodes.length; i++) {
      const a = eggNodes[i], b = eggCloneNodes[i];
      b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale); b.visible = a.visible;
    }
  };

  // Start compiling the opening shaders as soon as the visible core exists. Fracture geometry,
  // tools and VFX pools are then built while the driver compiles in parallel
  // (KHR_parallel_shader_compile), instead of one long synchronous stall in the first frame.
  const openingCompile = view.compileAsync([env.root, mirror]);
  mark('compileStart');
  setLoad(0.5);
  await nextPaint();
  const fracture = new Fracture(egg);
  const puffs = new ContactPuffs(1);
  scene.add(puffs.points);
  const iceFx = new IceFx();
  scene.add(iceFx.points);
  const vfx = new Vfx(fracture, CONFIG.quality[view.tier].slimeRes);
  const contact = new Vector3();
  // Dust from the rim of the egg's base, where the camera can see it.
  const baseR = egg.profile.r(CONFIG.egg.height * 0.07) + 0.06;
  egg.onContact = (x, side, power) => {
    contact.set(x * 0.3, CONFIG.pedestal.seatY + 0.06, 0);
    puffs.emit(contact, baseR, side, power);
  };

  const applyTier = (t: QualityTier) => {
    const q = CONFIG.quality[t];
    lights.setShadows(q.shadows, q.shadowMap);
    view.renderer.shadowMap.enabled = q.shadows;
    document.documentElement.dataset.quality = t;
  };
  view.onTierChange = applyTier;
  applyTier(view.tier);

  // Tools: real 3D models; the tray shows icons rendered from the same models.
  mark('fx');
  const tools = createTools(view.tier === 'high');
  mark('tools');
  setLoad(0.7);
  await nextPaint();
  const toolList = TOOL_ORDER.map((id) => tools[id]);
  const showcase = params.get('view') === 'tools';
  const preset = params.get('ui');
  const charView = params.get('view') === 'chars';
  const fitMode = params.get('view') === 'fit';
  const review = showcase || preset !== null || charView || fitMode;
  // The tray icons are baked from these same models (qa/bakeicons.mjs), so the tray is complete
  // on the first frame and boot spends no GPU time on icons. ?icons=live renders them again.
  const liveIcons = params.get('icons') === 'live';
  const placeholderIcon = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
  const icons: Record<string, string> = liveIcons ? Object.fromEntries(TOOL_ORDER.map((id) => [id, placeholderIcon])) : BAKED_ICONS;
  const shelf = new Group();
  scene.add(shelf);
  if (review) toolList.forEach((tool, i) => {
    const holder = new Group();
    const box = new Box3().setFromObject(tool.root);
    const c = box.getCenter(new Vector3());
    tool.root.position.sub(c);
    holder.add(tool.root);
    holder.position.set(((i % 3) - 1) * 1.12, i < 3 ? 2.75 : 1.2, 0.9);
    holder.scale.setScalar(0.7);
    shelf.add(holder);
  });
  shelf.visible = showcase;
  if (showcase) { egg.root.visible = false; eggClone.visible = false; document.getElementById('headline')!.hidden = true; }
  const tray = buildTray(document.getElementById('hud')!, icons);
  const hud = new Hud(document.getElementById('hud')!);
  const sound = new SoundFx();
  const clipMap = CREATIVE.mode === 'video' ? Object.fromEntries(Object.values(CREATIVE.clips).map((c) => [c.key, c])) : {};
  const hatchVideo = new HatchVideo(hud.root, view.renderer, clipMap);
  hatchVideo.compile();
  const VIDEO_BY_TOOL_INFO = CREATIVE.mode === 'video'
    ? Object.fromEntries(Object.entries(CREATIVE.clips).map(([t, c]) => [t, { key: c.key, title: c.title, subtitle: c.subtitle, size: c.size ?? 28, bottom: c.bottom ?? 39 }]))
    : null;
  (window as unknown as { __soundDebug: () => unknown }).__soundDebug = () => sound.debug();
  hud.onMute = (muted) => {
    sound.setMuted(muted);
    hatchVideo.setMuted(muted);
    if (!muted) { sound.unlock(); sound.preview(); }
  };
  (window as unknown as { __toolTris: () => unknown }).__toolTris = () => Object.fromEntries(toolList.map((tl) => {
    let n = 0, calls = 0;
    tl.root.traverse((o) => { const m = o as unknown as { isMesh?: boolean; isInstancedMesh?: boolean; count?: number; geometry?: { index: { count: number } | null; attributes: { position: { count: number } } } }; if (!m.isMesh || !m.geometry) return; calls++; n += ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count! : 1); });
    return [tl.id, { triangles: Math.round(n), draws: calls }];
  }));

  // ---- Screen-space helpers for the HUD (glove targets).
  const v3 = new Vector3();
  const toScreen = (x: number, y: number, z: number): [number, number] => {
    v3.set(x, y, z).project(cam.camera);
    return [(v3.x * 0.5 + 0.5) * stage.clientWidth, (-v3.y * 0.5 + 0.5) * stage.clientHeight];
  };
  const eggRect = () => {
    const seat = CONFIG.pedestal.seatY, H = CONFIG.egg.height, W = CONFIG.egg.width;
    const [, top] = toScreen(0, seat + H, 0);
    const [, bot] = toScreen(0, seat, 0);
    const [l] = toScreen(-W / 2, seat + H * 0.42, 0);
    const [rr] = toScreen(W / 2, seat + H * 0.42, 0);
    return { x: l, y: top, w: rr - l, h: bot - top };
  };
  const slotCenter = (id: ToolId): [number, number] => {
    const b = tray.querySelector<HTMLElement>(`[data-tool="${id}"]`)!.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    return [b.left - s.left + b.width / 2, b.top - s.top + b.height * 0.45];
  };

  // ---- Review presets (?ui=...): static compositions of the UI kit and shader states.
  const holders = new Map<ToolId, Object3D>(toolList.map((tl) => [tl.id, tl.root.parent!]));
  const place: Record<ToolId, [number, number, number, number]> = {
    hammer: [-1.42, 2.45, 0.6, -0.75], axe: [1.15, 3.1, 0.6, 0.65], bomb: [-1.5, 1.05, 0.9, 0],
    wand: [1.5, 2.35, 0.6, 0.35], feather: [1.3, 2.05, 0.8, 0.7], ice: [-1.45, 1.3, 0.9, 0],
  };
  const showTool = (id: ToolId) => {
    shelf.visible = true;
    for (const [tid, h] of holders) {
      h.visible = tid === id;
      const [x, y, z, rz] = place[tid];
      h.position.set(x, y, z);
      h.rotation.set(0, tid === 'ice' ? 0.5 : 0, rz);
      h.scale.setScalar(0.85);
    }
    tray.querySelectorAll('.slot').forEach((el) => el.classList.toggle('selected', (el as HTMLElement).dataset.tool === id));
  };
  const front = new Vector3(0, CONFIG.egg.height * 0.55, 0.9);
  const leftSide = new Vector3(-0.85, CONFIG.egg.height * 0.6, 0.2);
  const applyPreset = () => {
    if (!preset) return;
    hud.hideAll();
    hud.showHeadline(preset === 'opening');
    const er = eggRect();
    const ex = er.x + er.w / 2, ey = er.y + er.h * 0.5;
    const tool = (['hammer', 'axe', 'bomb', 'wand', 'feather', 'ice'] as ToolId[]).find((id) => id === preset);
    if (preset === 'opening') {
      hud.showBubble(COPY.chooseTool);
      const [sx, sy] = slotCenter('feather');
      hud.showHand('point', sx + 10, sy - 30);
    }
    if (tool) {
      showTool(tool);
      hud.showBubble(COPY.instruction[tool], tool === 'wand' ? 'mid' : 'top');
      if (tool === 'hammer') { hud.showHand('tap', ex + er.w * 0.2, ey); egg.setCrack(0.3, leftSide); }
      if (tool === 'axe') hud.showHand('swipe-down', ex + er.w * 0.1, er.y - er.h * 0.1, 0, er.h * 0.55);
      if (tool === 'bomb') { const [sx, sy] = slotCenter('bomb'); hud.showHand('drag', sx, sy - 20, ex - sx, ey - sy); }
      if (tool === 'wand') { hud.showHand('hold', ex + er.w * 0.15, ey); hud.setProgress(0.62); egg.setCrack(0.18, front); pedestal.ringMaterial.uniforms.uPower.value = 1.8; }
      if (tool === 'feather') hud.showHand('swipe-side', ex - er.w * 0.3, ey, er.w * 0.6, -er.h * 0.05);
      if (tool === 'ice') { const [sx, sy] = slotCenter('ice'); hud.showHand('drag', sx, sy - 20, ex - sx, ey - sy); egg.setFrost(0.45, leftSide); }
    }
    if (preset === 'success') { egg.setCrack(1, front); hud.showBanner(COPY.result.hammer, 'title', `${COPY.charName.tabby} <span class="chip common">${COPY.rarity.common}</span>`); hud.showCtaTease(['husky', 'penguin']); hud.showCta(COPY.success.cta, 'install'); }
    if (preset === 'rare') { egg.setCrack(1, front); hud.showBanner(COPY.result.wand, 'title', `${COPY.charName.husky} <span class="chip rare">${COPY.rarity.rare}</span>`); hud.showCtaTease(['tabby', 'penguin']); hud.showCta(COPY.success.cta, 'install'); }
    if (preset === 'fail') { egg.setScorch(1); hud.showBurst(COPY.result.bomb); }
    if (preset === 'frozen') { egg.setFrost(1, leftSide); hud.showBurst(COPY.result.ice); }
    if (preset === 'retry') { egg.setCrack(0.6, leftSide); hud.showBurst(COPY.result.axe); hud.showFailSub(COPY.fail1.sub); hud.showCta(COPY.fail1.cta, 'retry'); tray.querySelector('[data-tool="axe"]')!.classList.add('used'); }
    if (preset === 'final') { egg.setScorch(1); hud.showBanner(COPY.fail2.title.replace('CLOSE!', '*CLOSE!*'), 'title'); hud.showMystery(['tabby', 'husky', 'penguin'], COPY.fail2.sub, COPY.fail2.line); hud.showCta(COPY.fail2.cta, 'continue', true); }
  };
  for (const k of ['crack', 'frost', 'scorch'] as const) {
    const v = params.get(k);
    if (v === null) continue;
    if (k === 'crack') egg.setCrack(Number(v), front);
    else if (k === 'frost') egg.setFrost(Number(v), leftSide);
    else egg.setScorch(Number(v));
  }
  // Character review (?view=chars[&clip=wave]): the three on the pedestal, cycling their clips.
  const lineup: Character[] = [];
  if (charView) {
    egg.root.visible = false; eggClone.visible = false;
    hud.showHeadline(false); hud.hideAll(); tray.classList.add('away');
    (['tabby', 'husky', 'penguin'] as const).forEach((id, i) => {
      const c = new Character(id);
      c.root.position.set((i - 1) * 1.15, CONFIG.pedestal.topY - 0.02, i === 1 ? -0.25 : 0.15);
      c.root.scale.setScalar(0.62);
      c.root.rotation.y = (1 - i) * 0.35;
      scene.add(c.root);
      lineup.push(c);
    });
    const order: ClipName[] = ['idle', 'wave', 'celebrate', 'laugh', 'dance', 'tap', 'jump', 'walk'];
    const fixed = params.get('clip') as ClipName | null;
    let k = 0;
    const next = () => { const clip = fixed ?? order[k++ % order.length]; lineup.forEach((c) => c.play(clip, 0.2)); };
    next();
    if (!fixed) setInterval(next, 2600);
  }

  // Silhouette fitting (?view=fit&char=tabby&cam=front): bare character over its reference.
  let fit: FitState | null = null;
  const fitReady = fitMode
    ? setupFit(scene, (params.get('char') ?? 'tabby') as 'tabby' | 'husky' | 'penguin', params.get('cam') === 'side' ? 'side' : 'front').then((f) => { fit = f; })
    : null;
  void fitReady;
  if (fitMode) {
    egg.root.visible = false; eggClone.visible = false; mirror.visible = false;
    pedestal.root.visible = false; env.root.visible = false;
    hud.showHeadline(false); hud.hideAll(); tray.classList.add('away');
    scene.background = null;
  }

  // Gameplay (the default): the sim decides, GameView moves things.
  const installs: number[] = [];
  const ad = createAdapter({
    // Only preview and MRAID open a store link themselves; Meta, Google and TikTok send the viewer
    // to the campaign's destination, and their bundles must carry no store URL (written this way so
    // esbuild drops the strings from those bundles).
    store:
      typeof __PLAYABLE_BUILD__ !== 'string' ||
      __PLAYABLE_BUILD__ === 'preview' ||
      __PLAYABLE_BUILD__ === 'applovin' ||
      __PLAYABLE_BUILD__ === 'unity' ||
      __PLAYABLE_BUILD__ === 'mraid'
        ? {
            ios: 'https://apps.apple.com/search?term=Mooshi%20Shimeji',
            android: 'https://play.google.com/store/apps/details?id=com.androidapp.mooshi.ah_shimeji.my_screen_pet',
          }
        : { ios: '', android: '' },
    onPause: () => { setRunning(false); sound.suspend(); },
    onResume: () => { setRunning(true); sound.resume(); },
  });
  mark('beforeAwait');
  await openingCompile;
  mark('compiled');
  setLoad(0.9);
  scene.add(fracture.group, vfx.root);
  const game = review ? null : new GameView({
    scene, cam, egg, pedestal, tools, puffs, iceFx, vfx, fracture, hud, tray, stage,
    install: () => { installs.push(performance.now()); ad.install(); },
    interaction: () => ad.interaction(),
    finish: () => ad.finish(),
    retry: () => ad.retry(),
    sound,
    hatchVideo,
  });

  const resize = () => {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    view.setSize(w, h);
    cam.fit(w, h);
    env.setViewportHeight(h * view.renderer.getPixelRatio(), CONFIG.camera.fov);
    puffs.setViewportScale(h * view.renderer.getPixelRatio(), CONFIG.camera.fov);
    iceFx.setViewportScale(h * view.renderer.getPixelRatio(), CONFIG.camera.fov);
    vfx.setViewportScale(h * view.renderer.getPixelRatio(), CONFIG.camera.fov);
    document.documentElement.classList.toggle('landscape', cam.landscape);
  };
  resize();
  let running = false;
  let resizePending = false;
  window.addEventListener('resize', () => {
    if (running) resizePending = true;
    else { resize(); applyPreset(); view.render(); }
  });
  applyPreset();

  const clock = new Timer();
  let t = 0;
  let frames = 0;
  let shadowTimer = 0;
  // ---- Frame pacing. Never above 60 fps (ProMotion displays tick at 120 Hz), and 30 fps while
  // the scene is calm: no touch for a moment, no tween, no drag. The calm scene only has slow
  // idle motion (egg wobble, clouds, sparkles), so halving its frames is invisible but halves
  // the GPU load, which is what heats a phone.
  let lastInput = -1e9, pointersDown = 0, lastFrameAt = 0;
  const onInput = () => { lastInput = performance.now(); };
  window.addEventListener('pointerdown', () => { pointersDown++; onInput(); }, { capture: true, passive: true });
  window.addEventListener('pointerup', () => { pointersDown = Math.max(0, pointersDown - 1); onInput(); }, { capture: true, passive: true });
  window.addEventListener('pointercancel', () => { pointersDown = Math.max(0, pointersDown - 1); onInput(); }, { capture: true, passive: true });
  window.addEventListener('pointermove', onInput, { capture: true, passive: true });
  const FPS = CONFIG.fps;
  const targetMs = (now: number) => {
    const calm = pointersDown === 0 && now - lastInput > FPS.calmAfterInputSec * 1000 && !(game?.busy ?? false) && simSpeed === 1;
    return 1000 / (calm ? FPS.calm : FPS.active);
  };
  let iconsStarted = false;
  const generateIcons = () => {
    if (iconsStarted) return;
    iconsStarted = true;
    // The tray icons come first: an empty tray reads as a broken ad. Interaction-only programs
    // (fracture, failure VFX) then compile in the background, long before the first hit lands.
    setTimeout(() => {
      const icon = () => renderIcons(view.renderer, scene.environment, toolList, 160, {
        hdr: true,
        redraw: () => view.render(),
        onIcon: (id, url) => {
          const img = tray.querySelector<HTMLImageElement>(`[data-tool="${id}"] img`);
          if (img) img.src = url;
        },
      }).then(() => { if (!running) view.render(); });
      const compile = () => view.compileAsync([env.root, mirror]);
      if (liveIcons) icon().then(compile, compile); else void compile();
    }, 0);
  };
  const frame = (now: number = performance.now()) => {
    const target = targetMs(now);
    // 2 ms slack: rAF timestamps jitter, and a 60 Hz tick must still land a 30 fps frame.
    if (now - lastFrameAt < target - 2) return;
    const interval = now - lastFrameAt;
    lastFrameAt = now;
    if (resizePending) { resizePending = false; resize(); applyPreset(); }
    const stable = pointersDown === 0 && now - lastInput > FPS.calmAfterInputSec * 1000 && !(game?.busy ?? false);
    if (stable) view.applyPendingTier();
    clock.update();
    const raw = clock.getDelta();
    const dt = Math.min(raw, 1 / 20);
    t += dt;
    frames++;
    egg.update(dt, t, cam.reducedMotion);
    puffs.update(dt);
    iceFx.update(dt);
    vfx.update(dt * simSpeed, cam.camera);
    syncMirror();
    for (const tl of toolList) tl.update(t);
    game?.update(dt * simSpeed);
    for (const c of lineup) c.update(dt);
    if (showcase) shelf.children.forEach((h, i) => { h.rotation.y = Math.sin(t * 0.7 + i) * 0.7 + 0.2; });
    pedestal.update(t);
    env.update(t);
    lights.update(t);
    cam.apply(dt);
    // Shadows are large soft forms: refreshing the shadow map at 30 Hz is indistinguishable
    // here and halves that pass when the scene renders at 60 fps.
    const r = view.renderer;
    r.shadowMap.autoUpdate = false;
    shadowTimer -= dt;
    if (shadowTimer <= 0) { r.shadowMap.needsUpdate = true; shadowTimer = 1 / 30 - 0.002; }
    if (fit) { r.render(scene, fit.cam); } else { view.render(); hatchVideo.render(dt); }
    if (stable && frames > 1 && interval < 1000) view.sample(interval, target);
    if (frames === 1) generateIcons();
  };
  const setRunning = (on: boolean) => {
    if (on === running) return;
    running = on;
    view.renderer.setAnimationLoop(on ? frame : null);
    if (on) { clock.update(); clock.getDelta(); lastFrameAt = 0; }
  };
  // Draw one static frame so the container can preview the ad without gameplay starting.
  // The adapter releases the animation loop only when the network says the ad may run.
  view.render();
  mark('firstRender');
  // Keep the loader up until that frame is really on screen. The GPU can need seconds for the
  // first scene frame (pipeline creation, texture uploads) and rAF waits for it; a timer would
  // reveal an empty stage meanwhile. A hidden page keeps the loader until it becomes visible.
  setLoad(0.97);
  requestAnimationFrame(() => requestAnimationFrame(hideLoader));
  generateIcons();
  ad.whenReady(() => setRunning(true));
  view.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setRunning(false); });
  view.canvas.addEventListener('webglcontextrestored', () => setRunning(true));

  // Draw calls of the scene pass alone (the composer's last pass would report 1).
  const sceneStats = () => {
    const r = view.renderer;
    r.info.autoReset = false;
    const sh = r.shadowMap.enabled;
    r.shadowMap.enabled = false;
    const bg = scene.background;
    scene.background = null;
    cam.camera.layers.enableAll();
    r.info.reset();
    r.render(scene, cam.camera);
    cam.camera.layers.set(0);
    scene.background = bg;
    r.shadowMap.enabled = sh;
    const s = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    r.info.autoReset = true;
    return s;
  };
  // Debug: luminance mask of the linear HDR scene (white = above the bloom threshold).
  (window as unknown as { __hdr: (th: number) => string }).__hdr = (th: number) => {
    const w = 270, h = Math.round((270 * stage.clientHeight) / stage.clientWidth);
    const rt = new WebGLRenderTarget(w, h, { type: FloatType });
    const r = view.renderer;
    r.setRenderTarget(rt);
    r.render(scene, cam.camera);
    const px = new Float32Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, px);
    r.setRenderTarget(null);
    rt.dispose();
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 4;
      const L = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      const v = L > th ? 255 : Math.min(200, (L / th) * 200);
      img.data[o] = v; img.data[o + 1] = L > th ? 60 : v; img.data[o + 2] = L > th ? 60 : v; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL();
  };
  (window as unknown as { __bloom: unknown }).__bloom = view.bloom;
  (window as unknown as { __kick: (side: number) => void }).__kick = (side) => egg.onContact(side * -0.42, side, 1);
  (window as unknown as { __bake: () => string }).__bake = () => {
    const rt = bakedTarget!, w = rt.width, h = rt.height, px = new Uint8Array(w * h * 4);
    view.renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!, img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) {
      const v = px[(h - 1 - y) * w * 4 + x] / 255;
      img.data[y * w * 4 + x] = x % 4 === 3 ? 255 : Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL();
  };
  (window as unknown as { __tris: () => unknown }).__tris = () => {
    const out: [string, number][] = [];
    scene.traverse((o) => {
      const m = o as unknown as { isMesh?: boolean; geometry?: { index: { count: number } | null; attributes: { position: { count: number } } }; count?: number; material?: { type: string } };
      if (!m.isMesh || !m.geometry) return;
      const t = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
      out.push([`${o.parent?.constructor.name}/${m.material?.type}`, Math.round(t * (m.count ?? 1))]);
    });
    return out.sort((a, b) => b[1] - a[1]);
  };
  (window as unknown as { __game: () => unknown }).__game = () => (game ? { ...game.qa(), installs: installs.length, mode: CREATIVE.mode, variant: CREATIVE.id, ...(VIDEO_BY_TOOL_INFO ? { clips: VIDEO_BY_TOOL_INFO } : {}) } : null);
  (window as unknown as { __qa: () => unknown }).__qa = () => ({
    frames,
    tier: view.tier,
    ...sceneStats(),
    textures: view.renderer.info.memory.textures,
    geometries: view.renderer.info.memory.geometries,
  });
}

boot().catch((e) => { hideLoader(); throw e; });
