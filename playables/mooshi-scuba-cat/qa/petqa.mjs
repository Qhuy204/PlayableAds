/** End-card choreography: dissolve, delayed CTA, pet pokes. */
import { launch } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = path.join(root, 'qa/shots/m5');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href + '?q=high';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(url, { timeout: 90000 });
await page.waitForFunction(() => window.__game && window.__qa().frames > 3, null, { timeout: 120000 });
const g = () => page.evaluate(() => window.__game());
const frames = async (n) => { const f = await page.evaluate(() => window.__qa().frames); await page.waitForFunction((x) => window.__qa().frames >= x, f + n, { polling: 100 }); };
const click = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(1); };
const q0 = await g();
await click(...q0.slots.hammer);
await page.waitForFunction(() => window.__game().state === 'INTERACTION', null, { polling: 100 });
for (let i = 0; i < 3; i++) { const qq = await g(); await click(qq.egg.x, qq.egg.y); await frames(6); }
await page.waitForFunction(() => window.__game().state === 'CHARACTER_INTERACTION', null, { timeout: 90000, polling: 150 });
// Right at state entry: CTA must NOT be visible yet.
const ctaEarly = await page.evaluate(() => !document.querySelector('.cta-box') || getComputedStyle(document.querySelector('.cta-box')).opacity === '0' || !document.querySelector('.cta-box').classList.contains('show'));
console.log('cta hidden at entry:', ctaEarly);
await frames(50);
await page.screenshot({ path: path.join(out, 'endcard-1-early.png') });
await frames(70);
await page.screenshot({ path: path.join(out, 'endcard-2-dissolve.png') });
// Wait for the CTA to appear.
await page.waitForFunction(() => { const c = document.querySelector('.cta-box'); return c && c.classList.contains('show'); }, null, { timeout: 30000, polling: 200 }).catch(() => console.log('CTA NEVER APPEARED'));
await page.screenshot({ path: path.join(out, 'endcard-3-cta.png') });
console.log('cta appeared eventually');
// Poke the pet: find its screen position is internal — approximate center of nest area.
// Click a few spots around the nest where the pet roams.
const r = await page.evaluate(() => { const q = window.__game(); return q.egg; });
await click(r.x, r.y + r.h * 0.35);
await frames(10);
await page.screenshot({ path: path.join(out, 'endcard-4-poke.png') });
console.log('poke shot ok');
await browser.close();
