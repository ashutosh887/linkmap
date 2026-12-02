import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const live = process.env.LINKMAP_URL;
const server = live ? null : await serve([['/', join(web, 'dist')]]);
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
const routes = ['/', '/screen', '/screen/01544410', '/how-it-works', '/results'];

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
    check(`${tag} ${route} one h1`, (await page.locator('h1').count()) === 1);
    await page.close();
  }

  {
    const page = await open('/');
    await page.waitForTimeout(600);
    if (width < 768) {
      await page.getByRole('button', { name: 'Open menu' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      for (const name of ['Home', 'Screen', 'How it works', 'Results', 'GitHub']) {
        check(`${tag} mobile menu has ${name}`, (await dialog.getByRole('link', { name }).count()) > 0);
      }
      await dialog.getByRole('link', { name: 'How it works' }).click();
      await page.waitForURL('**/how-it-works');
      await page.waitForTimeout(600);
      check(`${tag} mobile menu navigates and closes`, (await page.getByRole('dialog').count()) === 0);
    } else {
      for (const [name, url] of [['Screen', '/screen'], ['How it works', '/how-it-works'], ['Results', '/results']]) {
        await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
        await page.waitForURL(`**${url}`);
        check(`${tag} header nav ${name}`, page.url().endsWith(url));
      }
      await page.getByRole('link', { name: 'LinkMap home' }).click();
      await page.waitForURL(`${origin}/`);
      check(`${tag} wordmark returns home`, true);
    }
    await page.close();
  }

  {
    const page = await open('/');
    await page.waitForTimeout(600);
    const tabs = page.getByRole('tab');
    const count = await tabs.count();
    check(`${tag} three tabs`, count === 3, String(count));
    const seen = new Set();
    for (let index = 0; index < count; index += 1) {
      await tabs.nth(index).click();
      await page.waitForTimeout(400);
      const panel = await page.locator('[role="tabpanel"]:not([inert])').first().innerText();
      seen.add(panel);
      check(`${tag} tab ${index + 1} selected`, (await tabs.nth(index).getAttribute('aria-selected')) === 'true');
    }
    check(`${tag} tabs show different panels`, seen.size === 3);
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
  }

  {
    const page = await open('/screen/01544410');
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    const accordion = page.getByRole('button', { name: 'The rule' }).first();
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
    check(`${tag} graph is visible`, graphBox.height >= 300);
    const nodeFont = await page.locator('[data-testid="graph"] text').first().evaluate((node) => node.getBoundingClientRect().height);
    check(`${tag} graph text is legible`, nodeFont >= 8, `${nodeFont.toFixed(1)} px`);
    const owner = page.locator('[data-testid="graph-owner"]').first();
    await owner.focus();
    await page.keyboard.press('Enter');
    check(`${tag} graph owner toggles by keyboard`, (await owner.getAttribute('aria-pressed')) !== null);
    await page.close();
  }

  {
    const page = await open('/screen');
    await ready(page);
    await page.fill('#query', 'bank sad');
    await page.waitForSelector('[data-testid="suggestion"]');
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
  }

  {
    const page = await open('/screen/01544410');
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    await page.reload();
    await ready(page);
    await page.waitForSelector('[data-testid="company-number"]');
    check(`${tag} direct load and refresh of /screen/01544410`, (await page.locator('[data-testid="company-number"]').innerText()).includes('01544410'));
    await page.close();
  }

  check(`${tag} no page errors`, errors.length === 0, errors.join('; '));
  await context.close();
}

await browser.close();
server?.close();
console.log(lines.join('\n'));
writeFileSync(join(web, '..', 'results', live ? 'web_interaction_check_live.txt' : 'web_interaction_check.txt'), `${lines.join('\n')}\n${failed} failed\n`);
process.exit(failed ? 1 : 0);
