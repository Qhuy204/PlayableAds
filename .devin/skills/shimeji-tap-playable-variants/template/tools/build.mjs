// Usage: node tools/build.mjs [networks...]   (default: preview google). One bundle per network.
import { build, buildSync } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NETS = ['preview', 'meta', 'moloco', 'google', 'tiktok', 'applovin', 'unity', 'mraid', 'mintegral'];
const args = process.argv.slice(2);
const wanted = [...new Set(['preview', ...(args.length ? args : ['google'])])];
for (const n of wanted) if (!NETS.includes(n)) throw new Error('unknown network ' + n);
const css = buildSync({ entryPoints: [path.join(root, 'src/styles.css')], minify: true, write: false }).outputFiles[0].text.trim();
const tpl = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
fs.mkdirSync(path.join(root, 'dist/build'), { recursive: true });
for (const net of wanted) {
  const js = (await build({ entryPoints: [path.join(root, 'src/main.js')], bundle: true, minify: true, format: 'iife', target: ['es2019', 'chrome70', 'safari13'], loader: { '.webp': 'dataurl', '.mp3': 'dataurl', '.json': 'json' }, define: { __PLAYABLE_BUILD__: JSON.stringify(net) }, write: false, legalComments: 'none', logLevel: 'warning' })).outputFiles[0].text.trim();
  if (/<\/script/i.test(js)) throw new Error('bundle contains </script');
  const html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js).replace('window.__PLAYABLE_NETWORK__="preview"', () => `window.__PLAYABLE_NETWORK__="${net}"`);
  fs.writeFileSync(path.join(root, `dist/build/${net}.html`), html);
  if (net === 'preview') fs.writeFileSync(path.join(root, 'dist/index.html'), html);
  console.log(`dist/build/${net}.html`, (Buffer.byteLength(html) / 1024).toFixed(1) + ' KB');
}
const ex = wanted.filter((n) => n !== 'preview');
if (ex.length) execFileSync(process.execPath, [path.join(root, '../../.devin/skills/playable-core/scripts/export-playable.mjs'), 'dist/build/{net}.html', '--name', 'mooshi-battery-swing-tap', '--out', 'dist', '--networks', ex.join(','), '--orientation', 'portrait'], { cwd: root, stdio: 'inherit' });
