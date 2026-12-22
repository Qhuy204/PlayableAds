#!/usr/bin/env node
/* Browser QA for all 20 Google creatives cloned from the supplied references. */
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
const out = path.resolve(__dirname, '..', 'google-clones');
const preview = path.join(out, 'preview');
const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
const allowedExit = 'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js';
const failures = [];
let passed = 0;
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
  if (ok) passed += 1;
  else failures.push(label);
};

(async () => {
  const files = fs.readdirSync(preview).filter((name) => name.endsWith('.html')).sort();
  if (files.length !== 20 || manifest.length !== 20) {
    throw new Error(`Expected 20 preview/build rows; found ${files.length}/${manifest.length}`);
  }

  const browser = await chromium.launch();
  for (const [index, row] of manifest.entries()) {
    const file = row.preview;
    const context = await browser.newContext({
      viewport: { width: 320, height: 480 },
      hasTouch: true,
    });
    await context.route(allowedExit, (route) => route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: 'window.ExitApi={exit:function(){window.__exitCount=(window.__exitCount||0)+1;}};',
    }));
    const page = await context.newPage();
    const errors = [];
    const unexpectedRequests = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith('file:') && !url.startsWith('data:') && url !== allowedExit) {
        unexpectedRequests.push(url);
      }
    });

    await page.goto(pathToFileURL(path.join(preview, file)).href);
    await page.waitForFunction(
      () => [...document.images].every((image) => !image.getAttribute('src')
        || (image.complete && image.naturalWidth > 0)),
      null,
      { timeout: 10000 },
    );
    const initial = await page.evaluate(() => window.__qa());
    check(initial.screen === 'play' && initial.images, `${file}: first screen and assets`);
    check(errors.length === 0, `${file}: no console errors`, errors[0] || '');
    check(unexpectedRequests.length === 0, `${file}: no unexpected requests`, unexpectedRequests[0] || '');
    if (index === 0) {
      await page.screenshot({ path: path.join(out, 'preview-wait.png') });
    }

    await page.evaluate(() => document.body.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    ));
    check((await page.evaluate(() => window.__exitCount || 0)) === 0,
      `${file}: background tap does not exit`);

    if (row.kind === 'pick') {
      await page.locator('.pcol').first().click();
    } else if (row.kind === 'hero') {
      await page.locator('#bA').click();
    } else if (row.kind === 'chat') {
      await page.locator('.gift').first().click();
      await page.waitForTimeout(900);
      await page.locator('.gift:not(.gone)').first().click();
    } else {
      throw new Error(`Unknown creative kind: ${row.kind}`);
    }

    await page.waitForFunction(
      () => document.getElementById('sEnd').classList.contains('on'),
      null,
      { timeout: 6000 },
    );
    check((await page.evaluate(() => window.__qa())).screen === 'endcard',
      `${file}: interaction reaches end card`);

    if (index === 0) {
      await page.screenshot({ path: path.join(out, 'preview-endcard.png') });
      for (const viewport of [
        { width: 320, height: 480 },
        { width: 360, height: 640 },
        { width: 768, height: 1024 },
      ]) {
        await page.setViewportSize(viewport);
        await page.reload();
        const layout = await page.evaluate(() => {
          const stage = document.querySelector('#stage').getBoundingClientRect();
          const title = document.querySelector('.ask').getBoundingClientRect();
          const pick = document.querySelector('.pick').getBoundingClientRect();
          return {
            stageFits: stage.left >= -1 && stage.top >= -1
              && stage.right <= innerWidth + 1 && stage.bottom <= innerHeight + 1,
            titleFits: title.left >= stage.left && title.right <= stage.right,
            pickFits: pick.left >= stage.left && pick.right <= stage.right
              && pick.bottom <= stage.bottom + 1,
          };
        });
        check(layout.stageFits && layout.titleFits && layout.pickFits,
          `responsive ${viewport.width}x${viewport.height}`, JSON.stringify(layout));
      }
      await page.setViewportSize({ width: 320, height: 480 });
      await page.reload();
      await page.locator('.pcol').first().click();
      await page.waitForFunction(() => document.getElementById('sEnd').classList.contains('on'));
    }

    await page.locator('#cta').click();
    check((await page.evaluate(() => window.__exitCount || 0)) === 1,
      `${file}: CTA calls Google Exit API`);
    check(errors.length === 0, `${file}: no interaction errors`, errors[0] || '');
    check(unexpectedRequests.length === 0,
      `${file}: interaction has no extra requests`, unexpectedRequests[0] || '');
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} checks passed; ${failures.length} failed.`);
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
