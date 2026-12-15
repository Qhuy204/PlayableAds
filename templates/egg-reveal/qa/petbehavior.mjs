/** Behavior verification: time-lapse of the loose pet + grab-fling test. */
import { launch } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = path.join(root, 'qa/shots/m5');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=high';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(url, { timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__qa().frames > 3, null, { timeout: 120000 });
const g = () => page.evaluate(() => window.__game());
const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { polling: 100 }); };
const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(1); };
const q0 = await g();
await click(...q0.slots.hammer);
await page.waitForFunction(() => window.__game().state === 'INTERACTION', null, { polling: 100 });
for (let i = 0; i < 3; i++) { const qq = await g(); await click(qq.egg.x, qq.egg.y); await frames(6); }
await page.waitForFunction(() => window.__game().state === 'CHARACTER_INTERACTION', null, { timeout: 90000, polling: 150 });
// Time-lapse: sample the state machine over ~25 s of game time.
const seen = {};
let shots = 0;
for (let i = 0; i < 50; i++) {
  await frames(30);
  const q = await g();
  seen[q.petMode] = (seen[q.petMode] || 0) + 1;
  if ([2, 8, 16, 26, 38].includes(i)) await page.screenshot({ path: path.join(out, `sm-${shots++}.png`) });
}
console.log('acts seen:', JSON.stringify(seen));
// Grab: press on the pet, fling up-left hard, release.
const q = await g();
const [px, py] = q.pet;
await page.mouse.move(px, py);
await page.mouse.down();
await frames(3);
console.log('held:', (await g()).petMode);
for (let i = 1; i <= 5; i++) { await page.mouse.move(px - i * 25, py - i * 45); await frames(1); }
await page.mouse.up();
await frames(3);
console.log('after fling:', (await g()).petMode);
await page.screenshot({ path: path.join(out, 'sm-fling.png') });
await frames(90);
console.log('later:', (await g()).petMode);
// Drag to the right wall: it should start climbing.
const q2 = await g();
const [ax, ay] = q2.pet;
await page.mouse.move(ax, ay); await page.mouse.down(); await frames(2);
for (let i = 1; i <= 10; i++) { await page.mouse.move(ax + (390 - ax) * i / 10, ay - 120 * i / 10); await frames(1); }
await frames(2);
await page.mouse.up();
await frames(20);
console.log('dropped at wall:', (await g()).petMode);
await page.screenshot({ path: path.join(out, 'sm-wall.png') });
console.log('errors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
