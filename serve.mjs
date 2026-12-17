// Kucuk statik sunucu (yalnizca yerel, 127.0.0.1). Freighter file:// uzerinde calismaz, bu yuzden gerekli.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 5173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const allowedTop = ['web', 'sim'];

http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') { res.writeHead(302, { Location: '/web/' }); return res.end(); }
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(root, p));
    const rel = file.slice(root.length).split(sep);
    // sadece web/ ve sim/ altini sun; node_modules, src ve kok dosyalar gizli
    if (!file.startsWith(root) || !allowedTop.includes(rel[0]) || rel.includes('node_modules') || rel[1] === 'src') {
      res.writeHead(404); return res.end('404');
    }
    await stat(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('404'); }
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/web/'));
