import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const [input, output] = process.argv.slice(2);
const leis = JSON.parse(readFileSync(input, 'utf8'));
const live = process.env.LINKMAP_URL;
const server = live ? null : await serve([['/', join(web, 'dist')]]);
const base = live ?? `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
await page.goto(new URL('/entity', base).href, { waitUntil: 'networkidle' });
await page.waitForFunction(() => Boolean(window.__linkmapGlobal), null, { timeout: 30000 });
const results = [];
for (const lei of leis) {
  const started = Date.now();
  try {
    const memo = await page.evaluate((value) => window.__linkmapGlobal.memoFor(value), lei);
    results.push({ ...memo, wallMs: Date.now() - started });
  } catch (error) {
    results.push({ lei, failed: String(error), wallMs: Date.now() - started });
  }
}
const ui = [];
for (const lei of leis.slice(0, 5)) {
  await page.goto(new URL(`/entity/${lei}`, base).href);
  await page.waitForSelector('[data-testid="global-memo"], [data-testid="global-outside"]', { timeout: 30000 });
  if (!ui.length && process.env.GLOBAL_SHOT) await page.screenshot({ path: process.env.GLOBAL_SHOT, fullPage: true });
  ui.push({ lei, verdicts: await page.$$eval('[data-testid="global-ruling"] [data-regime]', (rows) => rows.map((row) => [row.dataset.regime, row.dataset.verdict])) });
}
writeFileSync(output, JSON.stringify({ base, results, ui, errors }, null, 1));
await browser.close();
server?.close();
