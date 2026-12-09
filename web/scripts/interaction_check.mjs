import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const demoCompany = JSON.parse(readFileSync(join(web, '..', 'facts', 'identity.json'), 'utf8')).demo_company.number;
const live = process.env.LINKMAP_URL;
const server = live ? null : await serve([['/', process.env.LINKMAP_DIST ?? join(web, 'dist')]]);
const base = live ?? `http://127.0.0.1:${server.address().port}/`;
const origin = new URL(base).origin;
const browser = await chromium.launch();
const lines = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed += 1;
  lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`);
};
const ready = (page) => page.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error, null, { timeout: 120000 });
const routes = ['/', '/screen', '/screen/01544410', '/portfolio', '/what-if', '/how-it-works', '/results', '/judges'];

for (const width of [390, 1280]) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const errors = [];
  const tag = `${width}:`;
  const open = async (path) => {
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${path} ${error.message}`));
    await page.goto(`${base}${path.replace(/^\//, '')}`);
    return page;
  };
  const step = async (index, body) => {
    try { await body(); } catch (error) { check(`${tag} block ${index} completes`, false, error.message.split('\n')[0]); }
  };

  for (const route of routes) {
    const page = await open(route);
    await page.waitForTimeout(700);
    const hrefs = await page.$$eval('a[href]', (anchors) => anchors.map((a) => a.getAttribute('href')));
    const internal = [...new Set(hrefs.filter((h) => h.startsWith('/') && !h.startsWith('//')).map((h) => h.split('#')[0] || route))];
    for (const href of internal) {
      const response = await page.request.get(`${origin}${href}`);
      check(`${tag} ${route} link ${href}`, response.status() === 200, String(response.status()));
    }
    const anchors = [...new Set(hrefs.filter((h) => h.startsWith('#') && h.length > 1))];
    for (const hash of anchors) {
      check(`${tag} ${route} anchor ${hash} has a target`, (await page.locator(`[id="${hash.slice(1)}"]`).count()) > 0);
    }
    const external = [...new Set(hrefs.filter((h) => /^https?:/.test(h) && !h.startsWith(origin)))];
    check(`${tag} ${route} external links are https`, external.every((h) => h.startsWith('https:')), `${external.length} links`);
    const unnamed = await page.$$eval('a,button', (nodes) => nodes.filter((n) => !(n.textContent || '').trim() && !n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby')).length);
    check(`${tag} ${route} every link and button has a name`, unnamed === 0, `${unnamed} unnamed`);
    await page.locator('h1').first().waitFor({ timeout: 15000 }).catch(() => {});
    check(`${tag} ${route} one h1`, (await page.locator('h1').count()) === 1, (await page.locator('h1').allInnerTexts()).join(' / '));
    await page.close();
  }

  await step(1, async () => {
    const page = await open('/');
    await page.waitForTimeout(600);
    if (width < 768) {
      await page.getByRole('button', { name: 'Open menu' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      for (const name of ['Home', 'Screen', 'Portfolio', 'What if', 'How it works', 'Results', 'For judges', 'GitHub']) {
        check(`${tag} mobile menu has ${name}`, (await dialog.getByRole('link', { name }).count()) > 0);
      }
      await dialog.getByRole('link', { name: 'How it works' }).click();
      await page.waitForURL('**/how-it-works');
      await page.waitForTimeout(600);
      check(`${tag} mobile menu navigates and closes`, (await page.getByRole('dialog').count()) === 0);
    } else {
      for (const [name, url] of [['Screen', '/screen'], ['Portfolio', '/portfolio'], ['What if', '/what-if'], ['How it works', '/how-it-works'], ['Results', '/results'], ['For judges', '/judges']]) {
        await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
        await page.waitForURL(`**${url}`);
        check(`${tag} header nav ${name}`, page.url().endsWith(url));
      }
      await page.getByRole('link', { name: 'LinkMap home' }).click();
      await page.waitForURL(`${origin}/`);
      check(`${tag} wordmark returns home`, true);
    }
    await page.close();
  });

  await step(2, async () => {
    const page = await open('/');
    await page.waitForTimeout(600);
    const tabs = page.getByRole('tab');
    const count = await tabs.count();
    check(`${tag} five surface tabs on the home page`, count === 5, String(count));
    const seen = new Set();
    for (let index = 0; index < count; index += 1) {
      await tabs.nth(index).click();
      await page.waitForTimeout(400);
      const panel = await page.locator('[role="tabpanel"]:not([inert])').first().innerText();
      seen.add(panel);
      check(`${tag} tab ${index + 1} selected`, (await tabs.nth(index).getAttribute('aria-selected')) === 'true');
    }
    check(`${tag} tabs show different panels`, seen.size === count);
    await tabs.nth(0).click();
    const copy = page.getByRole('button', { name: /copy/i }).first();
    if (await copy.count()) {
      await copy.click();
      const text = await page.evaluate(() => navigator.clipboard.readText());
      check(`${tag} copy button puts the command on the clipboard`, text.length > 0, text.slice(0, 40));
    } else check(`${tag} copy button exists`, false);
    await page.reload();
    await page.waitForTimeout(600);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return false;
      const style = getComputedStyle(element);
      return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
    });
    check(`${tag} focus ring visible on Tab`, focused);
    await page.close();
  });

  await step(3, async () => {
    const page = await open('/what-if');
    await page.waitForSelector('[data-testid="what-if-row"]');
    check(`${tag} what-if shows 200 rows`, (await page.locator('[data-testid="what-if-row"]').count()) === 200);
    await page.fill('#what-if-search', 'specsavers uk holdings');
    await page.waitForTimeout(200);
    const filtered = await page.locator('[data-testid="what-if-row"]').count();
    check(`${tag} what-if search filters the table`, filtered >= 1 && filtered < 200, String(filtered));
    const memoLink = page.locator('[data-testid="what-if-row"] a[href="/screen/10837649"]');
    check(`${tag} what-if company links to its memo`, (await memoLink.count()) === 1);
    await memoLink.click();
    await page.waitForURL('**/screen/10837649');
    check(`${tag} what-if memo link opens the memo`, page.url().endsWith('/screen/10837649'));
    await page.goBack();
    await page.fill('#what-if-search', 'zzzz no such party');
    await page.waitForTimeout(200);
    check(`${tag} what-if search with no match shows none`, (await page.locator('[data-testid="what-if-row"]').count()) === 0);
    check(`${tag} what-if shows the verified numbers`, (await page.locator('[data-testid="what-if-number"]').count()) === 3);
    await page.close();
  });

  await step(4, async () => {
    const page = await open('/screen/01544410');
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    const accordion = page.locator('#cypher button[aria-expanded]').first();
    await accordion.click();
    check(`${tag} accordion expands`, (await accordion.getAttribute('aria-expanded')) === 'true');
    await accordion.click();
    check(`${tag} accordion collapses`, (await accordion.getAttribute('aria-expanded')) === 'false');
    const search = await page.locator('section[aria-label="Search"]').boundingBox();
    const memoTop = await page.locator('[data-testid="memo"]').boundingBox();
    check(`${tag} search is compact above an open memo`, search.height < 130, `${Math.round(search.height)} px`);
    const headerHeight = (await page.locator('header').first().boundingBox()).height;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('link', { name: 'Skip to the memo' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const memoY = await page.locator('#memo').evaluate((node) => node.getBoundingClientRect().top);
    check(`${tag} skip link lands below the sticky header`, memoY >= headerHeight - 1, `memo top ${Math.round(memoY)} px, header ${Math.round(headerHeight)} px`);
    for (const id of ['ruling', 'graph', 'owners', 'designation', 'cypher']) {
      await page.evaluate((target) => { location.hash = target; }, id);
      await page.waitForTimeout(400);
      const top = await page.locator(`#${id}`).evaluate((node) => node.getBoundingClientRect().top);
      check(`${tag} #${id} clears the sticky header`, top >= headerHeight - 1, `${Math.round(top)} px`);
    }
    check(`${tag} designation finding shown`, (await page.locator('[data-testid="designation-finding"]').innerText()).includes('Divestment to review'));
    const verdictColour = await page.locator('[data-testid="owners-table"] .pill').first().evaluate((node) => getComputedStyle(node).color);
    check(`${tag} confirmed badge is not red`, !/^rgb\(163, 38, 28\)/.test(verdictColour), verdictColour);
    const graphBox = await page.locator('[data-testid="graph"]').boundingBox();
    check(`${tag} graph is visible`, graphBox.height >= 180 && graphBox.x >= 0 && graphBox.x + graphBox.width <= width, `${Math.round(graphBox.width)}x${Math.round(graphBox.height)}`);
    const defaultView = await page.locator('[data-testid^="view-"][aria-pressed="true"]').getAttribute('data-testid');
    check(`${tag} owners open as ${width < 768 ? 'chains' : 'a graph'}`, defaultView === (width < 768 ? 'view-list' : 'view-graph'), defaultView);
    const nodeFont = await page.locator('[data-testid="graph"] :is(text, p)').first().evaluate((node) => node.getBoundingClientRect().height);
    check(`${tag} graph text is legible`, nodeFont >= (width < 768 ? 14 : 8), `${nodeFont.toFixed(1)} px`);
    if (width < 768) {
      await page.locator('[data-testid="view-graph"]').click();
      await page.waitForSelector('[data-testid="graph"] svg');
      const inside = await page.locator('[data-testid="graph"] [data-node]').evaluateAll((nodes, w) => nodes.every((node) => { const r = node.getBoundingClientRect(); return r.left >= 0 && r.right <= w; }), width);
      check(`${tag} graph view fits every node on screen`, inside);
      await page.locator('[data-testid="view-list"]').click();
    }
    const owner = page.locator('[data-testid="graph-owner"]').first();
    await owner.focus();
    await page.keyboard.press('Enter');
    check(`${tag} graph owner toggles by keyboard`, (await owner.getAttribute('aria-pressed')) !== null);
    await page.close();
  });

  await step(5, async () => {
    const page = await open('/screen');
    await ready(page);
    await page.fill('#query', 'bank sad');
    await page.waitForSelector('[data-testid="suggestion"]');
    const suggestedNumbers = await page.locator('[data-testid="suggestion-number"]').allInnerTexts();
    check(`${tag} suggestions list only screenable company numbers`, suggestedNumbers.length > 0 && suggestedNumbers.every((text) => /^[A-Z0-9]{8}$/.test(text.trim())), suggestedNumbers.join(','));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    const selected = await page.locator('[data-testid="suggestion"][data-selected="true"], [data-testid="suggestion"][aria-selected="true"]').count();
    check(`${tag} arrow keys select a suggestion`, selected === 1, String(selected));
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/screen\/\d+/);
    await page.waitForSelector('[data-testid="company-number"]');
    check(`${tag} Enter opens the selected suggestion`, /\/screen\/\w+/.test(page.url()), page.url());

    const first = (await page.locator('[data-testid="company-number"]').innerText()).trim();
    await page.fill('#query', '07387595');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/screen/07387595');
    await page.waitForFunction(() => document.querySelector('[data-testid="company-number"]')?.textContent?.includes('07387595'));
    await page.goBack();
    await page.waitForFunction((number) => document.querySelector('[data-testid="company-number"]')?.textContent?.includes(number), first);
    check(`${tag} back returns to the previous company`, (await page.locator('[data-testid="company-number"]').innerText()).includes(first));
    await page.goForward();
    await page.waitForFunction(() => document.querySelector('[data-testid="company-number"]')?.textContent?.includes('07387595'));
    check(`${tag} forward returns to the next company`, page.url().endsWith('/screen/07387595'));
    await page.close();
  });

  await step(6, async () => {
    const page = await open('/screen/01544410');
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    await page.reload();
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    check(`${tag} direct load and refresh of /screen/01544410`, (await page.locator('[data-testid="company-number"]').innerText()).includes('01544410'));
    await page.close();
  });

  await step(7, async () => {
    const page = await open('/screen/02873779');
    const chunks = [];
    page.on('request', (request) => chunks.push(request.url()));
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    check(`${tag} console chunk not loaded before opening`, !chunks.some((url) => url.includes('CypherConsole')));
    check(`${tag} tour chunk not loaded before starting`, !chunks.some((url) => /\/Tour-[^/]*\.js/.test(url)));
    const toggle = page.locator('[data-testid="console-toggle"]');
    await toggle.click();
    check(`${tag} console toggle expands`, (await toggle.getAttribute('aria-expanded')) === 'true');
    const editor = page.locator('[data-testid="console-editor"]');
    await editor.waitFor();
    check(`${tag} console shows the memo statement`, (await editor.inputValue()).includes('MATCH'));
    const runAndWait = async (statement) => {
      if (statement !== undefined) await editor.fill(statement);
      await page.locator('[data-testid="console-run"]').click();
      await page.waitForFunction(() => document.querySelector('[data-testid="console-status"], [data-testid="console-error"]') && !document.querySelector('[data-testid="console-run"]')?.disabled, null, { timeout: 30000 });
    };
    await runAndWait();
    const ofacStatus = await page.locator('[data-testid="console-status"]').innerText().catch(() => '');
    const ofacRows = await page.locator('[data-testid="console-table"] tbody tr').count();
    check(`${tag} console runs the memo's ofac_50 query`, /\d+ rows? in/.test(ofacStatus) && ofacRows > 0, `${ofacStatus} ${ofacRows} rows shown`);
    await runAndWait('MATCH (c:Company {number: $number}) RETURN c.number AS number, c.name AS name');
    const cell = await page.locator('[data-testid="console-table"] tbody tr').first().innerText().catch(() => '');
    check(`${tag} console runs an edited query`, cell.includes('02873779'), cell.replace(/\s+/g, ' '));
    await runAndWait('UNWIND range(1, 500) AS i RETURN i');
    const capped = await page.locator('[data-testid="console-status"]').innerText();
    const cappedRows = await page.locator('[data-testid="console-table"] tbody tr').count();
    check(`${tag} console caps rows at 200`, cappedRows === 200 && capped.includes('500 rows') && capped.includes('first 200'), `${capped} ${cappedRows}`);
    await runAndWait("CREATE (:Company {number: 'X'}) RETURN 1 AS one");
    const refusal = await page.locator('[data-testid="console-error"]').innerText().catch(() => '');
    check(`${tag} console rejects a write`, refusal.includes('Read-only console') && refusal.includes('CREATE'), refusal.replace(/\s+/g, ' ').slice(0, 80));
    const slowStarted = Date.now();
    await runAndWait('UNWIND range(1, 2000000000) AS i RETURN count(i) AS n');
    const slowSeconds = (Date.now() - slowStarted) / 1000;
    const timeoutMessage = await page.locator('[data-testid="console-error"]').innerText().catch(() => '');
    check(`${tag} console stops a slow query after 5 s`, timeoutMessage.includes('Stopped after 5 s') && slowSeconds >= 4.5 && slowSeconds < 15, `${slowSeconds.toFixed(1)} s, ${timeoutMessage.replace(/\s+/g, ' ').slice(0, 90)}`);
    await runAndWait('MATCH (c:Company) WHERE c.number = $number RETURN count(c) AS still');
    const still = await page.locator('[data-testid="console-table"] tbody tr').first().innerText().catch(() => '');
    check(`${tag} store unchanged after the refused write`, still.trim() === '1', still);
    await page.locator('[data-testid="console-editor"]').fill('MATCH (n) RETURN count(n) AS n');
    await page.getByRole('button', { name: 'Copy the query' }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    check(`${tag} console copy puts the query on the clipboard`, copied === 'MATCH (n) RETURN count(n) AS n', copied);
    await page.close();
  });

  await step(8, async () => {
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`/screen/07387595 ${error.message}`));
    await page.goto(`${base}screen/07387595`);
    await ready(page);
    await page.waitForSelector('[data-testid="export-json"]');
    const [json] = await Promise.all([page.waitForEvent('download'), page.locator('[data-testid="export-json"]').click()]);
    const jsonPath = `/tmp/linkmap_export_${width}.json`;
    await json.saveAs(jsonPath);
    const record = JSON.parse(readFileSync(jsonPath, 'utf8'));
    check(`${tag} memo JSON export parses with store sha and statements`, json.suggestedFilename() === 'linkmap-memo-07387595.json' && record.format === 'linkmap-memo/1' && record.company.number === '07387595' && /^[0-9a-f]{64}$/.test(record.store.sha256) && record.statements.length >= 10 && record.owners.length > 0, `${record.owners.length} owners, ${record.statements.length} statements`);
    await page.locator('[data-testid="export-link"]').click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    check(`${tag} memo permalink copied`, link === 'https://trylinkmap.vercel.app/screen/07387595', link);
    await page.locator('[data-testid="export-filing-note"]').click();
    await page.waitForFunction(() => window.__linkmap?.lastFilingNote, null, { timeout: 15000 });
    const note = await page.evaluate(() => navigator.clipboard.readText());
    const noteParts = ['LinkMap filing note', '(07387595)', 'OFAC 50% rule:', 'UK owned or controlled:', 'EU owned or controlled:', 'Ownership chain', 'https://find-and-update.company-information.service.gov.uk/company/07387595/persons-with-significant-control', 'ofac_50 (queries/ofac_50.cypher)', 'https://trylinkmap.vercel.app/screen/07387595'];
    const missing = noteParts.filter((part) => !note.includes(part));
    check(`${tag} filing note copied as plain text with verdicts, chain, register pages and statements`, missing.length === 0 && !/<[a-z]/i.test(note), missing.length ? `missing ${missing.join(', ')}` : `${note.split('\n').length} lines`);
    await page.emulateMedia({ media: 'print' });
    const hidden = await page.evaluate(() => ['header', '#run-cypher', '[data-testid="download-memo"]'].map((selector) => { const node = document.querySelector(selector); return !node || getComputedStyle(node).display === 'none' || node.closest('[data-print="hide"]') !== null && getComputedStyle(node.closest('[data-print="hide"]')).display === 'none'; }));
    const footer = await page.locator('[data-testid="print-footer"]').evaluate((node) => getComputedStyle(node).display !== 'none' && node.textContent.includes('/screen/07387595'));
    const pdf = await page.pdf({ format: 'A4' }).catch(() => null);
    check(`${tag} print view hides controls and shows the permalink`, hidden.every(Boolean) && footer, JSON.stringify(hidden));
    if (pdf) check(`${tag} memo prints to PDF`, pdf.length > 10000, `${pdf.length} bytes`);
    await page.emulateMedia({ media: 'screen' });
    await page.close();
  });

  await step(9, async () => {
    const page = await open('/screen/01544410');
    await ready(page);
    await page.waitForSelector('[data-testid="what-if-memo"]');
    const options = await page.locator('[data-testid="what-if-owner"] option').count();
    check(`${tag} what-if lists the owners`, options > 0, String(options));
    await page.locator('[data-testid="what-if-run"]').click();
    await page.waitForSelector('[data-testid="what-if-result"]', { timeout: 30000 });
    const discard = await page.locator('[data-testid="what-if-discard"]').innerText();
    check(`${tag} what-if designation is discarded and the copy restored`, /1 what-if designation existed/.test(discard) && /0 remain/.test(discard) && /equal those from before/.test(discard) && !/DO NOT/.test(discard), discard.replace(/\s+/g, ' ').slice(0, 120));
    const summary = await page.locator('[data-testid="what-if-summary"]').innerText();
    check(`${tag} what-if states the outcome`, /Designating .* alone/.test(summary), summary);
    await page.close();
  });

  await step(10, async () => {
    const page = await open('/');
    await page.evaluate(() => localStorage.removeItem('linkmap.tour.dismissed'));
    await page.waitForTimeout(400);
    await page.locator('[data-testid="tour-start"]').first().click();
    await page.waitForURL(new RegExp(`/screen/${demoCompany}`));
    await ready(page);
    const tour = page.locator('[data-testid="tour"]');
    await tour.waitFor({ timeout: 60000 });
    const dialog = tour.getByRole('dialog');
    check(`${tag} tour opens from the landing page`, await dialog.isVisible());
    const firstTitle = await dialog.locator('#tour-title').innerText();
    check(`${tag} tour starts on the verdict`, firstTitle === 'The answer', firstTitle);
    check(`${tag} tour focuses its Next button`, await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'tour-next'));
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(300);
    const second = await dialog.locator('#tour-title').innerText();
    check(`${tag} tour advances by keyboard`, second === 'The ownership chain', second);
    const steps = (await dialog.innerText()).match(/of (\d+)/)?.[1];
    check(`${tag} tour has 5 or 6 steps`, steps === '5' || steps === '6', steps);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check(`${tag} tour closes on Escape`, (await page.locator('[data-testid="tour"]').count()) === 0);
    check(`${tag} tour dismissal remembered`, (await page.evaluate(() => localStorage.getItem('linkmap.tour.dismissed'))) === '1');
    await page.locator('[data-testid="tour-start"]').click();
    await tour.waitFor();
    for (let step = 0; step < Number(steps) - 1; step += 1) await page.locator('[data-testid="tour-next"]').click();
    const lastTitle = await dialog.locator('#tour-title').innerText();
    check(`${tag} tour ends on the console`, lastTitle === 'Run the Cypher yourself', lastTitle);
    await page.locator('[data-testid="tour-next"]').click();
    check(`${tag} tour Done closes`, (await page.locator('[data-testid="tour"]').count()) === 0);
    await page.close();
  });

  await step(11, async () => {
    const proof = JSON.parse(readFileSync(join(web, 'src', 'data', 'proof.json'), 'utf8'));
    const page = await open(`/screen/${demoCompany}`);
    await ready(page);
    await page.waitForSelector('[data-testid="proof-support"]');
    const support = await page.locator('[data-testid="proof-support"]').innerText();
    const records = proof.companies[demoCompany].records;
    check(`${tag} blocked memo says what the block rests on`, support.startsWith(`Rests on ${records} records;`) && support.includes(demoCompany), support);
    const liveLine = await page.locator('[data-testid="proof-live"]').innerText();
    check(`${tag} blocked memo says it was checked live`, /^Checked live on \d{1,2} \w{3}\. .*chain is intact\.$/.test(liveLine), liveLine);
    await page.goto(`${base}screen/01544410`);
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    check(`${tag} memo outside the ${Object.keys(proof.companies).length} shows no proof lines`, (await page.locator('[data-testid^="proof-"]').count()) === 0);
    await page.close();
  });

  const fitsWidth = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  await step(12, async () => {
    const checkFile = readFileSync(join(web, '..', 'results', 'setaside_check.txt'), 'utf8');
    for (const number of ['02873779', demoCompany]) {
      const expected = checkFile.match(new RegExp(`^AGREE .*\\(?${number}\\)?: page offers (\\d+) records, (\\d+) unblock it alone`, 'm'));
      const page = await open(`/screen/${number}`);
      await ready(page);
      await page.waitForSelector('[data-testid="set-aside-record"]', { timeout: 60000 });
      const records = page.locator('[data-testid="set-aside-record"]');
      const offered = await records.count();
      check(`${tag} ${number} set-aside offers the records setaside_check.txt lists`, expected && offered === Number(expected[1]), `${offered} on the page, ${expected?.[1]} in the check`);
      check(`${tag} ${number} set-aside starts blocked`, (await page.locator('[data-testid="set-aside-before"]').innerText()) === 'Blocked');
      let unblocking = 0;
      for (let index = 0; index < offered; index += 1) {
        const toggle = records.nth(index).locator('[data-testid="set-aside-toggle"]');
        await toggle.click();
        await page.waitForFunction(() => window.__linkmap?.lastSetAside && document.querySelector('[data-testid="set-aside-summary"]'), null, { timeout: 30000 });
        check(`${tag} ${number} record ${index + 1} toggles to set aside`, (await toggle.getAttribute('aria-pressed')) === 'true');
        const after = await page.locator('[data-testid="set-aside-after"]').innerText();
        const proof = await page.locator('[data-testid="set-aside-proof"]').innerText();
        check(`${tag} ${number} record ${index + 1} rebuilt without exactly one relationship`, /^Rebuilt without 1 stored relationship \((\d+) in the loaded graph, (\d+) in the scratch copy\)/.test(proof) && (() => { const [, a, b] = proof.match(/\((\d+) in the loaded graph, (\d+) in/); return Number(a) - Number(b) === 1; })(), proof);
        if (after !== 'Blocked') unblocking += 1;
        await toggle.click();
        await page.waitForFunction(() => !document.querySelector('[data-testid="set-aside-summary"]'));
        check(`${tag} ${number} record ${index + 1} restores`, (await toggle.getAttribute('aria-pressed')) === 'false');
      }
      check(`${tag} ${number} set-aside: records that unblock it alone match setaside_check.txt`, expected && unblocking === Number(expected[2]), `${unblocking} on the page, ${expected?.[2]} in the check`);
      await records.nth(0).locator('[data-testid="set-aside-toggle"]').click();
      await page.waitForSelector('[data-testid="set-aside-summary"]');
      await records.nth(1).locator('[data-testid="set-aside-toggle"]').click();
      await page.waitForFunction(() => document.querySelector('[data-testid="set-aside-summary"]')?.textContent?.includes('these 2 records'), null, { timeout: 30000 });
      check(`${tag} ${number} two records set aside together`, (await page.locator('[data-testid="set-aside-record"][data-aside="true"]').count()) === 2);
      check(`${tag} ${number} set-aside fits ${width} px`, await fitsWidth(page));
      await page.locator('[data-testid="set-aside-reset"]').click();
      await page.waitForFunction(() => !document.querySelector('[data-testid="set-aside-record"][data-aside="true"]'));
      check(`${tag} ${number} restore every record clears the set-aside`, (await page.locator('[data-testid="set-aside-summary"]').count()) === 0);
      check(`${tag} ${number} memo verdict unchanged after set-asides`, (await page.locator('[data-testid="set-aside-before"]').innerText()) === 'Blocked');
      await page.close();
    }
  });

  await step(13, async () => {
    const page = await open('/screen/02873779');
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    await page.locator('[data-testid="console-toggle"]').click();
    await page.locator('[data-testid="console-editor"]').waitFor();
    const settle = () => page.waitForFunction(() => document.querySelector('[data-testid="console-status"], [data-testid="console-error"]') && !document.querySelector('[data-testid="console-run"]')?.disabled, null, { timeout: 30000 });
    await page.locator('[data-testid="console-explain"]').click();
    await settle();
    const explainStatus = await page.locator('[data-testid="console-status"]').innerText();
    check(`${tag} console Explain returns Relate's plan without running`, explainStatus.startsWith('Planned without running') && (await page.locator('[data-testid="console-plan-row"]').count()) > 0 && (await page.locator('[data-testid="console-table"]').count()) === 0, explainStatus);
    const source = await page.locator('[data-testid="console-plan-source"]').innerText();
    check(`${tag} plan is labelled live from relate-wasm`, /^Live from @relate\/relate-wasm \d+\.\d+\.\d+ in this tab/.test(source), source.slice(0, 60));
    await page.locator('[data-testid="console-profile"]').click();
    await settle();
    const profileStatus = await page.locator('[data-testid="console-status"]').innerText();
    const header = await page.locator('[data-testid="console-plan"] thead').innerText();
    check(`${tag} console Profile shows rows, time and hits per operator`, /^1 row in [\d.]+ ms of query time \(parse [\d.]+, plan [\d.]+, execute [\d.]+ ms/.test(profileStatus) && header.includes('DB hits') && (await page.locator('[data-testid="console-table"] tbody tr').count()) === 1, profileStatus);
    const notices = await page.locator('[data-testid="console-notice"]').allInnerTexts();
    check(`${tag} console shows Relate's notices`, notices.length > 0 && notices.some((text) => text.includes('Missing index')), `${notices.length} notices`);
    await page.locator('[data-testid="memo-plans-run"]').click();
    await page.waitForSelector('[data-testid="memo-plans-summary"]', { timeout: 60000 });
    const planRows = await page.locator('[data-testid="memo-plans-row"]').count();
    const summary = await page.locator('[data-testid="memo-plans-summary"]').innerText();
    check(`${tag} every memo statement profiled with engine time and notices`, planRows === 15 && /^Profiled 15 statements in [\d.]+ ms of query time\. Relate raised notices on \d+ of them\.$/.test(summary), `${planRows} rows; ${summary}`);
    await page.locator('[data-testid="memo-plans-row"][data-statement="witness"] [data-testid="memo-plans-show"]').click();
    await settle();
    const editor = await page.locator('[data-testid="console-editor"]').inputValue();
    const selected = await page.locator('[data-testid="console-select"]').inputValue();
    check(`${tag} Show plan loads that statement and profiles it`, selected === 'witness' && editor.includes('MATCH') && (await page.locator('[data-testid="console-plan"] thead').innerText()).includes('DB hits'), selected);
    check(`${tag} console with plans fits ${width} px`, await fitsWidth(page));
    await page.close();
  });

  await step(14, async () => {
    const page = await open(`/screen/${demoCompany}`);
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    check(`${tag} the queries section offers Relate's plan before the console opens`, (await page.locator('#cypher [data-testid="cypher-profile-all"]').isVisible()) && (await page.locator('[data-testid="console"]').count()) === 0);
    await page.locator('[data-testid="cypher-profile-all"]').click();
    await page.waitForSelector('[data-testid="memo-plans-summary"]', { timeout: 60000 });
    const planRows = await page.locator('[data-testid="memo-plans-row"]').count();
    check(`${tag} Profile every memo statement from the queries section opens the console and profiles all`, planRows === 15 && (await page.locator('[data-testid="console-toggle"]').getAttribute('aria-expanded')) === 'true', `${planRows} rows`);
    const trigger = page.locator('#cypher button[aria-expanded]').filter({ hasText: 'ofac_50' }).first();
    await trigger.click();
    await page.locator('[data-testid="cypher-explain"][data-statement="ofac_50"]').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="console-select"]')?.value === 'ofac_50' && document.querySelector('[data-testid="console-status"]')?.textContent?.startsWith('Planned without running'), null, { timeout: 30000 });
    check(`${tag} Explain on a statement line loads it in the console and shows the plan`, (await page.locator('[data-testid="console-plan-row"]').count()) > 0);
    check(`${tag} queries section with plan buttons fits ${width} px`, await fitsWidth(page));
    await page.close();
  });

  await step(15, async () => {
    const page = await open('/screen/01965149');
    await ready(page);
    await page.waitForSelector('[data-testid="as-of-headline"]', { timeout: 10000 });
    const headline = page.locator('[data-testid="as-of-headline"]');
    const headlineText = await headline.innerText();
    check(`${tag} Chelsea FC memo top names the designation day and the past answer`, (await headline.getAttribute('data-day')) === '2022-03-10' && headlineText.includes('10 Mar 2022') && headlineText.includes('owned or controlled') && /fordstam/i.test(headlineText), headlineText.replace(/\s+/g, ' '));
    const reason = await page.locator('[data-testid="incomplete-summary"]').innerText();
    check(`${tag} Chelsea FC memo top says where the screen stops`, /^Incomplete because the screen stops at 22 Holdco Limited/i.test(reason), reason);
    check(`${tag} memo top with the past-date line fits ${width} px`, await fitsWidth(page));
    await page.waitForSelector('[data-testid="as-of-pick"]', { timeout: 60000 });
    const verdictOn = async (day) => {
      await page.locator(`[data-testid="as-of-pick"][data-day="${day}"]`).first().click();
      await page.waitForFunction((wanted) => window.__linkmap?.lastAsOf?.asof === wanted && document.querySelector('[data-testid="as-of-word"]'), day, { timeout: 30000 });
      return page.locator('[data-testid="as-of-word"]').innerText();
    };
    const before = await verdictOn('2022-03-09');
    check(`${tag} Chelsea FC on 9 Mar 2022, the day before Abramovich's designation: not owned or controlled`, before === 'Not owned or controlled', before);
    const on = await verdictOn('2022-03-10');
    const lines = await page.locator('[data-testid="as-of-result"] li').allInnerTexts();
    check(`${tag} Chelsea FC on 10 Mar 2022: owned or controlled through Fordstam`, on === 'Owned or controlled' && lines.some((line) => line.includes('Abramovich') && /fordstam/i.test(line)), `${on}; ${lines.join(' | ')}`);
    const todayPick = await page.locator('[data-testid="as-of-pick"]').last().getAttribute('data-day');
    const now = await verdictOn(todayPick);
    check(`${tag} Chelsea FC today: not owned or controlled`, now === 'Not owned or controlled', now);
    await page.locator('[data-testid="as-of-date"]').fill('2022-03-10');
    await page.locator('[data-testid="as-of-run"]').click();
    await page.waitForFunction(() => window.__linkmap?.lastAsOf?.asof === '2022-03-10');
    check(`${tag} any date typed in runs the same statement`, (await page.locator('[data-testid="as-of-word"]').innerText()) === 'Owned or controlled');
    check(`${tag} past-date panel fits ${width} px`, await fitsWidth(page));
    await page.close();
  });

  await step(16, async () => {
    const conflict = readFileSync(join(web, '..', 'results', 'nationality_check.txt'), 'utf8').match(/^ {2}companies resting only on CONFLICT persons: (.+)$/m);
    check(`${tag} nationality_check.txt lists the companies resting only on a nationality-conflict lead`, !!conflict);
    let worded = 0;
    for (const number of conflict ? conflict[1].split(', ') : []) {
      const page = await open(`/screen/${number}`);
      await ready(page);
      await page.waitForSelector('[data-testid="company-number"]');
      const leadParties = await page.$$eval('ul.designated > li', (items) => items.filter((item) => item.querySelector('[data-testid="designation-lead"]')).map((item) => JSON.parse(item.dataset.values).party));
      const weakParties = await page.$$eval('ul.designated > li', (items) => items.map((item) => JSON.parse(item.dataset.values)).filter((values) => values.strength === 'weak name match').map((values) => values.party));
      const body = await page.locator('body').innerText();
      const named = weakParties.filter((party) => body.includes(`UK-designated ${party}`) || body.includes(`Day ${party} was designated`));
      check(`${tag} ${number} a nationality-conflict lead is never shown as a designated person`, named.length === 0 && leadParties.length === weakParties.length, `${weakParties.length} weak, ${leadParties.length} worded as leads; named as designated: ${named.join(', ') || 'none'}`);
      worded += leadParties.length;
      await page.close();
    }
    check(`${tag} the conflict memos word at least one designation-date party as a lead`, worded > 0, String(worded));
  });

  for (const route of ['/portfolio', '/what-if']) {
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('pageerror', (error) => consoleErrors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    const response = await page.goto(`${base}${route.slice(1)}`);
    await page.waitForTimeout(1500);
    check(`${tag} ${route} returns 200`, response.status() === 200, String(response.status()));
    check(`${tag} ${route} renders a heading`, (await page.locator('main h1').first().innerText()).trim().length > 0);
    check(`${tag} ${route} has no console errors`, consoleErrors.length === 0, consoleErrors.join('; '));
    await page.close();
  }

  check(`${tag} no page errors`, errors.length === 0, errors.join('; '));
  await context.close();
}

await browser.close();
server?.close();
console.log(lines.join('\n'));
writeFileSync(join(web, '..', 'results', live ? 'web_interaction_check_live.txt' : 'web_interaction_check.txt'), `${lines.join('\n')}\n${lines.length - failed} of ${lines.length} passed\n${failed} failed\n`);
process.exit(failed ? 1 : 0);
