#!/usr/bin/env node
/**
 * Plays every branch in a real browser with real pointer input (mouse -> pointer events).
 * Waits on the sim's state, not on wall time (software WebGL is slow).
 *   node qa/play.mjs            (quality low: logic)    SHOTS=1 for screenshots at key moments
 */
import { launch } from './browser.mjs';
import { idleHand } from '../../../tools/qa-idle-hand.mjs';
import { EXTERNAL_STUBS } from '../../../.devin/skills/playable-core/assets/fake-containers.mjs';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = path.join(root, 'qa/shots', process.env.VARIANT || 'v01');
fs.mkdirSync(out, { recursive: true });
const Q = process.env.Q || 'low';
const SHOTS = !!process.env.SHOTS;
const only = process.argv.slice(2); // run names; none = all
// Served over HTTP, as an ad network serves it.
// VARIANT=v03 picks the variant (default v01); DIST=google tests its network build.
const VARIANT = process.env.VARIANT || 'v01';
const dist = path.join(root, 'dist', VARIANT, process.env.DIST || '');
const types = { '.html': 'text/html; charset=utf-8', '.mp4': 'video/mp4', '.js': 'text/javascript', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const file = path.join(dist, decodeURIComponent((req.url || '/').split('?')[0]));
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  const size = fs.statSync(file).size, range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  const head = { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes' };
  if (!range) { res.writeHead(200, { ...head, 'content-length': size }); fs.createReadStream(file).pipe(res); return; }
  const start = Number(range[1] || 0), end = range[2] ? Number(range[2]) : size - 1;
  res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
  fs.createReadStream(file, { start, end }).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const url = `${origin}/index.html?q=${Q}${process.env.SIMSPEED ? '&simspeed=' + process.env.SIMSPEED : ''}`;
const browser = await launch();

let passed = 0, failed = 0;
const check = (name, ok, info = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`); };

async function open() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (ev) => {
      if (ev.animationName === 'meme-reveal') document.documentElement.dataset.memeRevealed = 'true';
    });
  });
  const errors = [], requests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Network SDK scripts a build must load (Google's exitapi.js) are stubbed, not counted.
  for (const [u, body] of Object.entries(EXTERNAL_STUBS)) await page.route(u, (r) => r.fulfill({ contentType: 'text/javascript', body }));
  page.on('request', (r) => { if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url()) && !(r.url() in EXTERNAL_STUBS)) requests.push(r.url()); });
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__game && window.__game() && window.__qa().frames > 3, null, { timeout: 120000 });
  const g = () => page.evaluate(() => window.__game());
  const until = async (fn, arg, timeout = 90000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
  const state = (s) => until((st) => window.__game().state === st, s);
  const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await until((x) => window.__qa().frames >= x, f + n); };
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(out, `${name}.png`) }); };
  const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(1); };
  const pickTool = async (id) => { const q = await g(); const [x, y] = q.slots[id]; await click(x, y); await until(() => window.__game().state === 'INTERACTION'); };
  return { page, errors, requests, g, until, state, frames, shot, click, pickTool };
}

async function dragFrom(t, [x0, y0], [x1, y1], steps = 8) {
  await t.page.mouse.move(x0, y0);
  await t.page.mouse.down();
  await t.frames(1);
  for (let i = 1; i <= steps; i++) { await t.page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); await t.frames(1); }
  await t.page.mouse.up();
  await t.frames(2);
}

/** The success tool's own meme: banner text, then the keyed video playing on the GPU. */
async function checkClip(t, tool) {
  let q = await t.g();
  const clip = q.clips[tool];
  check(`${tool}: variant ${q.variant} banner names its meme`, (await t.page.locator('.banner .sub').textContent() || '').includes(clip.subtitle), clip.subtitle);
  await t.until(() => window.__game().hatchVideo.ready >= 2, undefined, 30000).catch(() => {});
  q = await t.g();
  check(`${tool}: meme ${clip.key} plays, keyed on the GPU`, q.hatchVideo.clip === clip.key && q.hatchVideo.playing && q.hatchVideo.ready >= 2 && q.hatchVideo.gpu, JSON.stringify(q.hatchVideo));
  await t.until(() => document.documentElement.dataset.memeRevealed === 'true');
  const canvas = t.page.locator('.hatch-video.show');
  await canvas.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const bounds = () => canvas.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { center: (r.left + r.width / 2) / innerWidth, width: r.width / innerWidth, height: r.height / innerHeight };
  });
  const portrait = await bounds();
  const targetH = (clip.size ?? 28) / 100;
  check(`${tool}: framed subject is centered and matches balanced portrait size`,
    Math.abs(portrait.center - .5) < .01 && portrait.width <= .77 && Math.abs(portrait.height - targetH) < .015, JSON.stringify({ ...portrait, targetH }));
  await t.shot(`meme-${clip.key}-portrait`);
  await t.page.setViewportSize({ width: 844, height: 390 });
  await t.until(() => document.documentElement.classList.contains('landscape'));
  const landscape = await bounds();
  const landH = targetH * 1.18;
  check(`${tool}: framed subject stays over the egg stage in landscape`,
    Math.abs(landscape.center - .36) < .01 && landscape.width <= .5 && Math.abs(landscape.height - landH) < .02, JSON.stringify({ ...landscape, landH }));
  await t.page.setViewportSize({ width: 390, height: 844 });
  await t.until(() => !document.documentElement.classList.contains('landscape'));
}

const runs = {
  async hammer() {
    const t = await open();
    await t.shot('01_opening');
    await t.pickTool('hammer');
    await t.until(() => window.__game().hatchVideo.ready >= 2, undefined, 15000);
    let q = await t.g();
    check('hammer: video is prepared before hatching, but not playing', q.hatchVideo.gpu && q.hatchVideo.paused && !q.hatchVideo.playing);
    check('hammer: picked, one tool visible', q.visibleTools.length === 1 && q.visibleTools[0] === 'hammer');
    check('hammer: glove demonstrates the tap', q.hint);
    await t.shot('02_tool_selection');
    for (let i = 1; i <= 3; i++) {
      q = await t.g();
      await t.click(q.egg.x, q.egg.y);
      await t.until((n) => window.__game().steps >= n || window.__game().state !== 'INTERACTION', i);
      await t.frames(3);
      if (i === 1) await t.shot('03_hammer_first_hit');
      if (i === 2) await t.shot('04_hammer_second_hit');
    }
    await t.state('CHARACTER_REVEAL');
    await t.shot('05_hammer_hatch');
    await t.state('CHARACTER_INTERACTION');
    await t.frames(30);
    q = await t.g();
    check('hammer: common success, Tabby', q.session.currentCharacter === 'tabby' && q.session.failureCount === 0);
    check('success: no redirect before the CTA', q.installs === 0);
    await checkClip(t, 'hammer');
    await t.page.waitForSelector('.cta-box.show', { timeout: 30000 });
    check('success: tease shows a rotating trending mystery egg',
      (await t.page.locator('.cta-tease.show .tease-egg-img').count()) === 5 &&
      (await t.page.locator('.cta-tease.show .tease-egg b').count()) === 1);
    await t.shot('20_install_end_card');
    await t.page.waitForSelector('.cta-box.show', { timeout: 30000 });
    const cta = await t.page.locator('.cta').boundingBox();
    await t.click(cta.x + cta.width / 2, cta.y + cta.height / 2);
    q = await t.g();
    check('success: INSTALL NOW calls the store exactly once', q.installs === 1 && q.state === 'STORE_REDIRECT', `installs=${q.installs}`);
    check('success: after INSTALL NOW, return screen is the big mystery egg',
      (await t.page.locator('.mystery.show .mys-egg').count()) === 1 &&
      (await t.page.locator('.mystery.show .mys-img').count()) === 5 &&
      (await t.page.locator('.cta-box.show .cta').textContent() || '').includes('INSTALL NOW') &&
      (await t.page.locator('.cta-box.show .cta2').isHidden()) &&
      (await t.page.locator('.banner .txt').textContent() || '').includes('DISCOVER MORE'));
    await t.shot('21_post_install_discovery');
    const a = q.analytics;
    check('analytics: the hammer path is logged', ['first_interaction', 'hammer_selected', 'interaction_started', 'hatch_success', 'common_character_unlocked', 'end_card_view', 'install_clicked', 'store_redirect_requested'].every((n) => a.includes(n)));
    { const c = await t.g(); check('hammer: tools never pass through the shell', c.contactWorst < 0.002, `worst=${c.contactWorst.toFixed(4)} push=${c.contactPush.toFixed(3)} blocked=${c.contactBlocked.toFixed(2)}rad`); }
    check('hammer run: no errors, no requests', t.errors.length === 0 && t.requests.length === 0, [...t.errors, ...t.requests].join(' | '));
    await t.page.close();
  },
  async axeBomb() {
    const t = await open();
    await t.pickTool('axe');
    let q = await t.g();
    await dragFrom(t, [q.egg.x + 10, q.egg.top - 30], [q.egg.x + 14, q.egg.y + 40], 6);
    await t.frames(2);
    await t.shot('06_axe_impact');
    await t.state('FIRST_FAILURE_END_CARD');
    await t.frames(30);
    q = await t.g();
    check('axe: swipe down fails, failureCount 1', q.session.failureCount === 1);
    check('fail1: the what-now line is visible', await t.page.locator('.fail-sub.show').count() === 1);
    await t.shot('16_first_failure_end_card');
    const retry = await t.page.locator('.cta').boundingBox();
    await t.click(retry.x + retry.width / 2, retry.y + retry.height / 2);
    await t.state('TOOL_SELECTION');
    await t.frames(30);
    q = await t.g();
    check('TRY AGAIN: back to tools, failureCount still 1, no redirect', q.session.failureCount === 1 && q.installs === 0 && q.visibleTools.length === 0);
    check('hint: after replay it points away from the failed tool',
      q.hintTool !== 'axe' && ['hammer', 'wand', 'feather'].includes(q.hintTool),
      `failed=axe hint=${q.hintTool}`);
    check('TRY AGAIN: axe slot crossed out', await t.page.locator('[data-tool="axe"].used').count() === 1);
    // Bomb: drag straight out of its slot onto the egg.
    await dragFrom(t, q.slots.bomb, [q.egg.x, q.egg.y], 10);
    await t.frames(4);
    await t.shot('08_bomb_explosion');
    await t.state('FINAL_END_CARD');
    await t.frames(30);
    q = await t.g();
    check('bomb: second failure reaches the final card', q.endReason === 'second_failure' && q.session.failureCount === 2);
    check('final: mystery tease shows all five trending silhouettes + question badge', (await t.page.locator('.mystery.show .mys-img').count()) === 5 && (await t.page.locator('.mys-q').count()) === 1);
    check('final: the scene dims behind the card', await t.page.locator('.endcard-dim.show').count() === 1);
    await t.shot('17_second_failure_end_card');
    // The tray is gone on the final card; even a pointerdown sent straight to a slot is refused.
    check('final card: the tray is hidden', await t.page.locator('.tray.away').count() === 1);
    await t.page.evaluate(() => document.querySelector('[data-tool="hammer"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9 })));
    await t.frames(2);
    q = await t.g();
    check('final card: no tool pick straight from the card', q.state === 'FINAL_END_CARD' && q.session.selectedTool === 'bomb' && q.session.attemptCount === 2, `${q.state} ${q.session.selectedTool} ${q.session.attemptCount}`);
    const cta = await t.page.locator('.cta').boundingBox();
    await t.click(cta.x + cta.width / 2, cta.y + cta.height / 2);
    q = await t.g();
    check('INSTALL NOW (final card): one store call', q.installs === 1);
    { const c = await t.g(); check('axe/bomb: tools never pass through the shell', c.contactWorst < 0.002, `worst=${c.contactWorst.toFixed(4)} push=${c.contactPush.toFixed(3)} blocked=${c.contactBlocked.toFixed(2)}rad`); }
    check('axe/bomb run: no errors, no requests', t.errors.length === 0 && t.requests.length === 0, t.errors.join(' | '));
    await t.page.close();
  },
  async wand() {
    const t = await open();
    await t.pickTool('wand');
    let q = await t.g();
    await t.page.mouse.move(q.egg.x, q.egg.y);
    await t.page.mouse.down();
    await t.until(() => window.__game().session.interactionProgress > 0.55);
    await t.shot('10_magic_charge');
    await t.until(() => window.__game().state !== 'INTERACTION');
    await t.page.mouse.up();
    await t.state('CHARACTER_REVEAL');
    await t.shot('11_rare_character_reveal');
    await t.state('CHARACTER_INTERACTION');
    q = await t.g();
    check('wand: hold hatches the rare Husky', q.session.currentCharacter === 'husky' && q.session.currentRarity === 'rare');
    await checkClip(t, 'wand');
    { const c = await t.g(); check('wand: tools never pass through the shell', c.contactWorst < 0.002, `worst=${c.contactWorst.toFixed(4)} push=${c.contactPush.toFixed(3)} blocked=${c.contactBlocked.toFixed(2)}rad`); }
    check('wand run: no errors', t.errors.length === 0, t.errors.join(' | '));
    await t.page.close();
  },
  async feather() {
    const t = await open();
    await t.pickTool('feather');
    let q = await t.g();
    const y = q.egg.y, l = q.egg.x - q.egg.w * 0.3, r = q.egg.x + q.egg.w * 0.3;
    await t.page.mouse.move(l, y);
    await t.page.mouse.down();
    for (let i = 0; i < 7 && (await t.g()).state === 'INTERACTION'; i++) {
      const [a, b] = i % 2 ? [r, l] : [l, r];
      for (let k = 1; k <= 6; k++) { await t.page.mouse.move(a + ((b - a) * k) / 6, y + Math.sin(k) * 6); await t.frames(1); }
      if (i === 2) await t.shot('12_feather_interaction');
    }
    await t.page.mouse.up();
    await t.state('CHARACTER_REVEAL');
    await t.shot('13_secret_character_reveal');
    await t.state('CHARACTER_INTERACTION');
    q = await t.g();
    check('feather: tickling hatches the secret Penguin', q.session.currentCharacter === 'penguin');
    await checkClip(t, 'feather');
    { const c = await t.g(); check('feather: tools never pass through the shell', c.contactWorst < 0.002, `worst=${c.contactWorst.toFixed(4)} push=${c.contactPush.toFixed(3)} blocked=${c.contactBlocked.toFixed(2)}rad`); }
    check('feather run: no errors', t.errors.length === 0, t.errors.join(' | '));
    await t.page.close();
  },
  async ice() {
    const t = await open();
    await t.pickTool('ice');
    let q = await t.g();
    // Touch anywhere: a drop far from the egg still counts and starts the freeze.
    await dragFrom(t, q.tool, [q.egg.x + q.egg.w * 1.4, q.egg.y + q.egg.h * 0.6], 6);
    q = await t.g();
    check('ice: a drop away from the egg still counts', q.state !== 'INTERACTION' && q.state !== 'TOOL_SELECTED', q.state);
    await t.frames(6);
    await t.shot('14_ice_freezing');
    await t.state('HATCH_FAILURE');
    await t.shot('15_frozen_egg_failure');
    await t.state('FIRST_FAILURE_END_CARD');
    check('ice: freezing fails the hatch', (await t.g()).session.failureCount === 1);
    { const c = await t.g(); check('ice: tools never pass through the shell', c.contactWorst < 0.002, `worst=${c.contactWorst.toFixed(4)} push=${c.contactPush.toFixed(3)} blocked=${c.contactBlocked.toFixed(2)}rad`); }
    check('ice run: no errors', t.errors.length === 0, t.errors.join(' | '));
    await t.page.close();
  },
  async rapid() {
    const t = await open();
    const q = await t.g();
    for (const id of ['hammer', 'axe', 'bomb', 'wand']) { await t.page.mouse.move(...q.slots[id]); await t.page.mouse.down(); await t.page.mouse.up(); }
    await t.frames(6);
    const r = await t.g();
    check('rapid tool taps: exactly one active tool', r.visibleTools.length === 1 && r.visibleTools[0] === r.session.selectedTool, r.visibleTools.join(','));
    await t.page.close();
  },
  async idle() {
    const t = await open();
    const wait = (fn) => t.until(fn, null);
    await t.page.setViewportSize({ width: 320, height: 640 });
    await wait(() => document.querySelector('.hand.show[data-g="point"]'));
    const first = await idleHand(t.page);
    check('idle: portrait glove sits on the suggested winning tool', ['hammer', 'wand', 'feather'].includes(first.tool) &&
      first.aligned && first.inView, JSON.stringify(first));
    await wait(() => document.querySelector('.tray.nudge .slot.lure') && document.querySelector('.bubble.show .idle-action')?.textContent === 'Tap a tool!');
    check('idle: the tool to pick glows with a text nudge', await t.page.locator('.bubble.show .idle-action').textContent() === 'Tap a tool!');
    await wait(() => document.querySelector('.lure-peek.show img.on'));
    const late = await idleHand(t.page);
    check('idle: still pointing to the same glowing slot after the silhouette', late.tool === first.tool &&
      late.aligned && late.inView && late.glowing, JSON.stringify(late));
    check('idle: the egg glows and a silhouette shows inside', await t.page.locator('.lure-glow.show').count() === 1 &&
      await t.page.evaluate(() => /who is inside/i.test(document.querySelector('.bubble')?.textContent ?? '')));
    await t.shot('22_idle_attract');
    await t.page.setViewportSize({ width: 844, height: 390 });
    await t.frames(8);
    const landscape = await idleHand(t.page);
    check('idle: landscape glove stays on the same slot', landscape.tool === first.tool &&
      landscape.aligned && landscape.inView, JSON.stringify(landscape));
    let q = await t.g();
    check('idle: no move, end card or redirect without a tap', q.state === 'INITIAL' && q.installs === 0 &&
      !q.session.firstInteractionRecorded && !q.session.selectedTool, q.state);
    await t.click(...q.slots[first.tool]);
    await wait(() => !document.querySelector('.lure-glow.show') && !document.querySelector('.tray.nudge'));
    q = await t.g();
    check('idle: the first pick ends the attract mode', q.state === 'TOOL_SELECTED' || q.state === 'INTERACTION', q.state);
    await t.page.reload({ timeout: 90000 });
    await wait(() => document.querySelector('.hand.show[data-g="point"]'));
    const reloaded = await idleHand(t.page);
    check('idle: reload keeps the same suggested tool', reloaded.tool === first.tool &&
      reloaded.aligned && reloaded.inView, JSON.stringify(reloaded));
    await t.page.close();
  },
};

for (const [name, fn] of Object.entries(runs)) {
  if (only.length && !only.includes(name)) continue;
  try { await fn(); } catch (e) { check(`${name}: run completed`, false, e.message.split('\n')[0]); }
}
await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
