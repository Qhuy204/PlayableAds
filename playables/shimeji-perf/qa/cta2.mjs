// The small TRY AGAIN under store CTAs: visible on install/continue cards, hidden on the retry card, calls the store.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=low';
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

// --- Second failure card: both buttons, the small one goes to the store. ---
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
  check('final card: small TRY AGAIN visible under CONTINUE IN APP', vis);
  await t.page.screenshot({ path: 'qa/shots/m7-cta2-final.png' });
  // the small button must call the store exactly once, and never replay
  const b = await t.page.locator('.cta2').boundingBox();
  await t.click(b.x + b.width / 2, b.y + b.height / 2);
  await t.frames(3);
  q = await t.g();
  check('small TRY AGAIN: one store call, no replay', q.installs === 1 && q.state === 'STORE_REDIRECT', `installs=${q.installs} state=${q.state}`);
  await t.page.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);
