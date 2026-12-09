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

const demo = JSON.parse(readFileSync(join(web, '..', 'facts', 'identity.json'), 'utf8')).demo_company;
section(`hero: facts/identity.json demo_company, ${demo.name}, ${demo.number}`);
const demoRow = tsvRow('sanctions_verdicts.tsv', demo.number);
const demoRegimes = tsvRow('four_regime_verdicts.tsv', demo.number);
const supportBlock = read('support_set.txt').split(/\n(?=\d+\. )/).find((block) => block.includes(`(${demo.number}): aggregate`));
if (!supportBlock) throw new Error(`support_set.txt has no entry for ${demo.number}`);
note('support_set.txt', supportBlock.split('\n')[0]);
const party = (text) => {
  const [, name, id] = text.match(/^(.*?)(?: \(([^()]*)\))?$/);
  return { name, id };
};
const holdings = [...supportBlock.matchAll(/^ {3}[-+] (.+?) -> (.+?) \((\w+)\), band (\d+)-(\d+)%, source:/gm)].map(([line, owner, to, toNumber, lo, hi]) => {
  note('support_set.txt', line);
  return { ownerText: owner, owner: party(owner), to, toNumber, lo: Number(lo), hi: Number(hi) };
});
const listings = [...supportBlock.matchAll(/^ {3}[-+] (.+?) -> (OFAC SDN \d+ [^[]+?) \[.*list match: \S+ \((\w+)\)/gm)].map(([line, owner, entry, strength]) => {
  note('support_set.txt', line);
  return { owner, entry, strength };
});
const chainUp = (number, seen) => {
  for (const holding of holdings.filter((item) => item.toNumber === number)) {
    const listing = listings.find((item) => item.owner === holding.ownerText);
    if (listing) return { links: [holding], listing };
    if (holding.owner.id && !seen.has(holding.owner.id)) {
      const above = chainUp(holding.owner.id, new Set([...seen, holding.owner.id]));
      if (above) return { links: [...above.links, holding], listing: above.listing };
    }
  }
  return null;
};
const heroChain = chainUp(demo.number, new Set([demo.number]));
if (!heroChain) throw new Error(`support_set.txt: no chain from ${demo.number} up to a listed party`);
const demoStatus = read('register_status.txt').match(new RegExp(`^${demo.number} \\| [^|]+ \\| ([^|]+?) \\|`, 'm'));
if (demoStatus) note('register_status.txt', demoStatus[0]);
const heroOwner = heroChain.links[0].owner.name;
const hero = {
  number: demo.number,
  name: demoRow.name,
  links: heroChain.links.map((link) => ({ from: link.owner.name, fromKind: link.owner.id ? 'Company' : 'Person', to: link.to, toNumber: link.toNumber, lo: link.lo, hi: link.hi })),
  listed: { name: heroOwner, entry: heroChain.listing.entry.trim(), dobMatch: heroChain.listing.strength === 'dob_match' },
  effective: {
    owner: heroOwner,
    lo: heroChain.links.reduce((share, link) => (share * link.lo) / 100, 100),
    hi: heroChain.links.reduce((share, link) => (share * link.hi) / 100, 100),
    verdict: 'confirmed',
  },
  ofac: demoRow.ofac_verdict,
  onList: Object.entries(demoRegimes).some(([key, value]) => key.endsWith('_directly_listed') && value === 'true'),
  status: demoStatus ? demoStatus[1] : '',
  sources: ['facts/identity.json', 'results/sanctions_verdicts.tsv', 'results/four_regime_verdicts.tsv', 'results/support_set.txt', 'results/register_status.txt'],
};

section('case: list lookup against the graph');
const listLookup = {
  listed: number('ofac50_counts.txt', /^company-and-dob-matched-person-blockers confirmed and directly listed: (\d+)$/m),
  confirmed: number('ofac50_counts.txt', /^company-and-dob-matched-person-blockers confirmed \(lo>=50\): (\d+)$/m),
  unlisted: number('ofac50_counts.txt', /^company-and-dob-matched-person-blockers confirmed, blocked but on no list: (\d+)$/m),
};

section('case: two hops, UK and EU, not OFAC');
const TWO_HOP = '11305710';
const twoHopRow = tsvRow('sanctions_verdicts.tsv', TWO_HOP);
const twoHopRegimes = tsvRow('four_regime_verdicts.tsv', TWO_HOP);
const twoHop = {
  number: TWO_HOP,
  name: twoHopRow.name,
  ukPath: twoHopRow.uk_paths.split(' > '),
  verdicts: { ofac: twoHopRegimes.ofac_verdict, uk: twoHopRegimes.uk_verdict, eu: twoHopRegimes.eu_verdict },
  onList: Object.entries(twoHopRegimes).some(([key, value]) => key.endsWith('_directly_listed') && value === 'true'),
  middle: '',
};
twoHop.middle = grab('sanctions_verdicts.tsv', new RegExp(`^(\\w{8})\\t${twoHop.ukPath[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\t`, 'm'))[1];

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
for (const company of [hero.number, twoHop.number, twoHop.middle, loopA, euOnly.number, gleif.number]) {
  const memo = await memoJson(company);
  live[company] = {
    name: memo.company.name,
    rulings: { ofac: memo.rulings.ofac.word, uk: memo.rulings.uk.word, eu: memo.rulings.eu.word },
    owners: chainsOf(memo),
    eu: (memo.eu_owned_or_controlled?.blockers ?? []).map((blocker) => ({ name: blocker.name, lo: blocker.lo_pct, hi: blocker.hi_pct, paths: blocker.paths, controls: blocker.controls, dobMatch: blocker.dob_match })),
    uk: (memo.uk_owned_or_controlled?.blockers ?? []).map((blocker) => ({ name: blocker.name, lo: blocker.lo_pct, hi: blocker.hi_pct, paths: blocker.paths, dobMatch: blocker.dob_match })),
    status: memo.company.status,
    directOwners: [...new Set(memo.owners.flatMap((owner) => owner.chains.map((chain) => chain.path.at(-2))))],
    ofacListed: memo.owners.filter((owner) => (owner.ofac_listings ?? []).length > 0).map((owner) => owner.name),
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
  ['hero is the demo company and OFAC blocked', hero.name === demo.name && hero.ofac === 'blocked' && /^blocked$/i.test(live[hero.number].rulings.ofac)],
  ['hero is on no list itself', !hero.onList],
  ['hero effective stake equals the live memo', live[hero.number].owners.some((owner) => owner.name === hero.effective.owner && owner.lo === hero.effective.lo && owner.hi === hero.effective.hi)],
  ['EU-only company has an EU blocker in the live memo', live[euOnly.number].eu.length > 0],
  ['two-hop case: UK and EU owned or controlled, OFAC not blocked, on no list', twoHop.verdicts.uk === 'owned or controlled' && twoHop.verdicts.eu === 'owned or controlled' && twoHop.verdicts.ofac === 'not blocked' && !twoHop.onList],
  ['two-hop case: live memo UK blocker reaches it through two hops', live[twoHop.number].uk.some((blocker) => blocker.name === twoHop.ukPath[0] && blocker.paths.some((path) => path.length === 3))],
  ['two-hop case: live memo EU blocker sits on a path from the same party', live[twoHop.number].eu.some((blocker) => blocker.paths.some((path) => path[0] === twoHop.ukPath[0]))],
  ['two-hop case: the middle company\'s live memo has the same party as a name and birth month and year EU match', live[twoHop.middle].eu.some((blocker) => blocker.name === twoHop.ukPath[0] && blocker.dobMatch)],
  ['two-hop case: both companies active in the snapshot', live[twoHop.number].status === 'Active' && live[twoHop.middle].status === 'Active'],
  ['two-hop case: no owner carries an OFAC listing', live[twoHop.number].ofacListed.length === 0 && /^not blocked/i.test(live[twoHop.number].rulings.ofac)],
  ['two-hop case: the register names one direct owner, the middle company of the UK path', live[twoHop.number].directOwners.length === 1 && live[twoHop.number].directOwners[0] === twoHop.ukPath[1]],
  ['loop company shows a loop in the live memo', live[loopA].loops.length > 0],
  ['GLEIF case shows a declared parent in the live memo', live[gleif.number].declaredParents.some((row) => row.parent_lei === gleif.parentLei)],
  ['Latvian company is reached by its listed owner in the live memo', live[latvia.regcode].ofac.some((blocker) => blocker.name === latvia.blocker && blocker.lo === latvia.stake)],
];
log.push('', 'checks');
for (const [name, ok] of checks) log.push(`  ${ok ? 'PASS' : 'FAIL'} ${name}`);
const failed = checks.filter(([, ok]) => !ok).length;

const data = { hero, cases: { listLookup, twoHop, loop, euOnly, latvia, gleif, whatIf }, live };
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
