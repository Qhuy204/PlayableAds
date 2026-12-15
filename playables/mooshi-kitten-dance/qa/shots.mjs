#!/usr/bin/env node
/** Screenshot the built page at the reference and mobile viewports. node qa/shots.mjs [tag] [q] */
import { launch } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const tag = process.argv[2] || 'm1';
const q = process.argv[3] || 'high';
const out = path.join(root, 'qa/shots', tag);
fs.mkdirSync(out, { recursive: true });
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + `?q=${q}${process.env.QS || ""}`;
const views = (process.env.VIEWS || '1080x1920,390x844,360x640,412x915,768x1024,844x390').split(',');
const browser = await launch();
const report = {};
for (const v of views) {
  const [w, h] = v.split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__qa && window.__qa().frames > 12, null, { timeout: 120000 });
  await page.waitForTimeout(Number(process.env.WAIT || 600));
  const stats = await page.evaluate(() => window.__qa());
  await page.screenshot({ path: path.join(out, `${v}.png`) });
  report[v] = { ...stats, errors };
  console.log(v, JSON.stringify(stats), errors.length ? errors : '');
  await page.close();
}
await browser.close();
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
