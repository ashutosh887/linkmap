import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../web/node_modules/playwright/index.mjs';
import { serve } from '../web/scripts/serve.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [dist, data, numbersFile, outFile, query, memoNumber, code = 'lv'] = process.argv.slice(2);
const hook = `${code}MemoFor`;
const numbers = readFileSync(numbersFile, 'utf8').split('\n').filter(Boolean);
const server = await serve([[`/${code}/shards/`, join(data, 'shards')], [`/${code}/names/`, join(data, 'names')], ['/', dist]]);
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(`${base}${code}`);
await page.waitForFunction((name) => window.__linkmap?.[name], hook, { timeout: 60000 });
const results = [];
for (const number of numbers) {
  results.push(await page.evaluate(([value, name]) => window.__linkmap[name](value).catch((error) => ({ number: value, found: false, failed: String(error.message) })), [number, hook]));
}
let hits = [];
try {
  await page.fill(`#${code}-query`, query);
  await page.press(`#${code}-query`, 'Enter');
  await page.waitForSelector(`[data-testid="${code}-hits"]`, { timeout: 60000 });
  hits = await page.$$eval(`[data-testid="${code}-hits"] li`, (items) => items.map((item) => item.textContent));
} catch (error) {
  errors.push(`search: ${error.message}`);
}
let memoText = '';
try {
  await page.goto(`${base}${code}/${memoNumber}`);
  await page.waitForSelector(`[data-testid="${code}-memo"]`, { timeout: 60000 });
  memoText = await page.textContent(`[data-testid="${code}-memo"]`);
} catch (error) {
  errors.push(`memo page: ${error.message}`);
}
writeFileSync(outFile, JSON.stringify({ base, root, errors, results, hits, memoText }));
await browser.close();
server.close();
