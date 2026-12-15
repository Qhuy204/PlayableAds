#!/usr/bin/env node
/**
 * Turns one self-contained page into one package per ad network, then checks each package.
 *
 *   node export-playable.mjs <built index.html> --name <slug> [--out dist]
 *        [--networks meta,google,tiktok] [--orientation both|portrait|landscape] [--no-check]
 *
 * An input path that contains {net}, such as dist/build/{net}.html, names one bundle per network,
 * each built with __PLAYABLE_BUILD__ set to that network (see assets/adapter.ts): every package
 * then carries only its own network's install call, and no store URL outside MRAID and preview.
 * A plain path shares one bundle among every network.
 *
 * Networks: preview (always written), meta, moloco, google, tiktok, applovin, unity, mraid, mintegral.
 * The input must hold the placeholder head tag  <script>window.__PLAYABLE_NETWORK__="preview"</script>
 * and all of its JS, CSS and assets inline. The contract: ../references/export.md.
 * Exit code 1 when a package is over its limit or fails check-playable.mjs.
 * No dependencies (Node >= 18). Archives are deterministic: same input, same bytes.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MB = 1024 * 1024;
const EXITAPI = 'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js';
const TIKTOK_SDK = 'https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js';
const TAG = /<script>window\.__PLAYABLE_NETWORK__="[a-z]+"<\/script>/;

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
// Options that take a value; a bare flag such as --no-check does not consume the next argument.
const VALUED = new Set(['--name', '--out', '--networks', '--orientation']);
const input = argv.find((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1]));
const name = opt('name');
const outDir = path.resolve(opt('out', 'dist'));
const orientation = opt('orientation', 'both');
const wanted = opt('networks', 'meta,google,tiktok').split(',').map((s) => s.trim()).filter(Boolean);
if (!input || !name || !/^[a-z0-9][a-z0-9-]*$/.test(name) || !['both', 'portrait', 'landscape'].includes(orientation)) {
  console.error('usage: node export-playable.mjs <index.html> --name <lowercase-slug> [--out dist] [--networks a,b] [--orientation both|portrait|landscape] [--no-check]');
  process.exit(2);
}
const perNetwork = input.includes('{net}');
const sources = new Map();
/** The page to package for `net`: its own bundle when the input names one per network. */
function sourceFor(net) {
  const file = perNetwork ? input.replaceAll('{net}', net) : input;
  if (!sources.has(file)) {
    if (!fs.existsSync(file)) { console.error(`export: no ${net} bundle at ${file}: build it first`); process.exit(2); }
    const text = fs.readFileSync(file, 'utf8');
    if (!TAG.test(text)) { console.error(`export: ${file} lacks the head tag <script>window.__PLAYABLE_NETWORK__="..."</script>`); process.exit(2); }
    sources.set(file, text);
  }
  return sources.get(file);
}

const adOrientation = { both: 'portrait,landscape', portrait: 'portrait', landscape: 'landscape' }[orientation];
const tiktokOrientation = { both: 0, portrait: 1, landscape: 2 }[orientation];

/**
 * Insert `tag` before the first <script> inside <body>, so it runs ahead of the page's own JS.
 * A page whose JS sits in <head> (a common Vite single-file build) has no <script> in <body>:
 * the tag then goes at the end of <body>, where TikTok documents it. The adapter looks up
 * openAppStore only when the CTA is tapped, so the SDK loading after the page's JS is fine.
 */
function beforeBodyScript(html, tag) {
  const body = html.search(/<body[\s>]/i);
  if (body < 0) throw new Error('the page has no <body>');
  const at = html.indexOf('<script', body);
  if (at >= 0) return `${html.slice(0, at)}${tag}\n${html.slice(at)}`;
  const end = html.search(/<\/body\s*>/i);
  if (end < 0) return `${html}\n${tag}\n`;
  return `${html.slice(0, end)}${tag}\n${html.slice(end)}`;
}
const afterTag = (html, extra) => html.replace(TAG, (m) => `${m}\n${extra}`);

/** kind: what the network takes. page(html): network-specific markup. files(html): the ZIP's contents. */
const TARGETS = {
  preview: { kind: 'html', file: () => 'index.html' },
  meta: { kind: 'zip', htmlCap: 2 * MB, cap: 5 * MB },
  moloco: { kind: 'html', cap: 5 * MB },
  google: { kind: 'zip', cap: 5 * MB, page: (h) => afterTag(h, `<meta name="ad.orientation" content="${adOrientation}">\n<script src="${EXITAPI}"></script>`) },
  tiktok: { kind: 'zip', cap: 5 * MB, page: (h) => beforeBodyScript(h, `<script src="${TIKTOK_SDK}"></script>`), extra: { 'config.json': JSON.stringify({ playable_orientation: tiktokOrientation }) } },
  applovin: { kind: 'html', cap: 5 * MB },
  unity: { kind: 'html', cap: 5 * MB },
  mraid: { kind: 'html', cap: 5 * MB },
  // Sources disagree on HTML or ZIP (networks.md): write both, <name>.html and <name>.zip > <name>/<name>.html.
  mintegral: { kind: 'html', cap: 5 * MB, file: () => `${name}.html`, alsoZip: () => ({ zip: `${name}.zip`, entry: `${name}/${name}.html` }) },
};
const unknown = wanted.filter((n) => !TARGETS[n]);
if (unknown.length) { console.error(`export: unknown network(s) ${unknown.join(', ')}; known: ${Object.keys(TARGETS).join(', ')}`); process.exit(2); }

// ---------- deterministic ZIP (deflate, fixed timestamp, sorted names) ----------
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1; // 2026-01-01 00:00
  const local = [], central = [];
  let offset = 0;
  for (const fileName of Object.keys(files).sort()) {
    const data = Buffer.from(files[fileName]);
    const nameBuf = Buffer.from(fileName, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt16LE(DOS_TIME, 10); head.writeUInt16LE(DOS_DATE, 12); head.writeUInt32LE(crc32(data), 14);
    head.writeUInt32LE(comp.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nameBuf.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6);
    head.copy(dir, 8, 6, 30); // flags .. name length are the same fields
    dir.writeUInt32LE(offset, 42);
    local.push(head, nameBuf, comp);
    central.push(dir, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const dirBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  const count = central.length / 2;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10);
  end.writeUInt32LE(dirBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dirBuf, end]);
}

// ---------- write ----------
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
// fileURLToPath, not URL.pathname: the pathname keeps %20 and other escapes (spaces, Vietnamese names).
const checker = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-playable.mjs');
let failed = false;
const rows = [];
function write(file, data, cap, label) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  const size = fs.statSync(file).size;
  const over = cap && size > cap;
  if (over) failed = true;
  rows.push(`${label.padEnd(10)} ${path.relative(process.cwd(), file).padEnd(44)} ${kb(size).padStart(8)}${cap ? ` / ${kb(cap)}` : ''}${over ? '  OVER LIMIT' : ''}`);
  return file;
}
for (const net of ['preview', ...wanted.filter((n) => n !== 'preview')]) {
  const t = TARGETS[net];
  let html = sourceFor(net).replace(TAG, `<script>window.__PLAYABLE_NETWORK__="${net}"</script>`);
  if (t.page) {
    try {
      html = t.page(html);
    } catch (e) {
      console.error(`export: cannot build the ${net} page: ${e.message}`);
      process.exit(2);
    }
  }
  const dir = path.join(outDir, net);
  const deliverables = [];
  if (t.kind === 'zip') {
    write(path.join(dir, 'index.html'), html, t.htmlCap, net);
    deliverables.push(write(path.join(dir, `${name}-${net}.zip`), zip({ 'index.html': html, ...(t.extra ?? {}) }), t.cap, net));
  } else {
    deliverables.push(write(path.join(dir, t.file ? t.file() : `${name}-${net}.html`), html, t.cap, net));
    if (t.alsoZip) { const z = t.alsoZip(); deliverables.push(write(path.join(dir, z.zip), zip({ [z.entry]: html }), t.cap, net)); }
  }
  if (net === 'preview' || argv.includes('--no-check')) continue;
  for (const file of deliverables) {
    const r = spawnSync(process.execPath, [checker, file, '--network', net], { encoding: 'utf8' });
    // Show stderr too: a checker that cannot start prints nothing on stdout.
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `check-playable did not run: ${r.error.message}` : ''}`.trimEnd();
    if (out) rows.push(...out.split('\n').map((l) => `    ${l}`));
    if (r.status !== 0) failed = true;
  }
}
console.log(rows.join('\n'));
console.log(failed ? '\nEXPORT FAILED' : '\nexport ok (static checks only: run browser QA and each network\'s own tool)');
process.exit(failed ? 1 : 0);
