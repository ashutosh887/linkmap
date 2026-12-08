import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { register } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = process.env.PUBLIC_DIR ?? join(root, 'web', 'public');
const outputFile = process.env.CEASED_PARITY_OUT ?? join(root, 'results', 'ceased_chain_parity.txt');
const relate = process.env.RELATE ?? join(homedir(), '.local', 'bin', 'relate');
const ORIGIN = 'http://linkmap.local';
const statement = readFileSync(join(root, 'queries', 'owners_on_designation_date.cypher'), 'utf8').trim();

const population = `MATCH ()-[:OWNED]->(t:Company) MATCH (t)-[:OWNS|OWNED*0..6]->(c:Company) RETURN DISTINCT c.number AS number ORDER BY number`;
const batched = 'UNWIND $numbers AS number\n' + statement
  .replace('{number: $number}', '{number: number}')
  .replace('WITH party, designation, listing,', 'WITH target, party, designation, listing,')
  .replace('RETURN coalesce(party.name, party.number) AS designated_party,', 'RETURN target.number AS number, coalesce(party.name, party.number) AS designated_party,');

const cli = (cypher, params = {}) => {
  const args = ['--database', join(root, 'linkmap.rl'), '--read-only', '--mode', 'jsonl', '--timeout', '600000'];
  for (const [name, value] of Object.entries(params)) args.push('--param', `${name}=${JSON.stringify(value)}`);
  args.push(cypher);
  const text = execFileSync(relate, args, { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, RELATE_MAX_ROWS: '0' } });
  return text.split('\n').filter((line) => line.trim().startsWith('{')).map((line) => JSON.parse(line));
};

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

const owner = (entry) => [entry.name, entry.shares_lo, entry.shares_hi, entry.notified_on ?? null, entry.ceased_on ?? null].join('|');
const key = (row) => [row.designated_party, row.designated_on, row.strength, (row.owners ?? []).filter(Boolean).map(owner).sort().join(';')].join(' ~ ');
const canonical = (rows) => rows.map(key).sort();

const numbers = cli(population).map((row) => row.number);
const cliRows = cli(batched, { numbers });
const expected = new Map(numbers.map((number) => [number, []]));
for (const row of cliRows) expected.get(row.number).push(row);

await call({ op: 'dataset', prefix: '' });
await call({ op: 'init' });
const disagreements = [];
let withFinding = 0;
for (const number of numbers) {
  await call({ op: 'open', number });
  const browser = (await call({ op: 'run', statement, params: { number } })).rows;
  const want = canonical(expected.get(number));
  const got = canonical(browser);
  if (want.length) withFinding += 1;
  if (JSON.stringify(want) !== JSON.stringify(got)) disagreements.push({ number, want, got });
}

const lines = [
  'Relate by Neo4j Hackathon: LinkMap. Owners on the designation date, browser engine against the CLI, for every company whose chain crosses a ceased stake',
  `population: companies within 6 hops below the target of an OWNED edge (${numbers.length})`,
  `statement: queries/owners_on_designation_date.cypher; CLI on linkmap.rl, browser engine.worker.js on web/public/shards in Node`,
  `companies with at least one designated party on the CLI: ${withFinding}`,
  `agreeing: ${numbers.length - disagreements.length} of ${numbers.length}`,
  ...disagreements.flatMap(({ number, want, got }) => [`DISAGREE ${number}`, ...want.map((line) => `  cli: ${line}`), ...got.map((line) => `  browser: ${line}`)]),
];
writeFileSync(outputFile, lines.join('\n') + '\n');
console.log(lines.slice(0, 6).join('\n'));
process.exit(disagreements.length ? 1 : 0);
