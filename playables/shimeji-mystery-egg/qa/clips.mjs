// Reproduce the pedestal clipping cases: bomb during fuse, ice settled, feather while rubbing.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=low';
const browser = await launch();
async function open() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__game && window.__game() && window.__qa().frames > 3, null, { timeout: 120000 });
  const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { timeout: 90000 }); };
  const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(1); };
  const until = (fn, arg = null, timeout = 90000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
  return { page, frames, click, until, g: () => page.evaluate(() => window.__game()) };
}
async function dragFrom(t, [x0, y0], [x1, y1], steps = 8) {
  await t.page.mouse.move(x0, y0); await t.page.mouse.down(); await t.frames(1);
  for (let i = 1; i <= steps; i++) { await t.page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); await t.frames(1); }
  await t.page.mouse.up(); await t.frames(2);
}
// measure overlap: lowest world-y of the tool vs pedestal surface height under it
const measure = () => document.evaluate ? null : null;
// 1) bomb: drag onto the egg, shot during the fuse countdown
{
  const t = await open();
  const q = await t.g();
  await dragFrom(t, q.slots.bomb, [q.egg.x, q.egg.y], 10);
  await t.frames(10);
  console.log('bomb floor pen', await t.page.evaluate(() => window.__qa().contactFloorWorst ?? 'n/a'));
  await t.page.screenshot({ path: 'qa/shots/clip-bomb.png' });
  await t.page.close();
}
// 2) ice: drag onto the egg (not touching => settles), shot after settling
{
  const t = await open();
  const q = await t.g();
  await dragFrom(t, q.slots.ice, [q.egg.x, q.egg.y], 10);
  await t.frames(20);
  console.log('ice floor pen', await t.page.evaluate(() => window.__qa().contactFloorWorst ?? 'n/a'));
  await t.page.screenshot({ path: 'qa/shots/clip-ice.png' });
  await t.page.close();
}
// 3) feather: pick it, shot hover; then rub low across the egg bottom, shot mid-rub
{
  const t = await open();
  const q0 = await t.g();
  await t.click(...q0.slots.feather);
  await t.until(() => window.__game().state === 'INTERACTION');
  await t.frames(5);
  await t.page.screenshot({ path: 'qa/shots/clip-feather-hover.png' });
  const q = await t.g();
  // rub low: strokes across the bottom of the egg where it meets the nest
  const y = q.egg.y + q.egg.h * 0.42, l = q.egg.x - q.egg.w * 0.4, r = q.egg.x + q.egg.w * 0.4;
  await t.page.mouse.move(l, y);
  await t.page.mouse.down();
  for (let i = 1; i <= 5; i++) { await t.page.mouse.move(l + ((r - l) * i) / 5, y); await t.frames(1); }
  await t.page.screenshot({ path: 'qa/shots/clip-feather-rub.png' });
  await t.page.mouse.up();
  await t.page.close();
}
await browser.close();
console.log('done');
