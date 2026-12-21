import { createRequire } from 'module'; const require = createRequire(import.meta.url);
const { chromium } = require('../../pet-fusion/node_modules/playwright');
const b = await chromium.launch({ args: ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto('file://' + process.cwd().replace(/\\/g,'/') + '/dist/build/preview.html');
await p.waitForTimeout(1500); await p.screenshot({ path: 'qa/play.png' });
await p.waitForTimeout(20500); await p.screenshot({ path: 'qa/end.png' }); await b.close();
