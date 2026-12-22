#!/usr/bin/env node
/* Browser QA for the shared Google variant template and all 20 embedded asset sets. */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

function getChromium() {
  try { return require('playwright').chromium; } catch {}
  const cache = path.join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx');
  if (fs.existsSync(cache)) {
    for (const dir of fs.readdirSync(cache)) {
      const candidate = path.join(cache, dir, 'node_modules', 'playwright');
      if (fs.existsSync(candidate)) return require(candidate).chromium;
    }
  }
  throw new Error('Playwright missing; install it with `npx playwright install chromium`.');
}

const chromium = getChromium();
const out = path.resolve(__dirname, '..', 'google-variants');
const root = path.join(out, 'preview');
const files = fs.readdirSync(root).filter((f) => f.endsWith('.html')).sort();
const allowedExit = 'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js';
const failures = [];
let passed = 0;
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
  if (ok) passed += 1;
  else failures.push(label);
};

(async () => {
  if (files.length !== 20) throw new Error(`Expected 20 HTML variants, found ${files.length}`);
  // This DOM-only ad does not need WebGL; default headless avoids GPU screenshot quirks.
  const browser = await chromium.launch();
  for (const [index, file] of files.entries()) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await context.route(allowedExit, (route) => route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: 'window.ExitApi={exit:function(){window.__exitCount=(window.__exitCount||0)+1;}};',
    }));
    const page = await context.newPage();
    const errors = [];
    const unexpectedRequests = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith('file:') && !url.startsWith('data:') && url !== allowedExit) unexpectedRequests.push(url);
    });
    await page.goto(pathToFileURL(path.join(root, file)).href);
    await page.waitForFunction(() => [...document.images].every((image) => image.complete && image.naturalWidth > 0), null, { timeout: 10000 });
    const initial = await page.evaluate(() => window.__qa());
    check(initial.started && initial.phase === 'wait' && initial.progress === 0, `${file}: wait state`);
    check(errors.length === 0, `${file}: no console errors`, errors[0] || '');
    check(unexpectedRequests.length === 0, `${file}: no unexpected requests`, unexpectedRequests[0] || '');
    if (index === 0) {
      await page.screenshot({ path: path.join(out, 'preview-wait.png') });
      const box = await page.locator('#compare').boundingBox();
      await page.mouse.move(box.x + box.width * 0.08, box.y + box.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.98, box.y + box.height * 0.5, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(1700);
      const final = await page.evaluate(() => window.__qa());
      check(final.phase === 'endcard', `${file}: swipe reaches end card`, final.phase);
      await page.screenshot({ path: path.join(out, 'preview-endcard.png') });
      await page.locator('#installEnd').click();
      check((await page.evaluate(() => window.__exitCount)) === 1, `${file}: install uses ExitApi`);
      check(errors.length === 0, `${file}: interaction has no console errors`, errors[0] || '');
      check(unexpectedRequests.length === 0, `${file}: interaction makes no extra requests`, unexpectedRequests[0] || '');
      for (const viewport of [{ width: 320, height: 480 }, { width: 360, height: 640 }, { width: 768, height: 1024 }]) {
        await page.setViewportSize(viewport);
        await page.reload();
        const layout = await page.evaluate(() => {
          const stage = document.querySelector('#stage').getBoundingClientRect();
          const compare = document.querySelector('#compare').getBoundingClientRect();
          const footer = document.querySelector('.footer').getBoundingClientRect();
          return {
            stageFits: stage.left >= 0 && stage.top >= 0 && stage.right <= innerWidth && stage.bottom <= innerHeight,
            contentFits: compare.left >= stage.left && compare.right <= stage.right && footer.bottom <= stage.bottom,
            compareHeight: compare.height,
          };
        });
        check(layout.stageFits && layout.contentFits && layout.compareHeight > 100,
          `${file}: layout ${viewport.width}x${viewport.height}`, JSON.stringify(layout));
      }
    }
    await context.close();
  }
  await browser.close();
  console.log(`\n${passed} checks passed; ${failures.length} failed.`);
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
