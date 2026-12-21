import { createRequire } from 'module'; const require = createRequire(import.meta.url);
const { chromium } = require('../../pet-fusion/node_modules/playwright');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://' + process.cwd().replace(/\\/g,'/') + '/dist/build/preview.html', { waitUntil: 'commit' });
await p.waitForSelector('#load', { state: 'attached' });
console.log('loader present at start:', await p.evaluate(() => !!document.getElementById('load')));
await p.waitForFunction(() => !document.getElementById('load'), null, { timeout: 8000 });
console.log('loader gone; chars rendered:', await p.evaluate(() => document.querySelectorAll('.ch img').length), 'errs', errs.length);
await p.waitForTimeout(500); await p.screenshot({ path: 'qa/after-load.png' }); await b.close();
