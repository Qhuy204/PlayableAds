// Measure pedestal penetration (floorWorst) across the clipping-prone interactions.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=low', { timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__qa().frames > 3, null, { timeout: 120000 });
const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { timeout: 90000 }); };
const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(1); };
const g = () => page.evaluate(() => window.__game());
const qa = () => page.evaluate(() => window.__qa());
const fw0 = (await g()).floorWorst;
// feather, rub low across the pedestal front several strokes
const q0 = await g();
await click(...q0.slots.feather);
await page.waitForFunction(() => window.__game().state === 'INTERACTION', null, { timeout: 90000 });
const q = await g();
for (let s = 0; s < 5; s++) {
  const y = q.egg.y + q.egg.h * 0.45, l = q.egg.x - q.egg.w * 0.5, r = q.egg.x + q.egg.w * 0.5;
  await page.mouse.move(l, y); await page.mouse.down();
  for (let i = 1; i <= 5; i++) { await page.mouse.move(l + ((r - l) * i) / 5, y + 6); await frames(1); }
  await page.mouse.up(); await frames(2);
}
const fwRub = (await g()).floorWorst;
console.log('floorWorst start', fw0, '| after low rubs', fwRub);
console.log(fwRub < 0.02 ? 'PASS floor stays out of the pedestal' : 'FAIL still penetrating');
await browser.close();
