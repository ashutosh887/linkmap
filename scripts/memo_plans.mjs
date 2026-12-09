import { readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'web', 'public');
const outputFile = join(root, 'results', 'memo_plans.txt');
const ORIGIN = 'http://linkmap.local';
const DEPTH = 4;
const DEPTH_STATEMENTS = new Set(['effective_ownership', 'threshold_25', 'ownership_chains', 'witness', 'graph_edges']);
const WEB_FILES = new Set(['ownership_loops', 'graph_edges']);
const NAMES = ['effective_ownership', 'threshold_25', 'ownership_chains', 'control_paths', 'witness', 'incomplete_branches', 'ofac_50',
  'uk_owned_or_controlled', 'eu_owned_or_controlled', 'declared_parents', 'psc_flags', 'owners_on_designation_date', 'one_designation_away',
  'ownership_loops', 'graph_edges'];
const WITNESS_COUNT_BLOCK = /CALL \{.*?\}\s*(?=MATCH p)/s;
const demoCompany = JSON.parse(readFileSync(join(root, 'facts', 'identity.json'), 'utf8')).demo_company.number;
const numbers = process.argv.slice(2).length ? process.argv.slice(2) : [demoCompany, '02873779', '01544410'];
const relateVersion = JSON.parse(readFileSync(join(root, 'web', 'node_modules', '@relate', 'relate-wasm', 'package.json'), 'utf8')).version;

function statementText(name) {
  let text = readFileSync(join(root, WEB_FILES.has(name) ? 'web/queries' : 'queries', `${name}.cypher`), 'utf8').trim();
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
const call = async (message) => {
  const reply = await new Promise((resolve) => {
    sequence += 1;
    waiting.set(sequence, resolve);
    workerScope.onmessage({ data: { ...message, id: sequence } });
  });
  if (reply.failed) throw new Error(`${message.op}: ${reply.failed}`);
  return reply.result;
};

const walk = (node, depth, out) => {
  out.push({ node, depth });
  for (const child of node.children ?? []) walk(child, depth + 1, out);
  return out;
};

const fixed = (value) => (value == null ? '-' : Number(value).toFixed(3));

await call({ op: 'dataset', prefix: '' });
const started = await call({ op: 'init' });
const total = started.witnessTotalEdges;
const lines = [];
const summary = { statements: 0, plans: 0, profiled: 0, notices: new Map() };
for (const number of numbers) {
  const opened = await call({ op: 'open', number });
  if (!opened.found) {
    lines.push(`${number}: not found in the web shards`, '');
    continue;
  }
  lines.push(`== ${number}: ${opened.nodes} nodes loaded`);
  for (const name of NAMES) {
    const params = name === 'witness' ? { number, total } : { number };
    const statement = statementText(name);
    const explained = await call({ op: 'console', statement, params, mode: 'explain' });
    const profiled = await call({ op: 'console', statement, params, mode: 'profile' });
    summary.statements += 1;
    if (explained.plan) summary.plans += 1;
    if (profiled.plan?.profiled) summary.profiled += 1;
    for (const notice of profiled.notifications) summary.notices.set(notice.title, (summary.notices.get(notice.title) ?? 0) + 1);
    const timing = profiled.timing;
    lines.push(`-- ${name}: PROFILE ${profiled.total} rows, engine ${fixed(profiled.elapsedMs)} ms (parse ${fixed(timing.parseMs)}, plan ${fixed(timing.planMs)}, execute ${fixed(timing.executeMs)}), plan cache ${timing.planCache}; EXPLAIN plan returned: ${Boolean(explained.plan)}; notices: ${profiled.notifications.length ? profiled.notifications.map((notice) => notice.title).join(', ') : 'none'}`);
    for (const { node, depth } of walk(profiled.plan.root, 0, [])) {
      const actual = node.actual ? `rows ${node.actual.rows}, ${fixed(node.actual.time_ms)} ms, db hits ${node.actual.db_hits}` : 'not profiled';
      lines.push(`   ${'  '.repeat(depth)}${node.operator} [${node.details}] est ${node.estimated_rows ?? '-'}; ${actual}${node.warnings?.length ? `; ${node.warnings.map((warning) => warning.title).join(', ')}` : ''}`);
    }
  }
  lines.push('');
}

const header = [
  `memo plans: Relate's own EXPLAIN and PROFILE for every statement the memo runs, from @relate/relate-wasm ${relateVersion} in the page's worker`,
  'method: scripts/memo_plans.mjs runs the page\'s worker (web/src/engine/engine.worker.js) in Node on the web shards in web/public/shards, opens each company as the page does, and sends each memo statement through the console op in explain and in profile mode, the same call the memo page\'s console makes. Times are from this machine and this run; the page shows its own.',
  `companies: ${numbers.join(', ')}`,
  `statements: ${summary.statements}; EXPLAIN returned a plan: ${summary.plans} of ${summary.statements}; PROFILE returned a profiled plan: ${summary.profiled} of ${summary.statements}`,
  `notices raised by PROFILE: ${summary.notices.size ? [...summary.notices].map(([title, count]) => `${title} ${count}`).join(', ') : 'none'}`,
  '',
];
const text = [...header, ...lines].join('\n') + '\n';
writeFileSync(outputFile, text);
console.log(header.join('\n'));
process.exit(summary.plans === summary.statements && summary.profiled === summary.statements ? 0 : 1);
