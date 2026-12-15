#!/usr/bin/env node
/**
 * Scaffolds a new egg-reveal playable ad from templates/egg-reveal/.
 *
 * Examples:
 *   # Shimeji mode (3 spritesets in tabby/husky/penguin folders, or default pets):
 *   node tools/new-egg-creative.mjs my-shimeji-ad --shimeji --names "Naruto,Gojo,Luffy" --hint wand
 *   node tools/new-egg-creative.mjs my-shimeji-ad --shimeji --tabby ./pet1 --husky ./pet2 --penguin ./pet3 --names "A,B,C"
 *
 *   # Video mode (1 green-screen video for all 3 winning tools — auto-crops & auto-sizes):
 *   node tools/new-egg-creative.mjs my-video-ad --video ./clip.mp4 --title "Surprise!" --subtitle "Dancing cat" --hint hammer
 *
 *   # Video mode (3 distinct videos, one per winning tool):
 *   node tools/new-egg-creative.mjs my-trio-ad --hammer ./a.mp4 --wand ./b.mp4 --feather ./c.mp4 --titles "A!,B!,C!" --subtitles "Cat A,Cat B,Cat C"
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const tplDir = path.join(root, 'templates/egg-reveal');
const args = process.argv.slice(2);
if (!args.length || args.includes('--help') || args.includes('-h')) {
  console.log(`Usage:
  node tools/new-egg-creative.mjs <slug> --shimeji [--tabby <dir> --husky <dir> --penguin <dir>] [--names "A,B,C"] [--hint hammer|wand|feather]
  node tools/new-egg-creative.mjs <slug> --video <clip.mp4> [--title "Surprise!"] [--subtitle "My clip"] [--hint hammer|wand|feather]
  node tools/new-egg-creative.mjs <slug> --hammer <a.mp4> --wand <b.mp4> --feather <c.mp4> [--titles "A!,B!,C!"] [--subtitles "A,B,C"] [--hint hammer|wand|feather]`);
  process.exit(0);
}

const slug = args[0];
if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`invalid slug "${slug}" (use lowercase letters, digits, hyphens)`);
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : null; };
const has = (name) => args.includes(`--${name}`);
const hint = flag('hint') ?? 'hammer';
if (!['hammer', 'wand', 'feather'].includes(hint)) throw new Error(`invalid --hint "${hint}"`);

const dstDir = path.join(root, 'playables', slug);
if (fs.existsSync(dstDir) && !has('force')) throw new Error(`already exists: ${dstDir} (pass --force to overwrite)`);

function copyDir(src, dst, skip = new Set()) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d, skip);
    else fs.copyFileSync(s, d);
  }
}

/** Auto-detect green-screen subject envelope [x, y, w, h] and balanced vh height via ffprobe + ffmpeg. */
function measureGreenScreen(mp4Path) {
  try {
    const py = `
import subprocess, json, sys, numpy as np
p = sys.argv[1]
probe = json.loads(subprocess.check_output(['ffprobe','-v','quiet','-print_format','json','-show_streams',p]))
vs = [s for s in probe['streams'] if s['codec_type']=='video'][0]
W, H, dur = int(vs['width']), int(vs['height']), float(vs.get('duration', 3.0))
xs, ys, xe, ye = W, H, 0, 0
for k in range(8):
  ts = dur * (k + 0.5) / 8
  raw = subprocess.check_output(['ffmpeg','-v','quiet','-ss',f'{ts:.2f}','-i',p,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'])
  arr = np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(np.float32) / 255.0
  m = np.maximum(arr[...,0], arr[...,2])
  fg = ~((arr[...,1] > 0.2745) & ((arr[...,1] - m) > 0.1764))
  if fg.any():
    yy, xx = np.where(fg)
    xs, xe = min(xs, int(xx.min())), max(xe, int(xx.max()))
    ys, ye = min(ys, int(yy.min())), max(ye, int(yy.max()))
if xe <= xs or ye <= ys:
  print(json.dumps({'crop':[0,0,1,1],'size':28,'bottom':39}))
else:
  pad = 0.015
  cx, cy = max(0.0, xs/W - pad), max(0.0, ys/H - pad)
  cw, ch = min(1.0 - cx, (xe-xs)/W + 2*pad), min(1.0 - cy, (ye-ys)/H + 2*pad)
  ratio = (W*cw)/(H*ch)
  size = round(max(22.0, min(30.5, 31.5 - max(0.0, ratio - 0.55) * 9.0)), 1)
  print(json.dumps({'crop':[round(cx,3),round(cy,3),round(cw,3),round(ch,3)],'size':size,'bottom':38.5}))
`;
    return JSON.parse(execFileSync('python', ['-c', py, mp4Path], { encoding: 'utf8' }).trim());
  } catch {
    return { crop: [0, 0, 1, 1], size: 28, bottom: 39 };
  }
}

const isVideo = Boolean(flag('video') || flag('hammer') || flag('wand') || flag('feather'));
fs.rmSync(dstDir, { recursive: true, force: true });
copyDir(tplDir, dstDir, new Set(['node_modules', 'dist', 'shots']));

// Update package.json and index.html with the new slug.
const pkgPath = path.join(dstDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.name = slug;
pkg.scripts.export = pkg.scripts.export.replace(/--name\s+\S+/, `--name ${slug}`);
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

const htmlPath = path.join(dstDir, 'src/index.html');
const pageTitle = flag('page-title') ?? slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
fs.writeFileSync(htmlPath, fs.readFileSync(htmlPath, 'utf8').replace(/<title>[^<]*<\/title>/, `<title>${pageTitle}</title>`));

if (isVideo) {
  const vidDir = path.join(dstDir, 'src/assets/video');
  fs.mkdirSync(vidDir, { recursive: true });
  const single = flag('video');
  const titles = (flag('titles') ?? '').split(',').map((s) => s.trim());
  const subs = (flag('subtitles') ?? '').split(',').map((s) => s.trim());
  if (single) {
    const abs = path.resolve(single);
    const fname = path.basename(abs);
    fs.copyFileSync(abs, path.join(vidDir, fname));
    const m = measureGreenScreen(abs);
    const title = flag('title') ?? 'Surprise!';
    const subtitle = flag('subtitle') ?? pageTitle;
    fs.writeFileSync(path.join(dstDir, 'src/config/creative.ts'), `import clip from '../assets/video/${fname}';
import type { CreativeConfig } from './creative-types.ts';

const main = {
  key: 'main',
  data: clip,
  title: ${JSON.stringify(title)},
  subtitle: ${JSON.stringify(subtitle)},
  crop: ${JSON.stringify(m.crop)} as [number, number, number, number],
  size: ${m.size},
  bottom: ${m.bottom},
};

export const CREATIVE: CreativeConfig = {
  mode: 'video',
  id: ${JSON.stringify(slug)},
  hint: ${JSON.stringify(hint)},
  clips: { hammer: main, wand: main, feather: main },
};
`);
    console.log(`Created video playable playables/${slug} (crop=${JSON.stringify(m.crop)}, size=${m.size}vh)`);
  } else {
    const tools = ['hammer', 'wand', 'feather'];
    const imports = [];
    const entries = [];
    for (let i = 0; i < tools.length; i++) {
      const t = tools[i];
      const src = flag(t);
      if (!src) throw new Error(`3-video mode requires --hammer, --wand, and --feather (missing --${t})`);
      const abs = path.resolve(src);
      const fname = `${t}-${path.basename(abs)}`;
      fs.copyFileSync(abs, path.join(vidDir, fname));
      const m = measureGreenScreen(abs);
      imports.push(`import ${t}Clip from '../assets/video/${fname}';`);
      entries.push(`    ${t}: { key: ${JSON.stringify(t)}, data: ${t}Clip, title: ${JSON.stringify(titles[i] || 'Surprise!')}, subtitle: ${JSON.stringify(subs[i] || t)}, crop: ${JSON.stringify(m.crop)}, size: ${m.size}, bottom: ${m.bottom} },`);
    }
    fs.writeFileSync(path.join(dstDir, 'src/config/creative.ts'), `${imports.join('\n')}
import type { CreativeConfig } from './creative-types.ts';

export const CREATIVE: CreativeConfig = {
  mode: 'video',
  id: ${JSON.stringify(slug)},
  hint: ${JSON.stringify(hint)},
  clips: {
${entries.join('\n')}
  },
};
`);
    console.log(`Created 3-video playable playables/${slug}`);
  }
} else {
  const roles = ['tabby', 'husky', 'penguin'];
  for (const role of roles) {
    const src = flag(role);
    if (src) {
      const target = path.join(dstDir, 'src/assets/pets', role);
      fs.rmSync(target, { recursive: true, force: true });
      copyDir(path.resolve(src), target);
    }
  }
  const namesRaw = (flag('names') ?? 'Brown Tabby Cat,Husky,Penguin Noel').split(',').map((s) => s.trim());
  const names = { tabby: namesRaw[0] || 'Character 1', husky: namesRaw[1] || 'Character 2', penguin: namesRaw[2] || 'Character 3' };
  fs.writeFileSync(path.join(dstDir, 'src/config/creative.ts'), `import { PET_FRAMES } from '../assets/pets/index.ts';
import type { CreativeConfig } from './creative-types.ts';

export const CREATIVE: CreativeConfig = {
  mode: 'shimeji',
  id: ${JSON.stringify(slug)},
  hint: ${JSON.stringify(hint)},
  names: ${JSON.stringify(names)},
  frames: PET_FRAMES,
};
`);
  console.log(`Created Shimeji playable playables/${slug} (${Object.values(names).join(', ')})`);
}

console.log(`Next:\n  cd playables/${slug}\n  npm install\n  npm run build && npm run export`);
