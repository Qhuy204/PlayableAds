// Adopts finished flat variant files into folders the hub can serve, and takes a thumbnail of each.
//   node tools/mix-sync.mjs [--watch]     (watch: loop every 15 s until 50 variants are in place)
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const V = path.join(root, 'dist/variants');
const { chromium } = createRequire(path.join(root, '../pet-fusion/package.json'))('playwright');
const total = JSON.parse(fs.readFileSync(path.join(root, 'tools/mix.json'), 'utf8')).length;
async function pass(browser) {
  for (const f of fs.existsSync(V) ? fs.readdirSync(V) : []) {
    const m = /^(mix-\d+)\.html$/.exec(f); if (!m) continue;
    const id = m[1], zip = `${id}-google.zip`; if (!fs.existsSync(path.join(V, zip))) continue;
    const d = path.join(V, id); fs.mkdirSync(path.join(d, 'google'), { recursive: true });
    fs.copyFileSync(path.join(V, f), path.join(d, 'index.html'));
    fs.copyFileSync(path.join(V, zip), path.join(d, 'google', `mooshi-battery-swing-tap-${id}-google.zip`));
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const pg = await ctx.newPage(); await pg.goto(pathToFileURL(path.join(d, 'index.html')).href); await pg.waitForTimeout(1800);
    await pg.screenshot({ path: path.join(d, 'thumb.jpg'), type: 'jpeg', quality: 70 }); await ctx.close();
    fs.rmSync(path.join(V, f)); fs.rmSync(path.join(V, zip)); console.log('synced', id);
  }
  return fs.readdirSync(V).filter((n) => fs.existsSync(path.join(V, n, 'thumb.jpg'))).length;
}
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let n = await pass(browser);
while (process.argv.includes('--watch') && n < total) { await new Promise((r) => setTimeout(r, 15000)); n = await pass(browser); }
await browser.close(); console.log('READY', n, '/', total);
