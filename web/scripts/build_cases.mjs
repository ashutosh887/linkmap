import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const results = join(web, '..', 'results');
const read = (name) => readFileSync(join(results, name), 'utf8');
const log = [];
const note = (file, line) => log.push(`  ${file}: ${line.trim()}`);

const grab = (file, pattern) => {
  const text = read(file);
  const match = text.match(pattern);
  if (!match) throw new Error(`${file} has no line matching ${pattern}`);
  note(file, match[0]);
  return match;
};
const number = (file, pattern) => Number(grab(file, pattern)[1]);
const tsvRow = (file, key) => {
  const [header, ...rows] = read(file).trim().split('\n').map((line) => line.split('\t'));
  const row = rows.find((cells) => cells[0] === key);
  if (!row) throw new Error(`${file} has no row ${key}`);
  note(file, row.join(' | '));
  return Object.fromEntries(header.map((name, index) => [name, row[index]]));
};
const band = (text) => {
  const [lo, hi] = text.replace(/%/g, '').split(/[-–]/).map(Number);
  return { lo, hi: hi ?? lo };
};

const section = (title) => log.push('', title);

section('hero: Robinbest Limited, 02873779');
const robinbest = tsvRow('sanctions_verdicts.tsv', '02873779');
const willett = tsvRow('sanctions_verdicts.tsv', '02824078');
const [, saidName, saidLo, saidHi, saidVerdict] = grab('neo4j_roundtrip.txt', /^ {2}source verdicts: OFAC blocked, owners \[\('([^']+)', ([\d.]+), ([\d.]+), '(\w+)'\)\]$/m);
const [saidMatch] = grab('person_matching.txt', /^ {2}OFAC SDN \d+ SAID, Salim Ahmed .*$/m);
const hero = {
  number: '02873779',
  name: robinbest.name,
  links: [
    { from: willett.ofac_paths.split(' > ')[0], fromKind: 'Person', to: willett.name, toNumber: '02824078', lo: Number(willett.ofac_lo_pct), hi: Number(willett.ofac_hi_pct) },
    { from: robinbest.ofac_paths.split(' > ')[0], fromKind: 'Company', to: robinbest.name, toNumber: '02873779', lo: Number(robinbest.ofac_lo_pct), hi: Number(robinbest.ofac_hi_pct) },
  ],
  listed: { name: willett.name, directly: willett.ofac_verdict === 'blocked' },
  effective: { owner: saidName, lo: Number(saidLo), hi: Number(saidHi), verdict: saidVerdict },
  ofac: robinbest.ofac_verdict,
  uk: robinbest.uk_verdict,
  personMatch: /month and year agree/.test(saidMatch) ? 'name and birth month and year agree' : 'name only',
  sources: ['results/sanctions_verdicts.tsv', 'results/neo4j_roundtrip.txt', 'results/person_matching.txt'],
};

section('case: list lookup against the graph');
const listLookup = {
  listed: number('ofac50_counts.txt', /^company-blockers-only confirmed and directly listed: (\d+)$/m),
  confirmed: number('ofac50_counts.txt', /^company-blockers-only confirmed \(lo>=50\): (\d+)$/m),
  unlisted: number('ofac50_counts.txt', /^company-blockers-only confirmed, blocked but on no list: (\d+)$/m),
};

section('case: ownership loop');
const [, loopA, loopB, loopNameA, loopNameB] = grab('ownership_rings.txt', /^ {2}1\. (\w{8}) (\w{8}) {2}(.+?) \| (.+)$/m);
const [, linkA, linkB, circular] = grab('ownership_rings.txt', new RegExp(`${loopNameB.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n {5}links (\\S+) > (\\S+); weakest lower bound \\d+%; circular stake (\\S+)`));
const loop = {
  numbers: [loopA, loopB],
  names: [loopNameA, loopNameB],
  links: [band(linkA), band(linkB)],
  circular: band(circular),
  loops: number('ownership_rings.txt', /^loops in all: (\d+), on \d+ distinct companies$/m),
  companies: number('ownership_rings.txt', /^loops in all: \d+, on (\d+) distinct companies$/m),
  trusteeLoops: number('ownership_rings.txt', /^loops with a trustee, nominee, custodian or EOT company among the members \(by name\): (\d+)$/m),
};

section('case: EU only');
const euRow = tsvRow('four_regime_verdicts.tsv', '06296371');
const euOnly = {
  number: '06296371',
  name: euRow.name,
  verdicts: { ofac: euRow.ofac_verdict, uk: euRow.uk_verdict, eu: euRow.eu_verdict },
  euOnlyCompanies: number('four_regime_counts.txt', /^\[all-blockers\] EU owned or controlled with no verdict under OFAC, UK or UN: (\d+)$/m),
  euOwned: number('four_regime_counts.txt', /^\[all-blockers\] EU owned or controlled: (\d+);/m),
};

section('case: Latvia');
const [, lvBlocker, lvBasis, lvStake, lvPath] = grab('lv_counts.txt', /^ {2}OFAC \| 40103836713 SIA "SAHIN" \| blocker (.+?) \((registration number)\) \| ([\d.]+)% \| (.+)$/m);
const latvia = {
  regcode: '40103836713',
  name: 'SIA "SAHIN"',
  blocker: lvBlocker,
  basis: lvBasis,
  stake: Number(lvStake),
  path: lvPath.split(' -> '),
  companies: number('lv_counts.txt', /^ {2}Latvian-registered companies: (\d+)$/m),
  verdicts: number('lv_four_regime_counts.txt', /^\[all-blockers\] companies with a verdict under at least one regime: (\d+)$/m),
};

section('case: GLEIF parent the PSC register does not show');
const [, gleifName, gleifNumber, gleifLei, gleifKind, gleifParent, gleifParentLei, gleifCountry, pscOwner, pscOwnerNumber, pscBand] = grab(
  'gleif_join.txt',
  /^ {3}1\. (.+?), company (\w{8}), LEI (\w{20})\n {6}GLEIF (\w+)_PARENT: (.+?) \((\w{20}), (\w{2}),.*\n {6}PSC register owner: Company (.+?) (\w{8}), OWNS (\S+)$/m,
);
const gleif = {
  number: gleifNumber,
  name: gleifName,
  lei: gleifLei,
  parentKind: gleifKind.toLowerCase(),
  parent: gleifParent,
  parentLei: gleifParentLei,
  parentCountry: gleifCountry,
  pscOwner,
  pscOwnerNumber,
  pscBand: band(pscBand),
  absent: number('gleif_layer_counts.txt', /^matched UK LEIs with at least one GLEIF parent absent from their PSC chain[^:]*: (\d+)$/m),
  withParent: number('gleif_layer_counts.txt', /^matched UK LEIs with a GLEIF parent: (\d+)$/m),
  outside: number('gleif_layer_counts.txt', /^distinct absent parents: \d+; registered outside Companies House: (\d+)$/m),
};

section('case: what if one owner were designated');
const [, wiParty, wiNumber, wiConfirmed, wiPossible] = grab('designation_impact.txt', /^1\. Company (.+?) (\w{8}) \(node \d+\): (\d+) confirmed, (\d+) possible/m);
const whatIf = {
  party: wiParty,
  number: wiNumber,
  confirmed: Number(wiConfirmed),
  possible: Number(wiPossible),
  transaction: number('what_if_check.txt', new RegExp(`^1\\. ${wiParty}: ranking \\d+, transaction (\\d+), rollback clean True$`, 'm')),
  agreed: number('what_if_check.txt', /^agree with a clean rollback: (\d+) of \d+$/m),
  checked: number('what_if_check.txt', /^agree with a clean rollback: \d+ of (\d+)$/m),
  parties: number('designation_impact.txt', /^parties that own a company with a share band: (\d+)$/m),
};

section('live memos, read from the built site (Relate WASM on the shards)');
const server = await serve([['/', join(web, 'dist')]]);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const memoJson = async (company) => {
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(`${base}/screen/${company}`);
  await page.waitForSelector('[data-testid="company-number"]', { timeout: 120000 });
  await page.locator('[data-testid="export-json"]').click();
  await page.waitForFunction(() => window.__linkmap?.lastJson, null, { timeout: 30000 });
  const memo = JSON.parse(await page.evaluate(() => window.__linkmap.lastJson));
  await page.close();
  return memo;
};
const chainsOf = (memo) => memo.owners.map((owner) => ({
  name: owner.name,
  type: owner.type,
  lo: owner.lo_pct,
  hi: owner.hi_pct,
  chains: owner.chains.map((chain) => ({ path: chain.path, lo: chain.lo_stakes, hi: chain.hi_stakes, chainLo: chain.chain_lo, chainHi: chain.chain_hi })),
}));
const live = {};
for (const company of ['02873779', loopA, euOnly.number, gleif.number]) {
  const memo = await memoJson(company);
  live[company] = {
    name: memo.company.name,
    rulings: { ofac: memo.rulings.ofac.word, uk: memo.rulings.uk.word, eu: memo.rulings.eu.word },
    owners: chainsOf(memo),
    eu: (memo.eu_owned_or_controlled?.blockers ?? []).map((blocker) => ({ name: blocker.name, lo: blocker.lo_pct, hi: blocker.hi_pct, paths: blocker.paths, controls: blocker.controls })),
    loops: (memo.ownership_loops ?? []).map((row) => row),
    declaredParents: memo.declared_parents ?? [],
  };
  log.push(`  /screen/${company}: OFAC ${live[company].rulings.ofac}; UK ${live[company].rulings.uk}; EU ${live[company].rulings.eu}; owners ${live[company].owners.map((owner) => `${owner.name} ${owner.lo}-${owner.hi}%`).join(', ') || 'none'}; loops ${live[company].loops.length}; declared parents ${live[company].declaredParents.length}`);
}
{
  const page = await browser.newPage();
  await page.goto(`${base}/lv`);
  await page.waitForFunction(() => window.__linkmap?.lvMemoFor, null, { timeout: 120000 });
  const summary = await page.evaluate((regcode) => window.__linkmap.lvMemoFor(regcode), latvia.regcode);
  live[latvia.regcode] = {
    ofac: (summary.ofac?.blockers ?? []).map((blocker) => ({ name: blocker.name, lo: blocker.lo_pct, hi: blocker.hi_pct, paths: blocker.paths })),
    owners: summary.owners.map((owner) => ({ lo: owner.lo, hi: owner.hi, verdict: owner.verdict, chains: owner.chains })),
  };
  log.push(`  /lv/${latvia.regcode}: OFAC blockers ${live[latvia.regcode].ofac.map((blocker) => `${blocker.name} ${blocker.lo}-${blocker.hi}%`).join(', ')}; owners ${live[latvia.regcode].owners.length}`);
  await page.close();
}
await browser.close();
server.close();

const checks = [
  ['hero effective stake equals the live memo', live['02873779'].owners.some((owner) => owner.name === hero.effective.owner && owner.lo === hero.effective.lo && owner.hi === hero.effective.hi)],
  ['EU-only company has an EU blocker in the live memo', live[euOnly.number].eu.length > 0],
  ['loop company shows a loop in the live memo', live[loopA].loops.length > 0],
  ['GLEIF case shows a declared parent in the live memo', live[gleif.number].declaredParents.some((row) => row.parent_lei === gleif.parentLei)],
  ['Latvian company is reached by its listed owner in the live memo', live[latvia.regcode].ofac.some((blocker) => blocker.name === latvia.blocker && blocker.lo === latvia.stake)],
];
log.push('', 'checks');
for (const [name, ok] of checks) log.push(`  ${ok ? 'PASS' : 'FAIL'} ${name}`);
const failed = checks.filter(([, ok]) => !ok).length;

const data = { hero, cases: { listLookup, loop, euOnly, latvia, gleif, whatIf }, live };
writeFileSync(join(web, 'src', 'data', 'cases.json'), `${JSON.stringify(data, null, 1)}\n`);
writeFileSync(join(results, 'cases.txt'), [
  'command: npm --prefix web run build && node web/scripts/build_cases.mjs',
  `date: ${new Date().toISOString().slice(0, 10)}`,
  'writes web/src/data/cases.json, which the /cases pages and the landing hero read. Every value below is a line from a committed results file or a memo the built site computed.',
  ...log,
  '',
  `checks failed: ${failed}`,
  '',
].join('\n'));
console.log(log.join('\n'));
if (failed) process.exit(1);
