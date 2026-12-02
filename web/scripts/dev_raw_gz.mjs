import { createServer as createHttpServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const web = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.argv[2] ?? 5197);
const vite = await createServer({ root: web, server: { middlewareMode: true, hmr: { port: port + 1000 } }, appType: 'spa' });
const server = createHttpServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (pathname.endsWith('.gz')) {
    const file = join(web, 'public', normalize(pathname).replace(/^(\.\.[/\\])+/, ''));
    if (existsSync(file)) {
      response.writeHead(200, { 'content-type': 'application/gzip', 'content-length': statSync(file).size });
      createReadStream(file).pipe(response);
      return;
    }
  }
  vite.middlewares(request, response);
});
server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
