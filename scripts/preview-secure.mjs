// Serves dist/ locally with the exact response headers from vercel.json and SPA fallback.
// Use it to confirm the Content-Security-Policy does not break the app before deploying.
// Usage: node scripts/preview-secure.mjs [dir] [port]
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'dist');
const port = Number(process.argv[3] ?? 4173);
const rules = JSON.parse(readFileSync('vercel.json', 'utf8')).headers;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.csv': 'text/csv', '.json': 'application/json' };

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!file.startsWith(root + sep) && file !== root) { res.writeHead(403).end('Forbidden'); return; }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html');
  for (const rule of rules) {
    const re = new RegExp('^' + rule.source.replace('(.*)', '.*') + '$');
    if (re.test(url.pathname)) for (const h of rule.headers) res.setHeader(h.key, h.value);
  }
  res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
  res.end(readFileSync(file));
}).listen(port, () => console.log(`Serving ${root} with vercel.json headers on http://localhost:${port}`));
