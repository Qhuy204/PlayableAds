// The small TRY AGAIN under the final card's store button: hidden on the first-failure retry card,
// visible on the final card, and a real replay that never calls the store (no deceptive redirect).
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.resolve(root, process.env.HTML || 'dist/index.html')).href + '?q=low';
const browser = await launch();
let passed = 0, failed = 0;
const check = (n, ok, info = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };

async function open() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__game && window.__game() && window.__qa().frames > 3, null, { timeout: 120000 });
  const g = () => page.evaluate(() => window.__game());
  const until = (fn, timeout = 90000) => page.waitForFunction(fn, null, { timeout, polling: 100 });
  const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); };
  return { page, g, until, click, frames: async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { timeout: 60000 }); } };
}

// --- Second failure card: INSTALL NOW plus a small TRY AGAIN that replays. ---
{
  const t = await open();
  const q0 = await t.g();
  await t.click(...q0.slots.axe);
  await t.until(() => window.__game().state === 'INTERACTION');
  let q = await t.g();
  // swipe down on the egg
  await t.page.mouse.move(q.egg.x + 10, q.egg.top - 30); await t.page.mouse.down();
  for (let i = 1; i <= 6; i++) { await t.page.mouse.move(q.egg.x + 10 + i, q.egg.top - 30 + i * 14); await t.frames(1); }
  await t.page.mouse.up();
  await t.until(() => window.__game().state === 'FIRST_FAILURE_END_CARD');
  check('fail1 card: small button hidden on the retry card', await t.page.locator('.cta2').isHidden());
  // retry, then bomb for the second failure
  const retry = await t.page.locator('.cta').boundingBox();
  await t.click(retry.x + retry.width / 2, retry.y + retry.height / 2);
  await t.until(() => window.__game().state === 'TOOL_SELECTION');
  q = await t.g();
  await t.page.mouse.move(...q.slots.bomb); await t.page.mouse.down();
  for (let i = 1; i <= 8; i++) { const k = i / 8; await t.page.mouse.move(q.slots.bomb[0] + (q.egg.x - q.slots.bomb[0]) * k, q.slots.bomb[1] + (q.egg.y - q.slots.bomb[1]) * k); await t.frames(1); }
  await t.page.mouse.up();
  await t.until(() => window.__game().state === 'FINAL_END_CARD');
  await t.frames(4);
  const vis = await t.page.locator('.cta2').isVisible();
  check('final card: small TRY AGAIN visible under INSTALL NOW', vis);
  check('final card: the store button reads INSTALL NOW', /install now/i.test(await t.page.locator('.cta').innerText()));
  await t.page.screenshot({ path: 'qa/shots/m7-cta2-final.png' });
  // the small button replays: back to the tool tray, no store call, failed tools stay locked
  const b = await t.page.locator('.cta2').boundingBox();
  await t.click(b.x + b.width / 2, b.y + b.height / 2);
  await t.until(() => window.__game().state === 'TOOL_SELECTION', 10000).catch(() => {});
  q = await t.g();
  check('small TRY AGAIN: replays, no store call', q.installs === 0 && q.state === 'TOOL_SELECTION', `installs=${q.installs} state=${q.state}`);
  check('small TRY AGAIN: the card is gone', await t.page.locator('.cta2').isHidden() && await t.page.locator('.cta').isHidden());
  await t.page.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);
