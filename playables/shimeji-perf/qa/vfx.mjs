// M6 effects QA: plays each effect branch and photographs it over time (sim clock), checking
// for console errors and blank frames (NaN through bloom blanks the whole frame).
// Shots: qa/shots/m6/<branch>-<n>.png. Usage: GPU=1 node qa/vfx.mjs [axe|bomb|wand|hammer|feather]
import { launch } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = path.join(root, 'qa/shots/m6');
fs.mkdirSync(out, { recursive: true });
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=high';
const only = process.argv[2];
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`); ok ? pass++ : fail++; };

const browser = await launch();

async function open() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__game && window.__qa().frames > 3, null, { timeout: 120000 });
  const g = () => page.evaluate(() => window.__game());
  const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { polling: 16 }); };
  const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(1); };
  const pick = async (id) => { const q = await g(); await click(...q.slots[id]); await page.waitForFunction(() => window.__game().state === 'INTERACTION', null, { polling: 50 }); await frames(20); };
  /** Wait until the sim's state timer passes `s` in state `st` (or the state moves on). */
  const at = (st, s) => page.waitForFunction(([st, s]) => { const q = window.__game(); return q.state !== st || q.stateTime >= s; }, [st, s], { polling: 16, timeout: 30000 });
  const blank = [];
  const shot = async (name) => {
    const buf = await page.screenshot({ path: path.join(out, `${name}.png`) });
    // A blank (NaN) frame is a flat single colour: sample the PNG size as a cheap proxy.
    if (buf.length < 30000) blank.push(name);
  };
  return { page, errors, g, frames, click, pick, at, shot, blank };
}

const runs = {
  async axe() {
    const t = await open();
    await t.pick('axe');
    const q = await t.g();
    await t.page.mouse.move(q.egg.x, q.egg.y - q.egg.h * 0.35); await t.page.mouse.down();
    for (let i = 1; i <= 8; i++) { await t.page.mouse.move(q.egg.x, q.egg.y - q.egg.h * 0.35 + i * 22); await t.frames(1); }
    await t.page.mouse.up();
    for (const s of [0.3, 0.5, 0.75, 1.0, 1.3]) { await t.at('OUTCOME_RESOLVING', s); await t.shot(`axe-${s}`); console.log('slime', s, JSON.stringify((await t.g()).slime)); }
    // Frame time while the slime simulates (desktop GPU; the CPU sim + marching cubes dominate).
    const f0 = await t.page.evaluate(() => [window.__qa().frames, performance.now()]);
    for (let i = 0; i < 60; i++) await t.frames(1);
    const f1 = await t.page.evaluate(() => [window.__qa().frames, performance.now()]);
    console.log(`axe: slime frames ${((f1[1] - f0[1]) / (f1[0] - f0[0])).toFixed(1)} ms/frame`);
    await t.shot('axe-end');
    for (let i = 0; i < 150; i++) await t.frames(1);
    await t.shot('axe-settled');
    return t;
  },
  async bomb() {
    const t = await open();
    await t.pick('bomb');
    await t.shot('bomb-hand');
    const q = await t.g();
    // Grab the bomb where it hovers in hand.
    const [sx, sy] = q.tool;
    await t.page.mouse.move(sx, sy); await t.page.mouse.down();
    for (let i = 1; i <= 16; i++) { await t.page.mouse.move(sx + (q.egg.x - sx) * i / 16, sy + (q.egg.y - sy) * i / 16); await t.frames(1); }
    await t.page.mouse.up();
    for (const s of [0.8, 1.3, 1.45, 1.65]) { await t.at('OUTCOME_RESOLVING', s); await t.shot(`bomb-${s}`); }
    for (let i = 0; i < 50; i++) await t.frames(1);
    await t.shot('bomb-after');
    return t;
  },
  async wand() {
    const t = await open();
    await t.pick('wand');
    const q = await t.g();
    await t.page.mouse.move(q.egg.x, q.egg.y); await t.page.mouse.down();
    for (const p of [0.15, 0.45, 0.8]) {
      await t.page.waitForFunction((x) => window.__game().session.interactionProgress >= x, p, { polling: 16 });
      await t.shot(`wand-${p}`);
    }
    await t.page.waitForFunction(() => window.__game().state !== 'INTERACTION', null, { polling: 16 });
    await t.page.mouse.up();
    for (const s of [0.5, 1.1]) { await t.at('OUTCOME_RESOLVING', s); await t.shot(`wand-resolve-${s}`); }
    await t.page.waitForFunction(() => window.__game().state !== 'OUTCOME_RESOLVING', null, { polling: 16 });
    for (const n of [12, 40]) { await t.frames(n); await t.shot(`wand-hatch-${n}`); }
    return t;
  },
  async hammer() {
    const t = await open();
    await t.pick('hammer');
    for (let i = 0; i < 3; i++) { const q = await t.g(); await t.click(q.egg.x, q.egg.y); await t.frames(50); }
    await t.page.waitForFunction(() => window.__game().state !== 'OUTCOME_RESOLVING' && window.__game().state !== 'INTERACTION', null, { polling: 16, timeout: 30000 });
    for (const n of [8, 30, 80, 200]) { await t.frames(n); await t.shot(`hammer-confetti-${n}`); }
    return t;
  },
};

for (const [name, run] of Object.entries(runs)) {
  if (only && only !== name) continue;
  const t = await run();
  check(`${name}: no console errors`, t.errors.length === 0, t.errors.join(' | '));
  check(`${name}: no blank frames`, t.blank.length === 0, t.blank.join(', '));
  await t.page.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
