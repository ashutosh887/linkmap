import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const [numbersFile, outFile] = process.argv.slice(2);
const numbers = readFileSync(numbersFile, 'utf8').split('\n').filter(Boolean);
const server = await serve([['/', process.env.LINKMAP_DIST ?? join(web, 'dist')]]);
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(`${base}lv`);
await page.waitForFunction(() => window.__linkmap?.lvMemoFor, null, { timeout: 60000 });
const results = [];
for (const number of numbers) {
  const memo = await page.evaluate((value) => window.__linkmap.lvMemoFor(value).catch((error) => ({ number: value, found: false, failed: String(error.message) })), number);
  results.push(memo);
}
await page.fill('#lv-query', 'sahin');
await page.press('#lv-query', 'Enter');
await page.waitForSelector('[data-testid="lv-hits"]', { timeout: 60000 });
const hits = await page.$$eval('[data-testid="lv-hits"] li', (items) => items.map((item) => item.textContent));
await page.goto(`${base}lv/40103836713`);
await page.waitForSelector('[data-testid="lv-memo"]', { timeout: 60000 });
const ofacText = await page.textContent('[data-testid="lv-ofac"]');
writeFileSync(outFile, JSON.stringify({ base, errors, results, hits, ofacText }));
await browser.close();
server.close();
