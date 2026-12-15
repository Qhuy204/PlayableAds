#!/usr/bin/env node
/**
 * Builds the playable into self-contained files, one bundle per network:
 *   dist/build/<net>.html, and dist/index.html (a copy of the preview bundle).
 * Each bundle is built with __PLAYABLE_BUILD__ = its network, so it keeps only that network's
 * install call, and the store URLs only where the network needs them (preview, MRAID).
 * playable-core's export-playable.mjs packages them:  export-playable.mjs dist/build/{net}.html ...
 *   node tools/build.mjs [network ...]      (default: preview)
 *   node tools/build.mjs --pet-variants google
 */
import { build, buildSync } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const NETWORKS = ['preview', 'meta', 'moloco', 'google', 'tiktok', 'applovin', 'unity', 'mraid', 'mintegral'];
const pets = process.argv.includes('--pet-variants');
const wanted = [...new Set(['preview', ...process.argv.slice(2).filter((arg) => arg !== '--pet-variants')])];
for (const net of wanted) if (!NETWORKS.includes(net)) throw new Error(`unknown network "${net}"`);

const css = buildSync({ entryPoints: [path.join(root, 'src/styles.css')], bundle: true, minify: true, write: false, loader: { '.css': 'css', '.woff2': 'dataurl', '.webp': 'dataurl' } }).outputFiles[0].text.trim();
const template = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
for (const mark of ['/*__CSS__*/', '/*__JS__*/']) if (!template.includes(mark)) throw new Error(`template lacks ${mark}`);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const roles = { hammer: 'tabby', wand: 'husky', feather: 'penguin' };
const variants = pets ? JSON.parse(fs.readFileSync(path.join(root, 'tools/pet-variants.json'), 'utf8')) : [null];

function featuredSprites(byRole) {
  const dir = path.join(root, 'src/assets/pets');
  return {
    name: 'featured-shimeji-sprites',
    setup(api) {
      api.onResolve({ filter: /^\.\/(tabby|husky|penguin)\/\d+\.webp$/ }, (args) => {
        if (path.normalize(args.resolveDir) !== dir) return;
        const pet = byRole[args.path.split('/')[1]];
        return { path: path.join(dir, 'featured', String(pet.id), path.basename(args.path)) };
      });
    },
  };
}

for (const variant of variants) {
  const dist = variant ? `dist/pets/${variant.slug}` : 'dist';
  const byRole = variant ? Object.fromEntries(Object.entries(roles).map(([tool, role]) => [role, variant.pets[tool]])) : null;
  const config = byRole ? { names: Object.fromEntries(Object.entries(byRole).map(([role, pet]) => [role, pet.name])), hint: variant.hint } : undefined;
  fs.mkdirSync(path.join(root, dist, 'build'), { recursive: true });
  for (const net of wanted) {
    const out = await build({
      entryPoints: [path.join(root, 'src/main.ts')],
      bundle: true,
      minify: true,
      format: 'iife',
      target: ['es2019', 'chrome70', 'safari13'],
      loader: { '.png': 'dataurl', '.webp': 'dataurl', '.glb': 'base64' },
      define: {
        __PLAYABLE_BUILD__: JSON.stringify(net),
        __SHIMEJI_VARIANT__: config ? JSON.stringify(config) : 'undefined',
      },
      plugins: byRole ? [featuredSprites(byRole)] : [],
      legalComments: 'none',
      write: false,
      logLevel: 'warning',
    });
    const js = out.outputFiles[0].text.trim();
    if (/<\/script/i.test(js)) throw new Error('bundle contains "</script": it would end the inline script block');
    // Function replacers keep "$" in the bundle from being read as a replacement pattern.
    const html = template
      .replace('/*__CSS__*/', () => css)
      .replace('/*__JS__*/', () => js)
      .replace('window.__PLAYABLE_NETWORK__="preview"', () => `window.__PLAYABLE_NETWORK__="${net}"`);
    const file = `${dist}/build/${net}.html`;
    fs.writeFileSync(path.join(root, file), html);
    if (net === 'preview') fs.writeFileSync(path.join(root, dist, 'index.html'), html);
    console.log(`${file.padEnd(56)} ${kb(Buffer.byteLength(html))}`);
  }
  const networks = wanted.filter((net) => net !== 'preview');
  if (variant && networks.length) {
    execFileSync(process.execPath, [
      path.join(root, '../../.devin/skills/playable-core/scripts/export-playable.mjs'),
      `${dist}/build/{net}.html`, '--name', `shimeji-egg-${variant.slug}`, '--out', dist,
      '--networks', networks.join(','), '--orientation', 'both',
    ], { cwd: root, stdio: 'inherit' });
  }
}
if (pets) fs.writeFileSync(path.join(root, 'dist/pets/variants.json'), JSON.stringify(variants, null, 2));
