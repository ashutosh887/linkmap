import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? join(web, '..', 'results', 'landing', 'after');
mkdirSync(out, { recursive: true });
const server = process.env.LINKMAP_URL ? null : await serve([['/', join(web, 'dist')]]);
const base = process.env.LINKMAP_URL ?? `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const errors = [];
for (const width of [390, 1280]) {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 800 } });
  page.on('pageerror', (error) => errors.push(`${width}: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`${width} console: ${message.text()}`); });
  await page.goto(`${base}/`);
  await page.waitForTimeout(2600);
  await page.screenshot({ path: join(out, `home_${width}_fold.png`) });
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
  const facts = await page.evaluate(() => {
    const h1 = document.querySelector('h1');
    return {
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      height: document.body.scrollHeight,
      h1Words: h1 ? h1.textContent.trim().split(/\s+/).length : 0,
      h1Size: h1 ? getComputedStyle(h1).fontSize : '',
      inkButtons: [...document.querySelectorAll('main a, main button')].filter((el) => getComputedStyle(el).backgroundColor === 'rgb(20, 20, 43)').length,
      darkCode: [...document.querySelectorAll('main code, main pre')].filter((el) => getComputedStyle(el).backgroundColor === 'rgb(20, 20, 43)').length,
      bigRadii: [...document.querySelectorAll('main *')].filter((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) > 12 && getComputedStyle(el).borderTopLeftRadius !== '9999px' && !getComputedStyle(el).borderTopLeftRadius.includes('%')).length,
    };
  });
  await page.screenshot({ path: join(out, `home_${width}.png`), fullPage: true });
  console.log(`home ${width} ${JSON.stringify(facts)}`);
  await page.close();
}
console.log(errors.length ? errors.join('\n') : 'no page errors');
await browser.close();
server?.close();
