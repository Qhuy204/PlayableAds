import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch } from './browser.mjs';
import { idleHand } from '../../../tools/qa-idle-hand.mjs';
import { EXITAPI_URL, EXTERNAL_STUBS, fakeContainerScript } from '../../../.devin/skills/playable-core/assets/fake-containers.mjs';

const variants = JSON.parse(fs.readFileSync(new URL('../dist/pets/variants.json', import.meta.url), 'utf8'));
const slugs = process.argv.slice(2);
assert.ok(slugs.every((slug) => variants.some((variant) => variant.slug === slug)), 'unknown variant');
const runs = variants.filter((variant) => !slugs.length || slugs.includes(variant.slug))
  .flatMap((variant) => Object.entries(variant.pets).map(([tool, pet]) => ({ variant, tool, pet })));
const browser = await launch();
const shots = new URL('./shots/pets/', import.meta.url);
fs.mkdirSync(shots, { recursive: true });
let failures = 0;

try {
  for (const { variant, tool, pet } of runs) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    let phase = 'startup';
    try {
      await ctx.addInitScript({ content: fakeContainerScript('google') });
      await ctx.route(EXITAPI_URL, (r) => r.fulfill({ contentType: 'text/javascript', body: EXTERNAL_STUBS[EXITAPI_URL] }));
      const page = await ctx.newPage();
      const errors = [], requests = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url()) && r.url() !== EXITAPI_URL) requests.push(r.url()); });

      const file = new URL(`../dist/pets/${variant.slug}/google/index.html?q=low&simspeed=3`, import.meta.url);
      await page.goto(file.href, { timeout: 60000 });
      const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 45000 });
      const snapshot = () => page.evaluate(() => window.__game());
      const frame = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await wait(() => document.querySelector('.hand.show[data-g="point"]'));
      if (tool === variant.hint) for (const [width, height] of [[844, 390], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await wait((landscape) => document.documentElement.classList.contains('landscape') === landscape, width > height);
        await frame();
        const hand = await idleHand(page);
        assert.equal(hand.tool, variant.hint);
        assert.ok(hand.aligned && hand.inView, `${width}x${height}: ${JSON.stringify(hand)}`);
      }
      assert.deepEqual(await page.evaluate(() => window.__adCalls), [], 'no network calls before play');
      const tap = async (x, y) => {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await frame();
        await page.mouse.up();
        await frame();
      };
      phase = 'pick';
      await tap(...(await snapshot()).slots[tool]);
      await wait(() => window.__game().state === 'INTERACTION');
      const { egg } = await snapshot();
      if (tool === 'hammer') {
        for (let i = 1; i <= 3; i++) {
          phase = `hammer tap ${i}`;
          await tap(egg.x, egg.y);
          await wait((steps) => window.__game().steps >= steps, i);
          if (i < 3) await page.waitForTimeout(300);
        }
      } else if (tool === 'wand') {
        phase = 'wand hold';
        await page.mouse.move(egg.x, egg.y);
        await page.mouse.down();
        await wait(() => window.__game().state !== 'INTERACTION');
        await page.mouse.up();
      } else {
        phase = 'feather rub';
        const [l, r] = [egg.x - egg.w * 0.3, egg.x + egg.w * 0.3];
        await page.mouse.move(l, egg.y);
        await page.mouse.down();
        for (let i = 0; i < 7 && (await snapshot()).state === 'INTERACTION'; i++) {
          const [a, b] = i % 2 ? [r, l] : [l, r];
          for (let k = 1; k <= 6; k++) {
            await page.mouse.move(a + (b - a) * k / 6, egg.y + Math.sin(k) * 6);
            await frame();
          }
        }
        await page.mouse.up();
      }
      phase = 'featured reveal';
      const image = fs.readFileSync(new URL(`../src/assets/pets/featured/${pet.id}/22.webp`, import.meta.url));
      const hero = `data:image/webp;base64,${image.toString('base64')}`;
      await wait(() => {
        const img = document.querySelector('.pet.show img');
        return window.__game().petMode === 'HERO' && img?.naturalWidth > 0;
      });
      assert.equal(await page.locator('.pet.show img').getAttribute('src'), hero, 'featured sprite must match the catalog art');
      assert.ok((await page.locator('.banner .sub').textContent()).includes(pet.name), 'banner names the featured pet');
      phase = 'install CTA';
      const cta = page.locator('.cta-box.show .cta');
      await cta.waitFor({ timeout: 45000 });
      if (process.env.SHOTS && tool === variant.hint) {
        fs.writeFileSync(new URL(`${variant.slug}.png`, shots), await page.screenshot({ timeout: 60000 }));
      }
      assert.deepEqual(await page.evaluate(() => window.__adCalls), [], 'no network calls before the install tap');
      const box = await cta.boundingBox();
      assert.ok(box, 'visible CTA needs a hit box');
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      // The view consumes the sim's store event on the next rendered frame.
      await wait(() => window.__adCalls.length > 0);
      assert.deepEqual(await page.evaluate(() => window.__adCalls), ['ExitApi.exit']);
      assert.deepEqual(errors, [], `browser errors: ${errors.join(' | ')}`);
      assert.deepEqual(requests, [], `unexpected requests: ${requests.join(' | ')}`);
      console.log(`PASS ${variant.slug} ${tool}: ${pet.name}, catalog sprite and Google CTA`);
    } catch (err) {
      failures++;
      console.error(`FAIL ${variant.slug} ${tool} (${pet.name}), ${phase}: ${err.message.split('\n')[0]}`);
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}

console.log(`${runs.length - failures}/${runs.length} featured pets passed`);
if (failures) process.exitCode = 1;
