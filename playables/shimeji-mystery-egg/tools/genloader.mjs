#!/usr/bin/env node
/**
 * Generates the loading-screen egg with the machine's ChatGPT subscription (codex exec + image_gen).
 *   node tools/genloader.mjs [--only a,b]
 * Outputs land in gen/loader-egg/<name>.png. Review every image before use.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = path.join(root, 'gen', 'loader-egg');
const REF = path.join(out, 'ref-egg.png').replace(/\\/g, '/');
const STYLE = 'Polished mobile game 3D render, soft studio lighting, glossy, kawaii, high detail. Transparent background (alpha), the egg alone centered and filling about 80% of the frame height, no pedestal, no ground shadow, no text, no frame. Square 1024x1024.';

const MANIFEST = {
  egg_a: `A cute magical mystery egg, a different design from the reference egg at ${REF} but in the same purple/lavender/gold palette: pearly lavender shell with soft pink and mint pastel swirl stripes, a band of tiny gold stars around the middle, a glowing golden question mark emblem on the front, small sparkles floating close to the shell, one thin crack at the top with warm light peeking out.`,
  egg_b: `A cute magical mystery egg, a different design from the reference egg at ${REF} but in the same purple/lavender/gold palette: deep violet to pink gradient shell with white polka dots of different sizes, a cute pair of little cat ears on top of the egg, a shiny gold heart-shaped gem on the front, glossy highlight, a few tiny sparkles around.`,
};

const argv = process.argv.slice(2);
const i = argv.indexOf('--only');
const names = Object.keys(MANIFEST).filter((n) => i < 0 || argv[i + 1].split(',').includes(n));

function genOne(name) {
  return new Promise((resolve) => {
    const dir = path.join(out, `work-${name}`);
    fs.mkdirSync(dir, { recursive: true });
    const prompt = `Use the image_gen tool to generate ONE image. Subject: ${MANIFEST[name]} ${STYLE} After generation, copy the final PNG into the current working directory as ${name}.png (overwrite if present) and print DONE.`;
    const t0 = Date.now();
    const child = execFile('C:/Users/Qhuy/AppData/Local/Programs/OpenAI/Codex/bin/codex.exe',
      ['exec', '--skip-git-repo-check', '-m', 'gpt-6-luna', '-'],
      { cwd: dir, timeout: 8 * 60 * 1000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (err) => {
        const f = path.join(dir, `${name}.png`);
        const ok = !err && fs.existsSync(f) && fs.statSync(f).size > 20000;
        if (ok) fs.copyFileSync(f, path.join(out, `${name}.png`));
        resolve({ name, ok, sec: ((Date.now() - t0) / 1000).toFixed(0), err: err ? String(err).slice(0, 120) : '' });
      });
    child.stdin.end(prompt);
    child.on('error', () => resolve({ name, ok: false, sec: '0', err: 'spawn failed' }));
  });
}

const results = await Promise.all(names.map(genOne));
for (const r of results) console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.name} (${r.sec}s)${r.err ? ' ' + r.err : ''}`);
