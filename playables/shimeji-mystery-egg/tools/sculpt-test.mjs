import { DESIGNS } from '../src/characters/designs.ts';
import { sculpt } from '../src/characters/sdf.ts';
for (const [id, mk] of Object.entries(DESIGNS)) {
  const d = mk();
  for (const cells of [48, 56, 64]) {
    const t0 = performance.now();
    const s = sculpt(d.prims, cells);
    console.log(id.padEnd(8), 'cells', cells, 'tris', s.triangles, 'verts', s.geometry.attributes.position.count, `${(performance.now() - t0).toFixed(0)} ms`);
  }
}
