#!/usr/bin/env node
/**
 * Builds the playable into one self-contained file: dist/index.html (the "preview" build).
 * Per-network packages are made from it by playable-core's export-playable.mjs.
 *   node tools/build.mjs
 */
import { buildSync } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = buildSync({
  entryPoints: [path.join(root, 'src/main.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2019', 'chrome70', 'safari13'],
  loader: { ".png": "dataurl", ".webp": "dataurl", ".glb": "base64" },
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
});
const js = out.outputFiles[0].text.trim();
if (/<\/script/i.test(js)) throw new Error('bundle contains "</script": it would end the inline script block');

const css = buildSync({ entryPoints: [path.join(root, 'src/styles.css')], bundle: true, minify: true, write: false, loader: { '.css': 'css', '.woff2': 'dataurl' } }).outputFiles[0].text.trim();
const template = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
for (const mark of ['/*__CSS__*/', '/*__JS__*/']) if (!template.includes(mark)) throw new Error(`template lacks ${mark}`);
// Function replacers: "$" in the bundle must not be read as a replacement pattern.
const html = template.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`dist/index.html  ${kb(Buffer.byteLength(html))}  (js ${kb(Buffer.byteLength(js))}, css ${kb(Buffer.byteLength(css))})`);
