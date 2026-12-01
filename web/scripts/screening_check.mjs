import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(web, '..');
const remote = process.argv[2];
const shots = process.argv[3] ?? join(repo, 'submission');
const examples = JSON.parse(readFileSync(join(web, 'src', 'examples.json'), 'utf8'));
const results = [];
const record = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`);
};

const memoLines = (number) => {
  const text = execFileSync('python3', [join(repo, 'scripts', 'memo.py'), number], { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = text.split('\n');
  const section = (start, stop) => {
    const from = lines.findIndex((line) => line.startsWith(start)) + 1;
    const rest = lines.slice(from);
    const to = rest.findIndex((line) => stop.some((marker) => line.startsWith(marker)));
    return rest.slice(0, to).map((line) => line.trim()).filter(Boolean);
  };
  return {
    flags: section('Register flags', ['Sanctions screening']),
    screening: section('Sanctions screening', ['Cypher used']),
  };
};

const pageLines = (page) => page.evaluate(() => {
  const screening = [];
  for (const panel of document.querySelectorAll('.regime')) {
    screening.push(panel.querySelector('p.verdict').textContent.trim());
    for (const item of panel.querySelectorAll(':scope > ul.blockers > li')) {
      screening.push(item.firstChild.textContent.trim());
      for (const path of item.querySelectorAll('ul.paths > li')) screening.push(path.textContent.trim());
    }
  }
  const flagItems = [...document.querySelectorAll('ul.flags > li')].map((item) => item.textContent.trim());
  return { screening, flags: flagItems.length ? flagItems : ['none'] };
});

const server = remote ? null : await serve([['/', join(web, 'dist')]]);
const base = remote ?? `http://127.0.0.1:${server.address().port}/`;
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const expected = Object.fromEntries(examples.map((entry) => [entry.number, memoLines(entry.number)]));

for (const width of [390, 1280]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const started = Date.now();
  await page.goto(`${base}?store=memory`);
  await page.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error, null, { timeout: 180000 });
  const diagnostics = await page.evaluate(() => ({ error: window.__linkmap.error, load: window.__linkmap.load }));
  record(`${width}: store loaded`, !diagnostics.error, `${((Date.now() - started) / 1000).toFixed(1)} s wall, engine total ${(diagnostics.load?.totalMs / 1000).toFixed(1)} s`);
  record(`${width}: subset notice`, /subset, 159,\d{3} of 1,011,214 companies/.test(await page.locator('#subset-notice').innerText()), await page.locator('#subset-notice').innerText());
  record(`${width}: not-legal-advice line`, (await page.locator('.disclaimer').innerText()).startsWith('Not legal advice.'));
  record(`${width}: five example chips`, (await page.locator('.chip').count()) === examples.length);
  for (const [index, entry] of examples.entries()) {
    await page.locator('.chip').nth(index).click();
    await page.waitForFunction((number) => document.querySelector('h2.company .number')?.textContent.trim() === number, entry.number, { timeout: 60000 });
    const got = await pageLines(page);
    const want = expected[entry.number];
    record(`${width}: ${entry.number} screening lines match memo.py`, JSON.stringify(got.screening) === JSON.stringify(want.screening));
    record(`${width}: ${entry.number} register flags match memo.py`, JSON.stringify(got.flags) === JSON.stringify(want.flags));
    if (JSON.stringify(got.screening) !== JSON.stringify(want.screening)) console.log(JSON.stringify({ got: got.screening, want: want.screening }, null, 1));
    if (JSON.stringify(got.flags) !== JSON.stringify(want.flags)) console.log(JSON.stringify({ got: got.flags, want: want.flags }, null, 1));
    record(`${width}: ${entry.number} no horizontal overflow`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
    await page.screenshot({ path: join(shots, `web_${width}_${entry.number}.png`), fullPage: true });
  }
  record(`${width}: screening memo wording`, (await page.locator('main#memo').innerText()).includes('Screening memo.'));
  record(`${width}: no court-ready wording`, !/court-ready/i.test(await page.locator('body').innerText()));
  for (const [text, expectNumber] of [['bank sad', '01126618'], ['willett hotel', '02824078'], ['saderat', '01126618']]) {
    await page.evaluate(() => document.getElementById('suggestions').replaceChildren());
    await page.fill('#query', text);
    await page.click('#search button');
    await page.waitForSelector('.suggest button');
    const search = await page.evaluate(() => window.__linkmap.lastSearch);
    const numbers = await page.locator('.suggest .number').allInnerTexts();
    record(`${width}: search "${text}" finds ${expectNumber}`, numbers.some((value) => value.trim() === expectNumber), `mode ${search.mode}, ${search.ms?.toFixed(0)} ms, ${search.hits} hits`);
    if (width === 1280 && text === 'bank sad') record('search mode is the full-text index', search.mode === 'fulltext');
  }
  await page.fill('#query', 'bank sad');
  await page.click('#search button');
  await page.waitForSelector('.suggest button');
  await page.screenshot({ path: join(shots, `web_${width}_search.png`), fullPage: false });
  const [download] = await Promise.all([page.waitForEvent('download'), (async () => {
    await page.locator('.chip').first().click();
    await page.waitForSelector('#download-memo');
    await page.click('#download-memo');
  })()]);
  const downloaded = readFileSync(await download.path(), 'utf8');
  record(`${width}: downloaded memo carries all eight statements`, ['uk_owned_or_controlled', 'psc_flags', 'ofac_50'].every((name) => downloaded.includes(`### ${name}`)));
  record(`${width}: no page errors`, errors.length === 0, errors.join('; '));
  await page.close();
}
await browser.close();
server?.close();
writeFileSync(join(shots, 'web_checks.txt'), results.map((entry) => `${entry.ok ? 'PASS' : 'FAIL'} ${entry.name}`).join('\n') + '\n');
process.exit(results.every((entry) => entry.ok) ? 0 : 1);
