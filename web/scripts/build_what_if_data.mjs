import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const results = join(web, '..', 'results');
const read = (name) => readFileSync(join(results, name), 'utf8');
const ROW_LIMIT = 200;
const MEMO_NUMBER = /^[A-Z0-9]{8}$/;

const grab = (text, pattern, label) => {
  const match = text.match(pattern);
  if (!match) throw new Error(`${label} not found`);
  return match;
};

const [header, ...body] = read('designation_impact.tsv').trim().split('\n').map((line) => line.split('\t'));
const column = Object.fromEntries(header.map((name, index) => [name, index]));
const rows = body.slice(0, ROW_LIMIT).map((cells) => {
  const number = cells[column.number];
  const memo = cells[column.kind] === 'Company' && MEMO_NUMBER.test(number) && !/^0+$/.test(number);
  return {
    rank: Number(cells[column.rank]),
    kind: cells[column.kind],
    party: cells[column.party],
    memo: memo ? number : '',
    confirmed: Number(cells[column.companies_at_50_lo]),
    possible: Number(cells[column.companies_at_50_hi]),
    reached: Number(cells[column.companies_reached]),
  };
});

const impact = read('designation_impact.txt');
const number = (text) => Number(text.replace(/,/g, ''));
const stats = {
  partiesWithStake: number(grab(impact, /parties that own a company with a share band: (\d+)/, 'parties with stake')[1]),
  partiesReachingFifty: number(grab(impact, /would reach 50% \(upper bound\) in at least one company: (\d+)/, 'parties reaching 50')[1]),
  partiesTwoOrMore: number(grab(impact, /2 or more companies at a confirmed 50% or more: (\d+)/, 'two or more')[1]),
  partiesTenOrMore: number(grab(impact, /10 or more companies at a confirmed 50% or more: (\d+)/, 'ten or more')[1]),
};

const transaction = read('what_if_check.txt');
const agree = grab(transaction, /agree with a clean rollback: (\d+) of (\d+)/, 'rollback agreement');
const hand = read('what_if_handcheck.txt');
const standing = grab(hand, /(\d+) of (\d+) sampled reached companies still show/, 'hand-check');
const intermediate = grab(hand, /through an intermediate company: (\d+)/, 'intermediate');
const requests = grab(hand, /live requests: (\d+) fresh GETs/, 'requests');
const seed = grab(hand, /seed (\d+)/, 'seed');
const date = grab(hand, /check date: (\S+)/, 'check date');

const data = {
  stats,
  transaction: { agreed: Number(agree[1]), of: Number(agree[2]) },
  handCheck: {
    standing: Number(standing[1]),
    of: Number(standing[2]),
    throughIntermediate: Number(intermediate[1]),
    freshRequests: Number(requests[1]),
    seed: Number(seed[1]),
    date: date[1],
  },
  rows,
};

mkdirSync(join(web, 'src', 'data'), { recursive: true });
const target = join(web, 'src', 'data', 'what_if.json');
writeFileSync(target, `${JSON.stringify(data)}\n`);
console.log(`${rows.length} rows, ${rows.filter((row) => row.memo).length} with a memo link, written to src/data/what_if.json`);
