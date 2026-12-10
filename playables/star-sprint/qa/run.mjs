#!/usr/bin/env node
/**
 * Browser QA for the built playable, inside stand-in ad containers.
 *   node qa/run.mjs [--networks preview,meta,google,tiktok] [--dist dist]
 * Needs `npm run build` and `npm run export` first. Writes qa/out/report.json and screenshots.
 * A fake container proves the wiring, not that a network accepts the build.
 * The checks follow .devin/skills/playable-core/references/qa.md plus the 3D checks of playable-3d.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { EXTERNAL_STUBS, EXITAPI_URL, TIKTOK_SDK_URL, fakeContainerScript } from '../../../.devin/skills/playable-core/assets/fake-containers.mjs';
import { spec } from '../src/spec.ts';

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const networks = opt('networks', 'preview,meta,google,tiktok').split(',');
const dist = path.resolve(opt('dist', 'dist'));
const OUT = path.resolve('qa/out');
fs.mkdirSync(OUT, { recursive: true });

const CTA = { preview: 'window.open', meta: 'FbPlayableAd.onCTAClick', moloco: 'FbPlayableAd.onCTAClick', google: 'ExitApi.exit', tiktok: 'openAppStore', applovin: 'mraid.open', unity: 'mraid.open', mraid: 'mraid.open', mintegral: 'install' };
const GATED = ['applovin', 'unity', 'mraid', 'mintegral'];
const GUARDED = ['applovin', 'unity', 'mraid'];
const ALLOWED = { google: [EXITAPI_URL], tiktok: [TIKTOK_SDK_URL] };
const VIEWABLE_MS = 1500;
const flow = spec.flow;

const report = { when: new Date().toISOString(), networks: {}, failed: 0, passed: 0 };
let current = null;
function check(name, ok, detail = '') {
  current.checks.push({ name, ok: Boolean(ok), detail: String(detail) });
  report[ok ? 'passed' : 'failed'] += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${current.net.padEnd(8)} ${name}${detail ? `  (${detail})` : ''}`);
}

/** Minimal PNG decoder (8-bit RGB or RGBA, not interlaced): enough to compare or sample screenshots. */
function decodePng(buf) {
  let p = 8, width = 0, height = 0, type = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), kind = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); type = data[9]; }
    else if (kind === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3, stride = width * bpp, raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], row = y * stride, src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[row + x - bpp] : 0, b = y ? px[row - stride + x] : 0, c = x >= bpp && y ? px[row - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = v & 255;
    }
  }
  return { width, height, bpp, px };
}
function changedFraction(a, b) {
  const A = decodePng(a), B = decodePng(b);
  let n = 0;
  for (let i = 0; i < A.px.length; i += A.bpp) if (Math.abs(A.px[i] - B.px[i]) + Math.abs(A.px[i + 1] - B.px[i + 1]) + Math.abs(A.px[i + 2] - B.px[i + 2]) > 24) n += 1;
  return n / (A.width * A.height);
}
/** Distinct color buckets in the center half of the shot: a broken 3D pipeline renders uniform black. */
function colorVariety(buf) {
  const { width, height, bpp, px } = decodePng(buf);
  const buckets = new Set();
  let dark = 0, total = 0;
  for (let y = Math.floor(height * 0.2); y < height * 0.8; y += 4) {
    for (let x = Math.floor(width * 0.15); x < width * 0.85; x += 4) {
      const i = (y * width + x) * bpp;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
      if (r + g + b < 45) dark += 1;
      total += 1;
    }
  }
  return { buckets: buckets.size, darkFrac: dark / total };
}

const browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });

/** A fresh context per run: nothing survives from an earlier load. */
async function open(net, viewport = { width: 390, height: 844 }, browserRef = browser) {
  const ctx = await browserRef.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true });
  const log = { errors: [], requests: [] };
  await ctx.addInitScript({ content: fakeContainerScript(net, { readyDelay: 300, viewableDelay: VIEWABLE_MS }) });
  for (const [url, body] of Object.entries(EXTERNAL_STUBS)) {
    await ctx.route(url, (route) => route.fulfill({ contentType: 'text/javascript', body }));
  }
  const page = await ctx.newPage();
  const file = pathToFileURL(path.join(dist, net, net === 'mintegral' ? 'star-sprint.html' : fs.existsSync(path.join(dist, net, 'index.html')) ? 'index.html' : `star-sprint-${net}.html`)).href;
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => { const u = r.url(); if (u !== file && !/^(data|blob):/.test(u)) log.requests.push(u); });
  await page.goto(file);
  const qa = () => page.evaluate(() => window.__qa());
  const calls = () => page.evaluate(() => window.__adCalls.slice());
  const until = (fn, arg, ms) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const waitStarted = () => until(() => window.__qa().started, null, 8000);
  const close = async () => {
    current.errors.push(...log.errors);
    current.requests.push(...log.requests);
    await ctx.close();
  };
  return { ctx, page, qa, calls, until, waitStarted, close, log };
}

/** A horizontal swipe across the play area, the way a viewer steers. */
async function swipeLane(t, dir) {
  const cx = 195, cy = 500;
  const dx = dir * 90;
  await t.page.mouse.move(cx, cy);
  await t.page.mouse.down();
  for (let i = 1; i <= 6; i++) { await t.page.mouse.move(cx + (dx * i) / 6, cy); await t.page.waitForTimeout(16); }
  await t.page.mouse.up();
}

/** The same decent-human lane logic as the Node bot, reading the exposed entities. */
function chooseSwipe(s) {
  const near = s.z + 1.6, far = s.z + 12;
  const score = [0, 0, 0];
  for (const e of s.ents) {
    if (e.z < near || e.z > far) continue;
    const w = 1 + (far - e.z) / (far - near);
    if (e.kind === 'barrier') score[e.lane] -= 4 * w;
    else score[e.lane] += 1.4 * w;
  }
  const cur = s.lane;
  let best = cur;
  for (let l = 0; l < 3; l++) if (score[l] > score[best] + 0.5) best = l;
  if (best === cur) return 0;
  const dir = Math.sign(best - cur);
  const stepLane = cur + dir;
  const dangerous = s.ents.some((e) => e.kind === 'barrier' && e.lane === stepLane && e.z > s.z + 0.8 && e.z < s.z + 4.5);
  return dangerous ? 0 : dir;
}

async function setHidden(t, net, hidden) {
  if (GATED.includes(net)) return t.page.evaluate((v) => window.__adFake.setViewable(v), !hidden);
  return t.page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

const count = (list, name) => list.filter((c) => c === name).length;

/** A: a viewer who never touches the ad. */
async function runIdle(net, api) {
  const t = await open(net);
  if (GATED.includes(net)) {
    await t.page.waitForTimeout(600);
    check('gate_holds: nothing starts before viewable', (await t.qa()).started === false);
  }
  check('gate_opens: started', await t.waitStarted());
  const shot0 = await t.page.screenshot();
  let moved = 0;
  for (let i = 0; i < 3; i++) {
    await t.page.waitForTimeout(500);
    moved = Math.max(moved, changedFraction(shot0, await t.page.screenshot(i === 2 ? { path: path.join(OUT, `${net}-1-wait.png`) } : {})));
  }
  check('hook_alive: the waiting screen moves', moved >= 0.02, `up to ${(moved * 100).toFixed(1)}% of pixels changed within 1.5 s`);
  const variety = colorVariety(shot0);
  check('canvas_alive: varied, non-black 3D pixels', variety.buckets >= 12 && variety.darkFrac < 0.35, `${variety.buckets} buckets, ${(variety.darkFrac * 100).toFixed(0)}% dark`);
  const before = await t.qa();
  check('silent_before_touch: no AudioContext', before.audio === null);
  check('webgl: the 3D path booted', before.webgl === true);
  await t.page.waitForTimeout(3000);
  const mid = await t.qa();
  check('no_autoplay: nothing plays by itself', mid.clock === 0 && mid.phase === 'wait' && mid.z === 0 && mid.speed === 0, `z=${mid.z} clock=${mid.clock}`);
  const ended = await t.until(() => window.__qa().phase === 'endcard', null, (flow.idleEndSec + 5) * 1000);
  const end = await t.qa();
  check('idle_reaches_endcard: untouched viewer gets the end card', ended && end.outcome === 'idle' && end.stars === 0, `outcome=${end.outcome}`);
  await t.page.waitForTimeout(900);
  await t.page.screenshot({ path: path.join(OUT, `${net}-2-endcard-idle.png`) });
  await t.page.mouse.click(end.cta.x, end.cta.y);
  await t.page.waitForTimeout(150);
  if (GUARDED.includes(net)) {
    check('first_tap_held: the very first tap opens nothing', count(await t.calls(), api) === 0);
    await t.page.waitForTimeout(600);
    await t.page.mouse.click(end.cta.x, end.cta.y);
    await t.page.waitForTimeout(150);
    check('cta_calls_api: the second tap on the end card calls the network', count(await t.calls(), api) === 1, (await t.calls()).join(','));
  } else {
    check(`cta_calls_api: end card calls ${api}`, count(await t.calls(), api) === 1, (await t.calls()).join(','));
  }
  if (net === 'mintegral') check('mintegral_hooks: gameReady first, gameEnd at the end card', (await t.calls())[0] === 'gameReady' && count(await t.calls(), 'gameEnd') === 1);
  await t.close();
}

/** B: a viewer who plays well: first swipe starts the run, then steers by the road. */
async function runActive(net, api) {
  const t = await open(net);
  await t.waitStarted();
  await swipeLane(t, 1);
  await t.page.waitForTimeout(400);
  const s1 = await t.qa();
  check('first touch: sound unlocked, clock running', s1.audio === 'running' && s1.phase === 'play' && s1.clock > 0, `audio=${s1.audio} phase=${s1.phase}`);
  const t0 = Date.now();
  let s = await t.qa();
  let shot = false;
  let goalShot = false;
  let swipes = 0;
  while (s.phase !== 'endcard' && Date.now() - t0 < 45000) {
    s = await t.qa();
    if (s.phase !== 'play' && s.phase !== 'result') break;
    if (!shot && s.clock > 6 && s.stars >= 2) { await t.page.screenshot({ path: path.join(OUT, `${net}-3-play.png`) }); shot = true; }
    if (!goalShot && s.phase === 'result') { await t.page.screenshot({ path: path.join(OUT, `${net}-4-result.png`) }); goalShot = true; }
    if (s.phase === 'play') {
      const dir = chooseSwipe(s);
      if (dir !== 0) { await swipeLane(t, dir); swipes += 1; }
      else await t.page.waitForTimeout(110);
    } else {
      await t.page.waitForTimeout(300);
    }
  }
  s = await t.qa();
  check('active_run_ends: goal reached inside the planned length', s.phase === 'endcard' && s.outcome === 'goal' && s.clock >= flow.minPlaySec && s.clock <= flow.timeCapSec + 1, `outcome=${s.outcome} stars=${s.stars} play=${s.clock.toFixed(1)}s swipes=${swipes} stumbles=${s.stumbles}`);
  await t.page.waitForTimeout(900);
  await t.page.screenshot({ path: path.join(OUT, `${net}-5-endcard.png`) });
  const line = await t.page.textContent('#ecLine');
  const want = spec.copy.endStats.replace('{n}', String(s.stars)).replace('{goal}', String(spec.flow.starsToGoal));
  check('end card states the real star count', line === want, `${line} == ${want}`);
  const gpuBefore = s.gpu;
  await t.page.mouse.click(s.cta.x, s.cta.y);
  await t.page.waitForTimeout(100);
  await t.page.mouse.click(s.cta.x, s.cta.y);
  await t.page.waitForTimeout(150);
  check(`cta_calls_api: ${api} once for a double tap`, count(await t.calls(), api) === 1, (await t.calls()).join(','));
  if (net !== 'preview') check('no_stray_open: window.open never called', count(await t.calls(), 'window.open') === 0);
  await t.page.mouse.click(s.replay.x, s.replay.y);
  await t.page.waitForTimeout(1600);
  const r = await t.qa();
  check('replay_resets: waits for a touch again', r.phase === 'wait' && r.stars === 0 && r.clock === 0 && r.z === 0, `phase=${r.phase} z=${r.z}`);
  // Play a second short run, then compare GPU object counts: a leaking scene grows every replay.
  await swipeLane(t, -1);
  await t.page.waitForTimeout(2500);
  const r2 = await t.qa();
  check('replay_no_gpu_leak: geometry count stable across replay', gpuBefore && r2.gpu && r2.gpu.geometries <= gpuBefore.geometries + 2, `before=${gpuBefore?.geometries} after=${r2.gpu?.geometries}`);
  if (net === 'mintegral') check('mintegral_hooks: gameRetry after Replay', count(await t.calls(), 'gameRetry') === 1);
  await t.close();
}

/** C: hide and show the ad mid-play; the always-visible install button. */
async function runPause(net, api) {
  const t = await open(net);
  await t.waitStarted();
  await swipeLane(t, 1);
  await t.page.waitForTimeout(500);
  await setHidden(t, net, true);
  await t.page.waitForTimeout(200);
  const p1 = await t.qa();
  await t.page.waitForTimeout(700);
  const p2 = await t.qa();
  check('pause_resume: hidden stops the clock and suspends sound', p1.paused && p2.time === p1.time && p2.clock === p1.clock && p2.audio === 'suspended', `paused=${p1.paused} audio=${p2.audio}`);
  await setHidden(t, net, false);
  await t.page.waitForTimeout(600);
  const p3 = await t.qa();
  check('pause_resume: shown again continues', !p3.paused && p3.time > p2.time && p3.audio === 'running', `audio=${p3.audio}`);
  await t.page.mouse.click(p3.pill.x, p3.pill.y);
  await t.page.waitForTimeout(150);
  check(`cta_calls_api: the pill calls ${api} during play`, count(await t.calls(), api) === 1, (await t.calls()).join(','));
  await t.close();
}

/** D: touch input on a touchscreen. */
async function runTouch(net) {
  const t = await open(net);
  await t.waitStarted();
  const cx = 195, cy = 500;
  // touchscreen swipe: tap-and-drag through the touchscreen path
  await t.page.touchscreen.tap(cx, cy);
  await t.page.waitForTimeout(400);
  let s = await t.qa();
  check('touch tap starts the run', s.phase === 'play' && s.clock > 0, `phase=${s.phase}`);
  await t.close();
}

/** E: no WebGL anywhere: the fallback still sells. Runs in a separate browser with WebGL off. */
async function runFallback(net) {
  const noGl = await chromium.launch({ args: ['--disable-webgl'] });
  try {
    const t = await open(net, { width: 390, height: 844 }, noGl);
    await t.waitStarted();
    await t.page.waitForTimeout(800);
    const s = await t.qa();
    check('fallback: no WebGL boots the fallback path', s.webgl === false, `webgl=${s.webgl}`);
    const fbVisible = await t.page.evaluate(() => !document.getElementById('fallback').hidden);
    check('fallback: the fallback scene is visible', fbVisible);
    await t.page.screenshot({ path: path.join(OUT, `${net}-6-fallback.png`) });
    const box = await t.page.evaluate(() => { const r = document.getElementById('fbCta').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await t.page.mouse.click(box.x, box.y);
    await t.page.waitForTimeout(150);
    const api = CTA[net];
    if (GUARDED.includes(net)) {
      await t.page.mouse.click(box.x, box.y);
      await t.page.waitForTimeout(150);
    }
    check(`fallback: the fallback install button calls ${api}`, count(await t.calls(), api) >= 1, (await t.calls()).join(','));
    check('fallback: no console errors without WebGL', t.log.errors.length === 0, t.log.errors.slice(0, 2).join(' | '));
    await t.close();
  } finally {
    await noGl.close();
  }
}

async function runNetwork(net) {
  current = report.networks[net] = { net, checks: [], errors: [], requests: [] };
  const api = CTA[net];
  await runIdle(net, api);
  await runActive(net, api);
  await runPause(net, api);
  await runTouch(net);
  await runFallback(net);
  const allowed = ALLOWED[net] ?? [];
  const stray = current.requests.filter((u) => !allowed.includes(u));
  check('zero_requests: no request leaves the ad', stray.length === 0, stray.slice(0, 3).join(' '));
  if (allowed.length) check(`the page loads ${allowed[0].split('/').pop()} (served by a local stub)`, current.requests.includes(allowed[0]));
  check('no_console_errors', current.errors.length === 0, current.errors.slice(0, 2).join(' | '));
}

/** Layout at five screens, in the preview build: every control on screen, none overlapping. */
async function runViewports() {
  current = report.networks.layout = { net: 'layout', checks: [], errors: [], requests: [] };
  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [844, 390], [1024, 768]]) {
    const t = await open('preview', { width: w, height: h });
    await t.waitStarted();
    const cx = w / 2, cy = h * 0.6;
    await t.page.mouse.move(cx, cy);
    await t.page.mouse.down();
    for (let i = 1; i <= 6; i++) { await t.page.mouse.move(cx + (90 * i) / 6, cy); await t.page.waitForTimeout(16); }
    await t.page.mouse.up();
    await t.page.waitForTimeout(1500);
    await t.page.screenshot({ path: path.join(OUT, `view-${w}x${h}.png`) });
    const boxes = await t.page.evaluate(() => Object.fromEntries(['progress', 'pill', 'mute', 'hint'].map((id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return [id, { l: r.left, t: r.top, r: r.right, b: r.bottom, hid: document.getElementById(id).hidden || document.getElementById(id).classList.contains('faded') }];
    })));
    const names = Object.keys(boxes).filter((n) => !boxes[n].hid);
    const outside = names.filter((n) => boxes[n].l < -0.5 || boxes[n].t < -0.5 || boxes[n].r > w + 0.5 || boxes[n].b > h + 0.5);
    const overlaps = [];
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      const a = boxes[names[i]], b = boxes[names[j]];
      if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlaps.push(`${names[i]}/${names[j]}`);
    }
    const minTouch = Math.min(boxes.pill.b - boxes.pill.t, boxes.mute.b - boxes.mute.t);
    check(`viewports ${w}x${h}: controls on screen, none overlapping`, outside.length === 0 && overlaps.length === 0, `outside=[${outside}] overlaps=[${overlaps}]`);
    check(`viewports ${w}x${h}: touch targets at least 40 px`, minTouch >= 40, `${minTouch.toFixed(0)} px`);
    const variety = colorVariety(await t.page.screenshot());
    check(`viewports ${w}x${h}: scene renders with variety`, variety.buckets >= 12, `${variety.buckets} buckets`);
    await t.close();
  }
  check('no_console_errors', current.errors.length === 0, current.errors.slice(0, 2).join(' | '));
}

for (const net of networks) await runNetwork(net);
await runViewports();
await browser.close();
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\n${report.passed} passed, ${report.failed} failed  -> qa/out/report.json`);
process.exit(report.failed ? 1 : 0);
