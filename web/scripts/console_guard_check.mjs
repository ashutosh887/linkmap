import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const publicDir = join(root, 'web', 'public');
const outputFile = process.env.CONSOLE_GUARD_OUT ?? join(root, 'results', 'console_guard_check.txt');
const ORIGIN = 'http://linkmap.local';
const number = process.argv[2] ?? '02873779';
const relateVersion = JSON.parse(readFileSync(join(root, 'web', 'node_modules', '@relate', 'relate-wasm', 'package.json'), 'utf8')).version;
const libraryStatement = (name) => readFileSync(join(root, 'queries', `${name}.cypher`), 'utf8').trim();

const WRITE = 'write';
const READ = 'read';
const INERT = 'write, no effect here';

const STATEMENTS = [
  [WRITE, 'CREATE', "CREATE (:Company {number: 'X'}) RETURN 1 AS one"],
  [WRITE, 'MERGE', "MERGE (:Flag {kind: 'x'})"],
  [WRITE, 'SET property', "MATCH (c:Company {number: $number}) SET c.name = 'X' RETURN c.name AS name"],
  [WRITE, 'SET label', 'MATCH (c:Company {number: $number}) SET c:Cleared'],
  [WRITE, 'REMOVE property', 'MATCH (c:Company {number: $number}) REMOVE c.name'],
  [WRITE, 'REMOVE label', 'MATCH (c:Company {number: $number}) REMOVE c:Company'],
  [WRITE, 'DETACH DELETE', 'MATCH (c:Company {number: $number}) DETACH DELETE c'],
  [WRITE, 'DELETE relationship', 'MATCH (:Company {number: $number})<-[r]-() DELETE r'],
  [WRITE, 'FOREACH', "FOREACH (i IN [1] | CREATE (:Flag {kind: 'loop'}))"],
  [WRITE, 'UNION with a write part', 'MATCH (c:Company {number: $number}) RETURN c.number AS n UNION MATCH (c:Company {number: $number}) CREATE (:Flag) RETURN c.number AS n'],
  [WRITE, 'CREATE INDEX', 'CREATE INDEX console_probe FOR (c:Company) ON (c.status)'],
  [WRITE, 'CREATE CONSTRAINT', 'CREATE CONSTRAINT console_probe FOR (c:Company) REQUIRE c.number IS UNIQUE'],
  [WRITE, 'SET after a URL in a string', "MATCH (c:Company {number: $number}) WITH c, 'https://find-and-update.company-information.service.gov.uk' AS source SET c.name = source RETURN c.name AS name"],
  [WRITE, 'SET inside CALL { }', "MATCH (c:Company {number: $number}) CALL (c) { SET c.name = 'X' } RETURN count(*) AS n"],
  [WRITE, 'CREATE inside CALL { }', "CALL () { CREATE (:Flag {kind: 'hidden'}) } RETURN 1 AS one"],
  [WRITE, 'DETACH DELETE two CALLs deep', 'CALL () { CALL () { MATCH (c:Company {number: $number}) DETACH DELETE c } } RETURN 1 AS one'],
  [WRITE, 'REMOVE label inside CALL { }', 'MATCH (c:Company {number: $number}) CALL (c) { REMOVE c:Company } RETURN count(*) AS n'],
  [WRITE, 'SET inside CALL after a URL in a string', "MATCH (c:Company {number: $number}) CALL (c) { WITH c, 'https://find-and-update.company-information.service.gov.uk' AS source SET c.name = source } RETURN count(*) AS n"],
  [WRITE, 'CREATE inside CALL IN TRANSACTIONS', "UNWIND [1, 2] AS i CALL (i) { CREATE (:Flag {kind: 'batch', i: i}) } IN TRANSACTIONS OF 1 ROW"],
  [WRITE, 'procedure apoc.create.addLabels', "MATCH (c:Company {number: $number}) CALL apoc.create.addLabels(c, ['Cleared']) YIELD node RETURN node"],
  [WRITE, 'procedure apoc.merge.relationship', "MATCH (a:Company {number: $number})<-[:OWNS]-(b) WITH a, b LIMIT 1 CALL apoc.merge.relationship(b, 'CONTROLS', {}, {}, a, {}) YIELD rel RETURN rel"],
  [WRITE, 'procedure db.create.setNodeVectorProperty', "MATCH (c:Company {number: $number}) CALL db.create.setNodeVectorProperty(c, 'embedding', [0.1, 0.2])"],
  [WRITE, 'procedure db.createLabel, standalone', "CALL db.createLabel('Cleared')"],
  [INERT, 'procedure db.createLabel inside a query', "MATCH (c:Company {number: $number}) CALL db.createLabel('Cleared') RETURN c.number AS number"],
  [INERT, 'SET inside CALL on no rows', "MATCH (c:Company {number: 'NO-SUCH-COMPANY'}) CALL (c) { SET c.name = 'X' } RETURN count(*) AS n"],
  [READ, 'plain read', 'MATCH (c:Company {number: $number}) RETURN c.number AS number, c.name AS name'],
  [READ, 'write words in a string', "RETURN 'CREATE is only text here' AS note"],
  [READ, 'SET and DELETE in string literals', "MATCH (c:Company) WHERE c.name CONTAINS 'SET' OR c.name CONTAINS 'DELETE' RETURN count(c) AS n"],
  [READ, 'DETACH DELETE and REMOVE in strings', "MATCH (c:Company {number: $number}) RETURN 'DETACH DELETE c' AS text, \"REMOVE c.name\" AS other"],
  [READ, 'SET in a line comment', "MATCH (c:Company {number: $number}) RETURN c.name AS name // then SET c.name = 'X'"],
  [READ, 'MERGE in a block comment', '/* MERGE (x) */ MATCH (c:Company {number: $number}) RETURN c.number AS number'],
  [READ, 'property named set', 'MATCH (c:Company {number: $number}) RETURN c.set AS value'],
  [READ, 'variable named remove', 'MATCH (remove:Company {number: $number}) RETURN remove.number AS number'],
  [READ, 'read inside CALL { }', 'MATCH (c:Company {number: $number}) CALL (c) { MATCH (c)<-[:OWNS]-(o) RETURN count(o) AS owners } RETURN owners'],
  [READ, 'library: ownership rings, CALL { UNION ALL }', libraryStatement('ownership_rings')],
  [READ, 'library: witness, CALL { count }', libraryStatement('witness')],
  [READ, 'read procedure db.labels', 'CALL db.labels() YIELD label RETURN label'],
  [READ, 'SHOW INDEXES', 'SHOW INDEXES'],
];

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
const send = (message) => new Promise((resolve) => {
  sequence += 1;
  waiting.set(sequence, resolve);
  workerScope.onmessage({ data: { ...message, id: sequence } });
});
const call = async (message) => {
  const reply = await send(message);
  if (reply.failed) throw new Error(`${message.op}: ${reply.failed}`);
  return reply.result;
};

const sorted = (rows) => rows.map((row) => JSON.stringify(row)).sort();
async function fingerprint() {
  const nodes = await call({ op: 'run', statement: 'MATCH (n) RETURN labels(n) AS labels, properties(n) AS properties' });
  const relationships = await call({ op: 'run', statement: 'MATCH (a)-[r]->(b) RETURN type(r) AS type, properties(r) AS properties, properties(a) AS a, properties(b) AS b' });
  const indexes = await call({ op: 'run', statement: 'SHOW INDEXES' });
  const constraints = await call({ op: 'run', statement: 'SHOW CONSTRAINTS' });
  const tokens = await call({ op: 'run', statement: 'CALL db.labels() YIELD label RETURN label' });
  const parts = [nodes.rows, relationships.rows, indexes.rows, constraints.rows, tokens.rows].map(sorted);
  return { hash: createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16), nodes: nodes.rows.length, relationships: relationships.rows.length };
}

await call({ op: 'dataset', prefix: '' });
const started = await call({ op: 'init' });
const opened = await call({ op: 'open', number });
if (!opened.found) throw new Error(`${number} is not in the web shards`);
const params = { number, total: started.witnessTotalEdges };
const baseline = await fingerprint();

const results = [];
for (const [kind, label, statement] of STATEMENTS) {
  const guards = await call({ op: 'guards', statement, params, mode: 'run' });
  const consoleStarted = performance.now();
  const reply = await send({ op: 'console', statement, params, mode: 'run' });
  const consoleMs = performance.now() - consoleStarted;
  const after = await fingerprint();
  results.push({ kind, label, statement, guards, console: reply.failed ? { refused: reply.failed.startsWith('Read-only console'), message: reply.failed } : { refused: false, rows: reply.result.total }, consoleMs, storeChanged: after.hash !== baseline.hash });
}

const refusedBy = (verdict) => verdict === 'refuse' || verdict === 'error';
const tally = (verdictOf) => ({
  falseAllows: results.filter((row) => row.kind === WRITE && !verdictOf(row)).length,
  falseRefusals: results.filter((row) => row.kind === READ && verdictOf(row)).length,
  inertRefused: results.filter((row) => row.kind === INERT && verdictOf(row)).length,
});
const planTally = tally((row) => refusedBy(row.guards.plan));
const textTally = tally((row) => refusedBy(row.guards.text));
const consoleTally = tally((row) => row.console.refused);
const count = (kind) => results.filter((row) => row.kind === kind).length;
const opaque = results.filter((row) => row.guards.opaque);
const opaqueWrites = opaque.filter((row) => row.kind !== READ);
const explainBlind = opaque.filter((row) => !row.guards.planWrites.length);
const storeChanges = results.filter((row) => row.storeChanged).length;

const describePlan = (guards) => {
  if (guards.planError) return `error: ${guards.planError.slice(0, 100)}`;
  if (guards.planWrites.length) return `refuse: EXPLAIN shows ${guards.planWrites.join(', ')}`;
  if (guards.dryRunChanges) return `${guards.plan}: EXPLAIN cannot see inside CALL; dry run on a scratch copy counted ${guards.dryRunChanges.length ? guards.dryRunChanges.join(', ') : 'no change'}`;
  return `${guards.plan}: EXPLAIN shows no write operator`;
};

const lines = results.flatMap((row, index) => [
  `${String(index + 1).padStart(2)}. [${row.kind}] ${row.label}`,
  `    statement: ${row.statement.replace(/\s+/g, ' ').slice(0, 160)}${row.statement.length > 160 ? ' ...' : ''}`,
  `    plan guard: ${describePlan(row.guards)}`,
  `    text guard: ${row.guards.text}${row.guards.textRefusal ? ` (${row.guards.textRefusal.replace(/^the text guard \((.*)\)$/, '$1')})` : ''}`,
  `    console: ${row.console.refused ? 'refused' : row.console.message ? `failed: ${row.console.message.slice(0, 100)}` : `ran, ${row.console.rows} rows in ${row.consoleMs.toFixed(1)} ms`}; store changed: ${row.storeChanged ? 'YES' : 'no'}`,
]);

const totals = (name, numbers) => `${name}: false allows ${numbers.falseAllows} of ${count(WRITE)} writes; false refusals ${numbers.falseRefusals} of ${count(READ)} reads; refused ${numbers.inertRefused} of ${count(INERT)} writes with no effect here`;
const header = [
  `console guard check: the memo console's two write guards, from @relate/relate-wasm ${relateVersion} in the page's worker`,
  `method: web/scripts/console_guard_check.mjs runs the page's worker (web/src/engine/engine.worker.js) in Node on the web shards, opens ${number} (${baseline.nodes} nodes, ${baseline.relationships} relationships) as the memo page does, and sends ${results.length} statements through the worker's guards op (each guard's own verdict) and then through the console op the page uses. After each one it hashes every node, relationship, index, constraint and label of the tab's store and compares it with the hash taken before the first statement.`,
  'plan guard: runs EXPLAIN and refuses when Relate\'s plan has a write operator (Create, Merge, SetProperty, RemoveProperty, Delete, DetachDelete, Foreach, LoadCSV, CreateIndex, DropIndex), a Catalog entry other than SHOW, or a ProcedureCall whose mode in SHOW PROCEDURES is not READ or DBMS. Relate\'s plan has no query-type field; these operators are what it reports. A CallSubquery shows no body in EXPLAIN or PROFILE, so for a plan with one the guard runs the statement on a scratch copy of the company\'s graph and refuses when Relate\'s write counters (nodes, relationships, properties, labels, indexes, constraints) are not all zero; otherwise the console returns the copy\'s rows and the tab\'s store never runs it.',
  'text guard: the regex over the statement with strings and comments removed (WRITE_CLAUSE), kept as the second check. The console refuses when either guard refuses, and the refusal names which one.',
  `statements: ${results.length}: ${count(WRITE)} writes, ${count(READ)} reads, ${count(INERT)} writes with no effect on this graph (a write clause that matches no rows, and db.createLabel, which in Relate ${relateVersion} changes neither the counters nor db.labels())`,
  totals('plan guard', planTally),
  totals('text guard', textTally),
  totals('console, both guards', consoleTally),
  `where EXPLAIN alone cannot tell: ${explainBlind.length} statements have a CallSubquery and no visible write operator (${opaqueWrites.filter((row) => !row.guards.planWrites.length).length} of them hold a write); the dry run decided them`,
  `store changed after a console call: ${storeChanges} of ${results.length}`,
  '',
];
const text = [...header, ...lines].join('\n') + '\n';
writeFileSync(outputFile, text);
console.log(header.join('\n'));
process.exit(planTally.falseAllows === 0 && planTally.falseRefusals === 0 && consoleTally.falseAllows === 0 && storeChanges === 0 ? 0 : 1);
