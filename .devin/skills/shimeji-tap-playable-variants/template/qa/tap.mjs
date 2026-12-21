import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
const { chromium } = require('../../pet-fusion/node_modules/playwright');
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ args: ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 420, height: 746 } }); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript("window.__calls=[];window.ExitApi={exit(){__calls.push('ExitApi.exit')}};window.open=()=>__calls.push('window.open')");
await p.goto(pathToFileURL(path.resolve('../dist/build/google.html')).href); await p.waitForTimeout(800);
const calls=()=>p.evaluate(()=>window.__calls.length); const pop=()=>p.$('.pop');
await p.mouse.click(120,330); await p.waitForTimeout(5500); const r1={pop:!!await pop(), calls:await calls()}; await p.screenshot({path:'tap1.png'});
// X closes without opening
let bx=await (await p.$('.popx')).boundingBox(); await p.mouse.click(bx.x+bx.width/2,bx.y+bx.height/2); await p.waitForTimeout(150);
const r2={popGone:!await pop(), calls:await calls()};
// tap pop body opens store
await p.mouse.click(120,330); await p.waitForTimeout(450); let pb=await (await p.$('.pop')).boundingBox();
await p.mouse.click(pb.x+pb.width*0.3,pb.y+pb.height/2); await p.waitForTimeout(200); const r3={popGone:!await pop(), calls:await calls()};
// random auto-open: count taps until calls increases
await p.waitForTimeout(600); let before=await calls(), n=0; while(await calls()===before && n<8){ await p.mouse.click(300+(n%2)*10,330); n++; await p.waitForTimeout(120);} 
console.log(JSON.stringify({r1,r2,r3,autoOpenAfterTaps:n,errs}));
await b.close();
