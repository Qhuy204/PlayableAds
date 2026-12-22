import { chromium, GPU_ARGS, page } from './browser.mjs';
const b = await chromium.launch({ args: GPU_ARGS });
async function run(file, stub) {
  const p = await b.newPage({ viewport: { width: 420, height: 746 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(stub);
  await p.goto(page('build/' + file)); await p.waitForTimeout(800);
  await p.click('.th:nth-child(2)', { force: true }); await p.waitForTimeout(300);
  await p.click('#cta',{force:true}); await p.waitForTimeout(300);
  const r = await p.evaluate(() => window.__calls); await p.close(); return { file, calls: r, errs };
}
console.log(JSON.stringify(await run('google.html', "window.__calls=[];window.ExitApi={exit(){__calls.push('ExitApi.exit')}};window.open=()=>__calls.push('window.open')")));
console.log(JSON.stringify(await run('meta.html', "window.__calls=[];window.FbPlayableAd={onCTAClick(){__calls.push('FbPlayableAd.onCTAClick')}};window.open=()=>__calls.push('window.open')")));
console.log(JSON.stringify(await run('preview.html', "window.__calls=[];window.open=(u)=>__calls.push('window.open '+u)")));
await b.close();
