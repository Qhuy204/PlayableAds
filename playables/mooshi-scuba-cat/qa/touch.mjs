// Real touch input (CDP touch events, phone viewport): every tool, done the way a person would —
// following the glove exactly, and the obvious natural moves the glove does not show.
//   node qa/touch.mjs [file]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { launch } from './browser.mjs';
const body = fs.readFileSync(path.resolve(process.argv[2] ?? 'dist/index.html'));
const server = http.createServer((_, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(body); }).listen(0);
const b = await launch(); let fails = 0;
const W = 390, H = 844;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function page() {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.goto(`http://127.0.0.1:${server.address().port}/`);
  await pg.waitForFunction(() => window.__qa && window.__qa().frames > 2, null, { timeout: 120000 });
  const cdp = await ctx.newCDPSession(pg);
  const t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1 })) });
  const touch = {
    down: (x, y) => t('touchStart', [[x, y]]),
    move: (x, y) => t('touchMove', [[x, y]]),
    up: () => t('touchEnd', []),
    /** Finger path through points, ~16 ms per step. */
    async path(pts, steps = 10) {
      await touch.down(...pts[0]);
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        for (let k = 1; k <= steps; k++) { await touch.move(ax + (bx - ax) * k / steps, ay + (by - ay) * k / steps); await sleep(16); }
      }
      await touch.up();
    },
    async tap(x, y) { await touch.down(x, y); await sleep(60); await touch.up(); },
  };
  return { pg, ctx, touch };
}
const qa = (pg) => pg.evaluate(() => { const q = window.__game(); return { state: q.state, steps: q.steps, egg: q.egg, slots: q.slots, tool: q.tool }; });
const glove = (pg) => pg.evaluate(() => {
  const h = document.querySelector('.hand'); const cs = getComputedStyle(h);
  const n = (v) => parseFloat(cs.getPropertyValue(v)) || 0;
  return { g: h.dataset.g, show: h.classList.contains('show'), x: n('--x'), y: n('--y'), dx: n('--dx'), dy: n('--dy') };
});

async function run(name, tool, act, pick = true) {
  const { pg, ctx, touch } = await page();
  let q = await qa(pg);
  if (pick) { await touch.tap(...q.slots[tool]); await sleep(900); }
  q = await qa(pg);
  const hand = await glove(pg);
  await act(touch, q, hand, pg);
  await sleep(700);
  const end = await qa(pg);
  const ok = end.state !== 'INTERACTION' && end.state !== 'TOOL_SELECTED';
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${end.state}, steps ${end.steps}, glove ${hand.g})`);
  await ctx.close();
}

const E = (q) => [q.egg.x, q.egg.y];
// Exactly what the glove shows.
await run('hammer: tap where the glove taps', 'hammer', async (t, q, h) => { for (let i = 0; i < 3; i++) { await t.tap(h.x, h.y); await sleep(350); } });
await run('axe: swipe along the glove', 'axe', async (t, q, h) => t.path([[h.x, h.y], [h.x + h.dx, h.y + h.dy]], 12));
await run('bomb: drag along the glove', 'bomb', async (t, q, h) => t.path([[h.x, h.y], [h.x + h.dx, h.y + h.dy]], 14));
await run('ice: drag along the glove', 'ice', async (t, q, h) => t.path([[h.x, h.y], [h.x + h.dx, h.y + h.dy]], 14));
await run('wand: hold where the glove holds', 'wand', async (t, q, h) => { await t.down(h.x, h.y); await sleep(2100); await t.up(); });
await run('feather: rub along the glove', 'feather', async (t, q, h) => {
  const a = [h.x, h.y], c = [h.x + h.dx, h.y + h.dy];
  await t.path([a, c, a, c, a, c, a], 8);
});
// Natural moves people make that the glove does not show.
await run('axe: quick short chop on the egg', 'axe', async (t, q) => { const [x, y] = E(q); await t.path([[x, y - 40], [x + 10, y + 40]], 5); });
await run('axe: sideways slash', 'axe', async (t, q) => { const [x, y] = E(q); await t.path([[x - 120, y - 20], [x + 120, y + 30]], 8); });
for (const tool of ['bomb', 'ice']) await run(`${tool}: drag straight out of the slot to the egg`, tool, async (t, q) => t.path([q.slots[tool], E(q)], 18), false);
await run('feather: small fast rubs on the egg', 'feather', async (t, q) => {
  const [x, y] = E(q); const pts = [[x - 30, y]]; for (let i = 0; i < 12; i++) pts.push([x + (i % 2 ? -30 : 30), y + (i % 3) * 4]);
  await t.path(pts, 4);
});
await run('feather: rub up and down', 'feather', async (t, q) => {
  const [x, y] = E(q); const pts = [[x, y - 50]]; for (let i = 0; i < 10; i++) pts.push([x + (i % 3) * 3, y + (i % 2 ? -50 : 50)]);
  await t.path(pts, 6);
});
await run('wand: hold with a wobbly finger', 'wand', async (t, q) => {
  const [x, y] = E(q); await t.down(x, y);
  for (let i = 0; i < 40; i++) { await t.move(x + Math.sin(i) * 12, y + Math.cos(i * 1.3) * 12); await sleep(50); }
  await t.up();
});
console.log(fails ? `${fails} FAIL` : 'touch: all passed');
await b.close(); server.close();
