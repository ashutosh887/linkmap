import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'web', 'public');
const supportFile = process.env.SUPPORT_SET ?? join(root, 'results', 'support_set.txt');
const outputFile = process.env.SETASIDE_OUT ?? join(root, 'results', 'setaside_check.txt');
const ORIGIN = 'http://linkmap.local';
const ofacStatement = readFileSync(join(root, 'queries', 'ofac_50.cypher'), 'utf8').trim();
const recordsStatement = readFileSync(join(root, 'web', 'src', 'engine', 'setaside_records.cypher'), 'utf8').trim();

const localPath = (url) => {
  const parsed = new URL(url);
  return parsed.protocol === 'file:' ? fileURLToPath(parsed) : join(publicDir, decodeURIComponent(parsed.pathname));
};

globalThis.fetch = async (input) => {
  const path = localPath(String(input?.url ?? input).split('?')[0]);
  const type = path.endsWith('.wasm') ? 'application/wasm' : path.endsWith('.json') ? 'application/json' : 'application/octet-stream';
  return new Response(readFileSync(path), { headers: { 'Content-Type': type } });
};

register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
    if (specifier.startsWith(${JSON.stringify(ORIGIN + '/')})) return { url: ${JSON.stringify(pathToFileURL(publicDir).href)} + specifier.slice(${ORIGIN.length}), shortCircuit: true };
    return next(specifier, context);
  }`));

const waiting = new Map();
let sequence = 0;
const workerScope = { location: { origin: ORIGIN }, postMessage: (message) => waiting.get(message.id)(message) };
globalThis.self = new Proxy(workerScope, { get: (scope, key) => (key in scope ? scope[key] : globalThis[key]) });
await import(pathToFileURL(join(root, 'web', 'src', 'engine', 'engine.worker.js')).href);
const call = async (message) => {
  const reply = await new Promise((resolve) => {
    sequence += 1;
    waiting.set(sequence, resolve);
    workerScope.onmessage({ data: { ...message, id: sequence } });
  });
  if (reply.failed) throw new Error(`${message.op}: ${reply.failed}`);
  return reply.result;
};

const parenthesised = (label) => label.match(/^(.*) \(([^()]+)\)$/);

function parseSupport(text) {
  const companies = [];
  let current = null;
  for (const line of text.split('\n')) {
    const heading = line.match(/^\d+\. (.+): aggregate /);
    if (heading) {
      const label = heading[1];
      const named = parenthesised(label);
      current = { label, number: named ? named[2] : label, critical: [] };
      companies.push(current);
      continue;
    }
    const fact = line.match(/^ {3}- (.+?) -> (.+?), (band .+|list match: .+)$/);
    if (!fact || !current) continue;
    const [, owner, rest] = fact;
    const listing = rest.match(/^OFAC SDN (\S+) /);
    if (listing) {
      current.critical.push({ kind: 'listing', owner, to: listing[1] });
    } else {
      const ownedNamed = parenthesised(rest);
      current.critical.push({ kind: 'ownership', owner, to: ownedNamed ? ownedNamed[2] : rest });
    }
  }
  return companies;
}

const ownerMatches = (supportOwner, record) => {
  const named = parenthesised(supportOwner);
  if (named && record.from_kind === 'Company') return named[2] === record.from_id;
  return supportOwner.toLowerCase() === String(record.from_name).toLowerCase();
};

const sameFact = (fact, record) => fact.kind === record.kind && fact.to === record.to_id && ownerMatches(fact.owner, record);
const asRecord = (row) => ({ kind: row.kind, from: row.from_id, to: row.to_id, notifiedOn: row.notified_on });
const describe = (row) => row.kind === 'ownership'
  ? `ownership ${row.from_name} -> ${row.to_name === row.to_id ? row.to_id : `${row.to_name} (${row.to_id})`}, ${row.shares_lo}-${row.shares_hi}%, notified ${row.notified_on}`
  : `list match ${row.from_name} -> OFAC SDN ${row.to_id}`;

const supportText = readFileSync(supportFile, 'utf8');
const companies = parseSupport(supportText);
const manifestBytes = readFileSync(join(publicDir, 'shards', 'manifest.json'));

await call({ op: 'dataset', prefix: '' });
await call({ op: 'init' });

const lines = [];
let agreeing = 0;
let offered = 0;
let unblocking = 0;
let restoredEverywhere = true;
for (const company of companies) {
  const opened = await call({ op: 'open', number: company.number });
  if (!opened.found) {
    lines.push(`${company.number}: not found in the web shards`);
    continue;
  }
  const rows = (await call({ op: 'run', statement: recordsStatement, params: { number: company.number } })).rows;
  const verdicts = [];
  for (const row of rows) {
    const outcome = await call({ op: 'setaside', ofacStatement, number: company.number, records: [asRecord(row)] });
    verdicts.push({ row, outcome, unblocks: !(outcome.after?.confirmed === true) });
  }
  const unchanged = await call({ op: 'run', statement: ofacStatement, params: { number: company.number } });
  const stillBlocked = unchanged.rows[0]?.confirmed === true;
  restoredEverywhere &&= stillBlocked;
  const blockedBefore = verdicts.every(({ outcome }) => outcome.before?.confirmed === true);
  const removedOne = verdicts.every(({ outcome }) => outcome.removed >= 1 && outcome.relationshipsBefore - outcome.relationshipsAfter === outcome.removed);
  const pageUnblocks = verdicts.filter((verdict) => verdict.unblocks).map((verdict) => verdict.row);
  const missing = company.critical.filter((fact) => !rows.some((row) => sameFact(fact, row)));
  const extra = pageUnblocks.filter((row) => !company.critical.some((fact) => sameFact(fact, row)));
  const notUnblocking = company.critical.filter((fact) => rows.some((row) => sameFact(fact, row)) && !pageUnblocks.some((row) => sameFact(fact, row)));
  const agrees = blockedBefore && removedOne && stillBlocked && !missing.length && !extra.length && !notUnblocking.length;
  if (agrees) agreeing += 1;
  offered += rows.length;
  unblocking += pageUnblocks.length;
  lines.push(`${agrees ? 'AGREE' : 'DISAGREE'} ${company.label}: page offers ${rows.length} records, ${pageUnblocks.length} unblock it alone; support_set.txt lists ${company.critical.length} critical`);
  for (const { row, outcome, unblocks } of verdicts) {
    const after = outcome.after;
    const band = after ? `${after.lo_pct.toFixed(2)}% to ${after.hi_pct.toFixed(2)}%` : 'no blocked owner holds a stake';
    lines.push(`   ${unblocks ? 'unblocks' : 'stays blocked'}: set aside ${describe(row)}; after: ${band}; relationships ${outcome.relationshipsBefore} -> ${outcome.relationshipsAfter}`);
  }
  if (!blockedBefore) lines.push('   the page did not start from a blocked verdict');
  if (!removedOne) lines.push('   a set-aside did not remove exactly the chosen record');
  if (!stillBlocked) lines.push('   the loaded copy changed after the set-asides');
  for (const fact of missing) lines.push(`   support_set.txt critical fact not offered by the page: ${fact.kind} ${fact.owner} -> ${fact.to}`);
  for (const fact of notUnblocking) lines.push(`   support_set.txt critical fact that the page says leaves it blocked: ${fact.kind} ${fact.owner} -> ${fact.to}`);
  for (const row of extra) lines.push(`   page unblocks on a record support_set.txt does not list as critical: ${describe(row)}`);
}

const header = [
  'set-aside check: the memo page\'s "Set this record aside" against results/support_set.txt',
  'method: scripts/setaside_check.mjs runs the page\'s own worker (web/src/engine/engine.worker.js) in Node on the web shards in web/public/shards. For each blocked company in results/support_set.txt it opens the company as the page does, lists the records the page offers (web/src/engine/setaside_records.cypher: every OWNS record on a chain of up to 6 hops from a strongly listed party to the company, and each such party\'s strong OFAC list match), sets each one aside alone through the worker\'s setaside op (the loaded graph rebuilt without that record in a scratch Relate database, queries/ofac_50.cypher rerun), and records whether the company stays blocked (aggregate lower bound 50% or more).',
  'agree: the company starts blocked, each set-aside removes exactly its record, the loaded copy is still blocked afterwards, and the records that unblock it alone are exactly the critical facts support_set.txt lists for it.',
  `support_set.txt sha256: ${createHash('sha256').update(supportText).digest('hex')}`,
  `web shard manifest sha256: ${createHash('sha256').update(manifestBytes).digest('hex')}`,
  `companies in support_set.txt: ${companies.length}`,
  `records offered across them: ${offered}; records that unblock a company alone: ${unblocking}`,
  `loaded copy unchanged after every set-aside: ${restoredEverywhere}`,
  `agreeing: ${agreeing} of ${companies.length}`,
  '',
];
const text = [...header, ...lines].join('\n') + '\n';
writeFileSync(outputFile, text);
console.log(text);
process.exit(agreeing === companies.length ? 0 : 1);
