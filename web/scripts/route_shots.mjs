import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? '/tmp/linkmap-shots';
const only = process.argv[3];
mkdirSync(out, { recursive: true });
const server = process.env.LINKMAP_URL ? null : await serve([['/', process.env.LINKMAP_DIST ?? join(web, 'dist')]]);
const base = process.env.LINKMAP_URL ?? `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const routes = [
  ['home', '/'],
  ['screen', '/screen'],
  ['memo', '/screen/01544410'],
  ['chain', '/screen/07387595'],
  ['portfolio', '/portfolio'],
  ['what-if', '/what-if'],
  ['how', '/how-it-works'],
  ['open-in', '/how-it-works#open-in'],
  ['results', '/results'],
].filter(([name]) => !only || only.split(',').includes(name));
const errors = [];
for (const width of [390, 1280]) {
  for (const [name, path] of routes) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.on('pageerror', (error) => errors.push(`${name} ${width}: ${error.message}`));
    await page.goto(`${base}${path}`);
    if (path.startsWith('/screen/')) await page.waitForSelector('[data-testid="company-number"]', { timeout: 120000 });
    else await page.waitForTimeout(600);
    await page.waitForTimeout(500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    await page.screenshot({ path: join(out, `${name}_${width}.png`), fullPage: true });
    console.log(`${name} ${width} overflow=${overflow}`);
    await page.close();
  }
}
console.log(errors.length ? errors.join('\n') : 'no page errors');
await browser.close();
server?.close();
