import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(web, '..');
const base = process.env.LINKMAP_URL ?? 'http://127.0.0.1:5302/';
const runCli = process.env.CONSOLE_CHECK_CLI !== '0';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
const lines = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed += 1;
  lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`);
  if (process.env.CONSOLE_CHECK_TRACE) console.log(lines.at(-1));
};
const pageErrors = [];
const flat = (text) => text.replace(/\s+/g, ' ').trim();
const decode = (encoded) => Buffer.from(encoded, 'base64url').toString('utf8');

const openCompany = async (number, search = '') => {
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(`${number} ${error.message}`));
  await page.goto(`${base}screen/${number}${search}`);
  await page.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error, null, { timeout: 120000 });
  await page.waitForSelector('[data-testid="company-number"]', { timeout: 60000 });
  return page;
};

const openConsole = async (page) => {
  const toggle = page.locator('[data-testid="console-toggle"]');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.locator('[data-testid="console-editor"]').waitFor();
};

const run = async (page, trigger) => {
  await page.evaluate(() => {
    window.__runSeen = false;
    const button = document.querySelector('[data-testid="console-run"]');
    const observer = new MutationObserver(() => { if (button.textContent.includes('Running')) window.__runSeen = true; });
    observer.observe(button, { childList: true, subtree: true, characterData: true, attributes: true });
    window.__runObserver = observer;
  });
  const started = Date.now();
  if (trigger) await trigger();
  else await page.locator('[data-testid="console-run"]').click();
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="console-run"]');
    const done = !button.disabled && (document.querySelector('[data-testid="console-status"]') || document.querySelector('[data-testid="console-error"]'));
    return (window.__runSeen || document.querySelector('[data-testid="console-error"]')) && done;
  }, null, { timeout: 60000 });
  await page.evaluate(() => window.__runObserver?.disconnect());
  const seconds = (Date.now() - started) / 1000;
  const status = await textOf(page.locator('[data-testid="console-status"]'));
  const error = await textOf(page.locator('[data-testid="console-error"]'));
  const rows = await page.locator('[data-testid="console-table"] tbody tr').count();
  return { seconds, status, error: flat(error), rows };
};

const textOf = async (locator) => ((await locator.count()) ? locator.first().innerText() : '');
const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());

{
  const page = await openCompany('02873779');
  await openConsole(page);
  const query = "MATCH (c:Company {number: $number})\nRETURN c.number AS number, c.name AS name, 'caf\u00e9 \u2192 ok' AS unicode";
  await page.locator('[data-testid="console-editor"]').fill(query);
  await page.locator('[data-testid="console-copy-link"]').click();
  const link = await clipboard(page);
  const encoded = new URL(link).searchParams.get('q') ?? '';
  check('permalink: Copy link puts a ?q= link on the clipboard', /^[A-Za-z0-9_-]+$/.test(encoded) && link.includes('/screen/02873779'), link.slice(0, 90));
  check('permalink: ?q= is base64url of the query', decode(encoded) === query);
  check('permalink: address bar carries the same ?q=', new URL(page.url()).searchParams.get('q') === encoded);
  await page.close();

  const restored = await openCompany('02873779', `?q=${encoded}`);
  await restored.locator('[data-testid="console-editor"]').waitFor({ timeout: 30000 });
  check('permalink: console opens on its own from the link', (await restored.locator('[data-testid="console-toggle"]').getAttribute('aria-expanded')) === 'true');
  check('permalink: editor holds the exact query from the link', (await restored.locator('[data-testid="console-editor"]').inputValue()) === query);
  const result = await run(restored);
  const cell = flat(await textOf(restored.locator('[data-testid="console-table"] tbody tr')));
  check('permalink: restored query runs', !result.error && result.rows === 1 && cell.includes('02873779') && cell.includes('caf\u00e9 \u2192 ok'), cell);
  await restored.close();

  const broken = await openCompany('02873779', '?q=%21%21not-base64');
  await broken.locator('[data-testid="console-editor"]').waitFor({ timeout: 30000 });
  const notice = await textOf(broken.locator('[data-testid="console-link-unreadable"]'));
  check('permalink: an unreadable ?q= says so and opens on ofac_50', notice.includes('could not be read') && (await broken.locator('[data-testid="console-select"]').inputValue()) === 'ofac_50', notice);
  await broken.close();
}

const byCompany = new Map();
{
  const page = await openCompany('01544410');
  await openConsole(page);
  const options = await page.$$eval('[data-testid="console-select"] option', (nodes) => nodes.map((node) => ({ id: node.value, checkedOn: node.dataset.checkedOn, scope: node.dataset.scope, label: node.textContent })));
  await page.close();
  for (const entry of options) {
    check(`library: ${entry.id} names a company it was checked on`, /^[0-9A-Z]{8}$/.test(entry.checkedOn ?? ''));
    if (entry.checkedOn) byCompany.set(entry.checkedOn, [...(byCompany.get(entry.checkedOn) ?? []), entry]);
  }
  lines.push(`INFO library has ${options.length} queries`);
}

const cliRuns = [];
for (const [number, entries] of byCompany) {
  const page = await openCompany(number);
  await openConsole(page);
  for (const entry of entries) {
    await page.locator('[data-testid="console-select"]').selectOption(entry.id);
    const result = await run(page);
    const total = Number((result.status.match(/^(\d+) rows?/) ?? [])[1] ?? 0);
    check(`library: ${entry.id} on ${number} returns rows`, !result.error && total > 0 && result.rows > 0, result.error || `${result.status} ${entry.label} [${entry.scope}]`);
    await page.locator('[data-testid="console-copy-cli"]').click();
    cliRuns.push({ id: entry.id, number, command: await clipboard(page), browserRows: total });
  }
  await page.close();
}

for (const { id, number, command, browserRows } of cliRuns) {
  const shape = command.startsWith('relate --database ./linkmap.rl --read-only --mode envelope ') && (!command.includes('$number') || command.includes(`--param 'number="${number}"'`));
  check(`cli copy: ${id} has the relate shape and JSON-quoted params`, shape, command.slice(0, 120).replace(/\n/g, ' '));
  if (!runCli) continue;
  try {
    const output = execFileSync('/bin/zsh', ['-c', command], { cwd: repo, encoding: 'utf8', timeout: 120000, maxBuffer: 256 * 1024 * 1024 });
    const envelope = JSON.parse(output);
    check(`cli copy: ${id} runs on linkmap.rl`, Array.isArray(envelope.rows), `${envelope.rows.length} rows on the full store, ${browserRows} in the browser`);
  } catch (error) {
    check(`cli copy: ${id} runs on linkmap.rl`, false, flat(String(error.stderr || error.message)).slice(0, 160));
  }
}

{
  const page = await openCompany('02873779');
  await openConsole(page);
  const editor = page.locator('[data-testid="console-editor"]');
  for (const statement of ["CREATE (:Company {number: 'X'}) RETURN 1 AS one", "MATCH (c:Company {number: $number}) SET c.name = 'X' RETURN c", "MATCH (c:Company {number: $number}) DETACH DELETE c", "MERGE (:Flag {kind: 'x'})"]) {
    await editor.fill(statement);
    const result = await run(page);
    const clause = statement.match(/CREATE|SET|DETACH|MERGE/)[0];
    check(`write refused: ${clause}`, result.error.includes('Read-only console') && result.error.includes(clause) && result.error.includes('was not run'), result.error.slice(0, 110));
  }
  const alertRole = await page.locator('[data-testid="console-error"]').evaluate((node) => node.closest('[aria-live]')?.getAttribute('aria-live'));
  check('write refused: the message sits in an aria-live region', alertRole === 'assertive', String(alertRole));
  await editor.fill("RETURN 'CREATE is only text here' AS note");
  const literal = await run(page);
  check('write check ignores a write word inside a string', !literal.error && literal.rows === 1, literal.status || literal.error);
  await editor.fill('MATCH (c:Company) WHERE c.number = $number RETURN count(c) AS still');
  const still = await run(page);
  const stillCell = flat(await textOf(page.locator('[data-testid="console-table"] tbody tr')));
  check('store unchanged after the refused writes', stillCell === '1', stillCell);

  await editor.fill('RETURN $nothing AS x');
  const missing = await run(page);
  check('a parameter the console does not supply is named', missing.error.includes('$nothing'), missing.error.slice(0, 100));

  await editor.fill('UNWIND range(1, 500) AS i RETURN i, i * 2 AS twice');
  await editor.focus();
  const keyboard = await run(page, () => page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter'));
  check('keyboard: Cmd or Ctrl + Enter runs', keyboard.rows === 200 && keyboard.status.includes('500 rows'), keyboard.status);
  await editor.fill('UNWIND range(1, 3) AS i RETURN i');
  await editor.focus();
  const ctrl = await run(page, () => page.keyboard.press('Control+Enter'));
  check('keyboard: Ctrl + Enter runs', ctrl.rows === 3, ctrl.status);
  await editor.fill('UNWIND range(1, 500) AS i RETURN i, i * 2 AS twice');
  await run(page);
  const region = page.locator('[data-testid="console-results"]');
  await region.focus();
  const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
  const before = await region.evaluate((node) => node.scrollTop);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('End');
  await page.waitForTimeout(300);
  const after = await region.evaluate((node) => node.scrollTop);
  const label = await region.getAttribute('aria-label');
  check('keyboard: results table takes focus and scrolls with keys', focused === 'console-results' && after > before && label === 'Query results', `scrollTop ${before} to ${after}`);

  await editor.fill('UNWIND range(1, 2000000000) AS i RETURN count(i) AS n');
  const slow = await run(page);
  check('timeout: a slow query stops after 5 s', slow.error.includes('Stopped after 5 s') && slow.seconds >= 4.5 && slow.seconds < 20, `${slow.seconds.toFixed(1)} s, ${slow.error.slice(0, 90)}`);
  await editor.fill('MATCH (c:Company) WHERE c.number = $number RETURN count(c) AS still');
  await run(page);
  const reloaded = flat(await textOf(page.locator('[data-testid="console-table"] tbody tr')));
  check('timeout: the store is reloaded and answers again', reloaded === '1', reloaded);
  await page.close();
}

const devSocketNoise = pageErrors.filter((message) => message.endsWith('WebSocket closed without opened.'));
if (devSocketNoise.length) lines.push(`INFO ${devSocketNoise.length} Vite dev-server HMR socket errors ignored (the HMR port is shared with another dev server; not app errors)`);
const appErrors = pageErrors.filter((message) => !devSocketNoise.includes(message));
check('no page errors', appErrors.length === 0, appErrors.join('; '));
await browser.close();
lines.push(`${failed} failed`);
const output = lines.join('\n');
console.log(output);
writeFileSync(join(repo, 'results', 'console_check.txt'), `${output}\n`);
process.exit(failed ? 1 : 0);
