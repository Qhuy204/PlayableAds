#!/usr/bin/env node
/**
 * Syncs the canonical egg-reveal engine core from templates/egg-reveal/src/ into every egg-reveal
 * playable. Per-creative files (src/config/creative.ts, src/config/video.ts, src/config/memes.gen.ts,
 * src/index.html, src/assets/**) are preserved untouched.
 *
 *   node tools/sync-egg-core.mjs                  (syncs the 5 built-in projects)
 *   node tools/sync-egg-core.mjs <slug ...>       (syncs specific playables/<slug> folders)
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const tplSrc = path.join(root, 'templates/egg-reveal/src');
const DEFAULT_TARGETS = [
  'shimeji-mystery-egg',
  'mooshi-kitten-dance',
  'mooshi-kitten-scream',
  'mooshi-scuba-cat',
  'mooshi-meme',
];
const targets = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_TARGETS;
const SKIP_FILES = new Set(['config/creative.ts', 'index.html']);

function listCore(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'assets') continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (SKIP_FILES.has(rel)) continue;
    if (e.isDirectory()) out.push(...listCore(path.join(dir, e.name), rel));
    else out.push(rel);
  }
  return out;
}

const files = listCore(tplSrc).sort();
for (const slug of targets) {
  const dstSrc = path.join(root, 'playables', slug, 'src');
  if (!fs.existsSync(dstSrc)) throw new Error(`missing target: ${dstSrc}`);
  let changed = 0;
  for (const rel of files) {
    const s = path.join(tplSrc, rel);
    const d = path.join(dstSrc, rel);
    const data = fs.readFileSync(s);
    if (!fs.existsSync(d) || !fs.readFileSync(d).equals(data)) {
      fs.mkdirSync(path.dirname(d), { recursive: true });
      fs.writeFileSync(d, data);
      changed++;
    }
  }
  console.log(`${slug.padEnd(24)} synced ${files.length} core files (${changed} updated)`);
}
