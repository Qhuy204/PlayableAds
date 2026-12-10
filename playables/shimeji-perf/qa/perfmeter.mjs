#!/usr/bin/env node
/**
 * Repeatable performance meter for before/after comparisons.
 * Measures boot timing, wall time per rendered frame, renderer load and heap use in a
 * phone-sized viewport. It never uses simspeed: the numbers are real-time rendering numbers.
 *
 * Examples:
 *   node qa/perfmeter.mjs --out qa/perf-baseline.json
 *   GPU=0 node qa/perfmeter.mjs --scenarios opening --out qa/perf-cpu.json
 *   node qa/perfmeter.mjs --tiers low,medium --scenarios opening --dpr 3
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { GPU_ARGS, CPU_ARGS } from './browser.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const argValue = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : (process.env[name.toUpperCase()] ?? fallback);
};
const tiers = String(argValue('tiers', 'low,medium,high')).split(',').filter(Boolean);
const scenarios = String(argValue('scenarios', 'opening,hammer,wand,axe,bomb,ice')).split(',').filter(Boolean);
const outFile = path.resolve(root, String(argValue('out', 'qa/perf-latest.json')));
const dpr = Math.max(1, Number(argValue('dpr', '2')) || 2);
const measureFrames = Math.max(20, Number(argValue('frames', '60')) || 60);
const uncapped = String(process.env.UNCAPPED ?? '1') !== '0';
const gpu = process.env.GPU !== '0';
const width = Number(process.env.WIDTH || 390);
const height = Number(process.env.HEIGHT || 844);
const urlBase = pathToFileURL(path.join(root, 'dist/index.html')).href;
const distBytes = fs.existsSync(path.join(root, 'dist/index.html')) ? fs.statSync(path.join(root, 'dist/index.html')).size : 0;

const args = [...(gpu ? GPU_ARGS : CPU_ARGS)];
if (uncapped) args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
const browser = await chromium.launch({ args });

const round = (v, n = 3) => typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(n)) : v;

async function openPage(tier, scenario) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  const requests = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) requests.push(r.url()); });
  await page.addInitScript(() => {
    window.__perfFirstRaf = 0;
    window.__perfLongTasks = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__perfLongTasks.push({ start: e.startTime, duration: e.duration });
      }).observe({ type: 'longtask', buffered: true });
    } catch { /* longtask is not exposed in every Chromium build */ }
    requestAnimationFrame(() => { window.__perfFirstRaf = performance.now(); });
  });
  const nav0 = Date.now();
  await page.goto(`${urlBase}?q=${tier}`, { timeout: 90000 });
  await page.waitForFunction(() => window.__game && window.__qa && window.__qa().frames > 3, null, { timeout: 120000, polling: 50 });
  const boot = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    return {
      now: performance.now(),
      firstRaf: window.__perfFirstRaf || 0,
      longTasks: window.__perfLongTasks || [],
      navigation: nav ? {
        domContentLoaded: nav.domContentLoadedEventEnd,
        load: nav.loadEventEnd,
        domInteractive: nav.domInteractive,
        duration: nav.duration,
      } : null,
      memory: performance.memory ? {
        usedJSHeapSize: performance.memory.usedJSHeapSize,
        totalJSHeapSize: performance.memory.totalJSHeapSize,
        jsHeapSizeLimit: performance.memory.jsHeapSizeLimit,
      } : null,
      bootStages: window.__perfBoot || [],
    };
  });
  boot.wallNow = Date.now() - nav0;
  // Frame numbers are steady-state measurements. The boot measurement above is captured first;
  // then wait until the deferred interaction shader batch and progressive tray icons finish,
  // so their one-time warmup work is not mistaken for ordinary gameplay frame cost.
  await page.waitForFunction(() => window.__perfBoot?.some((x) => x.name === 'shader-compile-interactions')
    && window.__perfBoot?.some((x) => x.name === 'tool-icons-progressive'), null, { timeout: 120000, polling: 100 });

  const g = () => page.evaluate(() => window.__game());
  const qa = () => page.evaluate(() => window.__qa());
  const waitFrames = async (n, timeout = 120000) => {
    const f = await page.evaluate(() => window.__qa().frames);
    await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { timeout, polling: 30 });
  };
  const click = async (x, y) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await waitFrames(1);
    await page.mouse.up();
    await waitFrames(1);
  };
  const pick = async (id) => {
    const q = await g();
    await click(...q.slots[id]);
    await page.waitForFunction(() => window.__game().state === 'INTERACTION', null, { timeout: 30000, polling: 50 });
  };
  const measure = async (label) => {
    const a = await page.evaluate(() => ({
      frames: window.__qa().frames,
      now: performance.now(),
      heap: performance.memory ? performance.memory.usedJSHeapSize : 0,
    }));
    await page.waitForFunction((x) => window.__qa().frames >= x, a.frames + measureFrames, { timeout: 180000, polling: 50 });
    const b = await page.evaluate(() => ({
      frames: window.__qa().frames,
      now: performance.now(),
      heap: performance.memory ? performance.memory.usedJSHeapSize : 0,
      perf: window.__perfFrame ? window.__perfFrame() : null,
    }));
    const stats = await qa();
    const game = await g();
    const elapsed = b.now - a.now;
    const rendered = b.frames - a.frames;
    return {
      label,
      msPerFrame: round(elapsed / rendered),
      fps: round(1000 / (elapsed / rendered), 2),
      renderedFrames: rendered,
      elapsedMs: round(elapsed, 1),
      calls: stats.calls,
      triangles: stats.triangles,
      textures: stats.textures,
      geometries: stats.geometries,
      tier: stats.tier,
      state: game?.state,
      heapUsedMb: round(b.heap / 1048576, 2),
      heapGrowthMb: round((b.heap - a.heap) / 1048576, 2),
      frameBreakdown: b.perf,
    };
  };
  return { page, errors, requests, boot, g, qa, waitFrames, click, pick, measure };
}

async function drag(t, [x0, y0], [x1, y1], steps = 10) {
  await t.page.mouse.move(x0, y0);
  await t.page.mouse.down();
  await t.waitFrames(1);
  for (let i = 1; i <= steps; i++) {
    await t.page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
    await t.waitFrames(1);
  }
  await t.page.mouse.up();
  await t.waitFrames(1);
}

const runs = {
  async opening(t) {
    await t.waitFrames(8);
    return t.measure('opening');
  },
  async hammer(t) {
    await t.pick('hammer');
    for (let i = 1; i <= 3; i++) {
      const q = await t.g();
      await t.click(q.egg.x, q.egg.y);
      await t.page.waitForFunction((n) => window.__game().steps >= n || window.__game().state !== 'INTERACTION', i, { timeout: 30000, polling: 30 });
      await t.waitFrames(4);
    }
    return t.measure('hammer-outcome');
  },
  async wand(t) {
    await t.pick('wand');
    const q = await t.g();
    await t.page.mouse.move(q.egg.x, q.egg.y);
    await t.page.mouse.down();
    await t.page.waitForFunction(() => window.__game().session.interactionProgress > 0.2 || window.__game().state !== 'INTERACTION', null, { timeout: 30000, polling: 30 });
    const m = await t.measure('wand-active');
    await t.page.mouse.up();
    return m;
  },
  async axe(t) {
    await t.pick('axe');
    const q = await t.g();
    await drag(t, [q.egg.x + 10, q.egg.top - 30], [q.egg.x + 14, q.egg.y + 40], 6);
    return t.measure('axe-slime');
  },
  async bomb(t) {
    await t.pick('bomb');
    const q = await t.g();
    await drag(t, q.tool, [q.egg.x, q.egg.y], 10);
    return t.measure('bomb-blast');
  },
  async ice(t) {
    await t.pick('ice');
    const q = await t.g();
    await drag(t, q.tool, [q.egg.x, q.egg.y], 8);
    return t.measure('ice-freeze');
  },
};

const results = [];
for (const tier of tiers) {
  for (const scenario of scenarios) {
    if (!runs[scenario]) throw new Error(`unknown scenario ${scenario}`);
    const t = await openPage(tier, scenario);
    const started = Date.now();
    try {
      const m = await runs[scenario](t);
      results.push({
        tier,
        scenario,
        boot: {
          firstRafMs: round(t.boot.firstRaf),
          interactiveMs: round(t.boot.now),
          navigation: t.boot.navigation,
          wallSinceGotoMs: t.boot.wallNow,
          longTasks: t.boot.longTasks.map((x) => ({ start: round(x.start, 1), duration: round(x.duration, 1) })),
          memoryMb: t.boot.memory ? round(t.boot.memory.usedJSHeapSize / 1048576, 2) : null,
          stages: (t.boot.bootStages || []).map((x) => ({ name: x.name, ms: round(x.ms, 2), start: round(x.start, 1) })),
        },
        measurement: m,
        errors: t.errors,
        requests: t.requests,
        scenarioWallMs: Date.now() - started,
      });
      console.log(`${tier}/${scenario}: ${m.msPerFrame} ms/frame, ${m.calls} calls, ${m.triangles} tris, interactive ${round(t.boot.now)} ms`);
    } catch (e) {
      results.push({ tier, scenario, error: String(e.message || e), errors: t.errors, requests: t.requests });
      console.log(`${tier}/${scenario}: ERROR ${String(e.message || e).split('\n')[0]}`);
    }
    await t.page.close();
  }
}
await browser.close();

const payload = {
  meta: {
    date: new Date().toISOString(),
    viewport: { width, height, deviceScaleFactor: dpr },
    gpu,
    uncapped,
    measureFrames,
    distBytes,
    node: process.version,
    note: 'Wall frame time is real-time (no simspeed). GPU numbers use ANGLE/D3D11 unless GPU=0; GPU=0 is the SwiftShader worst-case software bound.',
  },
  results,
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n');
console.log(`wrote ${path.relative(root, outFile)}`);
