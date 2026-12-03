import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? join(web, '..', 'results', 'web_polish', 'reference');
const sites = [['linear', 'https://linear.app'], ['vercel', 'https://vercel.com'], ['ycombinator', 'https://www.ycombinator.com']];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [name, url] of sites) {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 } });
    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(out, `${name}_${width}.png`) });
      console.log(`${name} ${width} ok`);
    } catch (error) {
      console.log(`${name} ${width} failed: ${error.message.split('\n')[0]}`);
    }
    await page.close();
  }
}
await browser.close();
