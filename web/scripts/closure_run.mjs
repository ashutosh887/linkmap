import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const [numbersFile, outFile, remote] = process.argv.slice(2);
const numbers = readFileSync(numbersFile, 'utf8').split('\n').filter(Boolean);
const server = remote ? null : await serve([['/', process.env.LINKMAP_DIST ?? join(web, 'dist')]]);
const base = remote ?? `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));

const navigated = Date.now();
await page.goto(`${base}screen/${numbers[0]}`);
await page.waitForFunction(() => window.__linkmap?.firstMemoMs || window.__linkmap?.error, null, { timeout: 120000 });
const first = await page.evaluate(() => ({ error: window.__linkmap.error, firstMemoMs: window.__linkmap.firstMemoMs, load: window.__linkmap.load, pulled: window.__linkmap.lastPulled, wallMs: 0 }));
first.wallMs = Date.now() - navigated;
const results = [];
for (const number of numbers) {
  const started = Date.now();
  const memo = await page.evaluate((value) => window.__linkmap.memoFor(value).catch((error) => ({ number: value, found: false, failed: String(error.message) })), number);
  memo.wallMs = Date.now() - started;
  results.push(memo);
}
const searches = [];
for (const text of ['bank saderat', 'tesco', 'willett hotel', 'saderat', 'bank saderat', 'xyzzyq', 'ab']) {
  const started = Date.now();
  const found = await page.evaluate((value) => window.__linkmap.searchFor(value), text);
  searches.push({ text, mode: found.mode, hits: found.rows.length, total: found.total ?? null, chunks: found.chunks ?? null, wallMs: Date.now() - started, first: found.rows[0] ?? null });
}
writeFileSync(outFile, JSON.stringify({ base, first, errors, results, searches }));
await browser.close();
server?.close();
