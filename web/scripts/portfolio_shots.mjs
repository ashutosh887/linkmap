import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const base = `${(process.env.LINKMAP_URL ?? 'http://127.0.0.1:5223').replace(/\/$/, '')}/`;
const out = process.env.SHOTS_DIR ?? '/tmp/linkmap-shots';
const KEY = 'linkmap.portfolio.runs';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const done = (page) => page.waitForFunction(() => window.__linkmap?.portfolio?.done === true, null, { timeout: 300000 });
let problems = 0;
for (const width of [1280, 390]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}portfolio`);
  await page.locator('#portfolio-sample').click();
  await done(page);
  await page.locator('[data-testid=run-changes]').waitFor();
  const record = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), KEY));
  const previous = record.runs[0];
  previous.at = '2026-11-01T09:00:00.000Z';
  previous.snapshot = '2026-11-01';
  const blocked = (c) => c.ofac === 'blocked' || c.uk === 'owned or controlled' || c.listed;
  const hit = previous.companies.find(blocked);
  Object.assign(hit, { ofac: 'none', uk: 'none', listed: false });
  const incomplete = previous.companies.filter((c) => !blocked(c) && c.incomplete);
  Object.assign(incomplete[0], { ofac: 'blocked' });
  Object.assign(incomplete[1], { incomplete: false });
  const multi = previous.companies.find((c) => c.owners.length >= 2);
  multi.owners = [{ ...multi.owners[0], lo: 0, hi: 0 }, { id: 'gone', name: 'Departed Owner Ltd', lo: 30, hi: 40 }];
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, runs: [previous] })]);
  await page.goto(`${base}portfolio`);
  await page.locator('#portfolio-sample').click();
  await done(page);
  const changes = page.locator('[data-testid=run-changes]');
  await changes.waitFor();
  await changes.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/portfolio-diff-${width}.png`, fullPage: true });
  await changes.screenshot({ path: `${out}/portfolio-diff-card-${width}.png` });
  await page.locator('#portfolio-privacy').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/portfolio-top-${width}.png` });
  const audit = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const small = [...document.querySelectorAll('[data-testid=run-changes] a, [data-testid=run-changes] button, #portfolio-memory button')]
      .map((el) => [el.textContent.trim().slice(0, 30), Math.round(el.getBoundingClientRect().height)])
      .filter(([, h]) => h < 44);
    const wide = [...document.querySelectorAll('[data-testid=run-changes] *')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length;
    return { overflow, small, wide };
  });
  console.log(width, JSON.stringify(audit));
  if (audit.overflow > 0 || audit.small.length || audit.wide) problems += 1;
  await context.close();
}
await browser.close();
process.exit(problems ? 1 : 0);
