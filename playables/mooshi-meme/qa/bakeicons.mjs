// Bakes the tray icons: renders them in the real game on this machine's GPU, then saves the
// PNGs to gen/icons/. tools/icons.py turns them into src/assets/icons/<tool>.webp.
//   node qa/bakeicons.mjs [file]   (default dist/index.html)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { launch } from './browser.mjs';
const body = fs.readFileSync(path.resolve(process.argv[2] ?? 'dist/index.html'));
const server = http.createServer((_, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(body); }).listen(0);
const b = await launch();
const pg = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await pg.goto(`http://127.0.0.1:${server.address().port}/?icons=live`);
await pg.waitForFunction(() => [...document.querySelectorAll('[data-tool] img')].length === 6
  && [...document.querySelectorAll('[data-tool] img')].every((i) => i.src.startsWith('data:image/png')), null, { timeout: 120000 });
const icons = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-tool]')].map((s) => [s.dataset.tool, s.querySelector('img').src])));
fs.mkdirSync('gen/icons', { recursive: true });
for (const [id, url] of Object.entries(icons)) fs.writeFileSync(`gen/icons/${id}.png`, Buffer.from(url.split(',')[1], 'base64'));
console.log('baked', Object.keys(icons).join(','));
await b.close(); server.close();
