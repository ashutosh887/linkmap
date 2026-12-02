import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';

const storeInfo = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'store-info.json'), 'utf8'));

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const number = process.argv[2] ?? '07387595';
const outFile = process.argv[3] ?? `/tmp/web_memo_${number}.md`;
const live = process.env.LINKMAP_URL;
const server = live ? null : await serve([['/', join(web, 'dist')]]);
const base = live ?? `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
let failed = false;
for (const width of [390, 1280]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${base}screen/${number}`);
  await page.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error, null, { timeout: 120000 });
  await page.waitForSelector('#download-memo');
  const box = await page.locator('#download-memo').boundingBox();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-memo')]);
  const path = `/tmp/web_memo_${width}.md`;
  await download.saveAs(path);
  const text = readFileSync(path, 'utf8');
  if (width === 1280) writeFileSync(outFile, text);
  const checks = {
    filename: download.suggestedFilename() === `linkmap-memo-${number}.md`,
    sha: text.includes(storeInfo.sha256),
    date: text.includes('Snapshot date: 2026-12-01'),
    command: text.includes("relate --database './linkmap.rl' --read-only --mode envelope"),
    notLegal: text.includes('Not legal advice.'),
    noCourt: !/court-ready/i.test(text),
    visible: box && box.width > 0 && box.x >= 0 && box.x + box.width <= width,
    noHorizontalOverflow: !overflow,
    noErrors: errors.length === 0,
  };
  console.log(width, JSON.stringify(checks));
  if (Object.values(checks).includes(false) || !Object.values(checks).every(Boolean)) failed = true;
  await page.screenshot({ path: `/tmp/memo_button_${width}.png` });
  await page.close();
}
await browser.close();
server?.close();
process.exit(failed ? 1 : 0);
