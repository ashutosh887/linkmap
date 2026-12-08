import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const results = join(web, '..', 'results');
const SUPPORT = 'support_set.txt';
const LIVE = 'live_source_check.txt';
const read = (name) => readFileSync(join(results, name), 'utf8');
const MONTHS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };

const grab = (file, text, pattern) => {
  const match = text.match(pattern);
  if (!match) throw new Error(`${file} has no line matching ${pattern}`);
  return match;
};
const withoutId = (name) => name.replace(/ \([^()]*\)$/, '');

const supportText = read(SUPPORT);
const supportBlocks = supportText.split(/\n(?=\d+\. )/).slice(1);
const support = new Map();
for (const block of supportBlocks) {
  const head = grab(SUPPORT, block, /^\d+\. (?:.* \(([A-Z0-9]{8})\)|([A-Z0-9]{8})): aggregate/);
  const number = head[1] ?? head[2];
  const [, used, critical] = grab(SUPPORT, block, /facts used: (\d+); critical: (\d+)/).map(Number);
  const deciding = [...block.matchAll(/^ {3}- (.+)$/gm)].map(([, fact]) => {
    const psc = fact.match(/, source: PSC statement on ([A-Z0-9]{8}) notified \d{4}-\d{2}-\d{2},/);
    if (psc) return { kind: 'psc', company: psc[1] };
    const listing = fact.match(/ -> OFAC SDN (\d+) /);
    if (listing) return { kind: 'ofac', entry: listing[1] };
    throw new Error(`${SUPPORT}: unknown fact for ${number}: ${fact}`);
  });
  if (deciding.length !== critical) throw new Error(`${SUPPORT}: ${number} lists ${deciding.length} facts, says critical ${critical}`);
  grab(SUPPORT, block, new RegExp(`This block rests on ${used} stored facts`));
  support.set(number, { records: used, deciding });
}
const supportTotal = Number(grab(SUPPORT, supportText, /companies resting on a single critical stored fact \(exactly 1 fact whose removal unblocks it\): (\d+)/)[1]);
const singles = [...support.values()].filter((entry) => entry.deciding.length === 1).length;
if (singles !== supportTotal) throw new Error(`${SUPPORT}: ${singles} companies with one deciding fact, totals say ${supportTotal}`);

const liveText = read(LIVE);
const checked = grab(LIVE, liveText, /^run finished: (\d{4}-\d{2}-\d{2}) /m)[1];
const [, day, month, year] = grab(LIVE, liveText, /^source 2: OFAC SDN list, .* Last-Modified \w{3}, (\d{2}) (\w{3}) (\d{4}) /m);
const ofacModified = `${year}-${MONTHS[month]}-${day}`;
const liveBlocks = liveText.split(/\n\n(?=[A-Z0-9]{8} {2})/).slice(1);
const live = new Map();
for (const block of liveBlocks) {
  const number = grab(LIVE, block, /^([A-Z0-9]{8}) {2}/)[1];
  const hops = [...block.matchAll(/^ {4}hop .*: (match|changed|ceased|not found)$/gm)].map((match) => match[1]);
  const listed = [...block.matchAll(/^ {2}listed party: (.+)\n {4}OFAC SDN ent_num \d+ \(.*\): (.+)$/gm)].map(([, party, status]) => ({
    party: withoutId(party),
    still: status.startsWith('still listed'),
  }));
  const intact = grab(LIVE, block, /^ {2}chain intact today: (yes|no)$/m)[1] === 'yes';
  if (!hops.length || !listed.length) throw new Error(`${LIVE}: ${number} has no hops or no listed party`);
  live.set(number, { hops: hops.length, matching: hops.filter((status) => status === 'match').length, intact, listed });
}
const [, intactTotal, companyTotal] = grab(LIVE, liveText, /^companies whose chain is intact today: (\d+) of (\d+)$/m).map(Number);
if (live.size !== companyTotal || [...live.values()].filter((entry) => entry.intact).length !== intactTotal) {
  throw new Error(`${LIVE}: parsed ${live.size} companies, totals say ${intactTotal} of ${companyTotal} intact`);
}

const numbers = [...support.keys()].sort();
const missing = numbers.filter((number) => !live.has(number)).concat([...live.keys()].filter((number) => !support.has(number)));
if (missing.length) throw new Error(`companies in one file but not the other: ${missing.join(', ')}`);

const data = {
  checked,
  ofacModified,
  companies: Object.fromEntries(numbers.map((number) => [number, { ...support.get(number), live: live.get(number) }])),
};
writeFileSync(join(web, 'src', 'data', 'proof.json'), `${JSON.stringify(data, null, 1)}\n`);
console.log(`${numbers.length} companies, ${singles} resting on one deciding record, checked live ${checked}, written to src/data/proof.json`);
