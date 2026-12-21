// Record a local tour of the Play listing artwork, not a capture of Android.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '../../playables/pet-fusion/node_modules/playwright/index.mjs';

const folder = resolve(process.argv[2]);
const browser = await chromium.launch();
try {
  const size = {width:720,height:1280};
  const page = await browser.newPage({viewport:size,recordVideo:{dir:folder,size}});
  const screens = [1,3,4,5,6].map(i=>readFileSync(resolve(folder,`call${i}.png`)).toString('base64'));
  await page.setContent(`<style>
  body{margin:0;background:#0b2142;overflow:hidden;color:#d7eeff;font:600 26px 'Segoe UI'}
  main{display:flex;transition:transform .32s ease-out}
  img{width:540px;margin:178px 90px 0;border-radius:22px}
  footer{text-align:center;padding:34px}
  </style><main>${screens.map(src=>`<img src="data:image/png;base64,${src}">`).join('')}</main>
  <footer>CALLIQ &nbsp; / &nbsp; GOOGLE PLAY PREVIEW</footer>`);
  await page.evaluate(()=>Promise.all([...document.images].map(im=>im.decode())));
  for (let i=0;i<screens.length;i++) {
    await page.evaluate(i=>document.querySelector('main').style.transform=`translateX(-${720*i}px)`,i);
    await page.waitForTimeout(3500);
  }
  const video = page.video();
  await page.close();
  await video.saveAs(resolve(folder,process.argv[3]));
} finally {
  await browser.close();
}
