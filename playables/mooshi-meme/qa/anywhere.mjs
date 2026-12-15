// Touch anywhere: every tool works with gestures far from the egg.  node qa/anywhere.mjs [file]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { launch } from './browser.mjs';
const body = fs.readFileSync(path.resolve(process.argv[2] ?? 'dist/index.html'));
const server = http.createServer((_, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(body); }).listen(0);
const b = await launch(); let fails = 0;
const W = 390, H = 844;
for (const tool of ['hammer', 'axe', 'bomb', 'wand', 'feather', 'ice']) {
  const pg = await b.newPage({ viewport: { width: W, height: H } });
  await pg.goto(`http://127.0.0.1:${server.address().port}/`);
  await pg.waitForFunction(() => window.__qa && window.__qa().frames > 2, null, { timeout: 120000 });
  await pg.click(`[data-tool="${tool}"]`); await pg.waitForTimeout(900);
  const m = pg.mouse, x = 40, y = H * 0.62; // bottom-left, well off the egg, above the tray
  if (tool === 'hammer') for (let i = 0; i < 3; i++) { await m.click(x, y); await pg.waitForTimeout(700); }
  if (tool === 'axe') { await m.move(x, H * 0.2); await m.down(); await m.move(x, H * 0.5, { steps: 8 }); await m.up(); }
  if (tool === 'bomb' || tool === 'ice') { await m.move(x, y); await m.down(); await m.move(W - 40, H * 0.25, { steps: 8 }); await m.up(); }
  if (tool === 'wand') { await m.move(x, y); await m.down(); await pg.waitForTimeout(2600); await m.up(); }
  if (tool === 'feather') { await m.move(x, y); await m.down(); for (let i = 0; i < 8; i++) { await m.move(i % 2 ? 40 : 200, y, { steps: 6 }); await pg.waitForTimeout(120); } await m.up(); }
  await pg.waitForTimeout(800);
  const st = await pg.evaluate(() => window.__qa().state);
  const ok = st !== 'INTERACTION' && st !== 'TOOL_SELECTED';
  if (!ok) fails++;
  console.log(ok ? 'PASS' : 'FAIL', tool, st);
  await pg.close();
}
console.log(fails ? `${fails} FAIL` : 'anywhere: all passed');
await b.close(); server.close();
