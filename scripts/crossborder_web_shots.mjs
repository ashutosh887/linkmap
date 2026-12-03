import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../web/node_modules/playwright/index.mjs';
import { serve } from '../web/scripts/serve.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = process.argv[2] ?? join(root, 'web/dist');
const out = join(root, 'results/web_polish/countries');
const report = join(root, 'results/crossborder_web_shots.txt');
mkdirSync(out, { recursive: true });
const routes = [
  ['home', '/', null],
  ['lv', '/lv', null],
  ['lv-40103836713', '/lv/40103836713', 'lv-memo'],
  ['ee', '/ee', null],
  ['ee-14720672', '/ee/14720672', 'ee-memo'],
  ['ee-16125592', '/ee/16125592', 'ee-memo'],
  ['sk', '/sk', null],
  ['sk-45946892', '/sk/45946892', 'sk-memo'],
  ['sk-50878352', '/sk/50878352', 'sk-memo'],
];
const server = await serve([['/', dist]]);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const lines = [`command: node scripts/crossborder_web_shots.mjs (built site ${dist.replace(`${root}/`, '')}, headless Chromium, screenshots in results/web_polish/countries/)`];
let problems = 0;
for (const width of [390, 1280]) {
  for (const [name, path, memo] of routes) {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(`pageerror ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console ${message.text()}`);
    });
    page.on('requestfailed', (request) => errors.push(`requestfailed ${request.url()} ${request.failure()?.errorText ?? ''}`));
    page.on('response', (response) => {
      if (response.status() >= 400) errors.push(`http ${response.status()} ${response.url()}`);
    });
    await page.goto(`${base}${path}`);
    let rendered = '';
    if (memo) {
      await page.waitForSelector(`[data-testid="${memo}"]`, { timeout: 120000 }).catch((error) => errors.push(`memo ${error.message.split('\n')[0]}`));
      rendered = (await page.locator('h1').first().textContent().catch(() => '')) ?? '';
      await page.waitForTimeout(800);
    } else {
      await page.waitForTimeout(1200);
      rendered = (await page.locator('h1').first().textContent().catch(() => '')) ?? '';
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    await page.screenshot({ path: join(out, `${name}_${width}.png`), fullPage: true });
    problems += errors.length + (overflow ? 1 : 0);
    lines.push(`${path} at ${width}px: h1 "${rendered.trim()}"; horizontal overflow ${overflow}; console errors, page errors and failed requests: ${errors.length}${errors.length ? ` ${JSON.stringify(errors.slice(0, 3))}` : ''}`);
    await page.close();
  }
}
lines.push(`pages checked: ${routes.length * 2}; problems: ${problems}`);
writeFileSync(report, `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
await browser.close();
server.close();
