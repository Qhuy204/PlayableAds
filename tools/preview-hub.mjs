#!/usr/bin/env node
/**
 * Preview hub: one page that lists the playables and opens each one, for review on a phone
 * (through a tunnel) or on a desktop (in a phone-sized frame).
 *   node tools/preview-hub.mjs [port]          default 5190 (playable.qhuy204.id.vn points here)
 *   cloudflared tunnel run   (named tunnel in ~/.cloudflared/config.yml)
 * Routes: /                   the list
 *         /view/<slug>        viewer (phone frame on desktop, full screen on a phone)
 *         /p/<slug>/...       files of playables/<slug>/dist (index.html is the preview build)
 *         /thumb/<slug>.png   a QA screenshot of the playable
 * Builds are read from disk on every request: rebuild and reload, no restart.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const port = Number(process.argv[2] || process.env.PORT || 5190);

const PLAYABLES = [
  { slug: 'shimeji-mystery-egg', title: 'Shimeji Mystery Egg', note: 'Bản gốc 3D: đập trứng, nở nhân vật', thumb: 'qa/shots/m4/01_opening.png' },
  { slug: 'mooshi-kitten-dance', title: 'Mooshi: Kitten Dance', note: 'Nở ra video 3 mèo nhảy', thumb: 'qa/shots/m4/20_install_end_card.png' },
  { slug: 'mooshi-kitten-scream', title: 'Mooshi: Kitten Scream', note: 'Nở ra video mèo hét', thumb: 'qa/shots/m4/20_install_end_card.png' },
  { slug: 'mooshi-scuba-cat', title: 'Mooshi: Scuba Cat', note: 'Nở ra video mèo lặn nhảy', thumb: 'qa/shots/m4/20_install_end_card.png' },
];
/**
 * The meme playables: one entry per variant of playables/mooshi-meme (dist/variants.json, read on
 * every request so a rebuild shows up without a restart). pkg is the playable folder, dist its build.
 */
const MEME_TITLES = { 'scream-marmot': 'Marmot hét', 'cat-clapping': 'Mèo vỗ tay', 'empty-bowl': 'Mèo bát trống', 'kitten-squad': 'Hội mèo con', 'cat-dance-crew': 'Mèo nhảy', 'dancing-dog': 'Chó nhảy' };
function memeEntries() {
  const file = path.join(root, 'playables/mooshi-meme/dist/variants.json');
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')).map((v) => {
    const shot = [`qa/shots/${v.id}/20_install_end_card.png`, 'qa/shots/v01/01_opening.png'].find((f) => fs.existsSync(path.join(root, 'playables/mooshi-meme', f)));
    return { slug: `mooshi-meme-${v.id}`, pkg: 'mooshi-meme', dist: `mooshi-meme/dist/${v.id}`, title: `Mooshi Meme ${v.id.toUpperCase()}`,
      note: `Búa: ${MEME_TITLES[v.memes.hammer] ?? v.memes.hammer} · Đũa: ${MEME_TITLES[v.memes.wand] ?? v.memes.wand} · Lông vũ: ${MEME_TITLES[v.memes.feather] ?? v.memes.feather}`,
      thumb: shot ?? 'qa/shots/v01/01_opening.png' };
  });
}
function petEntries() {
  const pkg = 'shimeji-mystery-egg';
  const file = path.join(root, 'playables', pkg, 'dist/pets/variants.json');
  if (!fs.existsSync(file)) return [];
  const tools = { hammer: 'Búa', wand: 'Đũa', feather: 'Lông vũ' };
  return JSON.parse(fs.readFileSync(file, 'utf8')).map((variant) => {
    const dist = `${pkg}/dist/pets/${variant.slug}`;
    const shot = `qa/shots/pets/${variant.slug}.png`;
    return { slug: `shimeji-egg-${variant.slug}`, pkg, dist, title: `Shimeji Mystery Egg ${variant.slug.toUpperCase()}`,
      note: Object.entries(tools).map(([tool, label]) => `${label}: ${variant.pets[tool].name}`).join(' · '),
      thumb: fs.existsSync(path.join(root, 'playables', pkg, shot)) ? shot : 'qa/shots/m4/01_opening.png' };
  });
}
const all = () => [...PLAYABLES, ...memeEntries(), ...petEntries()];
const find = (slug) => all().find((p) => p.slug === slug);
const distOf = (p) => path.join(root, 'playables', p.dist ?? `${p.slug}/dist`);
const thumbOf = (p) => path.join(root, 'playables', p.pkg ?? p.slug, p.thumb);

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.zip': 'application/zip' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const kb = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;

/** Gzip text responses (a 2-3 MB inline build loads much faster through a tunnel), cached by mtime. */
const gz = new Map();
function send(req, res, status, type, body, mtime) {
  const head = { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  const text = /^(text|application\/(json|javascript))/.test(type) || type.includes('svg');
  if (text && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && body.length > 1024) {
    const key = mtime ? `${mtime}:${body.length}` : null;
    let z = key && gz.get(key);
    if (!z) { z = zlib.gzipSync(body, { level: 6 }); if (key) gz.set(key, z); }
    res.writeHead(status, { ...head, 'content-encoding': 'gzip', 'content-length': z.length, vary: 'accept-encoding' });
    res.end(req.method === 'HEAD' ? undefined : z);
    return;
  }
  res.writeHead(status, { ...head, 'content-length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function sendFile(req, res, file) {
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return notFound(req, res);
  const st = fs.statSync(file);
  send(req, res, 200, types[path.extname(file).toLowerCase()] || 'application/octet-stream', fs.readFileSync(file), `${file}:${st.mtimeMs}`);
}
const notFound = (req, res) => send(req, res, 404, 'text/plain; charset=utf-8', Buffer.from('not found'));

function info(p) {
  const dist = distOf(p);
  const html = path.join(dist, 'index.html');
  const st = fs.existsSync(html) ? fs.statSync(html) : null;
  const zips = fs.existsSync(dist) ? fs.readdirSync(dist, { withFileTypes: true }).filter((d) => d.isDirectory())
    .flatMap((d) => fs.readdirSync(path.join(dist, d.name)).filter((f) => f.endsWith('.zip')).map((f) => ({ net: d.name, file: `${d.name}/${f}`, size: fs.statSync(path.join(dist, d.name, f)).size }))) : [];
  return { ...p, built: st ? st.mtime : null, size: st ? st.size : 0, zips };
}

const CSS = `
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#16121f;color:#eee8f7}
a{color:inherit}
.wrap{max-width:1080px;margin:0 auto;padding:28px 18px 48px}
h1{font-size:24px;margin:0 0 4px}p.lead{margin:0 0 22px;color:#b8aecb}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:16px}
.card{background:#231c31;border:1px solid #352b49;border-radius:16px;overflow:hidden;display:flex;flex-direction:column}
.card a.open{display:block;text-decoration:none}
.thumb{aspect-ratio:9/16;max-height:380px;width:100%;object-fit:cover;object-position:top;background:#0f0c16;display:block}
.body{padding:12px 14px 14px;display:flex;flex-direction:column;gap:6px;flex:1}
.title{font-weight:700;font-size:16px}.note{color:#b8aecb;font-size:13px}
.meta{color:#8d83a1;font-size:12px}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;padding-top:6px}
.btn{display:inline-block;padding:8px 12px;border-radius:10px;background:#7c4dff;color:#fff;text-decoration:none;font-weight:600;font-size:13px}
.btn.alt{background:#2f2642;color:#ddd3ef}
.missing{padding:40px 14px;text-align:center;color:#8d83a1}
`;

function listPage() {
  const cards = all().map(info).map((p) => `
  <div class="card">
    <a class="open" href="/view/${p.slug}">${fs.existsSync(thumbOf(p)) ? `<img class="thumb" src="/thumb/${p.slug}.png" alt="" loading="lazy">` : `<div class="thumb missing">no screenshot</div>`}</a>
    <div class="body">
      <div class="title">${esc(p.title)}</div>
      <div class="note">${esc(p.note)}</div>
      <div class="meta">${p.built ? `build ${p.built.toLocaleString('vi-VN')} · ${kb(p.size)}` : 'chưa build'}</div>
      <div class="row">
        ${p.built ? `<a class="btn" href="/view/${p.slug}">Chơi thử</a><a class="btn alt" href="/p/${p.slug}/index.html" target="_blank">Toàn màn hình</a>` : ''}
        ${p.zips.map((z) => `<a class="btn alt" href="/p/${p.slug}/${z.file}" download>${esc(z.net)} zip · ${kb(z.size)}</a>`).join('')}
      </div>
    </div>
  </div>`).join('');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Playable Ads preview</title><style>${CSS}</style></head><body><div class="wrap">
<h1>Playable Ads preview</h1><p class="lead">Bấm vào một playable để chơi thử. Trên điện thoại nó mở toàn màn hình, trên máy tính nó nằm trong khung điện thoại.</p>
<div class="grid">${cards}</div></div></body></html>`;
}

function viewPage(p) {
  const src = `/p/${p.slug}/index.html`;
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>${esc(p.title)}</title><style>
html,body{margin:0;height:100%;background:#16121f;color:#eee8f7;font:14px system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden;overscroll-behavior:none}
.stage,iframe{touch-action:none}
.bar{position:fixed;top:0;left:0;right:0;height:44px;display:flex;align-items:center;gap:10px;padding:0 12px;background:#231c31;border-bottom:1px solid #352b49;z-index:2}
.bar a,.bar button{color:#eee8f7;background:#2f2642;border:0;border-radius:8px;padding:6px 10px;font:inherit;text-decoration:none;cursor:pointer}
.bar .t{font-weight:700;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stage{position:fixed;top:44px;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center}
iframe{border:0;display:block;background:#000;width:390px;height:844px;max-height:calc(100% - 24px);border-radius:28px;box-shadow:0 0 0 10px #0b0910,0 20px 60px rgba(0,0,0,.6)}
@media (max-width:600px),(pointer:coarse){
  .bar{height:38px;padding:0 8px;background:rgba(22,18,31,.85)} .bar .t{font-size:13px}
  .stage{top:38px} iframe{width:100%;height:100%;max-height:none;border-radius:0;box-shadow:none}
}
</style></head><body>
<div class="bar"><a href="/">← Danh sách</a><span class="t">${esc(p.title)}</span><button onclick="document.querySelector('iframe').src='${src}?r='+Date.now()">Chơi lại</button><a href="${src}" target="_blank">Mở riêng</a></div>
<div class="stage"><iframe src="${src}" allow="autoplay; fullscreen" title="${esc(p.title)}"></iframe></div>
</body></html>`;
}

http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { return notFound(req, res); }
  if (url === '/' || url === '/index.html') return send(req, res, 200, 'text/html; charset=utf-8', Buffer.from(listPage()));
  let m = /^\/view\/([\w-]+)\/?$/.exec(url);
  if (m && find(m[1])) return send(req, res, 200, 'text/html; charset=utf-8', Buffer.from(viewPage(find(m[1]))));
  m = /^\/thumb\/([\w-]+)\.png$/.exec(url);
  if (m && find(m[1])) return sendFile(req, res, thumbOf(find(m[1])));
  m = /^\/p\/([\w-]+)\/(.*)$/.exec(url);
  if (m && find(m[1])) {
    const dist = distOf(find(m[1]));
    const file = path.join(dist, m[2] || 'index.html');
    if (!file.startsWith(dist + path.sep) && file !== dist) return notFound(req, res);
    return sendFile(req, res, file);
  }
  notFound(req, res);
}).listen(port, '127.0.0.1', () => console.log(`preview hub: http://localhost:${port}/`));
