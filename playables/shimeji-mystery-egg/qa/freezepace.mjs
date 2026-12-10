// Freeze pace: hold the ice still on one spot, measure how thick and wide the ice gets over time,
// then drop it and photograph the full freeze spreading. Shots: qa/shots/m5/pace-*.png.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=high';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(url, { timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__qa().frames > 3, null, { timeout: 120000 });
const g = () => page.evaluate(() => window.__game());
const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { polling: 16 }); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let q = await g();
const [sx, sy] = q.slots.ice, E = q.egg;
const A = [E.x + E.w * 0.15, E.y + E.h * 0.1];
await page.mouse.move(sx, sy); await page.mouse.down();
for (let i = 1; i <= 16; i++) { await page.mouse.move(sx + (A[0] - sx) * i / 16, sy + (A[1] - sy) * i / 16); await frames(1); }
let gt = 0;
const at = async (s) => { await frames(Math.round((s - gt) * 60)); gt = s; };
for (const s of [0.5, 1, 2, 3, 4]) {
  await at(s);
  q = await g();
  console.log(`hold ${s}s  frozen area ${(q.frostCoverage * 100).toFixed(2)}%  touch=${q.iceTouch}`);
  if (s === 0.5 || s === 2 || s === 4) await page.screenshot({ path: path.join(root, `qa/shots/m5/pace-hold-${s}.png`) });
}
await page.mouse.up();
// After the drop, time by the sim's own clock (the state timer), not by counting frames.
for (const s of [1, 2, 3, 4.5, 6, 7.2]) {
  await page.waitForFunction((x) => window.__game().stateTime >= x || window.__game().state !== 'OUTCOME_RESOLVING', s, { polling: 16 });
  q = await g();
  console.log(`drop +${s}s  state ${q.state}  encase ${q.encase.toFixed(2)}`);
  await page.screenshot({ path: path.join(root, `qa/shots/m5/pace-drop-${s}.png`) });
}
await browser.close();
