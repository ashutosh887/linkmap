import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const base = process.argv[2] ?? 'http://localhost:5197/';
const numbers = ['01544410', '02873779', '07387595', '00238937', '07343707', '06528140'];
const euExpected = { '06528140': 'EU Owned or controlled' };
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const lines = [`base: ${base}`];
let passed = 0;
for (const number of numbers) {
  await page.goto(`${base}screen/${number}`);
  await page.waitForSelector('[data-testid="badge-image"]', { timeout: 120000 });
  const image = await page.evaluate(() => {
    const element = document.querySelector('[data-testid="badge-image"]');
    return { width: element.naturalWidth, height: element.naturalHeight, alt: element.alt, bytes: element.src.length };
  });
  await page.getByRole('button', { name: 'Copy HTML' }).click();
  const html = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole('button', { name: 'Copy Markdown' }).click();
  const markdown = await page.evaluate(() => navigator.clipboard.readText());
  const incomplete = await page.locator('[data-testid="incomplete"]').count();
  const oneAway = await page.locator('[data-testid="one-away-party"]').count();
  const link = `https://trylinkmap.vercel.app/screen/${number}`;
  const ok = image.width > 0 && image.height === 24 && image.alt.includes(number) && html.startsWith(`<a href="${link}"><img src="data:image/svg+xml`)
    && markdown.startsWith('[![') && markdown.endsWith(`](${link})`) && image.alt.includes('INCOMPLETE') === (incomplete > 0)
    && /, EU [A-Z]/.test(image.alt) && image.alt.includes('UN Not loaded') && (!euExpected[number] || image.alt.includes(euExpected[number]));
  passed += ok;
  lines.push(`${number}: ${ok ? 'pass' : 'FAIL'}; badge ${image.width}x${image.height}, data URL ${image.bytes} chars; alt "${image.alt}"; INCOMPLETE notice ${incomplete ? 'shown' : 'not shown'}; one designation away parties ${oneAway}`);
}
lines.push(`page errors: ${errors.length}`, `badge check: ${passed} of ${numbers.length} passed`);
writeFileSync(join(root, 'results', 'badge_check.txt'), `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
await browser.close();
