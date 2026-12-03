import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? join(web, '..', 'results', 'redesign', 'after');
mkdirSync(out, { recursive: true });
const server = process.env.LINKMAP_URL ? null : await serve([['/', join(web, 'dist')]]);
const base = process.env.LINKMAP_URL ?? `http://127.0.0.1:${server.address().port}`;
const routes = [['home', '/'], ['memo02873779', '/screen/02873779'], ['how', '/how-it-works']];
const browser = await chromium.launch();
const errors = [];
for (const width of [390, 1280]) {
  for (const [name, path] of routes) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.on('pageerror', (error) => errors.push(`${name} ${width}: ${error.message}`));
    await page.goto(`${base}${path}`);
    if (path.startsWith('/screen/')) await page.waitForSelector('[data-testid="company-number"]', { timeout: 120000 });
    await page.waitForTimeout(2200);
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    await page.screenshot({ path: join(out, `${name}_${width}.png`), fullPage: true });
    console.log(`${name} ${width} overflow=${overflow}`);
    await page.close();
  }
}
console.log(errors.length ? errors.join('\n') : 'no page errors');
await browser.close();
server?.close();
