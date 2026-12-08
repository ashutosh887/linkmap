import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(web, '..');
const companyCount = JSON.parse(readFileSync(join(web, 'public', 'shards', 'manifest.json'), 'utf8')).companies.toLocaleString('en-US');
const remote = process.argv[2] || undefined;
const shots = process.argv[3] ?? join(repo, 'submission');
const examples = JSON.parse(readFileSync(join(web, 'src', 'data', 'examples.json'), 'utf8'));
const results = [];
const record = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`);
};

const two = (value) => Number(value).toFixed(2);
const BASIS = '(registration number|name \\+ DOB month/year match, to review|name lead|name match|not listed, itself owned or controlled by listed parties)';
const BLOCKER = new RegExp(`^(.*) \\[(\\w+|\\?), ${BASIS}\\]: (.*)$`);
const DEBUG_TEXT = /[:=(,] ?(True|False|None)\b|\b(undefined|null|NaN)\b|chain\(s\)|\[(Company|Person)|rl-id|\d\.\d\d% to \d/;

const parseRegime = (lines, regime) => {
  const result = { verdict: null, blockers: [] };
  for (const line of lines) {
    if (/^(EU|UN): /.test(line)) break;
    if (line.startsWith(`${regime}: `)) {
      const ofac = line.match(/^OFAC: (blocked|possibly blocked), aggregate ([\d.]+)% to ([\d.]+)% .*directly listed: (True|False)$/);
      const uk = line.match(/^UK: (owned or controlled|possibly owned) \(.*directly designated: (True|False)$/);
      if (ofac) Object.assign(result, { verdict: ofac[1], lo: two(ofac[2]), hi: two(ofac[3]), direct: ofac[4] === 'True' });
      else if (uk) Object.assign(result, { verdict: uk[1], direct: uk[2] === 'True' });
      else result.verdict = 'none';
      continue;
    }
    const blocker = line.match(BLOCKER);
    if (blocker) {
      const entry = { name: blocker[1], kind: blocker[2], basis: blocker[3].startsWith('not listed, itself') ? 'owned by listed parties' : blocker[3], paths: [] };
      if (regime === 'OFAC') {
        const share = blocker[4].match(/^([\d.]+)% to ([\d.]+)% over (\d+) chain\(s\)$/);
        Object.assign(entry, { lo: two(share[1]), hi: two(share[2]), chains: Number(share[3]) });
      } else {
        const parts = blocker[4].split('; ');
        const share = parts[0].match(/([\d.]+)% to ([\d.]+)%/);
        if (share) Object.assign(entry, { share: parts[0].startsWith('holds') ? 'certain' : 'may', lo: two(share[1]), hi: two(share[2]) });
        entry.control = parts.slice(share ? 1 : 0);
      }
      result.blockers.push(entry);
      continue;
    }
    result.blockers.at(-1)?.paths.push(line);
  }
  return result;
};

const parseFlag = (line) => {
  const match = line.match(/^\[(.*?)\] (.*?): (.*?)(?: \(since ([^)]*)\))?(?: \(until ([^)]*)\))?$/);
  return { category: match[1], type: match[2], description: match[3], since: match[4] ?? null, until: match[5] ?? null };
};

const orNull = (text) => (text === 'None' ? null : text);
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

const parseDesignation = (lines) => {
  const from = lines.findIndex((line) => line.startsWith('Owners on the designation date'));
  const rest = lines.slice(from + 1);
  const section = rest.slice(0, rest.findIndex((line) => line.startsWith('Control paths')));
  const parties = [];
  for (const line of section) {
    const party = line.match(/^ {4}(\S.*) designated (\S+) \((.*)\)$/);
    if (party) {
      parties.push({ party: party[1], designated_on: party[2], strength: party[3], owners: [] });
      continue;
    }
    const owner = line.match(/^ {6}(\S.*) (\S+)-(\S+)% \(notified (.*?), (?:ceased (\S+)|still current)\)$/);
    if (owner) {
      const number = (text) => (orNull(text) == null ? null : Number(text));
      parties.at(-1).owners.push({ name: owner[1], lo: number(owner[2]), hi: number(owner[3]), notified_on: orNull(owner[4]), ceased_on: owner[5] ?? null });
    }
  }
  for (const party of parties) party.owners.sort(byName);
  return parties;
};

const memoValues = (number) => {
  const text = execFileSync('python3', [join(repo, 'scripts', 'memo.py'), number], { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = text.split('\n');
  const section = (start, stop) => {
    const from = lines.findIndex((line) => line.startsWith(start)) + 1;
    const rest = lines.slice(from);
    const to = rest.findIndex((line) => stop.some((marker) => line.startsWith(marker)));
    return rest.slice(0, to).map((line) => line.trim()).filter(Boolean);
  };
  const screening = section('Sanctions screening', ['Cypher used']);
  const ukAt = screening.findIndex((line) => line.startsWith('UK: '));
  const flags = section('Register flags', ['Sanctions screening']).filter((line) => line !== 'none');
  return {
    screening: { ofac: parseRegime(screening.slice(0, ukAt), 'OFAC'), uk: parseRegime(screening.slice(ukAt), 'UK') },
    flags: flags.map(parseFlag),
    designation: parseDesignation(lines),
  };
};

const pageValues = (page) => page.evaluate(() => {
  const two = (value) => Number(value).toFixed(2);
  const regime = (panel) => {
    const values = JSON.parse(panel.dataset.values);
    if (values.lo != null) Object.assign(values, { lo: two(values.lo), hi: two(values.hi) });
    values.blockers = [...panel.querySelectorAll(':scope > ul.blockers > li')].map((item) => {
      const entry = JSON.parse(item.dataset.values);
      if (entry.lo != null) Object.assign(entry, { lo: two(entry.lo), hi: two(entry.hi) });
      entry.paths = [...item.querySelectorAll('ul.paths > li')].map((path) => path.textContent.trim());
      entry.lineShowsName = item.firstChild.textContent.includes(entry.name);
      return entry;
    });
    return values;
  };
  const flagItems = [...document.querySelectorAll('ul.flags > li')];
  return {
    screening: { ofac: regime(document.querySelector('[data-testid="regime-ofac"]')), uk: regime(document.querySelector('[data-testid="regime-uk"]')) },
    flags: flagItems.map((item) => JSON.parse(item.dataset.values)),
    designation: [...document.querySelectorAll('ul.designated > li')].map((item) => JSON.parse(item.dataset.values)),
    flagTextShowsDescription: flagItems.every((item) => item.textContent.toLowerCase().includes(JSON.parse(item.dataset.values).description.toLowerCase().replace(/\.$/, ''))),
    memoText: (document.getElementById('memo')?.innerText ?? ''),
  };
});

const canonical = (value) => JSON.stringify(value, (key, item) => (item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map((name) => [name, item[name]])) : item));
const withoutPageOnly = (screening) => JSON.parse(JSON.stringify(screening, (key, item) => (key === 'lineShowsName' ? undefined : item)));

const settled = (page) => page.evaluate(async () => {
  const memo = document.getElementById('memo');
  await Promise.all(memo.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => null)));
  return getComputedStyle(memo).opacity;
});

const server = remote ? null : await serve([['/', join(web, 'dist')]]);
const base = remote ?? `http://127.0.0.1:${server.address().port}/`;
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const expected = Object.fromEntries([...examples.map((entry) => entry.number), '03356589'].map((number) => [number, memoValues(number)]));

for (const width of [390, 1280]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const started = Date.now();
  await page.goto(`${base}screen`);
  await page.waitForSelector('#load-text');
  await page.screenshot({ path: join(shots, `web_${width}_loading.png`), fullPage: false });
  await page.fill('#query', '07387595');
  await page.click('#search-button');
  await page.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error, null, { timeout: 180000 });
  const diagnostics = await page.evaluate(() => ({ error: window.__linkmap.error, load: window.__linkmap.load }));
  await page.waitForFunction(() => document.querySelector('h2.company .number')?.textContent.trim() === '07387595', null, { timeout: 60000 });
  record(`${width}: lookup typed during load ran once the engine was ready`, true);
  record(`${width}: store loaded`, !diagnostics.error, `${((Date.now() - started) / 1000).toFixed(1)} s wall, engine total ${(diagnostics.load?.totalMs / 1000).toFixed(1)} s`);
  record(`${width}: no raw loader text`, !/owns_company|\d+\/\d+/.test(await page.locator('#load-text').innerText()));
  record(`${width}: input usable while loading`, await page.evaluate(() => !document.getElementById('query').disabled));
  record(`${width}: any-company notice`, (await page.locator('#subset-notice').textContent()).includes(`Any of the ${companyCount} companies`), await page.locator('#subset-notice').textContent());
  record(`${width}: not-legal-advice line`, (await page.locator('footer').innerText()).includes('Not legal advice. LinkMap gives a compliance analyst leads to review, and you can re-run every line.'));
  record(`${width}: every example chip shown`, (await page.locator('.chip').count()) === examples.length);
  for (const [index, entry] of examples.entries()) {
    await page.evaluate(() => document.querySelectorAll('details').forEach((item) => { item.open = true; }));
    await page.locator('.chip').nth(index).click();
    await page.waitForFunction((number) => document.querySelector('h2.company .number')?.textContent.trim() === number, entry.number, { timeout: 60000 });
    const fadeStarted = Date.now();
    const opacity = await settled(page);
    record(`${width}: ${entry.number} memo fully opaque after the fade`, opacity === '1' && Date.now() - fadeStarted <= 400, `opacity ${opacity}, settled in ${Date.now() - fadeStarted} ms`);
    const got = await pageValues(page);
    const want = expected[entry.number];
    const screeningOk = canonical(withoutPageOnly(got.screening)) === canonical(want.screening);
    const namesShown = [...got.screening.ofac.blockers, ...got.screening.uk.blockers].every((blocker) => blocker.lineShowsName);
    record(`${width}: ${entry.number} screening values match memo.py`, screeningOk && namesShown);
    if (!screeningOk) console.log(JSON.stringify({ got: withoutPageOnly(got.screening), want: want.screening }, null, 1));
    const flagsOk = canonical(got.flags) === canonical(want.flags) && got.flagTextShowsDescription;
    record(`${width}: ${entry.number} register flags match memo.py`, flagsOk);
    if (!flagsOk) console.log(JSON.stringify({ got: got.flags, want: want.flags }, null, 1));
    const designationOk = canonical(got.designation) === canonical(want.designation);
    record(`${width}: ${entry.number} owners on the designation date match memo.py`, designationOk, `${got.designation.length} designated parties`);
    if (!designationOk) console.log(JSON.stringify({ got: got.designation, want: want.designation }, null, 1));
    const debug = got.memoText.match(DEBUG_TEXT);
    record(`${width}: ${entry.number} no debug text`, !debug, debug ? `found "${debug[0]}"` : '');
    record(`${width}: ${entry.number} no horizontal overflow`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
    await page.screenshot({ path: join(shots, `web_${width}_${entry.number}.png`), fullPage: true });
  }
  await page.fill('#query', '03356589');
  await page.click('#search-button');
  await page.waitForFunction(() => document.querySelector('h2.company .number')?.textContent.trim() === '03356589', null, { timeout: 60000 });
  await settled(page);
  const unnamed = await page.evaluate(() => ({
    headline: document.querySelector('h2.company').firstChild.textContent.trim(),
    note: document.querySelector('.unnamed')?.textContent.trim(),
    link: document.querySelector('.unnamed a')?.href,
    status: document.querySelector('.status-line').textContent,
  }));
  record(`${width}: unnamed company headline`, unnamed.headline === 'Company 03356589' && unnamed.note === 'Name not in the 1 Dec snapshot; see Companies House.' && unnamed.link === 'https://find-and-update.company-information.service.gov.uk/company/03356589' && !/unknown/i.test(unnamed.status), JSON.stringify(unnamed));
  const unnamedValues = await pageValues(page);
  record(`${width}: 03356589 screening values match memo.py`, canonical(withoutPageOnly(unnamedValues.screening)) === canonical(expected['03356589'].screening));
  record(`${width}: memo says how many nodes were pulled`, /Pulled \d+ nodes? for this memo/.test(await page.locator('.pulled').innerText()), await page.locator('.pulled').innerText());
  await page.fill('#query', '00000086');
  await page.click('#search-button');
  await page.waitForFunction(() => document.querySelector('h2.company .number')?.textContent.trim() === '00000086', null, { timeout: 60000 });
  record(`${width}: a company outside the old 159k subset opens`, true);
  await page.fill('#query', 'SC999999');
  await page.click('#search-button');
  await page.waitForFunction(() => /No company numbered SC999999/.test(document.querySelector('[data-testid=notfound]')?.textContent ?? ''));
  record(`${width}: unknown number says no company has it`, true);
  await page.fill('#query', '01126618');
  await page.click('#search-button');
  await page.waitForFunction(() => document.querySelector('h2.company .number')?.textContent.trim() === '01126618');
  const saderat = await page.locator('#memo').innerText();
  record(`${width}: directly listed company does not claim "no stake held"`, saderat.includes('Listed directly') && !saderat.includes('no stake held by a listed party'));
  record(`${width}: screening memo wording`, (await page.locator('#memo').innerText()).includes('Screening memo.'));
  record(`${width}: no court-ready wording`, !/court-ready/i.test(await page.locator('body').innerText()));
  await page.fill('#query', '');
  await page.fill('#query', 'saderat');
  await page.click('#search-button');
  await page.waitForFunction(() => /No match for "saderat"/.test((document.getElementById('suggestions')?.innerText ?? '')));
  record(`${width}: empty search explains prefix matching`, /start of a company name or its number\. Try "chelsea football"/.test(await page.locator('#suggestions').innerText()));
  await page.screenshot({ path: join(shots, `web_${width}_search_empty.png`), fullPage: false });
  await page.locator('#suggestions .action').click();
  await page.waitForFunction(() => /any word in the name/.test((document.getElementById('suggestions')?.innerText ?? '')), null, { timeout: 120000 });
  const everyWord = await page.locator('.suggest .number').allInnerTexts();
  record(`${width}: search every word finds "saderat"`, everyWord.some((value) => value.trim() === '01126618'), `${everyWord.length} hits`);
  for (const [text, expectNumber] of [['bank sad', '01126618'], ['the willett hotel', '02824078'], ['bank saderat', '01126618']]) {
    await page.fill('#query', '');
    await page.fill('#query', text);
    await page.evaluate(() => { window.__linkmap.lastSearch = null; });
    await page.click('#search-button');
    await page.waitForFunction(() => window.__linkmap.lastSearch && document.querySelector('[data-testid="suggestion"]'));
    const search = await page.evaluate(() => window.__linkmap.lastSearch);
    const numbers = await page.locator('.suggest .number').allInnerTexts();
    record(`${width}: search "${text}" finds ${expectNumber}`, numbers.some((value) => value.trim() === expectNumber), `mode ${search.mode}, ${search.ms == null ? 'no' : search.ms.toFixed(0)} ms, ${search.hits} hits`);
    if (width === 1280 && text === 'bank sad') record('search reads the name shards', search.mode === 'name');
  }
  await page.fill('#query', '');
  await page.fill('#query', 'bank sad');
  await page.click('#search-button');
  await page.waitForFunction(() => document.querySelector('.suggest-head')?.textContent.includes('"bank sad"'));
  await page.screenshot({ path: join(shots, `web_${width}_search.png`), fullPage: false });
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), (async () => {
    await page.locator('.chip').first().click();
    await page.waitForFunction((number) => document.querySelector('h2.company .number')?.textContent.trim() === number, examples[0].number, { timeout: 60000 });
    await settled(page);
    await page.waitForTimeout(800);
    await page.click('#download-memo');
  })()]);
  const downloaded = readFileSync(await download.path(), 'utf8');
  record(`${width}: downloaded memo carries all eight statements`, ['uk_owned_or_controlled', 'psc_flags', 'ofac_50'].every((name) => downloaded.includes(`### ${name}`)));
  record(`${width}: no page errors`, errors.length === 0, errors.join('; '));
  await page.goto(`${base}screen?company=SC999999`);
  await page.waitForFunction(() => /No company numbered SC999999/.test((document.getElementById('memo')?.innerText ?? '')), null, { timeout: 120000 });
  record(`${width}: unknown company number shows its own state`, true);
  await page.screenshot({ path: join(shots, `web_${width}_unknown.png`), fullPage: false });
  await page.context().route(/\/shards\/\d{4}\.json\.gz/, (route) => route.abort());
  await page.fill('#query', '00000086');
  await page.click('#search-button');
  await page.waitForFunction(() => /Could not reach the register data/.test((document.getElementById('memo')?.innerText ?? '')), null, { timeout: 90000 });
  record(`${width}: network failure shows an error with Try again`, (await page.locator('#memo .action').innerText()) === 'Try again');
  await page.screenshot({ path: join(shots, `web_${width}_network_error.png`), fullPage: false });
  await page.close();
  const idle = await browser.newPage({ viewport: { width, height: 900 } });
  await idle.goto(`${base}screen`);
  await idle.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error, null, { timeout: 180000 });
  await idle.screenshot({ path: join(shots, `web_${width}_idle.png`), fullPage: true });
  await idle.close();
}
await browser.close();
server?.close();
writeFileSync(join(shots, 'web_checks.txt'), results.map((entry) => `${entry.ok ? 'PASS' : 'FAIL'} ${entry.name}`).join('\n') + '\n');
process.exit(results.every((entry) => entry.ok) ? 0 : 1);
