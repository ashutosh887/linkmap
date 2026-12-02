import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const live = process.env.LINKMAP_URL;
const server = live ? null : await serve([['/', join(web, 'dist')]]);
const base = live ?? `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(`${base}screen`);
await page.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error, null, { timeout: 120000 });
const checks = [];
await page.fill('#query', 'bellevo');
await page.click('#search-button');
await page.waitForSelector('[data-testid="suggestion"]');
checks.push(['name search suggestions', await page.locator('[data-testid="suggestion"]').count() > 0]);
await page.locator('[data-testid="suggestion"]').first().click();
await page.waitForSelector('h2.company');
checks.push(['ofac verdict shown', (await page.locator('.ruling-word').first().innerText()).includes('blocked') || (await page.locator('.ruling-word').first().innerText()).startsWith('Blocked')]);
await page.screenshot({ path: join(web, '..', 'results', 'web_page_ofac.png'), fullPage: true });
const rows = page.locator('[data-testid="owners-table"] tbody tr');
const count = await rows.count();
if (count > 1) {
  await rows.nth(1).click();
  checks.push(['owner click lists chains', await page.locator('.chains li').count() > 0]);
  checks.push(['witness edges highlighted', await page.locator('path.edge.hot').count() > 0]);
}
checks.push(['no page errors', errors.length === 0]);
for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
console.log('owners rows', count, errors.join('; '));
await browser.close();
server?.close();
