// The mystery silhouettes must crossfade through all three characters.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=low';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(url, { timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__game() && window.__qa().frames > 3, null, { timeout: 120000 });
// idle timeout path reaches FINAL_END_CARD without any input
await page.waitForFunction(() => window.__game().state === 'FINAL_END_CARD', null, { timeout: 120000, polling: 200 });
const readOn = () => page.evaluate(() => {
  const imgs = [...document.querySelectorAll('.mys-img')];
  return { on: imgs.findIndex((i) => i.classList.contains('on')), n: imgs.length, srcs: imgs.map((i) => i.src.slice(0, 60)) };
});
const first = await readOn();
await page.waitForTimeout(2600);
const second = await readOn();
await page.waitForTimeout(2400);
const third = await readOn();
console.log('rotation idx:', first.on, '->', second.on, '->', third.on, ' count:', first.n);
const okSeq = first.on !== second.on && second.on !== third.on;
// also confirm the three imgs are different characters (different data urls)
const diffSrcs = new Set(first.srcs).size === first.n;
console.log(`${okSeq && first.n === 3 && diffSrcs ? 'PASS' : 'FAIL'}  mystery rotates through 3 distinct characters`);
await browser.close();
