// M7: photograph every end card variant.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=low';
const browser = await launch();

async function open() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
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

const which = process.argv[2] || 'all';

// 1) success end card (hammer) — after the CTA appears
if (which === 'all' || which === 'success') {
  const t = await open();
  const q0 = await t.g();
  await t.click(...q0.slots.hammer);
  await t.until(() => window.__game().state === 'INTERACTION');
  for (let i = 1; i <= 3; i++) {
    const q = await t.g();
    await t.click(q.egg.x, q.egg.y);
    await t.until((n) => window.__game().steps >= n || window.__game().state !== 'INTERACTION', i);
    await t.frames(25);
  }
  await t.until(() => window.__game().state === 'CHARACTER_INTERACTION');
  await t.page.waitForSelector('.cta-box.show', { timeout: 60000 });
  await t.frames(20);
  await t.page.screenshot({ path: 'qa/shots/m7-success.png' });
  const geo = await t.page.evaluate(() => {
    const out = {};
    for (const sel of ['.banner', '.cta-tease', '.cta', '.cta2']) {
      const el2 = document.querySelector(sel);
      if (el2) { const b = el2.getBoundingClientRect(); out[sel] = { top: +(b.top / innerHeight * 100).toFixed(1), bottom: +(b.bottom / innerHeight * 100).toFixed(1) }; }
    }
    return out;
  });
  console.log('success geometry', JSON.stringify(geo));
  console.log('success card shot');
  await t.page.close();
}

// 2) first failure card
if (which === 'all' || which === 'fail1') {
  const t = await open();
  const q0 = await t.g();
  await t.click(...q0.slots.axe);
  await t.until(() => window.__game().state === 'INTERACTION');
  const q = await t.g();
  await dragFrom(t, [q.egg.x + 10, q.egg.top - 30], [q.egg.x + 14, q.egg.y + 40], 6);
  await t.until(() => window.__game().state === 'FIRST_FAILURE_END_CARD');
  await t.frames(25);
  await t.page.screenshot({ path: 'qa/shots/m7-fail1.png' });
  console.log('fail1 card shot');
  // continue into the second failure for the final card
  const retry = await t.page.locator('.cta').boundingBox();
  await t.click(retry.x + retry.width / 2, retry.y + retry.height / 2);
  await t.until(() => window.__game().state === 'TOOL_SELECTION');
  const q2 = await t.g();
  await dragFrom(t, q2.slots.bomb, [q2.egg.x, q2.egg.y], 10);
  await t.until(() => window.__game().state === 'FINAL_END_CARD');
  await t.frames(25);
  await t.page.screenshot({ path: 'qa/shots/m7-final-fail2.png' });
  console.log('fail2 final card shot');
  await t.frames(140); // rotate the silhouette once
  await t.page.screenshot({ path: 'qa/shots/m7-final-fail2-b.png' });
  console.log('fail2 rotated shot');
  await t.page.close();
}

// 3) idle final card (nobody plays)
if (which === 'all' || which === 'idle') {
  const t = await open();
  await t.until(() => window.__game().state === 'FINAL_END_CARD', null, 120000);
  await t.frames(25);
  await t.page.screenshot({ path: 'qa/shots/m7-final-idle.png' });
  console.log('idle final card shot');
  await t.page.close();
}
await browser.close();
