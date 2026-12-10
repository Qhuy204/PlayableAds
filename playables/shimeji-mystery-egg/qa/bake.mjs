// Dump the baked egg texture: node qa/bake.mjs
import { launch } from './browser.mjs';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const b = await launch();
const p = await b.newPage({ viewport: { width: 200, height: 360 } });
await p.goto(pathToFileURL('dist/index.html').href + '?q=low', { timeout: 90000 });
await p.waitForFunction(() => window.__qa && window.__qa().frames > 1, null, { timeout: 120000 });
const d = await p.evaluate(() => window.__bake());
fs.mkdirSync('qa/shots', { recursive: true });
fs.writeFileSync('qa/shots/bake.png', Buffer.from(d.split(',')[1], 'base64'));
await b.close();
