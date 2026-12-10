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
let q = await g();
const [sx, sy] = q.slots.ice;
await page.mouse.move(sx, sy); await page.mouse.down();
// A long zig-zag over the whole shell, then hold still: every stretch must stay frozen.
const pts = [[0.3, -0.3], [-0.3, -0.15], [0.3, 0.0], [-0.3, 0.15], [0.25, 0.3]].map(([a, b]) => [q.egg.x + q.egg.w * a, q.egg.y + q.egg.h * b]);
let [cx, cy] = [sx, sy];
const cov = [];
for (const [tx, ty] of pts) {
  for (let i = 1; i <= 24; i++) { await page.mouse.move(cx + (tx - cx) * i / 24, cy + (ty - cy) * i / 24); await frames(1); }
  [cx, cy] = [tx, ty];
  cov.push((await g()).frostCoverage);
}
for (let i = 0; i < 60; i++) await frames(1);
cov.push((await g()).frostCoverage);
console.log('coverage after each stroke', cov.map((c) => c.toFixed(3)).join(' '));
console.log('monotonic (never recovers):', cov.every((c, i) => i === 0 || c >= cov[i - 1]));
await page.screenshot({ path: path.join(root, 'qa/shots/m5/ice-trail.png') });
// Move the ice off the egg and wait: the frost must still be there.
await page.mouse.move(q.egg.x + q.egg.w * 1.4, q.egg.y - q.egg.h * 0.6);
for (let i = 0; i < 90; i++) await frames(1);
console.log('after leaving the egg for 1.5 s:', (await g()).frostCoverage.toFixed(3));
await page.screenshot({ path: path.join(root, 'qa/shots/m5/ice-trail-off.png') });
await browser.close();
