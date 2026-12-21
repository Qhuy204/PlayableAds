import assert from 'node:assert/strict';
import { chromium } from '../../playables/pet-fusion/node_modules/playwright/index.mjs';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8794/');
  await page.waitForSelector('#list button');
  for (const width of [320,768,1024,1280,1536]) {
    await page.setViewportSize({width,height:900});
    await page.click('#library');
    assert.equal(await page.locator('#app option').count(),54);
    await page.selectOption('#app','2');
    assert.equal(await page.locator('#recipe option').count(),6);
    await page.click('#close');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
  }
  await page.click('#list button:nth-child(2)');
  await page.click('#cues button:nth-child(2)');
  await page.waitForFunction(()=>document.querySelector('video').currentTime>1);
  await page.evaluate(()=>document.querySelector('video').play());
  await page.waitForFunction(()=>document.querySelector('video').played.length>0);
  await page.fill('textarea','QA note');
  await page.click('#revise');
  await page.reload();
  await page.selectOption('#status','Cần sửa');
  await page.waitForFunction(()=>document.querySelector('textarea').value==='QA note');
  const download = page.waitForEvent('download');
  await page.click('#export');
  assert.equal((await download).suggestedFilename(),'reviews.json');
  assert.deepEqual(errors,[]);
  console.log('PASS board: 5 widths, playback, seek, catalog, notes, filtering, export');
} finally {
  await browser.close();
}
