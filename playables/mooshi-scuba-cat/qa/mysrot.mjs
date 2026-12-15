// The mystery silhouettes must crossfade through all five trending characters.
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
// 5 trending silhouettes crossfading every 2.3 s — sample the rotation over two full cycles.
const seen = new Set();
let count = 0, srcs = [];
for (let t = 0; t < 13000; t += 1000) {
  const r = await readOn();
  count = r.n;
  srcs = r.srcs;
  if (r.on >= 0) seen.add(r.on);
  await page.waitForTimeout(1000);
}
console.log('rotation slots seen:', [...seen].sort().join(','), ' count:', count);
const diffSrcs = new Set(srcs).size === count;
console.log(`${seen.size === 5 && count === 5 && diffSrcs ? 'PASS' : 'FAIL'}  mystery rotates through 5 distinct trending characters`);
await browser.close();
