import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? join(web, '..', 'results', 'web_polish', 'graph');
const numbers = (process.argv[3] ?? '01544410,06296371,01123346').split(',');
mkdirSync(out, { recursive: true });
const server = process.env.LINKMAP_URL ? null : await serve([['/', process.env.LINKMAP_DIST ?? join(web, 'dist')]]);
const base = (process.env.LINKMAP_URL ?? `http://127.0.0.1:${server.address().port}`).replace(/\/$/, '');
const browser = await chromium.launch();
const lines = [`command: node web/scripts/graph_shots.mjs ${process.argv.slice(2).join(' ')}`.trim(), `date: ${new Date().toISOString().slice(0, 10)}`];
const errors = [];
for (const width of [390, 1280]) {
  for (const number of numbers) {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce' });
    page.on('pageerror', (error) => errors.push(`${number} ${width}: ${error.message}`));
    await page.goto(`${base}/screen/${number}`);
    await page.waitForSelector('[data-testid="company-number"]', { timeout: 120000 });
    await page.waitForTimeout(800);
    const section = page.locator('#graph');
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await section.screenshot({ path: join(out, `${number}_${width}.png`) });
    const view = await page.locator('[data-testid^="view-"][aria-pressed="true"]').getAttribute('data-testid').catch(() => 'none');
    const box = await page.locator('[data-testid="graph"]').boundingBox();
    const fits = box ? box.x >= 0 && box.x + box.width <= width : false;
    const smallest = await page.locator('[data-testid="graph"] :is(p, span, text)').evaluateAll((nodes) => Math.min(...nodes.filter((node) => node.textContent?.trim()).map((node) => node.getBoundingClientRect().height || 99)));
    const owners = await page.locator('[data-testid="graph-owner"]').count();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    lines.push(`${number} ${width}px: view ${view}, owners ${owners}, graph box ${box ? `${Math.round(box.width)}x${Math.round(box.height)}` : 'none'} inside viewport ${fits}, smallest text box ${smallest.toFixed(1)} px, page scroll width ${scrollWidth}`);
    if (width < 600) {
      await page.locator('[data-testid="view-graph"]').click();
      await page.waitForSelector('[data-testid="graph"] svg', { timeout: 10000 });
      await page.waitForTimeout(400);
      await section.screenshot({ path: join(out, `${number}_${width}_graph.png`) });
      const nodes = await page.locator('[data-testid="graph"] [data-node]').evaluateAll((all, w) => all.map((node) => node.getBoundingClientRect()).filter((r) => r.left >= 0 && r.right <= w).length, width);
      const total = await page.locator('[data-testid="graph"] [data-node]').count();
      lines.push(`${number} ${width}px graph view: ${nodes} of ${total} nodes inside the viewport`);
    }
    await page.close();
  }
}
lines.push(errors.length ? errors.join('\n') : 'page errors: 0');
writeFileSync(join(out, '..', 'graph_check.txt'), `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
await browser.close();
server?.close();
