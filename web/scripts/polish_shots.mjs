import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? join(web, '..', 'results', 'web_polish', 'shots');
const only = process.argv[3];
const widths = (process.env.WIDTHS ?? '390,1280').split(',').map(Number);
mkdirSync(out, { recursive: true });
const server = process.env.LINKMAP_URL ? null : await serve([['/', process.env.LINKMAP_DIST ?? join(web, 'dist')]]);
const base = (process.env.LINKMAP_URL ?? `http://127.0.0.1:${server.address().port}`).replace(/\/$/, '');
const browser = await chromium.launch();
const routes = [
  ['home', '/'],
  ['screen', '/screen'],
  ['memo-01544410', '/screen/01544410'],
  ['memo-06296371', '/screen/06296371'],
  ['memo-loop-01123346', '/screen/01123346'],
  ['results', '/results'],
  ['how', '/how-it-works'],
  ['lv', '/lv'],
  ['lv-40103836713', '/lv/40103836713'],
  ['entity', '/entity'],
  ['portfolio', '/portfolio'],
  ['what-if', '/what-if'],
  ['cases', '/cases'],
  ['case-eu', '/cases/owned-under-eu-rules-only'],
  ['case-loop', '/cases/ownership-loop'],
].filter(([name]) => !only || only.split(',').includes(name));
const errors = [];
for (const width of widths) {
  for (const [name, path] of routes) {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: process.env.MOTION ? 'no-preference' : 'reduce' });
    page.on('pageerror', (error) => errors.push(`${name} ${width}: ${error.message}`));
    await page.goto(`${base}${path}`);
    if (/^\/(screen|lv|entity)\/./.test(path)) {
      await page.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error || document.querySelector('[data-testid="company-number"]'), null, { timeout: 120000 }).catch(() => undefined);
      await page.waitForTimeout(1500);
    } else await page.waitForTimeout(900);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    await page.screenshot({ path: join(out, `${name}_${width}.png`), fullPage: true });
    console.log(`${name} ${width} overflow=${overflow}`);
    await page.close();
  }
}
console.log(errors.length ? errors.join('\n') : 'no page errors');
await browser.close();
server?.close();
