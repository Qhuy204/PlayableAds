#!/usr/bin/env node
/** Fit-view screenshots: node qa/fitshots.mjs [char] — front+side per character into qa/shots/m5/fit/. */
import { launch } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = path.join(root, 'qa/shots/m5/fit');
fs.mkdirSync(out, { recursive: true });
const chars = process.argv[2] ? [process.argv[2]] : ['tabby', 'husky', 'penguin'];
const browser = await launch();
for (const c of chars) {
  for (const cam of ['front', 'side']) {
    const page = await browser.newPage({ viewport: { width: 760, height: 760 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const url = pathToFileURL(path.join(root, 'dist/index.html')).href + `?view=fit&char=${c}&cam=${cam}${process.env.EXTRA || ''}`;
    await page.goto(url);
    await page.waitForFunction(() => window.__qa && window.__qa().frames > 10, null, { timeout: 60000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, `${c}-${cam}${process.env.SUFFIX || ''}.png`) });
    console.log(`${c}-${cam}`, errors.length ? errors : 'ok');
    await page.close();
  }
}
await browser.close();
