import { chromium, GPU_ARGS, page, shot } from './browser.mjs';
const b = await chromium.launch({ args: GPU_ARGS });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto(page('build/preview.html'));
await p.waitForTimeout(1500); await p.screenshot({ path: shot('play.png') });
await p.waitForTimeout(20500); await p.screenshot({ path: shot('end.png') }); await b.close();
