import fs from 'node:fs';
import zlib from 'node:zlib';
const rows=[];
for (const name of ['vanilla','pixi','pixi-optimized','pixi-gsap','phaser3','phaser','three','three-gltf','three-meshopt','babylon','playcanvas','playcanvas-optimized','gsap','lottie','smoudsdk']) {
  const b=fs.readFileSync(`dist/${name}.js`);
  const gz=zlib.gzipSync(b,{level:9}).length;
  const br=zlib.brotliCompressSync(b,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:11}}).length;
  rows.push({name,raw:b.length,gzip:gz,brotli:br});
}
console.log('| bundle | raw minified | gzip -9 | brotli -11 |');
console.log('|---|---:|---:|---:|');
for(const r of rows) console.log(`| ${r.name} | ${(r.raw/1024).toFixed(1)} KiB | ${(r.gzip/1024).toFixed(1)} KiB | ${(r.brotli/1024).toFixed(1)} KiB |`);
fs.writeFileSync('runtime-size-results.json', JSON.stringify({method:'esbuild 0.27.0, bundle+minify, iife, target es2018; minimal hello-world entry per library; measured 2026-12-01', rows},null,2));
