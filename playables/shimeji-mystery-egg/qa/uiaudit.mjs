// Systematic HUD overlap audit: every state x several viewports. Flags intersecting elements.
import { launch } from './browser.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=low';
const browser = await launch();
let passed = 0, failed = 0;
const check = (n, ok, info = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };

const VIEWPORTS = [
  ['portrait-phone', { width: 390, height: 844 }],
  ['portrait-wide', { width: 467, height: 890 }],
  ['landscape', { width: 844, height: 390 }],
  ['landscape-big', { width: 1280, height: 700 }],
];

// pairs of UI elements that must never overlap when both visible
const PAIRS = [
  ['.bubble', '.progress'], ['.bubble', '.tray'], ['.bubble', '#headline'], ['.bubble', '.cta'],
  ['.banner', '.cta'], ['.banner', '.cta-tease'], ['.banner', '.bubble'], ['.banner', '.tray'],
  ['.cta-tease', '.banner'], ['.mystery', '.cta'], ['.mystery', '.banner'], ['.mys-sub', '.cta-box'],
  ['.fail-sub', '.mys-sub'], ['.fail-sub', '.tray'], ['.progress', '.tray'], ['.cta2', '.tray'],
  ['.hand', '.cta-box'], ['.bubble', '.hand'],
];

function overlap(a, b) {
  if (!a || !b) return 0;
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return x * y > 30 ? Math.min(x, y) : 0; // ignore trivial edges; flag a real overlap band
}

async function audit(page, label) {
  const boxes = await page.evaluate((pairs) => {
    const out = {};
    const sels = [...new Set(pairs.flat())];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.opacity === '0' || el.hidden) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 2 || b.height < 2) continue;
      out[sel] = { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
    }
    return out;
  }, PAIRS);
  const bad = [];
  for (const [a, b] of PAIRS) {
    const ov = overlap(boxes[a], boxes[b]);
    if (ov) bad.push(`${a} x ${b} (${ov.toFixed(0)}px)`);
  }
  check(`${label}: no overlapping UI`, bad.length === 0, bad.join(' | '));
  return bad;
}

async function open(vp) {
  const page = await browser.newPage({ viewport: vp });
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

for (const [vname, vp] of VIEWPORTS) {
  // opening
  { const t = await open(vp); await t.frames(5); await audit(t.page, `${vname}/opening`); await t.page.close(); }
  // wand instruction (bubble + progress + hand)
  { const t = await open(vp); const q = await t.g(); await t.click(...q.slots.wand); await t.until(() => window.__game().state === 'INTERACTION'); await t.frames(4); await audit(t.page, `${vname}/wand-instruction`); await t.page.close(); }
  // axe instruction (top bubble)
  { const t = await open(vp); const q = await t.g(); await t.click(...q.slots.axe); await t.until(() => window.__game().state === 'INTERACTION'); await t.frames(4); await audit(t.page, `${vname}/axe-instruction`); await t.page.close(); }
  // success end card
  { const t = await open(vp); const q0 = await t.g(); await t.click(...q0.slots.hammer); await t.until(() => window.__game().state === 'INTERACTION');
    for (let i = 1; i <= 3; i++) { const q = await t.g(); await t.click(q.egg.x, q.egg.y); await t.until((n) => window.__game().steps >= n || window.__game().state !== 'INTERACTION', i); await t.frames(25); }
    await t.until(() => window.__game().state === 'CHARACTER_INTERACTION');
    await t.page.waitForSelector('.cta-box.show', { timeout: 60000 }); await t.frames(6);
    await audit(t.page, `${vname}/success-card`);
    if (vname === 'landscape') await t.page.screenshot({ path: 'qa/shots/audit-success-landscape.png' });
    await t.page.close(); }
  // first failure card
  { const t = await open(vp); const q0 = await t.g(); await t.click(...q0.slots.axe); await t.until(() => window.__game().state === 'INTERACTION');
    const q = await t.g();
    await dragFrom(t, [q.egg.x + 10, q.egg.top - 30], [q.egg.x + 14, q.egg.y + 40], 6);
    await t.until(() => window.__game().state === 'FIRST_FAILURE_END_CARD'); await t.frames(8);
    await audit(t.page, `${vname}/fail1-card`);
    // continue to final card
    const retry = await t.page.locator('.cta').boundingBox();
    await t.click(retry.x + retry.width / 2, retry.y + retry.height / 2);
    await t.until(() => window.__game().state === 'TOOL_SELECTION');
    const q2 = await t.g();
    await dragFrom(t, q2.slots.bomb, [q2.egg.x, q2.egg.y], 10);
    await t.until(() => window.__game().state === 'FINAL_END_CARD'); await t.frames(8);
    await audit(t.page, `${vname}/final-card`);
    if (vname === 'landscape') await t.page.screenshot({ path: 'qa/shots/audit-final-landscape.png' });
    await t.page.close(); }
}
console.log(`\n${passed} passed, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);
