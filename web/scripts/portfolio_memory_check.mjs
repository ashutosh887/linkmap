import { build } from 'esbuild';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const KEY = 'linkmap.portfolio.runs';
const RUN_TIMEOUT_MS = 5 * 60 * 1000;

const loadMemoryModule = async () => {
  const built = await build({ entryPoints: [join(web, 'src', 'portfolio', 'memory.ts')], bundle: true, format: 'esm', write: false, platform: 'neutral' });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);
};

export async function runMemoryChecks({ browser, base }) {
  const lines = [];
  let failures = 0;
  const check = (name, ok, detail = '') => {
    if (!ok) failures += 1;
    const line = `${ok ? 'PASS' : 'FAIL'} memory: ${name}${!ok && detail ? ` (${detail})` : ''}`;
    lines.push(line);
    console.log(line);
  };

  const memory = await loadMemoryModule();
  const company = (number, patch = {}) => ({ number, found: true, name: `Company ${number}`, ofac: 'none', uk: 'none', listed: false, incomplete: false, owners: [], ...patch });
  const run = (at, companies, snapshot = '2026-12-01') => ({ at, snapshot, companies });
  const record = (runs) => JSON.stringify({ version: 1, runs });

  check('parse of null, empty and malformed text gives no runs', [null, undefined, '', '{not json', 'null', '[]', '"x"', '{"version":1}', '{"version":1,"runs":"x"}'].every((text) => memory.parseMemory(text).runs.length === 0));
  check('unknown versions are ignored', memory.parseMemory(record([run('2026-12-01T00:00:00Z', [])]).replace('"version":1', '"version":2')).runs.length === 0);
  check('invalid runs and companies are dropped', memory.parseMemory(record([{ at: 5 }, run('2026-12-01T00:00:00Z', [company('00000001'), { number: 4 }, company('00000002', { ofac: 'maybe' })])])).runs[0]?.companies.length === 1);
  const seven = Array.from({ length: 7 }, (_, index) => run(`2026-12-0${index + 1}T00:00:00Z`, [company('00000001')]));
  const capped = memory.appendRun({ version: 1, runs: seven.slice(0, 6) }, seven[6]);
  check('stored runs are capped at 5, newest kept', capped.memory.runs.length === 5 && capped.memory.runs[4].at === seven[6].at && capped.memory.runs[0].at === seven[2].at);
  const big = (at) => run(at, Array.from({ length: 500 }, (_, index) => company(String(index).padStart(8, '0'), { name: 'x'.repeat(120), owners: Array.from({ length: 8 }, (__, o) => ({ id: `o${index}-${o}`, name: 'y'.repeat(100), lo: 25, hi: 50 })) })));
  const huge = memory.appendRun({ version: 1, runs: [big('2026-12-01T00:00:00Z'), big('2026-12-01T01:00:00Z'), big('2026-12-02T00:00:00Z'), big('2026-12-02T01:00:00Z')] }, big('2026-12-03T00:00:00Z'));
  check('total stored size is capped by dropping the oldest runs', huge.stored && huge.text.length <= memory.MAX_CHARS && huge.memory.runs.length < 5 && huge.memory.runs.at(-1).at === '2026-12-03T00:00:00Z', `${huge.text.length} chars, ${huge.memory.runs.length} runs`);
  const blockedBefore = company('00000001', { ofac: 'blocked' });
  const unblockedIncomplete = company('00000001', { incomplete: true });
  check('status text never reads clear for an INCOMPLETE company', memory.statusOf(unblockedIncomplete) === 'not blocked, INCOMPLETE' && !/clear/i.test(memory.statusOf(unblockedIncomplete)));
  const unit = memory.diffRuns(run('2026-12-01T00:00:00Z', [blockedBefore, company('00000002')]), run('2026-12-02T00:00:00Z', [unblockedIncomplete, company('00000002', { listed: true }), company('00000003', { ofac: 'blocked' })]));
  check('diff finds cleared, new blocked, newly INCOMPLETE and new list entries', unit.cleared.length === 1 && unit.cleared[0].after === 'not blocked, INCOMPLETE' && unit.newlyBlocked.map((entry) => entry.number).join() === '00000002,00000003' && unit.newlyIncomplete.length === 1 && unit.newToList === 1 && unit.compared === 2);
  const owner = (id, lo, hi) => ({ id, name: id, lo, hi });
  const owners = memory.diffRuns(run('2026-12-01T00:00:00Z', [company('00000001', { owners: [owner('a', 30, 40), owner('b', 25, 25), owner('gone', 50, 60)] })]), run('2026-12-02T00:00:00Z', [company('00000001', { owners: [owner('a', 30, 40.001), owner('b', 25, 30), owner('new', 26, 26)] })]));
  const change = owners.ownerChanges[0];
  check('diff reports owners added, removed and bands moved, ignoring rounding noise', change && change.added.map((o) => o.id).join() === 'new' && change.removed.map((o) => o.id).join() === 'gone' && change.moved.map((m) => m.id).join() === 'b');
  const same = memory.diffRuns(run('2026-12-01T00:00:00Z', [company('00000001')]), run('2026-12-02T00:00:00Z', [company('00000001')]));
  check('identical runs give an empty diff', memory.diffTotal(same) === 0);
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } };
  check('storage that throws is tolerated', memory.readMemory(throwing).runs.length === 0 && memory.writeMemory(throwing, '{}') === false && memory.clearMemory(throwing) === false && memory.readMemory(undefined).runs.length === 0);

  const newPage = async (context, errors) => {
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    return page;
  };
  const screenSamples = async (page) => {
    await page.goto(`${base}portfolio`);
    await page.locator('#portfolio-sample').click();
    await page.waitForFunction(() => window.__linkmap?.portfolio?.done === true, null, { timeout: RUN_TIMEOUT_MS });
    await page.locator('[data-testid=run-changes], [data-testid=run-not-saved]').first().waitFor({ timeout: 30000 });
  };
  const stored = (page) => page.evaluate((key) => localStorage.getItem(key), KEY);
  const text = async (page, id) => (await page.locator(`[data-testid=${id}]`).innerText());

  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await newPage(context, errors);
  await screenSamples(page);
  check('first run says it was saved', (await text(page, 'run-saved')).includes('saved in this browser'));
  check('first run shows no diff sections', (await page.locator('[data-testid^=diff-]').count()) === 0);
  const firstRaw = await stored(page);
  const first = JSON.parse(firstRaw);
  check('first run stores a versioned record with the snapshot date', first.version === 1 && first.runs.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(first.runs[0].snapshot ?? '') && first.runs[0].companies.length > 20, firstRaw.slice(0, 120));
  check('saved run count shown', (await text(page, 'memory-count')).startsWith('1 '));
  check('privacy sentence is on the page', (await text(page, 'memory-note')).includes('nothing leaves it'));
  const firstDownload = page.waitForEvent('download');
  await page.locator('#portfolio-download-md').click();
  const firstMarkdown = await (await import('node:fs/promises')).readFile(await (await firstDownload).path(), 'utf8');
  check('first markdown says there is nothing to compare', firstMarkdown.includes('## Changes since the previous run') && firstMarkdown.includes('No earlier run was saved'));

  const companies = first.runs[0].companies;
  const blocked = (c) => c.found && (c.ofac === 'blocked' || c.uk === 'owned or controlled' || c.listed);
  const pick = (predicate, used) => companies.find((c) => predicate(c) && !used.has(c.number));
  const used = new Set();
  const take = (predicate) => {
    const found = pick(predicate, used);
    if (found) used.add(found.number);
    return found;
  };
  const nb = take((c) => blocked(c));
  const clearedIncomplete = take((c) => c.found && !blocked(c) && c.incomplete);
  const clearedPlain = take((c) => c.found && !blocked(c) && !c.incomplete);
  const newlyIncomplete = take((c) => c.found && !blocked(c) && c.incomplete);
  const ownerMove = take((c) => c.found && c.owners.length >= 2);
  const picks = { nb, clearedIncomplete, clearedPlain, newlyIncomplete, ownerMove };
  const missingPicks = Object.entries(picks).filter(([, value]) => !value).map(([name]) => name);
  check('sample run has companies for every diff category', missingPicks.length === 0, missingPicks.join(', '));

  if (!missingPicks.length) {
    const previous = structuredClone(first.runs[0]);
    previous.at = '2026-11-01T09:00:00.000Z';
    previous.snapshot = '2026-11-01';
    const edit = (number, patch) => Object.assign(previous.companies.find((c) => c.number === number), patch);
    edit(nb.number, { ofac: 'none', uk: 'none', listed: false });
    edit(clearedIncomplete.number, { ofac: 'blocked' });
    edit(clearedPlain.number, { ofac: 'blocked' });
    edit(newlyIncomplete.number, { incomplete: false });
    const target = previous.companies.find((c) => c.number === ownerMove.number);
    const [moved] = target.owners;
    target.owners = [{ ...moved, lo: Math.max(0, moved.lo - 12), hi: moved.hi - 12 }, { id: 'gone-owner', name: 'Departed Owner Ltd', lo: 30, hi: 40 }];
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, record([previous])]);
    await screenSamples(page);

    const section = (id) => page.locator(`[data-testid=${id}]`);
    check('diff header names the previous snapshot', (await text(page, 'run-changes')).includes('2026-11-01'));
    check('new blocked section lists the newly blocked company', (await text(page, 'diff-new-blocked')).includes(nb.number) && (await section('diff-new-blocked').locator(`tr[data-number="${nb.number}"]`).innerText()).includes('not blocked'));
    const clearedText = await text(page, 'diff-cleared');
    check('cleared section lists both no-longer-blocked companies', clearedText.includes(clearedIncomplete.number) && clearedText.includes(clearedPlain.number));
    const incompleteRow = await section('diff-cleared').locator(`tr[data-number="${clearedIncomplete.number}"]`).innerText();
    const plainRow = await section('diff-cleared').locator(`tr[data-number="${clearedPlain.number}"]`).innerText();
    check('INCOMPLETE company reads not blocked, INCOMPLETE and never clear', incompleteRow.includes('not blocked, INCOMPLETE') && !/clear/i.test(incompleteRow) && !/clear/i.test(clearedText), incompleteRow);
    check('complete company reads not blocked', plainRow.includes('not blocked') && !plainRow.includes('INCOMPLETE'), plainRow);
    const ownerText = await section('diff-owner-changes').locator(`tr[data-number="${ownerMove.number}"]`).innerText();
    check('owner changes show added, removed and moved', ownerText.includes('Added:') && ownerText.includes('Removed:') && ownerText.includes('Departed Owner Ltd'), ownerText);
    check('newly INCOMPLETE section lists the company', (await section('diff-new-incomplete').locator(`tr[data-number="${newlyIncomplete.number}"]`).count()) === 1);
    check('second run stored beside the first', JSON.parse(await stored(page)).runs.length === 2);

    const download = page.waitForEvent('download');
    await page.locator('#portfolio-download-md').click();
    const markdown = await (await import('node:fs/promises')).readFile(await (await download).path(), 'utf8');
    const part = (heading) => {
      const start = markdown.indexOf(heading);
      const next = markdown.indexOf('\n### ', start + 1);
      return start < 0 ? '' : markdown.slice(start, next < 0 ? undefined : next);
    };
    check('markdown carries the diff header and previous snapshot', markdown.includes('## Changes since the previous run') && markdown.includes('Register snapshot 2026-11-01'));
    check('markdown lists the new blocked company', part('### Newly blocked').includes(nb.number));
    check('markdown lists cleared companies with INCOMPLETE wording', part('### No longer blocked').includes(clearedPlain.number) && part('### No longer blocked').includes('not blocked, INCOMPLETE') && !/clear/i.test(part('### No longer blocked')));
    check('markdown lists owner changes', part('### Owner changes').includes(ownerMove.number) && part('### Owner changes').includes('Departed Owner Ltd'));
    check('markdown lists newly INCOMPLETE company', part('### Newly INCOMPLETE').includes(newlyIncomplete.number));

    const dated = (index) => ({ ...structuredClone(first.runs[0]), at: `2026-11-0${index + 1}T00:00:00.000Z` });
    const seeded = Array.from({ length: 6 }, (_, index) => dated(index));
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, record(seeded)]);
    await screenSamples(page);
    const after = JSON.parse(await stored(page));
    check('stored runs stay at 5 after a sixth is saved', after.runs.length === 5 && after.runs[0].at === seeded[2].at, `${after.runs.length} runs`);
  }

  await page.locator('#portfolio-clear-runs').click();
  check('clear saved runs empties storage and the count', (await stored(page)) === null && (await text(page, 'memory-count')).startsWith('0 '));
  check('no page errors in the main flow', errors.length === 0, errors.join(' | '));
  await context.close();

  const corrupt = [
    ['malformed JSON', '{not json'],
    ['literal null', 'null'],
    ['runs not a list', '{"version":1,"runs":"x"}'],
    ['unknown version', record([first.runs[0]]).replace('"version":1', '"version":7')],
    ['runs with wrong shape', record([{ at: 'bad', companies: 3 }, 5, null])],
  ];
  for (const [label, value] of corrupt) {
    const bad = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const issues = [];
    const badPage = await newPage(bad, issues);
    await badPage.goto(`${base}portfolio`);
    await badPage.evaluate(([key, text]) => localStorage.setItem(key, text), [KEY, value]);
    await screenSamples(badPage);
    const record1 = JSON.parse(await stored(badPage));
    check(`corrupt storage (${label}) does not crash and the run is saved`, issues.length === 0 && (await badPage.locator('[data-testid=run-saved]').count()) === 1 && record1.version === 1 && record1.runs.length === 1, issues.join(' | '));
    await bad.close();
  }

  const blockedContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await blockedContext.addInitScript(() => {
    const deny = () => { throw new DOMException('denied', 'SecurityError'); };
    Storage.prototype.getItem = deny;
    Storage.prototype.setItem = deny;
    Storage.prototype.removeItem = deny;
  });
  const blockedIssues = [];
  const blockedPage = await newPage(blockedContext, blockedIssues);
  await screenSamples(blockedPage);
  check('storage that refuses writes shows a not-saved notice and does not crash', blockedIssues.length === 0 && (await blockedPage.locator('[data-testid=run-not-saved]').count()) === 1, blockedIssues.join(' | '));
  await blockedContext.close();

  return { lines, failures };
}
