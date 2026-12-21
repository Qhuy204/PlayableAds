import { execFileSync } from 'node:child_process';
import { createReadStream, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../dist/video-board');
mkdirSync(root,{recursive:true});
const catalog = JSON.parse(execFileSync('python', [resolve(import.meta.dirname, 'studio.py'), 'catalog']));
const html = readFileSync(resolve(import.meta.dirname, 'review.html'));
const port = Number(process.argv[2] || 8794);
createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.url === '/') {
    res.writeHead(200, {'Content-Type':'text/html;charset=utf-8'}).end(html);
    return;
  }
  try {
    if (req.url === '/index') {
      const videos = readdirSync(root).filter(f => /-(board|cut)\.json$/.test(f))
        .map(f => JSON.parse(readFileSync(resolve(root, f), 'utf8')));
      res.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify({videos,catalog}));
      return;
    }
    const file = decodeURIComponent(req.url.slice(1));
    if (!/^[\p{L}\p{N}_-]+\.(mp4|jpg)$/u.test(file)) throw Error();
    const path = resolve(root, file);
    const {size} = statSync(path);
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    const start = range ? Number(range[1]) : 0;
    const end = Math.min(size - 1, Number(range?.[2] || size - 1));
    if (start > end) return res.writeHead(416).end();
    if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.writeHead(range ? 206 : 200, {
      'Content-Type':file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg',
      'Accept-Ranges':'bytes', 'Content-Length':end-start+1
    });
    createReadStream(path,{start,end}).on('error',()=>res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port,'127.0.0.1',()=>console.log(`http://127.0.0.1:${port}`));
