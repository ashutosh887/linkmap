import { chromium } from 'playwright';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leadCase = JSON.parse(readFileSync(join(root, 'web', 'src', 'data', 'cases.json'), 'utf8')).cases.twoHop.number;
const base = process.env.LINKMAP_URL ?? 'https://trylinkmap.vercel.app';
const shots = [
  ['linkmap-site-home', '/'],
  [`linkmap-memo-${leadCase}`, `/screen/${leadCase}`],
  ['linkmap-memo-01544410', '/screen/01544410'],
];
const browser = await chromium.launch();
for (const [name, path] of shots) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${base}${path}`);
  if (path.startsWith('/screen/')) await page.waitForSelector('[data-testid="company-number"]', { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const file = join(root, 'assets', 'readme', `${name}.png`);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 1280, height: 800 } });
  console.log(file);
  await page.close();
}
await browser.close();
