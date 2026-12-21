import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'code2video-smoke-'));
const cli = resolve('video-ads/code2video/cli.mjs');
function run(bin, args, ok = true) {
  const p = spawnSync(bin, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 16e6 });
  if (ok) assert.equal(p.status, 0, p.stderr || p.error?.message);
  else assert.notEqual(p.status, 0);
  return p.stdout;
}
try {
  const input = join(dir, 'input.mp4'), plan = join(dir, 'plan.json'), output = join(dir, 'promo.mp4');
  run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', input]);
  run(process.execPath, [cli, 'analyze', input, plan, '6']);
  const edit = JSON.parse(readFileSync(plan, 'utf8'));
  edit.segments[0].caption = 'Demo footage';
  writeFileSync(plan, JSON.stringify(edit));
  run(process.execPath, [cli, 'render', plan, output]);
  const info = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', output]));
  assert.equal(info.streams.find(s => s.codec_type === 'video').width, 720);
  assert.equal(info.streams.find(s => s.codec_type === 'video').height, 1280);
  assert.ok(info.streams.some(s => s.codec_type === 'audio'));
  run(process.execPath, [cli, 'render', plan, output], false);
  edit.segments[0].start = 1000;
  writeFileSync(plan, JSON.stringify(edit));
  run(process.execPath, [cli, 'render', plan, join(dir, 'invalid.mp4')], false);
  console.log('code2video smoke test passed');
} finally { rmSync(dir, { recursive: true, force: true }); }
