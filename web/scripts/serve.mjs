import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createGzip } from 'node:zlib';

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.json': 'application/json', '.gz': 'application/gzip', '.rl': 'application/octet-stream', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml', '.woff2': 'font/woff2',
};

export function serve(mounts, port = 0) {
  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    for (const [prefix, directory] of mounts) {
      if (!pathname.startsWith(prefix)) continue;
      const relative = normalize(pathname.slice(prefix.length)).replace(/^(\.\.[/\\])+/, '');
      let file = join(directory, relative);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!existsSync(file)) continue;
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      if (process.env.LINKMAP_GZIP && /text|javascript|json|svg|xml|wasm/.test(type) && /gzip/.test(request.headers['accept-encoding'] ?? '')) {
        response.writeHead(200, { 'content-type': type, 'content-encoding': 'gzip' });
        createReadStream(file).pipe(createGzip()).pipe(response);
        return;
      }
      response.writeHead(200, { 'content-type': type, 'content-length': statSync(file).size });
      createReadStream(file).pipe(response);
      return;
    }
    const spa = mounts.find(([prefix]) => prefix === '/');
    const fallback = spa && !extname(pathname) ? join(spa[1], 'index.html') : null;
    if (fallback && existsSync(fallback)) {
      response.writeHead(200, { 'content-type': 'text/html', 'content-length': statSync(fallback).size });
      createReadStream(fallback).pipe(response);
      return;
    }
    response.writeHead(404).end('not found');
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { fileURLToPath } = await import('node:url');
  const dist = join(fileURLToPath(new URL('..', import.meta.url)), 'dist');
  const server = await serve([['/', dist]], Number(process.argv[2] ?? 4173));
  console.log(`http://127.0.0.1:${server.address().port}/`);
}
