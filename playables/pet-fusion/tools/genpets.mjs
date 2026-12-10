#!/usr/bin/env node
/**
 * Generates the pet sprites with the machine's ChatGPT subscription: `codex exec` sessions
 * driving the built-in image_gen tool, style-locked to the real app's renders.
 *   node tools/genpets.mjs [--only fox,egg] [--conc 4]
 * Outputs land in assets-gen/<name>.png. Review every image before use.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const REFS = 'D:/PlayableAds/tmp-imggen-test/refs/ref-calico.png, D:/PlayableAds/tmp-imggen-test/refs/ref-bunny.png and D:/PlayableAds/tmp-imggen-test/refs/ref-bear.png';
const STYLE = 'Match the reference style exactly: soft rounded chibi body, small black oval eyes, thin dark outlines, soft cel shading, pink blush cheeks, cream/white belly patch, kawaii sticker look. Transparent background, single full-body character centered and filling most of the frame, no text, no props beyond what is described, no shadow on the ground.';

const MANIFEST = {
  fox: 'a cute baby red fox sitting, fluffy orange-red fur, cream chest and tail tip, big fluffy tail curled beside it',
  wizard: 'a cute chubby cream-and-tan hamster wearing a purple wizard hat with a gold star and a tiny purple cloak',
  husky: 'a cute baby husky puppy sitting, cool medium-grey fur on the back and head with a clean white face, white chest and white paws, classic husky black-grey mask markings around the eyes, fluffy grey tail, tiny triangular ears',
  santa: 'a cute chubby cream-and-tan hamster wearing a red santa hat with white pompom and a tiny red santa coat with white trim',
  pom: 'a cute fluffy pomeranian puppy sitting, very fluffy cream-orange fur, curled tail',
  berry: 'a cute chubby cream hamster wearing a strawberry hat: red berry cap with seed dots and a green leaf on top',
  cat: 'a cute grey tabby kitten sitting, soft grey fur with darker grey stripes, white chest and paws',
  bee: 'a cute chubby cream-and-tan hamster in a bee costume: yellow-and-black striped round body, tiny translucent wings, little black antennae',
  foxcat: 'a cute hybrid cub of a red fox and a grey tabby cat: orange fur with grey tabby stripes, fox ears on a kitten face, fluffy striped tail, sitting',
  huskipom: 'a cute hybrid puppy of a husky and a pomeranian: very fluffy cream-and-grey fur, husky face mask markings on a tiny round pomeranian body, sitting',
  wizardberry: 'a cute chubby hamster wizard fusion: purple wizard hat topped with a small strawberry instead of a pompom, red-purple cloak with a green leaf collar, holding nothing',
  santabee: 'a cute chubby hamster fusion of santa and bee: red santa hat with little bee antennae poking out, yellow-and-black striped round body under a tiny open red coat, tiny translucent wings',
  bunny: 'a cute white bunny sitting upright, long ears, holding a small orange carrot with green top',
  capybara: 'a cute brown capybara sitting, round barrel body, calm sleepy expression, a small orange fruit balanced on its head',
  panda: 'a cute baby panda sitting, black and white fur, round ears, holding a small green bamboo shoot',
  egg: 'a cute cream-colored egg with pastel spots in orange, mint and lavender, glossy highlight, slightly tilted, plain background transparent',
  icon: 'a cute mobile app icon: a chubby cream-and-tan hamster face with a tiny purple wizard hat, centered on a soft purple-pink gradient rounded square background that fills the whole frame edge to edge, sparkly stars around, glossy, no text',
};

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const only = opt('only', null);
const conc = Number(opt('conc', '4'));
const names = Object.keys(MANIFEST).filter((n) => !only || only.split(',').includes(n));

function genOne(name) {
  return new Promise((resolve) => {
    const dir = path.join(root, 'gen', name);
    fs.mkdirSync(dir, { recursive: true });
    const prompt = `Use the image_gen tool to generate ONE image, using the reference images at ${REFS} as the exact style guide. Subject: ${MANIFEST[name]}. ${STYLE} After generation, copy the final PNG into the current working directory as ${name}.png (overwrite if present) and print DONE.`;
    const t0 = Date.now();
    // Direct exe + stdin prompt + explicit model: the only combination that works on this machine.
    // (config.toml's default model may be one the ChatGPT account cannot access - override it.)
    const child = execFile('C:/Users/Qhuy/AppData/Local/Programs/OpenAI/Codex/bin/codex.exe',
      ['exec', '--skip-git-repo-check', '-m', 'gpt-6-luna', '-'],
      { cwd: dir, timeout: 8 * 60 * 1000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (err) => {
      const out = path.join(dir, `${name}.png`);
      const ok = !err && fs.existsSync(out) && fs.statSync(out).size > 20000;
      if (ok) {
        fs.mkdirSync(path.join(root, 'assets-gen'), { recursive: true });
        fs.copyFileSync(out, path.join(root, 'assets-gen', `${name}.png`));
      }
      resolve({ name, ok, sec: ((Date.now() - t0) / 1000).toFixed(0), err: err ? String(err).slice(0, 80) : '' });
    });
    child.stdin.end(prompt);
    child.on('error', () => resolve({ name, ok: false, sec: '0', err: 'spawn failed' }));
  });
}

const results = [];
let idx = 0;
async function worker() {
  while (idx < names.length) {
    const name = names[idx++];
    const r = await genOne(name);
    results.push(r);
    console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${name} (${r.sec}s)${r.err ? ' ' + r.err : ''}`);
  }
}
await Promise.all(Array.from({ length: conc }, worker));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} generated -> assets-gen/`);
if (failed.length) console.log('failed:', failed.map((r) => r.name).join(','));
