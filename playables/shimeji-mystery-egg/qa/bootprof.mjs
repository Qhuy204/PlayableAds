// Boot timing: when the page first paints, when the 3D scene draws, when the game is ready.
// CPU throttled (THROTTLE, default 4) to approach a phone. Prints the top self-time functions.
//   node qa/bootprof.mjs [file]   (default dist/index.html)
// FILMSTRIP=<dir> also saves the frames the browser really presented (DevTools filmstrip).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './browser.mjs';

const file = path.resolve(process.argv[2] ?? 'dist/index.html');
const body = fs.readFileSync(file);
const server = http.createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(body); }).listen(0);
const port = server.address().port;
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE ?? 4) });
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
await cdp.send('Profiler.start');
const strip = process.env.FILMSTRIP;
if (strip) await browser.startTracing(page, { screenshots: true, categories: ['disabled-by-default-devtools.screenshot', 'blink.user_timing', 'devtools.timeline'] });
await page.addInitScript(() => {
  const t = (k) => (window.__boot ??= {})[k] ??= Math.round(performance.now());
  const raf = window.requestAnimationFrame.bind(window);
  let frames = 0;
  window.requestAnimationFrame = (cb) => raf((ts) => { if (++frames === 1) t('firstRaf'); cb(ts); });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => t(e.name))).observe({ type: 'paint', buffered: true });
});
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(() => window.__game?.()?.state === 'INITIAL', null, { timeout: 120000 });
const wall = Date.now() - t0;
if (process.env.TAIL) await page.waitForTimeout(Number(process.env.TAIL)); // keep filming after INITIAL (icon generation)
const { profile } = await cdp.send('Profiler.stop');
if (strip) {
  const trace = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
  const nav = trace.find((e) => e.name === 'navigationStart' || e.name === 'TracingStartedInBrowser');
  const t0us = nav?.ts ?? Math.min(...trace.map((e) => e.ts).filter(Boolean));
  fs.mkdirSync(strip, { recursive: true });
  const shots = trace.filter((e) => e.name === 'Screenshot');
  let last = -1e9;
  for (const e of shots) {
    const ms = Math.round((e.ts - t0us) / 1000);
    if (ms - last < 150) continue;
    last = ms;
    fs.writeFileSync(path.join(strip, String(ms).padStart(6, '0') + '.jpg'), Buffer.from(e.args.snapshot, 'base64'));
  }
  console.log('filmstrip', shots.length, 'frames ->', strip);
}
const boot = await page.evaluate(() => ({ ...window.__boot, ...window.__bootMarks }));
const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return { domInteractive: Math.round(n.domInteractive), domContentLoaded: Math.round(n.domContentLoadedEventEnd) }; });
console.log('wall to INITIAL', wall, 'ms', nav, boot);
const self = new Map();
const dt = profile.timeDeltas; const byId = new Map(profile.nodes.map((n) => [n.id, n]));
profile.samples.forEach((id, i) => { const n = byId.get(id); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url ? path.basename(n.callFrame.url) : ''}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0) / 1000); });
[...self].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, ms]) => console.log(ms.toFixed(0).padStart(6), 'ms ', k));
await browser.close(); server.close();
