import { createRequire } from 'module'; const require = createRequire(import.meta.url);
const { chromium } = require('../../pet-fusion/node_modules/playwright');
const ids = ['mix-04','mix-26','mix-44'];
const b = await chromium.launch({ args: ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] });
await Promise.all(ids.map(async (id) => { const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto('file://' + process.cwd().replace(/\\/g,'/') + `/dist/variants/${id}/index.html`);
  await p.waitForTimeout(22500); await p.screenshot({ path: `qa/e-${id}.png` }); }));
await b.close();
