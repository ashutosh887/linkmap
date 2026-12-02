import { chromium } from 'playwright';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const server = await serve([['/', join(web, 'dist')]]);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForTimeout(1200);
await page.addStyleTag({ content: 'form[role=search], form[role=search] ~ p, form[role=search] ~ ul, figcaption { display: none !important } section:first-of-type > div { padding-top: 3.25rem !important }' });
await page.waitForTimeout(300);
await page.screenshot({ path: join(web, 'public', 'og.png') });
await browser.close();
server.close();
console.log('wrote public/og.png');
