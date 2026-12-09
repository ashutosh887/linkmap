import { chromium } from 'playwright';
import { runMemoryChecks } from './portfolio_memory_check.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(web, '..');
const args = process.argv.slice(2);
const memoryOnly = args.includes('--memory-only');
const namesOnly = args.includes('--names');
const shotDir = process.env.LINKMAP_SHOTS;
const remoteArg = args.find((arg) => !arg.startsWith('--')) || process.env.LINKMAP_URL;
const remote = remoteArg ? `${remoteArg.replace(/\/$/, '')}/` : undefined;
const SEED = 887;
const TARGET = 100;
const RUN_TIMEOUT_MS = 15 * 60 * 1000;
const NUMBER = /^[0-9A-Z]{8}$/;

const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const exampleNumbers = JSON.parse(readFileSync(join(web, 'src', 'data', 'examples.json'), 'utf8')).map((entry) => entry.number);
const verdictLines = readFileSync(join(repo, 'results', 'four_regime_verdicts.tsv'), 'utf8').split('\n').filter(Boolean);
const verdictColumn = verdictLines[0].split('\t').indexOf('number');
const verdictNumbers = verdictLines.slice(1).map((line) => line.split('\t')[verdictColumn]);

const shardDir = join(web, 'public', 'shards');
const shardCompanies = readdirSync(shardDir)
  .filter((file) => file.endsWith('.json.gz'))
  .sort()
  .map((file) => JSON.parse(gunzipSync(readFileSync(join(shardDir, file)))).companies.map((row) => row[0]).filter((number) => NUMBER.test(number)));
const known = new Set(shardCompanies.flat());

const seeded = [...new Set([...exampleNumbers, ...verdictNumbers])];
const missing = seeded.filter((number) => !known.has(number));
if (missing.length) throw new Error(`seed numbers missing from shards: ${missing.join(', ')}`);
const exampleCount = new Set(exampleNumbers).size;
const verdictCount = new Set(verdictNumbers).size;
const numbers = seeded.slice(0, TARGET);
const random = mulberry32(SEED);
const chosen = new Set(numbers);
while (numbers.length < TARGET) {
  const shard = shardCompanies[Math.floor(random() * shardCompanies.length)];
  const number = shard[Math.floor(random() * shard.length)];
  if (!chosen.has(number)) {
    chosen.add(number);
    numbers.push(number);
  }
}
const randomCount = numbers.length - Math.min(seeded.length, TARGET);

const EXPECTED_SCRIPT = `
import json, sys
sys.path.insert(0, 'scripts')
import memo, re, time
out = {}
for number in json.loads(sys.argv[1]):
    started = time.time()
    built = memo.build_memo(str(memo.ROOT / 'linkmap.rl'), number, 4)
    text = memo.render_text(built)
    lines = text.split('\\n')
    ofac = next(line for line in lines if line.startswith('OFAC: '))
    uk = next(line for line in lines if line.startswith('UK: '))
    eu = next(line for line in lines if line.startswith('EU: '))
    eu_rows = memo.sanctions_verdicts.run(str(memo.ROOT / 'linkmap.rl'), memo.sanctions_verdicts.load_statement('eu_owned_or_controlled'), {'number': number})
    out[number] = {'ofac': ofac, 'uk': uk, 'eu': eu, 'listed_eu': bool(eu_rows and eu_rows[0]['directly_listed']), 'flags': len(built['psc_flags']), 'loops': len(built['ownership_loops']), 'found': 'No ultimate owners found' not in text}
print(json.dumps(out))
`;

const two = (value) => Number(value).toFixed(2);

const nameManifest = JSON.parse(readFileSync(join(web, 'public', 'names', 'manifest.json'), 'utf8'));
const registerNames = new Map(nameManifest.starts.flatMap((_, position) => JSON.parse(gunzipSync(readFileSync(join(web, 'public', 'names', `${String(position).padStart(3, '0')}.json.gz`)))).map(([number, name]) => [number, name])));
const exampleNumber = (name) => JSON.parse(readFileSync(join(web, 'src', 'data', 'examples.json'), 'utf8')).find((entry) => entry.name === name)?.number;
const NAME_CASES = [
  { input: 'Chelsea Football Club', number: exampleNumber('Chelsea Football Club Limited'), level: 'same' },
  { input: 'Volga-Dnepr UK', number: exampleNumber('Volga-Dnepr UK Ltd.'), level: 'same' },
  { input: 'John Lewis Partnership', number: exampleNumber('John Lewis Partnership PLC'), level: 'same' },
  { input: 'Dyson Technology', number: exampleNumber('Dyson Technology Limited'), level: 'same' },
  { input: 'Nord Gold', number: exampleNumber('Nord Gold PLC'), level: 'same' },
  { input: 'Tesco', number: '00445790', register: 'TESCO PLC', level: 'same' },
  { input: 'Rolls-Royce', number: '01003142', register: 'ROLLS-ROYCE PLC', level: 'same' },
  { input: 'Marks & Spencer', number: '00214436', register: 'MARKS AND SPENCER P.L.C.', level: 'same' },
  { input: 'Jagaur Land Rover', number: exampleNumber('Jaguar Land Rover Limited'), level: 'similar' },
  { input: 'Gazprom Neft', number: null, level: 'none' },
];
const TYPED_NUMBER = exampleNumber('NIOC International Affairs (London)');
const VERDICT_FIELDS = { ofac: 'ofac_verdict', uk: 'uk_verdict', eu: 'eu_verdict' };
const PAGE_WORDS = { 'not blocked': 'none', 'not owned or controlled': 'none' };
const tsvVerdicts = new Map(verdictLines.slice(1).map((line) => {
  const cells = line.split('\t');
  const header = verdictLines[0].split('\t');
  return [cells[verdictColumn], Object.fromEntries(Object.entries(VERDICT_FIELDS).map(([field, column]) => [field, PAGE_WORDS[cells[header.indexOf(column)]] ?? cells[header.indexOf(column)]]))];
}));
const ANSWER_FIELDS = ['found', 'ofac', 'ofacLo', 'ofacHi', 'uk', 'eu', 'euLo', 'euHi', 'listedOfac', 'listedUk', 'listedEu', 'flags', 'loops', 'incomplete'];

const parseCsv = (text) => {
  const lines = text.trim().split('\n');
  const header = lines[0]?.split(',') ?? [];
  const cells = lines.slice(1).map((line) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((cell) => cell.replace(/,$/, '').replace(/^"(.*)"$/s, '$1').replace(/""/g, '"')));
  return cells.map((row) => Object.fromEntries(header.map((name, at) => [name, row[at] ?? ''])));
};

async function runNameChecks({ browser, base }) {
  const lines = [];
  let failures = 0;
  const check = (name, ok, detail = '') => {
    if (!ok) failures += 1;
    const line = `${ok ? 'PASS' : 'FAIL'} names: ${name}${detail ? ` (${detail})` : ''}`;
    lines.push(line);
    console.log(line);
  };
  for (const entry of NAME_CASES.filter((item) => item.number)) {
    check(`fixture ${entry.input} -> ${entry.number} is in the names file`, registerNames.has(entry.number) && (!entry.register || registerNames.get(entry.number) === entry.register), registerNames.get(entry.number) ?? 'absent');
  }
  check(`fixture: no names-file row equals "${NAME_CASES.at(-1).input}"`, ![...registerNames.values()].some((name) => name.toUpperCase().replace(/[^A-Z0-9]/g, '').startsWith('GAZPROMNEFT')));
  for (const width of [1280, 390]) {
    const errors = [];
    const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${base}portfolio`);
    const csvInput = ['counterparty,company_number', ...NAME_CASES.map((entry) => `"${entry.input}",`), `NIOC International Affairs,${TYPED_NUMBER}`].join('\n');
    if (width === 1280) await page.locator('#portfolio-sample-names').click();
    else await page.locator('#portfolio-input').fill(csvInput);
    if (width === 390) {
      const parsed = await page.locator('#portfolio-parsed').innerText();
      check(`${width}: CSV text with a counterparty column parses ${NAME_CASES.length} names and 1 number`, parsed.startsWith(`1 company number and ${NAME_CASES.length} names ready`), parsed);
      await page.locator('#portfolio-run').click();
    }
    const started = Date.now();
    await page.waitForFunction(() => window.__linkmap?.portfolio?.done === true, null, { timeout: RUN_TIMEOUT_MS });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const run = await page.evaluate(() => JSON.parse(JSON.stringify(window.__linkmap.portfolio)));
    const matches = new Map((run.names ?? []).map((match) => [match.input, match]));
    const byNumber = new Map(run.rows.map((row) => [row.number, row]));
    check(`${width}: ${NAME_CASES.length} names matched and screened in ${seconds} s`, matches.size === NAME_CASES.length);
    for (const entry of NAME_CASES) {
      const match = matches.get(entry.input);
      const top = match?.candidates?.[0];
      check(`${width}: "${entry.input}" -> ${entry.number ?? 'not matched'}, ${entry.level}`, match?.picked === entry.number && match?.level === entry.level,
        match ? `picked ${match.picked ?? 'none'} ${top && match.picked ? `"${top.name}"` : ''}, ${match.level}, similarity ${top ? top.similarity.toFixed(2) : '-'}, shared ${match.sharedName}` : 'no match record');
      if (entry.number) {
        const row = byNumber.get(entry.number);
        const listed = tsvVerdicts.get(entry.number);
        check(`${width}: ${entry.number} screened, answer ${row ? `OFAC ${row.ofac}, UK ${row.uk}, EU ${row.eu}${row.incomplete ? ', INCOMPLETE' : ''}` : 'missing'}`, Boolean(row?.found)
          && (!listed || Object.keys(VERDICT_FIELDS).every((field) => row[field] === listed[field])), listed ? `four_regime_verdicts.tsv: OFAC ${listed.ofac}, UK ${listed.uk}, EU ${listed.eu}` : 'not in four_regime_verdicts.tsv');
      }
    }
    const unmatchedRow = page.locator(`#portfolio-names-table tr[data-input="${NAME_CASES.at(-1).input}"]`);
    check(`${width}: the unmatched name is listed in the names table`, (await unmatchedRow.count()) === 1 && /No match/.test(await unmatchedRow.innerText()));
    check(`${width}: page says names stay in the tab`, /no name you paste is sent anywhere/.test(await page.locator('[data-testid=names-note]').innerText()));
    if (width === 390) {
      check(`${width}: typed number ${TYPED_NUMBER} screened beside the names`, Boolean(byNumber.get(TYPED_NUMBER)?.found));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${width}: no sideways scroll`, overflow <= 0, `${overflow} px`);
      const typedRun = await context.newPage();
      typedRun.on('pageerror', (error) => errors.push(error.message));
      await typedRun.goto(`${base}portfolio`);
      const pickedNumbers = NAME_CASES.flatMap((entry) => (entry.number ? [entry.number] : []));
      await typedRun.locator('#portfolio-input').fill(pickedNumbers.join('\n'));
      await typedRun.locator('#portfolio-run').click();
      await typedRun.waitForFunction(() => window.__linkmap?.portfolio?.done === true, null, { timeout: RUN_TIMEOUT_MS });
      const typedRows = new Map((await typedRun.evaluate(() => JSON.parse(JSON.stringify(window.__linkmap.portfolio.rows)))).map((row) => [row.number, row]));
      const differ = pickedNumbers.filter((number) => ANSWER_FIELDS.some((field) => JSON.stringify(typedRows.get(number)?.[field]) !== JSON.stringify(byNumber.get(number)?.[field])));
      check(`${width}: each matched company gets the same answer as when its number is typed`, differ.length === 0, differ.length ? differ.join(', ') : `${pickedNumbers.length} of ${pickedNumbers.length} equal on ${ANSWER_FIELDS.join(', ')}`);
      await typedRun.close();
    }
    if (width === 1280) {
      const misspelt = NAME_CASES.find((entry) => entry.level === 'similar');
      const record = matches.get(misspelt.input);
      const other = record?.candidates?.find((candidate) => candidate.number !== record.picked);
      check(`${width}: "${misspelt.input}" offers more than one company to pick from`, Boolean(other), record?.candidates?.map((candidate) => `${candidate.number} ${candidate.name}`).join('; '));
      if (other) {
        await page.locator(`select[aria-label="Company for ${misspelt.input}"]`).selectOption(other.number);
        await page.locator(`#portfolio-table tr[data-number="${other.number}"]`).waitFor({ timeout: 120000 });
        const gone = await page.locator(`#portfolio-table tr[data-number="${misspelt.number}"]`).count();
        const after = await page.evaluate(() => JSON.parse(JSON.stringify(window.__linkmap.portfolio)));
        check(`${width}: picking ${other.number} for "${misspelt.input}" screens it and drops ${misspelt.number}`, gone === 0 && after.rows.some((row) => row.number === other.number && row.found) && after.names.find((match) => match.input === misspelt.input)?.byHand === true);
        const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#portfolio-download-csv').click()]);
        const csv = parseCsv(readFileSync(await download.path(), 'utf8'));
        const unmatched = csv.filter((row) => row.result === 'Not matched');
        check(`${width}: CSV lists the unmatched name as Not matched`, unmatched.length === 1 && unmatched[0].your_name === NAME_CASES.at(-1).input, unmatched.map((row) => row.your_name).join('; '));
        const named = csv.filter((row) => row.number && row.your_name);
        check(`${width}: CSV carries your name for every screened row`, named.length === NAME_CASES.length - 1 && named.some((row) => row.number === other.number && row.your_name === misspelt.input), `${named.length} rows`);
        const [markdownDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#portfolio-download-md').click()]);
        const markdown = readFileSync(await markdownDownload.path(), 'utf8');
        check(`${width}: report has a Names matched table with the unmatched name`, markdown.includes('## Names matched') && markdown.includes(`| ${NAME_CASES.at(-1).input} | not matched |`));
        await page.locator(`select[aria-label="Company for ${misspelt.input}"]`).selectOption(misspelt.number);
        await page.locator(`#portfolio-table tr[data-number="${misspelt.number}"]`).waitFor({ timeout: 120000 });
      }
    }
    if (shotDir) {
      mkdirSync(shotDir, { recursive: true });
      await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
      await page.screenshot({ path: join(shotDir, `portfolio-names-${width}.png`), fullPage: true });
    }
    check(`${width}: no page errors`, errors.length === 0, errors.join('; '));
    await context.close();
  }
  return { lines, failures };
}

const cliInputs = () => [join(repo, 'linkmap.rl'), ...readdirSync(join(repo, 'queries')).map((file) => join(repo, 'queries', file)), join(repo, 'scripts', 'memo.py'), join(repo, 'scripts', 'sanctions_verdicts.py')]
  .filter(existsSync).map((file) => `${file}:${statSync(file).mtimeMs}`);

const cliValues = (list) => {
  const key = createHash('sha256').update(JSON.stringify([list, EXPECTED_SCRIPT, cliInputs()])).digest('hex').slice(0, 16);
  const cache = join(tmpdir(), `linkmap_portfolio_expected_${key}.json`);
  if (existsSync(cache)) return JSON.parse(readFileSync(cache, 'utf8'));
  const raw = JSON.parse(execFileSync('python3', ['-c', EXPECTED_SCRIPT, JSON.stringify(list)], { cwd: repo, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));
  writeFileSync(cache, JSON.stringify(raw));
  return raw;
};

const expectedFor = (list) => {
  const raw = cliValues(list);
  const expected = {};
  for (const [number, entry] of Object.entries(raw)) {
    const ofac = entry.ofac.match(/^OFAC: (blocked|possibly blocked), aggregate ([\d.]+)% to ([\d.]+)% .*directly listed: (True|False)$/);
    const uk = entry.uk.match(/^UK: (owned or controlled|possibly owned) \(.*directly designated: (True|False)$/);
    const eu = entry.eu.match(/^EU: (owned or controlled|possibly owned), aggregate ([\d.]+)% to ([\d.]+)% .*directly listed: (True|False)$/);
    expected[number] = {
      ofac: ofac ? ofac[1] : 'none',
      ofacLo: ofac ? two(ofac[2]) : null,
      ofacHi: ofac ? two(ofac[3]) : null,
      ofacDirect: ofac ? ofac[4] === 'True' : false,
      uk: uk ? uk[1] : 'none',
      ukDirect: uk ? uk[2] === 'True' : false,
      eu: eu ? eu[1] : 'none',
      euLo: eu ? two(eu[2]) : null,
      euHi: eu ? two(eu[3]) : null,
      euDirect: eu ? eu[4] === 'True' : false,
      listedEu: entry.listed_eu,
      flags: entry.flags,
      loops: entry.loops,
    };
  }
  return expected;
};

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const expectedStarted = Date.now();
const expected = memoryOnly || namesOnly ? {} : expectedFor(numbers);
if (!memoryOnly && !namesOnly) console.log(`expected values for ${numbers.length} companies from memo.py (cached per store, queries and scripts) in ${((Date.now() - expectedStarted) / 1000).toFixed(1)} s`);

const mismatches = [];
let pageError = null;
const server = remote ? null : await serve([['/', process.env.LINKMAP_DIST ?? join(web, 'dist')]]);
const base = remote ?? `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
let portfolio = null;
let csvText = '';
let memory = { lines: [], failures: 0 };
let names = { lines: [], failures: 0 };
try {
  names = await runNameChecks({ browser, base });
  if (!memoryOnly && !namesOnly) {
    const page = await browser.newPage();
    page.on('pageerror', (error) => { pageError = error.message; });
    await page.goto(`${base}portfolio`);
    await page.locator('#portfolio-input').fill(numbers.join('\n'));
    await page.locator('#portfolio-run').click();
    await page.waitForFunction(() => window.__linkmap?.portfolio?.done === true, null, { timeout: RUN_TIMEOUT_MS });
    portfolio = await page.evaluate(() => JSON.parse(JSON.stringify(window.__linkmap.portfolio)));
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#portfolio-download-csv').click()]);
    csvText = readFileSync(await download.path(), 'utf8');
  }
  if (!namesOnly) memory = await runMemoryChecks({ browser, base });
} finally {
  await browser.close();
  server?.close();
}

writeFileSync(join(repo, 'results', 'portfolio_names_check.txt'), `date: ${new Date().toISOString()}\n${names.lines.join('\n')}\nfailures: ${names.failures}\n`);
console.log(`name checks: ${names.lines.length - names.failures} PASS, ${names.failures} FAIL`);
if (namesOnly) process.exit(names.failures ? 1 : 0);

const rows = new Map((portfolio?.rows ?? []).map((row) => [row.number, row]));
const fields = ['ofac', 'ofacLo', 'ofacHi', 'ofacDirect', 'uk', 'ukDirect', 'eu', 'euLo', 'euHi', 'euDirect', 'listedEu', 'flags', 'loops'];
const normalise = (field, value) => ((field === 'ofacLo' || field === 'ofacHi' || field === 'euLo' || field === 'euHi') && value != null ? two(value) : value);
let equal = 0;
for (const number of memoryOnly ? [] : numbers) {
  const row = rows.get(number);
  if (!row) {
    mismatches.push(`${number}: no row in page output`);
    console.log(`FAIL ${number} no row`);
    continue;
  }
  const wrong = fields.filter((field) => normalise(field, row[field]) !== expected[number][field]);
  if (!row.found) wrong.push('found');
  if (wrong.length) {
    for (const field of wrong) {
      const detail = `${number} ${field}: page ${JSON.stringify(row[field])} memo.py ${JSON.stringify(expected[number][field])}`;
      mismatches.push(detail);
      console.log(`FAIL ${detail}`);
    }
  } else {
    equal += 1;
    console.log(`PASS ${number}`);
  }
}
if (pageError) console.log(`FAIL page error: ${pageError}`);

const csvLines = csvText.trim().split('\n');
const csvHeader = csvLines[0]?.split(',') ?? [];
const csvColumn = (name) => csvHeader.indexOf(name);
const csvRows = new Map(csvLines.slice(1).map((line) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((cell) => cell.replace(/,$/, '').replace(/^"(.*)"$/s, '$1').replace(/""/g, '"'))).map((cells) => [cells[0], cells]));
const csvWrong = memoryOnly ? [] : numbers.filter((number) => {
  const cells = csvRows.get(number);
  const want = expected[number];
  return !cells || cells[csvColumn('eu_verdict')] !== want.eu || cells[csvColumn('eu_lo_pct')] !== (want.euLo ?? '') || cells[csvColumn('eu_hi_pct')] !== (want.euHi ?? '')
    || cells[csvColumn('eu_listed_directly')] !== String(want.listedEu) || cells[csvColumn('ofac_verdict')] !== want.ofac || cells[csvColumn('uk_verdict')] !== want.uk;
});
if (!memoryOnly && (csvColumn('eu_verdict') < 0 || csvWrong.length)) mismatches.push(`csv export: ${csvColumn('eu_verdict') < 0 ? 'no eu_verdict column' : `rows differ for ${csvWrong.join(', ')}`}`);

const wallSeconds = portfolio ? (portfolio.ms / 1000).toFixed(1) : 'n/a';
const report = [
  `date: ${new Date().toISOString()}`,
  `seed: ${SEED} (mulberry32); ${exampleCount} from examples.json, ${verdictCount} from four_regime_verdicts.tsv, ${randomCount} random (deduped union ${seeded.length})`,
  `fields compared with scripts/memo.py on linkmap.rl: ${fields.join(', ')}; UN not loaded in the published store`,
  `companies screened: ${portfolio?.rows.length ?? 0} of ${numbers.length}`,
  `verdicts equal: ${equal} of ${numbers.length}`,
  `mismatches: ${mismatches.length ? `\n  ${mismatches.join('\n  ')}` : 'none'}`,
  `page error: ${pageError ?? 'none'}`,
  `csv export: ${csvLines.length - 1} rows; columns ${csvHeader.join(', ')}; OFAC, UK and EU columns equal to memo.py: ${numbers.length - csvWrong.length} of ${numbers.length}`,
  `total wall time: ${wallSeconds} s`,
  `median per-company ms: ${portfolio ? median(portfolio.rows.map((row) => row.ms)).toFixed(1) : 'n/a'}`,
  `shard fetches: ${portfolio?.shardFetches ?? 'n/a'}`,
  'numbers:',
  numbers.join('\n'),
  '',
].join('\n');
mkdirSync(join(repo, 'results'), { recursive: true });
if (!memoryOnly) writeFileSync(join(repo, 'results', 'portfolio_check.txt'), report);
writeFileSync(join(repo, 'results', 'portfolio_memory_check.txt'), `date: ${new Date().toISOString()}\n${memory.lines.join('\n')}\nfailures: ${memory.failures}\n`);
if (!memoryOnly) console.log(`${equal} of ${numbers.length} equal; wall ${wallSeconds} s`);
console.log(`memory checks: ${memory.lines.length - memory.failures} PASS, ${memory.failures} FAIL`);
process.exit(mismatches.length || pageError || memory.failures || names.failures ? 1 : 0);
