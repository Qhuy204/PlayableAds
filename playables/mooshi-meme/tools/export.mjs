#!/usr/bin/env node
/** Packages every built variant: dist/<variant>/<net>/ via playable-core's export-playable.mjs. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { variants } from './variants.mjs';

const nets = process.argv.slice(2).length ? process.argv.slice(2) : ['google'];
for (const v of variants()) {
  if (process.env.VARIANT && v.id !== process.env.VARIANT) continue;
  if (!fs.existsSync(`dist/${v.id}/build`)) continue;
  execFileSync(process.execPath, ['../../.devin/skills/playable-core/scripts/export-playable.mjs', `dist/${v.id}/build/{net}.html`,
    '--name', `mooshi-meme-${v.id}`, '--out', `dist/${v.id}`, '--networks', nets.join(','), '--orientation', 'both'], { stdio: 'inherit' });
}
