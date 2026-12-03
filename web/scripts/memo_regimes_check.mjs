import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const axe = readFileSync(process.cwd() + '/node_modules/axe-core/axe.min.js', 'utf8');
const browser = await chromium.launch();
for (const [number, width] of [['06296371', 1280], ['00000950', 1280], ['06296371', 390]]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:4173/screen/${number}`);
  await page.waitForSelector('[data-testid="memo"]', { timeout: 120000 });
  await page.addScriptTag({ content: axe });
  const result = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((v) => `${v.id}:${v.nodes.length}`));
  const cells = await page.$$eval('[data-verdict]', (nodes) => nodes.map((n) => n.getAttribute('data-verdict')));
  const parents = await page.$$eval('[data-testid="declared-parents"] li', (nodes) => nodes.length);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(`memo ${number} @${width}: axe violations ${result.length ? result.join(',') : 0}; regime cells ${cells.join(',')}; declared parents ${parents}; horizontal overflow ${overflow}; page errors ${errors.length}`);
  await page.locator('#ruling').screenshot({ path: `/tmp/ruling-${number}-${width}.png` });
  if (parents) await page.locator('#parents').screenshot({ path: `/tmp/parents-${number}.png` });
}
await browser.close();
