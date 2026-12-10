// Progressive freezing QA: contact-local start, thickening with dwell, persistence, no clipping,
// creep, particles, and the full encasing at 100%. Shots in qa/shots/m5/freeze-*.png.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=high';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url, { timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__qa().frames > 3, null, { timeout: 120000 });
const g = () => page.evaluate(() => window.__game());
const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { polling: 16 }); };
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`); ok ? pass++ : fail++; };
const shot = (n) => page.screenshot({ path: path.join(root, `qa/shots/m5/freeze-${n}.png`) });

let q = await g();
const [sx, sy] = q.slots.ice;
const E = q.egg;
await page.mouse.move(sx, sy); await page.mouse.down();
const A = [E.x + E.w * 0.18, E.y + E.h * 0.12];
for (let i = 1; i <= 20; i++) { await page.mouse.move(sx + (A[0] - sx) * i / 20, sy + (A[1] - sy) * i / 20); await frames(1); }
await frames(3);
q = await g();
check('contact: freezing starts where the ice touches', q.iceTouch && q.frostCoverage > 0 && q.frostCoverage < 0.03, `touch=${q.iceTouch} cov=${q.frostCoverage.toFixed(4)}`);
await shot('1-touch');
const c1 = q.frostCoverage;
const t1 = await page.evaluate(() => window.__iceProbe?.() ?? null);
for (let i = 0; i < 70; i++) await frames(1);
q = await g();
check('dwell: the frozen area grows while the ice stays', q.frostCoverage > c1 * 1.5, `${c1.toFixed(4)} -> ${q.frostCoverage.toFixed(4)}`);
await shot('2-dwell');
// Drag a long path across the egg, then off it.
const path1 = [[-0.25, 0.0], [0.25, -0.18], [-0.2, -0.3], [0.2, 0.28], [-0.22, 0.25]].map(([a, b]) => [E.x + E.w * a, E.y + E.h * b]);
let [cx, cy] = A;
const cov = [q.frostCoverage];
let moving = 0;
for (const [tx, ty] of path1) {
  for (let i = 1; i <= 26; i++) { await page.mouse.move(cx + (tx - cx) * i / 26, cy + (ty - cy) * i / 26); await frames(1); }
  [cx, cy] = [tx, ty];
  q = await g(); cov.push(q.frostCoverage);
}
await shot('3-trail');
check('persistence: frozen area never shrinks during the drag', cov.every((c, i) => i === 0 || c >= cov[i - 1] - 1e-9), cov.map((c) => c.toFixed(3)).join(' '));
check('no clipping: the cube never enters the shell', q.contactWorst < 0.002, `worst=${q.contactWorst.toFixed(4)}`);
const pBefore = q.freezeProgress;
await page.mouse.move(E.x + E.w * 1.5, E.y - E.h * 0.55);
for (let i = 0; i < 45; i++) await frames(1);
q = await g();
check('off the egg: frost stays and creeps a little', q.frostCoverage >= cov[cov.length - 1], `${cov[cov.length - 1].toFixed(3)} -> ${q.frostCoverage.toFixed(3)}`);
check('partial freeze is not an outcome', q.state === 'INTERACTION', `${q.state} progress=${q.freezeProgress.toFixed(2)} (${pBefore.toFixed(2)})`);
await shot('4-off');
// Back on and rub the whole front until it freezes through.
let t = 0;
while ((await g()).state === 'INTERACTION' && t < 900) {
  const a = Math.sin(t * 0.09) * 0.36, b = Math.sin(t * 0.023) * 0.42;
  await page.mouse.move(E.x + E.w * a, E.y + E.h * b);
  await frames(1); t++;
  if (t === 160) await shot('5-thick');
}
q = await g();
check('100%: dragging alone freezes the egg through', q.state === 'OUTCOME_RESOLVING' || q.state === 'HATCH_FAILURE', `${q.state} after ${t} frames, progress=${q.freezeProgress.toFixed(2)}`);
await page.mouse.up();
// The full freeze is slow on purpose (~7 s of sim time): wait for the sim clock, not frames.
await page.waitForFunction(() => { const s = window.__game(); return s.state !== 'OUTCOME_RESOLVING' || s.stateTime >= 7.3; }, null, { timeout: 60000, polling: 50 });
q = await g();
check('encased: a thick ice layer covers the egg', q.encase > 0.95, `encase=${q.encase.toFixed(2)} state=${q.state}`);
await shot('6-encased');
check('no errors', errors.length === 0, errors.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
