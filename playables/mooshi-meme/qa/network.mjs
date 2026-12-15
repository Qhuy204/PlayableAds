// Smoke-test one real gameplay success and CTA per exported network using container fakes.
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { launch as launchBrowser } from './browser.mjs';
import { EXTERNAL_STUBS, EXITAPI_URL, TIKTOK_SDK_URL, fakeContainerScript } from '../../../.devin/skills/playable-core/assets/fake-containers.mjs';
// Only the networks this playable exports (package.json's export --networks).
const networks = ['meta', 'google', 'tiktok'].filter((n) => fs.existsSync(path.resolve('dist', process.env.VARIANT || 'v01', n, 'index.html')));
const allowed = { google: [EXITAPI_URL], tiktok: [TIKTOK_SDK_URL] };
const browser = await launchBrowser();
let failed = 0;
for (const net of networks) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.addInitScript({ content: fakeContainerScript(net) });
  for (const [url, body] of Object.entries(EXTERNAL_STUBS)) await ctx.route(url, (r) => r.fulfill({ contentType: 'text/javascript', body }));
  const page = await ctx.newPage();
  const errors = [], unexpected = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith('data:') && !r.url().startsWith('file:') && !(allowed[net] ?? []).includes(r.url())) unexpected.push(r.url()); });
  const file = pathToFileURL(path.resolve(`dist/${process.env.VARIANT || 'v01'}/${net}/index.html`)).href + '?simspeed=8';
  await page.goto(file);
  await page.waitForFunction(() => window.__game?.()?.state === 'INITIAL', null, { timeout: 30000 });
  let q = await page.evaluate(() => window.__game());
  await page.mouse.click(...q.slots.hammer);
  await page.waitForFunction(() => window.__game().state === 'INTERACTION', null, { timeout: 10000 });
  for (let i = 0; i < 3; i++) {
    q = await page.evaluate(() => window.__game());
    await page.mouse.move(q.egg.x, q.egg.y); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up();
    await page.waitForTimeout(300);
  }
  await page.waitForSelector('.cta-box.show .cta', { timeout: 15000 });
  const cta = await page.locator('.cta-box.show .cta').boundingBox();
  await page.mouse.click(cta.x + cta.width / 2, cta.y + cta.height / 2);
  await page.waitForTimeout(100);
  const expected = net === 'meta' ? 'FbPlayableAd.onCTAClick' : net === 'google' ? 'ExitApi.exit' : 'openAppStore';
  const returned = await page.locator('.cta-box.show .cta').textContent().catch(() => '');
  const mystery = await page.locator('.mystery.show .mys-img').count();
  await page.waitForTimeout(600);
  const cta2 = await page.locator('.cta-box.show .cta').boundingBox();
  if (cta2) await page.mouse.click(cta2.x + cta2.width / 2, cta2.y + cta2.height / 2);
  await page.waitForTimeout(100);
  const calls = await page.evaluate(() => window.__adCalls ?? []);
  const ok = calls.filter((c) => c === expected).length === 2 &&
    returned?.includes('INSTALL NOW') && mystery === 5 && errors.length === 0 && unexpected.length === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${net} CTA=${calls.includes(expected)} console=${errors.length} requests=${unexpected.length}${errors[0] ? ` err=${errors[0]}` : ''}`);
  await ctx.close();
}
await browser.close();
console.log(`${networks.length - failed}/${networks.length} network fakes passed`);
if (failed) process.exitCode = 1;
