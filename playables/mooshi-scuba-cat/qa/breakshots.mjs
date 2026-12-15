// Close-ups of each break: node qa/breakshots.mjs
import { launch } from './browser.mjs';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
const b = await launch();
fs.mkdirSync('qa/shots/break', { recursive: true });
async function run(tool, act) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(pathToFileURL('dist/index.html').href + '?q=high', { timeout: 90000 });
  await p.waitForFunction(() => window.__game && window.__game() && window.__qa().frames > 3, null, { timeout: 60000 });
  const fr = async (n) => { const f = await p.evaluate(() => window.__qa().frames); await p.waitForFunction((x) => window.__qa().frames >= x, f + n); };
  let q = await p.evaluate(() => window.__game());
  await p.mouse.click(...q.slots[tool]);
  await fr(30);
  await p.screenshot({ path: `qa/shots/break/${tool}-0.png` });
  q = await p.evaluate(() => window.__game());
  await act(p, q, fr);
  for (const [i, n] of [[1, 8], [2, 25], [3, 60]]) { await fr(n); await p.screenshot({ path: `qa/shots/break/${tool}-${i}.png` }); }
  await p.close();
}
await run('axe', async (p, q, fr) => { await p.mouse.move(q.egg.x + 10, q.egg.top - 30); await p.mouse.down(); for (let i = 1; i <= 6; i++) { await p.mouse.move(q.egg.x + 14, q.egg.top - 30 + i * 40); await fr(1); } await p.mouse.up(); });
await run('hammer', async (p, q, fr) => { for (let i = 0; i < 3; i++) { await p.mouse.click(q.egg.x, q.egg.y); await fr(25); } await p.waitForFunction(() => window.__game().state !== 'OUTCOME_RESOLVING'); });
await run('bomb', async (p, q, fr) => { await p.mouse.move(...q.tool); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(q.tool[0] + (q.egg.x - q.tool[0]) * i / 8, q.tool[1] + (q.egg.y - q.tool[1]) * i / 8); await fr(1); } await p.mouse.up(); await p.waitForFunction(() => ['HATCH_FAILURE', 'FIRST_FAILURE_END_CARD'].includes(window.__game().state)); });
await b.close();
