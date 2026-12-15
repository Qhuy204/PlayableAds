/** Check the visible instruction text, not just the alignment of its containing bubble. */
import assert from 'node:assert/strict';
import { launch } from '../playables/shimeji-mystery-egg/qa/browser.mjs';

const origin = process.env.HUB_URL || 'http://127.0.0.1:5190';
const html = await (await fetch(origin)).text();
const slugs = [...html.matchAll(/class="open" href="\/view\/([\w-]+)"/g)].map((m) => m[1]);
assert.ok(slugs.length, 'preview hub should list creatives');
const picked = process.argv.slice(2);
assert.ok(picked.every((slug) => slugs.includes(slug)), 'unknown creative slug');
const runs = picked.length ? picked : slugs;
const sizes = [[280, 520], [320, 568], [390, 844], [540, 720], [768, 1024], [810, 768], [844, 390], [1024, 768], [1280, 720], [1536, 864]];
const browser = await launch();
let failures = 0;

try {
  for (const slug of runs) {
    const page = await browser.newPage({ viewport: { width: 810, height: 768 } });
    try {
      await page.addInitScript(() => {
        // Measure the same frame as the DOM update, before the prompt can settle.
        new MutationObserver(() => {
          const prompt = document.querySelector('.bubble.show .idle-action');
          if (!prompt || prompt.previousElementSibling || window.__firstPromptBounds) return;
          const { left, right } = prompt.parentElement.getBoundingClientRect();
          window.__firstPromptBounds = { left, right, width: innerWidth };
        }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      });
      await page.goto(`${origin}/p/${slug}/index.html?q=low&simspeed=2`);
      const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 45000, polling: 100 });
      await wait(() => document.querySelector('.bubble.show .idle-action')?.textContent === 'Tap a tool!');
      async function checkPrompt(tease) {
        const bounds = await page.evaluate(() => {
          const prompt = document.querySelector('.bubble.show .idle-action');
          const teaser = prompt.previousElementSibling;
          const range = document.createRange();
          range.selectNodeContents(prompt);
          return {
            text: range.getBoundingClientRect().toJSON(),
            teaseBottom: teaser?.getBoundingClientRect().bottom,
            bubble: prompt.parentElement.getBoundingClientRect().toJSON(),
            tray: document.querySelector('.tray').getBoundingClientRect().toJSON(),
            width: innerWidth,
            height: innerHeight,
          };
        });
        const { text, bubble, tray, width, height, teaseBottom } = bounds;
        assert.ok(Math.abs((text.left + text.right - width) / 2) < 1, 'prompt text is not centered');
        assert.ok(bubble.left >= 0 && bubble.right <= width && bubble.top >= 0 && bubble.bottom <= height, 'bubble clips');
        assert.ok(bubble.right <= tray.left || bubble.left >= tray.right || bubble.bottom <= tray.top ||
          bubble.top >= tray.bottom, 'bubble overlaps the tool tray');
        assert.equal(tease ? teaseBottom <= text.top : teaseBottom, tease ? true : undefined,
          'mystery text should be on a separate line above the prompt');
      }
      const first = await page.evaluate(() => window.__firstPromptBounds);
      assert.ok(first && Math.abs((first.left + first.right - first.width) / 2) < 1, 'first-frame bubble is not centered');
      for (const [width, height] of [[390, 844], [810, 768], [280, 520], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await wait((landscape) => document.documentElement.classList.contains('landscape') === landscape, width / height > 1.05);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        try { await checkPrompt(false); }
        catch (e) { throw new Error(`standalone ${width}x${height}: ${e.message}`); }
      }
      await wait(() => document.querySelector('.bubble.show .idle-action')?.previousElementSibling?.textContent === 'Who is inside?');
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await wait((landscape) => document.documentElement.classList.contains('landscape') === landscape, width / height > 1.05);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        try { await checkPrompt(true); }
        catch (e) { throw new Error(`${width}x${height}: ${e.message}`); }
      }
      console.log(`PASS ${slug}: standalone prompt and ${sizes.length} teaser viewports`);
    } catch (e) {
      failures++;
      console.error(`FAIL ${slug}: ${e.message.split('\n')[0]}`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
console.log(`${runs.length - failures}/${runs.length} creatives passed`);
if (failures) process.exitCode = 1;
