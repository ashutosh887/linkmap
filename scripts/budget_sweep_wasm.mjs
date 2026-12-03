import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'web', 'public');
const ORIGIN = 'http://linkmap.local';
const DEPTH = 4;
const DEPTH_STATEMENTS = new Set(['effective_ownership', 'threshold_25', 'ownership_chains', 'witness', 'graph_edges']);
const WEB_FILES = new Set(['ownership_loops', 'graph_edges', 'listed_party', 'uk_listed_party']);
const NAMES = ['effective_ownership', 'threshold_25', 'ownership_chains', 'control_paths', 'witness', 'incomplete_branches', 'ofac_50',
  'uk_owned_or_controlled', 'eu_owned_or_controlled', 'declared_parents', 'psc_flags', 'owners_on_designation_date', 'one_designation_away',
  'ownership_loops', 'graph_edges', 'listed_party', 'uk_listed_party'];
const WITNESS_COUNT_BLOCK = /CALL \{.*?\}\s*(?=MATCH p)/s;

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args.splice(index, 2)[1];
};
const overrides = [];
for (let index = args.indexOf('--override'); index !== -1; index = args.indexOf('--override')) overrides.push(args.splice(index, 2)[1]);
const dataset = option('--dataset', '/lv');
const only = option('--only', '');
const numbers = args;
const overridden = Object.fromEntries(overrides.map((item) => item.split(/=(.*)/s).slice(0, 2)));

function statementText(name) {
  const path = overridden[name] ?? join(root, WEB_FILES.has(name) ? 'web/queries' : 'queries', `${name}.cypher`);
  let text = readFileSync(path, 'utf8').trim();
  if (DEPTH_STATEMENTS.has(name)) text = text.replace(/\*1\.\.\d+/, `*1..${DEPTH}`);
  if (name === 'witness') text = text.replace(WITNESS_COUNT_BLOCK, 'WITH $total AS n\n');
  return text;
}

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
const call = (message) => new Promise((resolve) => {
  sequence += 1;
  waiting.set(sequence, resolve);
  workerScope.onmessage({ data: { ...message, id: sequence } });
});

await call({ op: 'dataset', prefix: dataset });
const started = await call({ op: 'init' });
if (started.failed) throw new Error(started.failed);
const total = started.result.witnessTotalEdges;
const names = only ? only.split(',') : NAMES;
console.log(JSON.stringify({ meta: { dataset, total, overrides: overridden, statements: names, node: process.version } }));
for (const number of numbers) {
  const opened = await call({ op: 'open', number });
  if (opened.failed || !opened.result.found) {
    console.log(JSON.stringify({ number, open: opened.failed ?? 'not found' }));
    continue;
  }
  const results = {};
  for (const name of names) {
    const text = statementText(name);
    const params = name === 'witness' ? { number, total } : WEB_FILES.has(name) && text.includes('$owner_id') ? { owner_id: number } : { number };
    const begun = performance.now();
    const answer = await call({ op: 'run', statement: text, params });
    const ms = Math.round((performance.now() - begun) * 10) / 10;
    results[name] = answer.failed ? { s: 'error', ms, err: answer.failed.slice(0, 300) } : { s: 'ok', ms, n: answer.result.rows.length, ...(name === 'one_designation_away' ? { rows: answer.result.rows } : {}) };
  }
  console.log(JSON.stringify({ number, nodes: opened.result.nodes, results }));
}
