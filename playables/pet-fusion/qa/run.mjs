#!/usr/bin/env node
/** Browser QA in fake containers. Needs build+export first. Writes qa/out/report.json + shots. */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { EXTERNAL_STUBS, EXITAPI_URL, TIKTOK_SDK_URL, fakeContainerScript } from '../../../.devin/skills/playable-core/assets/fake-containers.mjs';

const OUT = path.resolve('qa/out');
fs.mkdirSync(OUT, { recursive: true });
const networks = ['preview', 'meta', 'google', 'tiktok'];
const ALLOWED = { google: [EXITAPI_URL], tiktok: [TIKTOK_SDK_URL] };
const report = { networks: {}, passed: 0, failed: 0 };
let cur = null;
function check(name, ok, detail = '') {
  report[ok ? 'passed' : 'failed'] += 1;
  cur.push({ name, ok: Boolean(ok), detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

const browser = await chromium.launch();
for (const net of networks) {
  cur = [];
  report.networks[net] = cur;
  const file = path.join('dist', net, net === 'preview' ? '../index.html' : 'index.html');
  const target = pathToFileURL(path.resolve(net === 'preview' ? 'dist/index.html' : file)).href;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.addInitScript({ content: fakeContainerScript(net, { readyDelay: 200, viewableDelay: 800 }) });
  for (const [url, body] of Object.entries(EXTERNAL_STUBS))
    await ctx.route(url, (r) => r.fulfill({ contentType: 'text/javascript', body }));
  const page = await ctx.newPage();
  const errors = [], requests = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (!r.url().startsWith('data:') && !r.url().startsWith('file:') && !(ALLOWED[net] ?? []).includes(r.url())) requests.push(r.url()); });
  await page.goto(target);
  await page.waitForTimeout(1200);

  check('no console errors at boot', errors.length === 0, errors[0] ?? '');
  check('hint visible at start', await page.isVisible('#hint'));
  check('roster has 8 cards', (await page.$$('.card')).length === 8);
  await page.screenshot({ path: path.join(OUT, `${net}-1-wait.png`) });

  // pick two pets, fuse
  await page.tap('#card-fox', { force: true });
  await page.waitForTimeout(200);
  await page.tap('#card-cat', { force: true });
  await page.waitForTimeout(300);
  check('slot filled after picks', await page.$eval('#slot0', (el) => el.classList.contains('filled')));
  check('fuse button ready', await page.$eval('#fuseBtn', (el) => el.classList.contains('ready')));
  await page.screenshot({ path: path.join(OUT, `${net}-2-picked.png`) });
  await page.tap('#fuseBtn', { force: true });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, `${net}-3-fusing.png`) });
  const st1 = await page.evaluate(() => window.__qa.state());
  check('fusion in progress', st1.phase === 'fuse', st1.phase);
  await page.waitForTimeout(2200);
  const st2 = await page.evaluate(() => window.__qa.state());
  check('egg phase reached', st2.phase === 'hatch', st2.phase);
  check('egg hit target shown', await page.isVisible('#egghit'));
  await page.screenshot({ path: path.join(OUT, `${net}-4-egg.png`) });

  // hatch: 5 taps
  for (let i = 0; i < 5; i++) { await page.tap('#egghit', { force: true }); await page.waitForTimeout(160); }
  const st3 = await page.evaluate(() => window.__qa.state());
  check('reveal after 5 taps', st3.phase === 'reveal' || st3.phase === 'roam', st3.phase);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, `${net}-5-reveal.png`) });
  await page.waitForTimeout(2600);
  check('home screen gained a pet', (await page.$$('.homepet')).length >= 2);
  await page.screenshot({ path: path.join(OUT, `${net}-6-roam.png`) });
  await page.waitForTimeout(2500);
  const st4 = await page.evaluate(() => window.__qa.state());
  check('endcard reached (goal)', st4.phase === 'endcard' && st4.endReason === 'goal', `${st4.phase}/${st4.endReason}`);
  check('result is foxcat', st4.result === 'foxcat', st4.result ?? '');
  check('endcard visible', await page.isVisible('#endcard.show'));
  await page.screenshot({ path: path.join(OUT, `${net}-7-endcard.png`) });

  // install wiring
  const calls0 = await page.evaluate(() => window.__qa.adapterLog.filter((l) => l.event === 'install').length);
  await page.tap('#ec-install', { force: true });
  await page.waitForTimeout(200);
  const calls1 = await page.evaluate(() => window.__qa.adapterLog.filter((l) => l.event === 'install').length);
  check('install CTA wired', calls1 > calls0, `${calls0}->${calls1}`);

  // replay
  await page.tap('#ec-replay', { force: true });
  await page.waitForTimeout(400);
  const st5 = await page.evaluate(() => window.__qa.state());
  check('replay resets', st5.phase === 'wait' && !st5.done, `${st5.phase}`);
  check('zero network requests', requests.length === 0, requests[0] ?? '');
  check('no console errors overall', errors.length === 0, errors[0] ?? '');
  await ctx.close();

  // idle run: untouched ad -> bare endcard
  cur = report.networks[net];
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx2.addInitScript({ content: fakeContainerScript(net, { readyDelay: 200, viewableDelay: 800 }) });
  for (const [url, body] of Object.entries(EXTERNAL_STUBS))
    await ctx2.route(url, (r) => r.fulfill({ contentType: 'text/javascript', body }));
  const p2 = await ctx2.newPage();
  await p2.goto(target);
  await p2.waitForTimeout(11000);
  const sti = await p2.evaluate(() => window.__qa.state());
  check('idle viewer gets endcard', sti.phase === 'endcard' && sti.endReason === 'idle', `${sti.phase}/${sti.endReason}`);
  await ctx2.close();
}

// landscape sanity
{
  cur = report.networks.landscape = [];
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
  await ctx.addInitScript({ content: fakeContainerScript('preview', {}) });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
  await page.waitForTimeout(900);
  check('landscape boots', errs.length === 0, errs[0] ?? '');
  await page.screenshot({ path: path.join(OUT, 'landscape.png') });
  await ctx.close();
}

await browser.close();
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\n${report.passed} passed, ${report.failed} failed`);
process.exit(report.failed ? 1 : 0);
