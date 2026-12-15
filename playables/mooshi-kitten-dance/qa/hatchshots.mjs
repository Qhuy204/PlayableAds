/** Hatch choreography shots: hero moment, jump down, wandering loose. */
import { launch } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = path.join(root, 'qa/shots/m5');
fs.mkdirSync(out, { recursive: true });
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=high';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(url, { timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__qa().frames > 3, null, { timeout: 120000 });
const g = () => page.evaluate(() => window.__game());
const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { polling: 100 }); };
const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(1); };
const q0 = await g();
await click(...q0.slots.hammer);
await page.waitForFunction(() => window.__game().state === 'INTERACTION', null, { polling: 100 });
for (let i = 0; i < 3; i++) { const qq = await g(); await click(qq.egg.x, qq.egg.y); await frames(6); }
// Catch the hero moment: shoot right as the shell breaks, then a series.
await page.waitForFunction(() => window.__game().character === true, null, { timeout: 90000, polling: 60 });
await frames(12);
await page.screenshot({ path: path.join(out, 'hero-1.png') });
await frames(25);
await page.screenshot({ path: path.join(out, 'hero-2.png') });
await frames(35);
await page.screenshot({ path: path.join(out, 'hero-3.png') });
await frames(50);
await page.screenshot({ path: path.join(out, 'hero-4.png') });
await frames(60);
await page.screenshot({ path: path.join(out, 'hero-5.png') });
console.log('hero series ok');
await browser.close();
