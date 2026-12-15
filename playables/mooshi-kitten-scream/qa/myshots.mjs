// Capture the mystery egg at two rotation points for visual review.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=low', { timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__qa().frames > 3, null, { timeout: 120000 });
await page.waitForFunction(() => window.__game().state === 'FINAL_END_CARD', null, { timeout: 120000, polling: 200 });
await page.waitForTimeout(800);
for (let i = 0; i < 3; i++) {
  await page.screenshot({ path: `qa/shots/mys-t${i}.png` });
  await page.waitForTimeout(2300);
}
await browser.close();
console.log('shots ok');
