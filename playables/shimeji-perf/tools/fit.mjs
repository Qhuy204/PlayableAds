/** Numeric silhouette fit: compare the sculpt's width profiles with the reference cut-outs.
 *  node tools/fit.mjs [char] — widths are fractions of total height, feet=0 .. head=1. */
import { DESIGNS } from '../src/characters/designs.ts';
import { sculpt } from '../src/characters/sdf.ts';
import fs from 'node:fs';

const refs = JSON.parse(fs.readFileSync('src/assets/chars/profiles.json', 'utf8'));
const ids = process.argv[2] ? [process.argv[2]] : Object.keys(DESIGNS);

function profiles(geo, cells) {
  const pos = geo.attributes.position;
  let y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const H = y1 - y0, N = 21;
  const fx = new Array(N).fill(0), fz = new Array(N).fill(0);
  const x0 = [], z0 = [];
  const xmin = new Array(N).fill(1e9), xmax = new Array(N).fill(-1e9);
  const zmin = new Array(N).fill(1e9), zmax = new Array(N).fill(-1e9);
  for (let i = 0; i < pos.count; i++) {
    const f = (pos.getY(i) - y0) / H;
    const b = Math.min(N - 1, Math.max(0, Math.round(f * (N - 1))));
    const x = pos.getX(i), z = pos.getZ(i);
    if (x < xmin[b]) xmin[b] = x; if (x > xmax[b]) xmax[b] = x;
    if (z < zmin[b]) zmin[b] = z; if (z > zmax[b]) zmax[b] = z;
  }
  for (let b = 0; b < N; b++) {
    fx[b] = xmax[b] > xmin[b] ? (xmax[b] - xmin[b]) / H : 0;
    fz[b] = zmax[b] > zmin[b] ? (zmax[b] - zmin[b]) / H : 0;
  }
  return { fx, fz, H, y0, y1 };
}

for (const id of ids) {
  const d = DESIGNS[id]();
  const s = sculpt(d.prims, 56);
  const { fx, fz, H } = profiles(s.geometry);
  console.log(`== ${id}  H=${H.toFixed(3)} tris=${s.triangles}`);
  for (const [view, mine] of [['front', fx], ['side', fz]]) {
    const aspect = refs[id][view].aspect;
    const ref = refs[id][view].profile.map((w) => w * aspect); // img-width frac -> height frac
    let se = 0;
    const rows = ref.map((r, i) => {
      const m = mine[i] ?? 0;
      se += (r - m) ** 2;
      const mark = Math.abs(r - m) > 0.1 ? ' <<' : Math.abs(r - m) > 0.05 ? ' <' : '';
      return `  h=${(i / 20).toFixed(2)} ref=${r.toFixed(2)} mine=${m.toFixed(2)}${mark}`;
    });
    console.log(` ${view}: rmse=${Math.sqrt(se / 21).toFixed(3)}`);
    console.log(rows.join('\n'));
  }
}
