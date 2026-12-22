#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

function run(bin, args, options = {}) {
  const p = spawnSync(bin, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...options });
  if (p.error || p.status !== 0) throw new Error(`${bin}: ${p.error?.message || p.stderr?.slice(-2500) || p.status}`);
  return p;
}
function probe(file) {
  return JSON.parse(run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]).stdout);
}
function duration(info) {
  const n = Number(info.format?.duration);
  if (!Number.isFinite(n) || n <= 0) throw new Error('Cannot determine video duration.');
  return n;
}
function safeText(s) {
  return String(s ?? '').replace(/[{}\\\r\n]/g, ' ').trim().slice(0, 120);
}
function assTime(seconds) {
  const cs = Math.round(seconds * 100), h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, s = Math.floor(cs / 100) % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}
function wrap(s, width = 22) {
  const lines = []; let line = '';
  for (const word of safeText(s).split(/\s+/)) {
    if (line && (line + ' ' + word).length > width) { lines.push(line); line = word; }
    else line += (line ? ' ' : '') + word;
  }
  if (line) lines.push(line);
  return lines.join('\\N');
}
function subtitles(seconds, caption, brand, cta, end = false) {
  const finish = assTime(seconds);
  const header = `[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 2\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Main,Arial,78,&H00FFFFFF,&H00FFFFFF,&H00181818,&H80000000,-1,0,0,0,100,100,0,0,1,4,2,2,70,70,220,1\nStyle: Brand,Arial,42,&H00FFFFFF,&H00FFFFFF,&H00181818,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,8,60,60,100,1\nStyle: Center,Arial,88,&H00FFFFFF,&H00FFFFFF,&H00181818,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,5,70,70,100,1\nStyle: Action,Arial,54,&H0069F4C1,&H0069F4C1,&H00181818,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,5,70,70,100,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
  const event = (style, text) => `Dialogue: 0,0:00:00.00,${finish},${style},,0,0,0,,${text}\n`;
  let body = '';
  if (end) {
    body += event('Center', `{\\fad(180,100)}${wrap(brand || 'Preview', 18)}`);
    if (cta) body += event('Action', `{\\pos(540,1150)\\fad(350,100)}${wrap(cta)}`);
  } else {
    if (brand) body += event('Brand', `{\\fad(150,100)}${wrap(brand, 30)}`);
    if (caption) body += event('Main', `{\\move(540,1760,540,1660,0,280)\\fad(180,100)}${wrap(caption)}`);
  }
  return header + body;
}
const finder = resolve(dirname(fileURLToPath(import.meta.url)), '../core/highlights.py');
function python(args) {
  if (!existsSync(finder)) throw new Error(`Missing highlight finder: ${finder}`);
  const problems = [];
  for (const bin of process.env.PYTHON ? [process.env.PYTHON] : ['python', 'python3', 'py']) {
    try { return run(bin, ['-B', ...args]); } catch (error) { problems.push(error.message); }
  }
  throw new Error(`Finding highlights needs Python with numpy, scipy and Pillow.\n${problems.join('\n')}`);
}
function analyze(input, planPath, target = 24) {
  const source = resolve(input), out = resolve(planPath);
  if (existsSync(out)) throw new Error(`Plan already exists: ${out}`);
  if (!(target >= 6 && target <= 120)) throw new Error('Target must be 6–120 seconds.');
  const info = probe(source), total = duration(info);
  if (!info.streams.some(s => s.codec_type === 'video')) throw new Error('No video stream.');
  const footage = Math.min(total, target - 3), count = Math.min(5, Math.max(1, Math.floor(footage / 3)));
  const length = footage / count, review = `${out.replace(/\.json$/i, '')}-review`;
  python([finder, 'scan', source, review, '--seconds', String(footage), '--count', String(count)]);
  const found = JSON.parse(readFileSync(join(review, 'moments.json'), 'utf8'));
  const cuts = found.cuts.map(c => ({ start: c.start, duration: c.duration, peak: c.peak }));
  const missing = count - cuts.length;
  // Not enough distinct hits: fill the largest gaps, and say so. These are not highlights.
  while (cuts.length < count) {
    const edges = [0, ...cuts.flatMap(c => [c.start, c.start + c.duration]), total];
    let gap = [0, 0];
    for (let i = 0; i < edges.length; i += 2) if (edges[i + 1] - edges[i] > gap[1] - gap[0]) gap = [edges[i], edges[i + 1]];
    const size = Math.min(length, gap[1] - gap[0]);
    if (size < 0.5) break;
    cuts.push({ start: +((gap[0] + gap[1] - size) / 2).toFixed(3), duration: +(size - 0.0005).toFixed(3), peak: null });
    cuts.sort((a, b) => a.start - b.start);
  }
  const segments = cuts.map(c => ({ ...c, caption: '' }));
  mkdirSync(dirname(out), { recursive: true });
  const plan = { source, brand: basename(source).replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '), cta: 'Learn more', endSeconds: 3, segments };
  writeFileSync(out, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx' });
  console.log(`Draft plan: ${out}\nLook at ${join(review, 'moments.jpg')} and overview.jpg before rendering: the finder sees motion and sound, not meaning.`);
  if (missing) console.log(`${missing} of ${count} segments have no detected highlight (peak: null). Choose them yourself.`);
}
function render(planPath, output) {
  const planFile = resolve(planPath), p = JSON.parse(readFileSync(planFile, 'utf8'));
  const source = resolve(dirname(planFile), p.source), out = resolve(output);
  if (existsSync(out)) throw new Error(`Output already exists: ${out}`);
  if (source === out) throw new Error('Output must differ from source.');
  const info = probe(source), total = duration(info), hasAudio = info.streams.some(s => s.codec_type === 'audio');
  if (!info.streams.some(s => s.codec_type === 'video') || !Array.isArray(p.segments) || !p.segments.length) throw new Error('Video and nonempty segments required.');
  const end = Number(p.endSeconds ?? 3);
  if (!Number.isFinite(end) || end < 1 || end > 15) throw new Error('endSeconds must be 1–15.');
  for (const s of p.segments) {
    if (!Number.isFinite(s.start) || !Number.isFinite(s.duration) || s.start < 0 || s.duration < 0.1 || s.start + s.duration > total + 0.05) throw new Error('Invalid source range in plan.');
  }
  mkdirSync(dirname(out), { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'code2video-'));
  const common = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart'];
  const ff = args => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { cwd: work });
  try {
    let i = 0;
    for (const s of p.segments) {
      writeFileSync(join(work, 'overlay.ass'), subtitles(s.duration, s.caption, p.brand, '', false));
      const filter = '[0:v]fps=30,split=2[a][b];[a]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,boxblur=20:2[bg];[b]scale=720:1280:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,ass=overlay.ass[v]';
      ff(['-ss', String(s.start), '-i', source, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-filter_complex', filter, '-map', '[v]', '-map', hasAudio ? '0:a:0' : '1:a:0', '-t', String(s.duration), ...common, `part${i++}.mp4`]);
    }
    writeFileSync(join(work, 'overlay.ass'), subtitles(end, '', p.brand, p.cta, true));
    ff(['-f', 'lavfi', '-i', 'color=c=0x162539:s=720x1280:r=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-vf', 'ass=overlay.ass,setsar=1', '-map', '0:v', '-map', '1:a', '-t', String(end), ...common, `part${i++}.mp4`]);
    writeFileSync(join(work, 'concat.txt'), Array.from({ length: i }, (_, n) => `file 'part${n}.mp4'`).join('\n') + '\n');
    // FFmpeg writes to the requested new file only after all segments succeed.
    run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'concat', '-safe', '1', '-i', 'concat.txt', '-c', 'copy', '-movflags', '+faststart', out], { cwd: work });
    console.log(`Rendered: ${out}`);
  } finally { rmSync(work, { recursive: true, force: true }); }
}
try {
  const [command, a, b, c] = process.argv.slice(2);
  if (command === 'analyze' && a && b) analyze(a, b, c === undefined ? 24 : Number(c));
  else if (command === 'render' && a && b) render(a, b);
  else { console.error('Usage: node cli.mjs analyze <video> <plan.json> [target-seconds]\n       node cli.mjs render <plan.json> <new-output.mp4>'); process.exitCode = 1; }
} catch (error) { console.error(error.message); process.exitCode = 1; }
