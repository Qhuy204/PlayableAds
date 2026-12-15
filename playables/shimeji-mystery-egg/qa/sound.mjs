import { launch } from './browser.mjs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
await page.waitForFunction(() => window.__soundDebug && window.__game?.());
const slot = await page.locator('[data-tool="hammer"]').boundingBox();
await page.mouse.click(slot.x + slot.width / 2, slot.y + slot.height / 2);
await page.waitForTimeout(900);
const first = await page.evaluate(() => window.__soundDebug());
if (first.state !== 'running' || first.scheduled < 1 || !first.musicRunning || first.musicNotes < 1) {
  throw new Error(`sound/music did not unlock/play: ${JSON.stringify(first)}`);
}
await page.locator('.mute').click();
const muted = await page.evaluate(() => window.__soundDebug());
if (!muted.muted || muted.musicRunning) throw new Error('mute button did not stop music');
await page.locator('.mute').click();
await page.waitForTimeout(100);
const unmuted = await page.evaluate(() => window.__soundDebug());
if (unmuted.muted || unmuted.scheduled < 3 || !unmuted.musicRunning) throw new Error('unmute did not resume music and confirmation');
if (errors.length) throw new Error(errors.join('\n'));
await browser.close();
console.log('PASS sound unlock, event playback, mute and unmute preview');
