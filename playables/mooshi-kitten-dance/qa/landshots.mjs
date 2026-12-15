// Landscape screenshots of key states for visual review.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=low';
const browser = await launch();
async function open() {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__game && window.__game() && window.__qa().frames > 3, null, { timeout: 120000 });
  const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { timeout: 90000 }); };
  const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(1); };
  const until = (fn, arg = null, timeout = 90000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
  return { page, frames, click, until, g: () => page.evaluate(() => window.__game()) };
}
{ // opening
  const t = await open(); await t.frames(6);
  await t.page.screenshot({ path: 'qa/shots/land-opening.png' });
  await t.page.close();
}
{ // axe instruction
  const t = await open(); const q = await t.g(); await t.click(...q.slots.axe);
  await t.until(() => window.__game().state === 'INTERACTION'); await t.frames(5);
  await t.page.screenshot({ path: 'qa/shots/land-axe.png' });
  await t.page.close();
}
{ // wand instruction
  const t = await open(); const q = await t.g(); await t.click(...q.slots.wand);
  await t.until(() => window.__game().state === 'INTERACTION'); await t.frames(5);
  await t.page.screenshot({ path: 'qa/shots/land-wand.png' });
  await t.page.close();
}
{ // final card (idle)
  const t = await open();
  await t.until(() => window.__game().state === 'FINAL_END_CARD', null, 120000); await t.frames(8);
  await t.page.screenshot({ path: 'qa/shots/land-final.png' });
  await t.page.close();
}
await browser.close();
console.log('done');
