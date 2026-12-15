#!/usr/bin/env node
/**
 * Builds the playable into self-contained files, one bundle per network:
 *   dist/build/<net>.html, and dist/index.html (a copy of the preview bundle).
 * Each bundle is built with __PLAYABLE_BUILD__ = its network, so it keeps only that network's
 * install call, and the store URLs only where the network needs them (preview, MRAID).
 * playable-core's export-playable.mjs packages them:  export-playable.mjs dist/build/{net}.html ...
 *   node tools/build.mjs [network ...]      (default: preview)
 */
import { buildSync } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const NETWORKS = ['preview', 'meta', 'moloco', 'google', 'tiktok', 'applovin', 'unity', 'mraid', 'mintegral'];
const wanted = [...new Set(['preview', ...process.argv.slice(2)])];
for (const net of wanted) if (!NETWORKS.includes(net)) throw new Error(`unknown network "${net}"`);

const css = buildSync({ entryPoints: [path.join(root, 'src/styles.css')], bundle: true, minify: true, write: false, loader: { '.css': 'css', '.woff2': 'dataurl', '.webp': 'dataurl' } }).outputFiles[0].text.trim();
const template = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
for (const mark of ['/*__CSS__*/', '/*__JS__*/']) if (!template.includes(mark)) throw new Error(`template lacks ${mark}`);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
fs.rmSync(path.join(root, 'dist/build'), { recursive: true, force: true });
fs.mkdirSync(path.join(root, 'dist/build'), { recursive: true });

for (const net of wanted) {
const out = buildSync({
  entryPoints: [path.join(root, 'src/main.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2019', 'chrome70', 'safari13'],
  loader: { ".png": "dataurl", ".webp": "dataurl", ".glb": "base64", ".mp4": "base64" },
  define: { __PLAYABLE_BUILD__: JSON.stringify(net), __SHIMEJI_VARIANT__: 'undefined' },
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
});
const js = out.outputFiles[0].text.trim();
if (/<\/script/i.test(js)) throw new Error('bundle contains "</script": it would end the inline script block');
// Function replacers: "$" in the bundle must not be read as a replacement pattern.
// The head tag names the bundle's network; the exporter rewrites it to the same value.
const html = template
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js)
  .replace('window.__PLAYABLE_NETWORK__="preview"', () => `window.__PLAYABLE_NETWORK__="${net}"`);
const file = `dist/build/${net}.html`;
fs.writeFileSync(path.join(root, file), html);
if (net === 'preview') fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log(`${file.padEnd(26)} ${kb(Buffer.byteLength(html))}  (js ${kb(Buffer.byteLength(js))}, css ${kb(Buffer.byteLength(css))})`);
}

// The hatch video is inlined in the bundle (ad networks ban outside files): no dist/assets.
fs.rmSync(path.join(root, 'dist/assets'), { recursive: true, force: true });
