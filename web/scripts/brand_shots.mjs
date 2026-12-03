import { chromium } from 'playwright';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const server = await serve([['/', join(web, 'dist')]]);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
const origin = `http://127.0.0.1:${server.address().port}`;
await page.goto(`${origin}/`);
await page.waitForSelector('header svg');
const navbarMark = await page.evaluate(() => document.querySelector('header svg').outerHTML);
const tokens = await page.evaluate(() => ['--background', '--primary', '--primary-foreground'].map((name) => `${name}:${getComputedStyle(document.documentElement).getPropertyValue(name).trim()}`).join(';'));
const sizes = [16, 32, 180];
const row = (label, cell) => `<tr><th>${label}</th>${sizes.map((size) => `<td>${cell(size)}</td>`).join('')}</tr>`;
const markCss = (size) => `style="width:${size}px;height:${size}px;display:block"`;
await page.setContent(`<style>body{margin:24px;font:14px system-ui;background:#f5f6fa;${tokens}}td,th{padding:12px 20px;text-align:left}.text-primary{color:var(--primary)}</style>
<table>
<tr><th></th>${sizes.map((size) => `<th>${size}px</th>`).join('')}</tr>
${row('navbar mark', (size) => navbarMark.replace('<svg', `<svg ${markCss(size)}`).replace(/class="[^"]*"/, 'class="text-primary"'))}
${row('favicon.svg', (size) => `<img src="${origin}/favicon.svg" ${markCss(size)}>`)}
${row('icon png', (size) => `<img src="${origin}/${size === 16 ? 'icon-16' : size === 32 ? 'icon-32' : 'apple-touch-icon'}.png" ${markCss(size)}>`)}
</table>`);
await page.waitForTimeout(500);
await page.screenshot({ path: join(web, '..', 'results', 'brand_side_by_side.png') });
await browser.close();
server.close();
console.log('wrote results/brand_side_by_side.png');
