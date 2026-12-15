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
const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { polling: 100 }); };
let q = await g();
await page.mouse.move(...q.slots.wand); await page.mouse.down(); await frames(1); await page.mouse.up();
await page.waitForFunction(() => window.__game().state === 'INTERACTION', null, { polling: 100 });
await frames(40);
console.log('hover worst', (await g()).contactWorst.toFixed(4));
q = await g();
await page.mouse.move(q.egg.x, q.egg.y);
await page.mouse.down();
for (const p of [0.2, 0.55, 0.9]) {
  await page.waitForFunction((x) => window.__game().session.interactionProgress >= x, p, { polling: 50 });
  await page.screenshot({ path: path.join(root, `qa/shots/m5/contact-${p}.png`) });
  { const s = await g(); console.log('progress', p, 'worst', s.contactWorst.toFixed(4), 'push', s.contactPush.toFixed(3)); }
}
await page.mouse.up();
await browser.close();
