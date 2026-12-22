import { chromium, GPU_ARGS, page, shot } from './browser.mjs';
const ids = process.argv.length > 2 ? process.argv.slice(2) : ['mix-04','mix-26','mix-44'];
const b = await chromium.launch({ args: GPU_ARGS });
await Promise.all(ids.map(async (id) => { const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(page(`variants/${id}/index.html`));
  await p.waitForTimeout(22500); await p.screenshot({ path: shot(`e-${id}.png`) }); }));
await b.close();
