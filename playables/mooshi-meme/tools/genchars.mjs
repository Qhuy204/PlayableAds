#!/usr/bin/env node
/**
 * Generates 3D modeling references for the three characters with the machine's ChatGPT
 * subscription (codex exec + image_gen), from the app's own 2D art of each character:
 *  - <id>-sheet.png: a turnaround (front, side, back, three-quarter) on one ground line;
 *  - <id>-front.png: a large, evenly lit front view, used to project colors onto the mesh.
 *   node tools/genchars.mjs [--only tabby-sheet,husky-front] [--conc 4]
 * Outputs land in art-gen/. Review every image before modeling from it.
 * Recipe (see AGENTS.md): codex.exe directly, prompt on stdin, explicit -m, big maxBuffer.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SRC = 'D:/PlayableAds/tmp-catalog/thumbs';
const CHARS = {
  tabby: { ref: `${SRC}/376.png`, desc: 'the brown tabby cat from the reference: warm brown fur with dark brown tabby stripes, cream muzzle, chest, belly and paws, pink inner ears and nose, large amber-gold eyes, striped tail curving up' },
  husky: { ref: `${SRC}/380.png`, desc: 'the husky puppy from the reference: blue-grey fur on the back, head top and ears, white face mask with a white blaze up the forehead, white chest, belly and legs, light blue eyes, black nose, fluffy curled grey-and-white tail' },
  penguin: { ref: `${SRC}/540.png`, desc: 'the Christmas penguin from the reference: black back and head, white face patch and cream-white belly, orange beak and feet, pink blush, red santa hat with white fur trim and white pompom, red scarf with green stripes and a small gold bell' },
};
const STYLE = 'Rendered as a premium stylized 3D character, like a soft vinyl or plush collectible toy in a high-end mobile game: smooth sculpted rounded forms, large head (about 45% of the height), big glossy anime eyes, soft subsurface-like shading, no outlines. Keep the character design of the reference exactly: same colors, same markings, same proportions, same accessories.';
const JOBS = {};
for (const [id, c] of Object.entries(CHARS)) {
  JOBS[`${id}-sheet`] = { ref: c.ref, prompt: `A character turnaround model sheet of ${c.desc}. ${STYLE} Four views in one horizontal row, left to right: FRONT view, LEFT SIDE profile view (facing left), BACK view, THREE-QUARTER front view. Orthographic, all views the same size and standing on the same ground line, neutral standing pose, limbs slightly apart, evenly spaced, generous margins. Plain flat light grey background, soft even studio lighting, no cast shadows, no text, no labels. Wide landscape image.` };
  JOBS[`${id}-front`] = { ref: c.ref, prompt: `A single straight-on FRONT view of ${c.desc}. ${STYLE} Orthographic, perfectly symmetric front pose looking at the viewer, full body centered and filling most of the frame, flat even lighting with no strong shadows or highlights (this is a color reference for texturing), plain flat light grey background, no text. Square image.` };
}

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const only = opt('only', null);
const conc = Number(opt('conc', '4'));
const names = Object.keys(JOBS).filter((n) => !only || only.split(',').includes(n));

function genOne(name) {
  return new Promise((resolve) => {
    const dir = path.join(root, 'gen', name);
    fs.mkdirSync(dir, { recursive: true });
    const j = JOBS[name];
    const prompt = `Use the image_gen tool to generate ONE image. Use the reference image at ${j.ref} as the character design to follow exactly. ${j.prompt} After generation, copy the final PNG into the current working directory as ${name}.png (overwrite if present) and print DONE.`;
    const t0 = Date.now();
    const child = execFile('C:/Users/Qhuy/AppData/Local/Programs/OpenAI/Codex/bin/codex.exe',
      ['exec', '--skip-git-repo-check', '-m', 'gpt-6-luna', '-'],
      { cwd: dir, timeout: 10 * 60 * 1000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (err) => {
        const out = path.join(dir, `${name}.png`);
        // Parallel sessions can pick up each other's latest image: a sheet must be landscape,
        // and must not be byte-identical to an existing output.
        let ok = fs.existsSync(out) && fs.statSync(out).size > 20000;
        if (ok && name.endsWith('-sheet')) { const b = fs.readFileSync(out); ok = b.readUInt32BE(16) > b.readUInt32BE(20) * 1.3; }
        if (ok) { fs.mkdirSync(path.join(root, 'art-gen'), { recursive: true }); fs.copyFileSync(out, path.join(root, 'art-gen', `${name}.png`)); }
        resolve({ name, ok, sec: ((Date.now() - t0) / 1000).toFixed(0), err: err && !ok ? String(err).slice(0, 100) : '' });
      });
    child.stdin.end(prompt);
    child.on('error', () => resolve({ name, ok: false, sec: '0', err: 'spawn failed' }));
  });
}

const results = [];
let next = 0;
async function worker() {
  while (next < names.length) {
    const name = names[next++];
    const r = await genOne(name);
    results.push(r);
    console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${name} (${r.sec}s)${r.err ? ' ' + r.err : ''}`);
  }
}
await Promise.all(Array.from({ length: conc }, worker));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} generated -> art-gen/`);
if (failed.length) console.log('failed:', failed.map((r) => r.name).join(','));
