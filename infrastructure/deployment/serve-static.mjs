#!/usr/bin/env node
// Tiny static server used to test a built app locally with the SAME headers a real host would send.
// Usage: node serve-static.mjs <dist-folder> <port>   (reads <dist>/_headers, falls back to index.html for app routes)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
const [dist, port] = [path.resolve(process.argv[2]), Number(process.argv[3])];
const rules = []; let cur = null;
for (const line of fs.readFileSync(path.join(dist, '_headers'), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (!line.startsWith(' ')) { cur = { pattern: line.trim(), headers: {} }; rules.push(cur); } else { const i = line.indexOf(':'); cur.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
}
const match = (p, url) => p === '/*' || p === url || (p.endsWith('/*') && url.startsWith(p.slice(0, -1)));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.xml': 'application/xml', '.json': 'application/json' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x').pathname; let file = path.join(dist, path.normalize(url).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.extname(url) ? '' : path.join(dist, 'index.html');
  const served = file ? '/' + path.relative(dist, file).split(path.sep).join('/') : url;
  const headers = {}; for (const r of rules) if (match(r.pattern, served === '/index.html' && !path.extname(url) ? '/index.html' : served)) Object.assign(headers, r.headers);
  if (!file) { // multi-page site: show its own 404.html when it has one
    const nf = path.join(dist, '404.html');
    if (fs.existsSync(nf) && !path.extname(url)) { res.writeHead(404, { ...headers, 'Content-Type': types['.html'] }); return fs.createReadStream(nf).pipe(res); }
    res.writeHead(404, headers); return res.end('Not found');
  }
  res.writeHead(200, { ...headers, 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`serving ${dist} on ${port}`));
