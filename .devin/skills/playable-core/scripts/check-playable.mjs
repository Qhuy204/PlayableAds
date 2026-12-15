#!/usr/bin/env node
/**
 * Static check of one built playable against one network's packaging contract.
 *
 *   node check-playable.mjs <build.html | build.zip> --network <name> [--strict] [--json]
 *
 * Networks: meta, moloco, google, tiktok, applovin, unity, mraid, mintegral.
 * Exit code: 0 = no errors, 1 = errors (or warnings with --strict), 2 = bad usage.
 *
 * ERROR   = the build breaks a documented rule or cannot work (size, package layout, an external
 *           file, a missing CTA call).
 * WARNING = a pattern that is often dead library code (fetch, localStorage, ...) or a rule whose
 *           source is not confirmed. Read each one; the runtime "zero network requests" check
 *           in QA is the hard guard for those.
 *
 * No dependencies (Node >= 18). The rules and their sources: ../references/networks.md.
 * Passing this script does not mean a network accepts the build. Run the network's own preview tool.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MB = 1024 * 1024;
const EXITAPI = 'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js';
const TIKTOK_SDK = 'https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js';
const GOOGLE_HOSTED = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|ajax\.googleapis\.com)\//;

/**
 * kind: accepted deliverables. htmlCap: bytes for the HTML entry file. zipCap: bytes for the ZIP.
 * cta: every pattern must appear in the code. external: exact URLs the build may load.
 */
const NETWORKS = {
  meta: { kind: ['zip', 'html'], htmlCap: 2 * MB, zipCap: 5 * MB, maxFiles: 100, entry: 'index.html', cta: [/onCTAClick/], noMraid: true, external: [] },
  moloco: { kind: ['html'], htmlCap: 5 * MB, cta: [/onCTAClick/], noMraid: true, external: [] },
  google: { kind: ['zip'], zipCap: 5 * MB, maxFiles: 512, entry: 'index.html', cta: [/ExitApi/, /\.exit\(/], external: [EXITAPI] },
  tiktok: { kind: ['zip'], zipCap: 5 * MB, entry: 'index.html', cta: [/openAppStore/], noMraid: true, external: [TIKTOK_SDK] },
  applovin: { kind: ['html'], htmlCap: 5 * MB, cta: [/mraid/, /\.open\(/], storeUrl: true, external: [] },
  unity: { kind: ['html'], htmlCap: 5 * MB, cta: [/mraid/, /\.open\(/], storeUrl: true, external: [] },
  mraid: { kind: ['html'], htmlCap: 5 * MB, cta: [/mraid/, /\.open\(/], storeUrl: true, external: [] },
  mintegral: { kind: ['html', 'zip'], htmlCap: 5 * MB, zipCap: 5 * MB, cta: [/\binstall\b/, /gameReady/, /gameEnd/], noMraid: true, external: [] },
};

/** JS patterns that are suspicious but often dead code inside a library. */
const SUSPECT = [
  [/\bfetch\s*\(/, 'fetch(): playables must make no network requests'],
  [/XMLHttpRequest/, 'XMLHttpRequest: playables must make no network requests'],
  [/sendBeacon/, 'navigator.sendBeacon: no analytics beacons'],
  [/\bnew\s+WebSocket\b/, 'WebSocket: no network connections'],
  [/\bEventSource\b/, 'EventSource: no network connections'],
  [/\blocalStorage\b/, 'localStorage: banned by Google, often blocked in ad webviews'],
  [/\bsessionStorage\b/, 'sessionStorage: often blocked in ad webviews'],
  [/\bindexedDB\b/, 'indexedDB: often blocked in ad webviews'],
  [/document\.cookie/, 'document.cookie: no cookies'],
  [/\bserviceWorker\b/, 'serviceWorker: not available in ad webviews'],
  [/window\.open\s*\(/, 'window.open(): the store must open only through the network CTA call'],
  [/location\.(href\s*=[^=]|assign\s*\(|replace\s*\()/, 'location redirect: JS redirects are rejected'],
  [/window\.location\s*=[^=]/, 'location redirect: JS redirects are rejected'],
  [/\beval\s*\(/, 'eval(): may be blocked by a container CSP'],
  [/new\s+Function\s*\(/, 'new Function(): may be blocked by a container CSP'],
  [/\bimport\s*\(/, 'dynamic import(): loads a second file at run time'],
];

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--network');
const netName = opt('network');
if (!file || !netName || !NETWORKS[netName]) {
  console.error(`usage: node check-playable.mjs <build.html|build.zip> --network <${Object.keys(NETWORKS).join('|')}> [--strict] [--json]`);
  process.exit(2);
}
if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
  console.error(`check-playable: not a file: ${file}`);
  process.exit(2);
}
const spec = NETWORKS[netName];
const findings = [];
const error = (rule, message) => findings.push({ level: 'error', rule, message });
const warn = (rule, message) => findings.push({ level: 'warning', rule, message });
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

// ---------- zip reader (stored + deflate, no zip64) ----------
function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a ZIP file (no end-of-central-directory record)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('corrupt ZIP central directory');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen).replace(/\\/g, '/');
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    entries.push({
      name,
      size,
      data() {
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const raw = buf.subarray(start, start + compSize);
        if (method === 0) return raw;
        if (method === 8) return zlib.inflateRawSync(raw);
        throw new Error(`unsupported ZIP compression method ${method} for ${name}`);
      },
    });
  }
  return entries;
}

// ---------- load ----------
const bytes = fs.readFileSync(file);
const isZip = bytes.length > 4 && bytes.readUInt32LE(0) === 0x04034b50;
const kind = isZip ? 'zip' : 'html';
const base = path.basename(file).replace(/\.(zip|html?)$/i, '');
const report = { file: path.resolve(file), network: netName, kind, bytes: bytes.length, files: 1 };

if (!spec.kind.includes(kind)) {
  error('package-kind', `${netName} takes ${spec.kind.join(' or ')}, got ${kind}`);
}

let html = '';
let entryName = path.basename(file);
/** name -> text, for every other text file a ZIP ships (js, css) */
const sideFiles = new Map();
let zipNames = null;

if (isZip) {
  let entries = [];
  try {
    entries = readZip(bytes);
  } catch (e) {
    error('zip', e.message);
  }
  zipNames = new Set(entries.map((e) => e.name));
  report.files = entries.length;
  const junk = entries.filter((e) => /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$)/.test(e.name));
  if (junk.length) warn('zip-junk', `ZIP holds OS junk files: ${junk.slice(0, 3).map((e) => e.name).join(', ')}`);
  if (spec.zipCap && bytes.length >= spec.zipCap) error('size', `ZIP is ${kb(bytes.length)}, limit ${kb(spec.zipCap)}`);
  else if (spec.zipCap && bytes.length > spec.zipCap * 0.95) warn('size', `ZIP is ${kb(bytes.length)}, within 5% of the ${kb(spec.zipCap)} limit`);
  if (spec.maxFiles && entries.length > spec.maxFiles) error('file-count', `${entries.length} files, limit ${spec.maxFiles}`);

  let entry = null;
  if (netName === 'mintegral') {
    entry = entries.find((e) => e.name === `${base}/${base}.html`) ?? entries.find((e) => /\.html?$/i.test(e.name));
    if (!entry) error('entry', 'ZIP holds no .html file');
    else if (entry.name !== `${base}/${base}.html`) {
      warn('mintegral-layout', `third-party reports of the Mindworks guideline expect ${base}.zip > ${base}/${base}.html; found ${entry.name} (not confirmed, see networks.md)`);
    }
  } else {
    const want = spec.entry ?? 'index.html';
    entry = entries.find((e) => e.name === want);
    if (!entry) {
      const nested = entries.find((e) => e.name.endsWith(`/${want}`));
      // spec.entry is unset when the network takes no ZIP at all: package-kind already reported it.
      if (spec.entry) error('entry', nested ? `${want} must be at the ZIP root, found ${nested.name} (zip the files, not the folder)` : `ZIP holds no ${want} at its root`);
      entry = nested ?? entries.find((e) => /\.html?$/i.test(e.name)) ?? null;
    }
  }
  if (netName === 'tiktok') {
    const cfg = entries.find((e) => e.name === 'config.json');
    if (!cfg) error('tiktok-config', 'ZIP needs config.json at its root, next to index.html');
    else {
      try {
        const json = JSON.parse(cfg.data().toString('utf8'));
        const key = ['playable_orientation', 'Playable_orientation'].find((k) => k in json);
        if (!key) error('tiktok-config', 'config.json needs "playable_orientation": 0 | 1 | 2');
        else if (![0, 1, 2].includes(json[key])) error('tiktok-config', `config.json ${key} must be the number 0, 1 or 2, got ${JSON.stringify(json[key])}`);
        else report.orientation = json[key];
      } catch (e) {
        error('tiktok-config', `config.json is not valid JSON (${e.message}); a trailing comma is a common cause`);
      }
    }
  }
  if (entry) {
    entryName = entry.name;
    html = entry.data().toString('utf8');
    report.entryBytes = entry.size;
    if (spec.htmlCap && entry.size > spec.htmlCap) error('size', `${entry.name} is ${kb(entry.size)}, limit ${kb(spec.htmlCap)} for the HTML file`);
    else if (spec.htmlCap && entry.size > spec.htmlCap * 0.95) warn('size', `${entry.name} is ${kb(entry.size)}, within 5% of the ${kb(spec.htmlCap)} limit`);
  }
  for (const e of entries) {
    if (e !== entry && /\.(js|mjs|css)$/i.test(e.name)) sideFiles.set(e.name, e.data().toString('utf8'));
  }
} else {
  html = bytes.toString('utf8');
  report.entryBytes = bytes.length;
  if (spec.htmlCap && bytes.length > spec.htmlCap) error('size', `HTML is ${kb(bytes.length)}, limit ${kb(spec.htmlCap)}`);
  else if (spec.htmlCap && bytes.length > spec.htmlCap * 0.95) warn('size', `HTML is ${kb(bytes.length)}, within 5% of the ${kb(spec.htmlCap)} limit`);
  if (netName === 'mintegral') {
    warn('mintegral-layout', 'Mintegral help center lists a single HTML; third-party reports of the Mindworks guideline expect a ZIP with matching names. Confirm in the Mindworks test tool (see networks.md)');
  }
}

// ---------- analyze ----------
if (html) {
  if (!/<html[\s>]/i.test(html) && !/<!doctype html/i.test(html)) warn('html', `${entryName} does not look like an HTML document`);

  // Inline data URIs are assets, not references. Drop them so the scans stay fast and exact.
  const text = html.replace(/data:[a-z0-9.+/-]+(;[a-z0-9=-]+)*;base64,[A-Za-z0-9+/=]+/gi, 'data:,');

  const scripts = [];
  const styles = [];
  const markup = text
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (m, attrs, body, index) => {
      scripts.push({ attrs, body, index });
      return `<script${attrs}></script>`;
    })
    .replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (m, body) => {
      styles.push(body);
      return '';
    })
    .replace(/<!--[\s\S]*?-->/g, '');

  const isAbsolute = (u) => /^(https?:)?\/\//i.test(u);
  const isInert = (u) => u === '' || /^(data:|blob:|#|about:blank|javascript:void)/i.test(u);
  const allowed = (u) => spec.external.includes(u) || (netName === 'google' && GOOGLE_HOSTED.test(u));
  const inZip = (u) => zipNames && zipNames.has(path.posix.normalize(path.posix.join(path.posix.dirname(entryName), u.split(/[?#]/)[0])));

  const refs = [];
  for (const m of markup.matchAll(/<([a-z][a-z0-9]*)\b[^>]*?\b(src|href|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    refs.push({ tag: m[1].toLowerCase(), url: (m[3] ?? m[4] ?? m[5] ?? '').trim() });
  }
  const cssText = styles.join('\n') + [...sideFiles].filter(([n]) => /\.css$/i.test(n)).map(([, t]) => t).join('\n');
  for (const m of cssText.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi)) {
    refs.push({ tag: 'css url()', url: (m[1] ?? m[2] ?? m[3] ?? '').trim() });
  }
  if (/@import\b/i.test(cssText)) error('external', 'CSS @import loads a second file; inline the CSS');

  for (const { tag, url } of refs) {
    if (isInert(url)) continue;
    if (isAbsolute(url)) {
      if (!allowed(url)) error('external', `<${tag}> loads ${url}: everything must ship inside the package`);
      else if (GOOGLE_HOSTED.test(url)) warn('external', `<${tag}> loads ${url}: allowed by Google only; inline it to share the build with other networks`);
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
      error('external', `<${tag}> uses ${url}: no deep links or custom schemes`);
    } else if (!isZip) {
      error('not-inlined', `<${tag}> references the file ${url}: a single-HTML build must inline every asset`);
    } else if (!inZip(url)) {
      error('missing-file', `<${tag}> references ${url}, which is not in the ZIP`);
    }
  }

  const js = scripts.map((s) => s.body).join('\n;\n') + [...sideFiles].filter(([n]) => /\.m?js$/i.test(n)).map(([, t]) => `\n;\n${t}`).join('');
  report.jsBytes = Buffer.byteLength(js);

  // CTA wiring
  const missing = spec.cta.filter((re) => !re.test(js));
  if (missing.length) error('cta', `no ${netName} CTA call in the code (missing: ${missing.map((r) => r.source).join(', ')})`);
  if (spec.noMraid && refs.some((r) => /mraid\.js/i.test(r.url))) error('mraid', `${netName} does not accept the mraid.js format`);

  // Which network does the build say it is? The exporter writes window.__PLAYABLE_NETWORK__ in <head>.
  // A shared bundle carries every network's call names, so the CTA check above cannot tell builds apart.
  const marker = text.match(/__PLAYABLE_NETWORK__\s*=\s*["']([a-z]+)["']/);
  report.marker = marker ? marker[1] : null;
  if (!marker) warn('network-marker', `no window.__PLAYABLE_NETWORK__="${netName}" tag in the page: cannot confirm this file is the ${netName} build`);
  else if (marker[1] !== netName) error('network-marker', `this file is the "${marker[1]}" build (window.__PLAYABLE_NETWORK__), not ${netName}`);
  const STORE_URL = /apps\.apple\.com|itunes\.apple\.com|play\.google\.com|market:\/\//;
  if (spec.storeUrl && !STORE_URL.test(js)) {
    warn('store-url', 'no App Store or Google Play URL in the code: mraid.open() needs the store URL');
  }
  if (!spec.storeUrl) {
    // These networks take the destination from the campaign and exit only through their own API.
    // Meta's review rejects "redirect code to external link" and TikTok bans JS redirects, so a
    // store link or an open() call left in the bundle (dead code of another network) can fail review.
    // Build one bundle per network (assets/adapter.ts, __PLAYABLE_BUILD__) to drop them.
    const store = js.match(STORE_URL);
    if (store) error('store-url', `the code holds a store link (${store[0]}): ${netName} opens the campaign's destination; build this network's own bundle`);
    // Also the down-levelled optional call: (t=host.open)==null||t.call(host, url).
    const open = js.match(/[\w$\]\)]\s*\.\s*open\s*(?:\?\.\s*)?\(|[\w$\]\)]\s*\.\s*open\s*\)\s*[!=]==?\s*null/);
    if (open) error('open-call', `the code calls .open ("${open[0]}"): ${netName} must exit only through its own CTA call; build this network's own bundle`);
  }

  // network-specific markup
  const scriptSrcs = scripts.map((s) => ({ index: s.index, src: (s.attrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i) ?? []).slice(1).find(Boolean) ?? null }));
  if (netName === 'google') {
    const m = markup.match(/<meta\b[^>]*name\s*=\s*["']?ad\.orientation["']?[^>]*>/i);
    if (!m) error('google-orientation', 'missing <meta name="ad.orientation" content="portrait|landscape|portrait,landscape">');
    else if (!/content\s*=\s*["']?(portrait,landscape|landscape,portrait|portrait|landscape)["']?/i.test(m[0])) error('google-orientation', `unexpected ad.orientation tag: ${m[0]}`);
    if (!scriptSrcs.some((s) => s.src === EXITAPI)) error('google-exitapi', `the code calls ExitApi but the page does not load ${EXITAPI}`);
  }
  if (netName === 'tiktok') {
    const sdk = scriptSrcs.find((s) => s.src === TIKTOK_SDK);
    const wrongCase = scriptSrcs.find((s) => s.src && s.src.toLowerCase() === TIKTOK_SDK.toLowerCase() && s.src !== TIKTOK_SDK);
    if (wrongCase) error('tiktok-sdk', `SDK URL has the wrong letter case (${wrongCase.src}); use ${TIKTOK_SDK}`);
    else if (!sdk) error('tiktok-sdk', `the page must load TikTok's playable SDK: ${TIKTOK_SDK}`);
    else {
      const bodyAt = text.search(/<body[\s>]/i);
      const earlier = scriptSrcs.filter((s) => s !== sdk && s.index > bodyAt && s.index < sdk.index);
      if (bodyAt < 0 || sdk.index < bodyAt) warn('tiktok-sdk', 'TikTok documents the SDK tag at the bottom of <body>, before your own JS; it is in <head> here');
      else if (earlier.length) warn('tiktok-sdk', 'TikTok documents the SDK tag before your own JS in <body>; another <script> comes first');
    }
  }

  // markup hygiene
  if (!/<meta\b[^>]*name\s*=\s*["']?viewport/i.test(markup)) warn('viewport', 'no <meta name="viewport">: the layout will not fit phone screens');
  if (/<audio\b[^>]*\bautoplay\b/i.test(markup)) error('autoplay', '<audio autoplay>: sound may start only after the first touch');
  if (/<video\b[^>]*\bautoplay\b/i.test(markup) && !/<video\b[^>]*\bmuted\b/i.test(markup)) error('autoplay', '<video autoplay> without muted: sound may start only after the first touch');
  if (/<a\b[^>]*\bhref\s*=\s*["']?(https?:)?\/\//i.test(markup)) error('external', '<a href> to a web address: leave the ad only through the network CTA call');
  if (/sourceMappingURL=/.test(js)) warn('sourcemap', 'sourceMappingURL comment left in the build');

  // suspicious JS
  for (const [re, why] of SUSPECT) {
    const m = js.match(re);
    if (!m) continue;
    const at = Math.max(0, m.index - 30);
    warn('suspect-js', `${why}  [...${js.slice(at, m.index + 40).replace(/\s+/g, ' ')}...]`);
  }
  const hosts = new Set();
  for (const m of js.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})(?=[/"'`?\s:)]|$)/gi)) {
    const h = m[1].toLowerCase();
    if (/(^|\.)w3\.org$/.test(h) || /^(apps|itunes)\.apple\.com$|^play\.google\.com$/.test(h)) continue;
    if (spec.external.some((u) => u.includes(h))) continue;
    hosts.add(h);
  }
  if (hosts.size) warn('url-in-js', `web addresses in the code (check none is requested at run time): ${[...hosts].slice(0, 8).join(', ')}${hosts.size > 8 ? ', ...' : ''}`);
}

// ---------- report ----------
const errors = findings.filter((f) => f.level === 'error');
const warnings = findings.filter((f) => f.level === 'warning');
const failed = errors.length > 0 || (flag('strict') && warnings.length > 0);
if (flag('json')) {
  console.log(JSON.stringify({ ...report, ok: !failed, errors: errors.length, warnings: warnings.length, findings }, null, 2));
} else {
  console.log(`${netName}  ${path.basename(file)}  ${kind}  ${kb(bytes.length)}${isZip ? `  ${report.files} files, entry ${entryName} ${kb(report.entryBytes ?? 0)}` : ''}`);
  for (const f of errors) console.log(`  ERROR    [${f.rule}] ${f.message}`);
  for (const f of warnings) console.log(`  WARNING  [${f.rule}] ${f.message}`);
  console.log(failed ? `FAIL  ${errors.length} error(s), ${warnings.length} warning(s)` : `OK  0 errors, ${warnings.length} warning(s)  (static check only: run QA and the network's preview tool)`);
}
process.exit(failed ? 1 : 0);
