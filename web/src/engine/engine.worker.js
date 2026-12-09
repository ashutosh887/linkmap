import { extractClosure, indexShard, hasOwners, shardFile, shardPosition, TABLE_NAMES } from './closure.js';
import { ingest } from './ingest.js';
import { withoutRecords } from './setaside.js';

const engineUrl = (file) => new URL(`/relate/${file}`, self.location.origin).href;
let relate;
let isWasmTrap = () => false;
let db;
let wasmMemory;
let manifest;
let openedPayload;
let openedNumber;
const shardCache = new Map();
const SHARD_CACHE_LIMIT = 3;

const send = (message) => self.postMessage(message);
let datasetPrefix = '';
const shardUrl = (name) => new URL(`${datasetPrefix}/shards/${name}`, self.location.origin).href;

async function loadEngine() {
  if (relate) return;
  const [engine, trap] = await Promise.all([import(/* @vite-ignore */ engineUrl('relate.js')), import(/* @vite-ignore */ engineUrl('trap.js'))]);
  isWasmTrap = trap.isWasmTrap;
  const exports = await engine.default();
  wasmMemory = exports.memory;
  relate = engine;
}

const executeOn = (target, statement, params, options) => {
  const envelope = JSON.parse(target.execute(statement, params ? JSON.stringify(params) : null, options ?? null));
  if (envelope.error) throw new Error(envelope.error);
  return envelope;
};
const execute = (statement, params) => executeOn(db, statement, params);

const FETCH_ATTEMPTS = 4;
const FETCH_TIMEOUT_MS = 6000;

async function fetchBytes(url) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(attempt === 1 ? url : `${url}?retry=${attempt}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`fetch ${url}: ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      if (attempt === FETCH_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }
}

async function fetchGzipJson(url) {
  const started = performance.now();
  const bytes = await fetchBytes(url);
  const fetchMs = performance.now() - started;
  const parseStarted = performance.now();
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const value = JSON.parse(text);
  return { value, fetchMs, parseMs: performance.now() - parseStarted, wireBytes: bytes.byteLength, jsonBytes: text.length };
}

async function loadManifest() {
  if (!manifest) {
    const response = await fetch(shardUrl('manifest.json'));
    if (!response.ok) throw new Error(`shard manifest: ${response.status}`);
    manifest = await response.json();
  }
  return manifest;
}

async function shardFor(number) {
  const { starts } = await loadManifest();
  const position = shardPosition(starts, number);
  const name = shardFile(position);
  if (shardCache.has(name)) {
    const cached = shardCache.get(name);
    shardCache.delete(name);
    shardCache.set(name, cached);
    return { ...cached, name, cached: true };
  }
  const loaded = await fetchGzipJson(shardUrl(name));
  const indexStarted = performance.now();
  const entry = { indexed: indexShard(loaded.value), wireBytes: loaded.wireBytes, jsonBytes: loaded.jsonBytes, fetchMs: loaded.fetchMs, parseMs: loaded.parseMs };
  entry.indexMs = performance.now() - indexStarted;
  shardCache.set(name, entry);
  if (shardCache.size > SHARD_CACHE_LIMIT) shardCache.delete(shardCache.keys().next().value);
  return { ...entry, name, cached: false };
}

const counts = () => {
  const nodes = execute('MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label').rows;
  const relationships = execute('MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS n ORDER BY type').rows;
  return { nodes, relationships };
};

async function init() {
  const started = performance.now();
  await loadEngine();
  const engineMs = performance.now() - started;
  db ??= new relate.RelateDb();
  const { companies, witness_total_edges: witnessTotalEdges, regimes_loaded: regimesLoaded } = await loadManifest();
  return { engineMs, companies, witnessTotalEdges, regimesLoaded: regimesLoaded ?? { eu: false, un: false }, totalMs: performance.now() - started };
}

async function find({ candidates }) {
  for (const number of candidates) {
    const shard = await shardFor(number);
    const row = shard.indexed.companies.get(number);
    if (row) return { number, name: row[1], has_owners: hasOwners(shard.indexed, number) };
  }
  return null;
}

async function openCompany({ number }) {
  const started = performance.now();
  const shard = await shardFor(number);
  const extractStarted = performance.now();
  const payload = extractClosure(shard.indexed, number);
  if (!payload) return { found: false };
  const extractMs = performance.now() - extractStarted;
  const importStarted = performance.now();
  db.free();
  db = new relate.RelateDb();
  openedPayload = payload;
  openedNumber = number;
  ingest(execute, payload);
  const importMs = performance.now() - importStarted;
  return {
    found: true,
    nodes: payload.nodes,
    rows: Object.fromEntries(TABLE_NAMES.map((name) => [name, payload[name].length])),
    shard: shard.name,
    shardCached: shard.cached,
    shardWireBytes: shard.wireBytes,
    shardJsonBytes: shard.jsonBytes,
    fetchMs: shard.cached ? 0 : shard.fetchMs,
    parseMs: shard.cached ? 0 : shard.parseMs + shard.indexMs,
    extractMs,
    importMs,
    totalMs: performance.now() - started,
    counts: counts(),
    wasmMemoryBytes: wasmMemory.buffer.byteLength,
  };
}

const WRITE_CLAUSE = /\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|DROP|FOREACH|LOAD\s+CSV|ALTER|GRANT|DENY|REVOKE)\b/i;
const CONSOLE_ROW_CAP = 200;

const withoutLiterals = (statement) => statement
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/\/\/[^\n]*/g, ' ')
  .replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`]*`/g, "''");

const PLAN_PREFIX = /^\s*(EXPLAIN|PROFILE)\b/i;
const PREFIX_OF = { explain: 'EXPLAIN', profile: 'PROFILE' };

const WRITE_OPERATOR = /^(Create|Merge|Set|Remove|Delete|DetachDelete|Drop|Foreach|LoadCSV)/;
const OPAQUE_OPERATOR = 'CallSubquery';
const READ_PROCEDURE_MODES = new Set(['READ', 'DBMS']);
let procedureModes;

const planNodes = (node) => [node, ...(node.children ?? []).flatMap(planNodes)];

function procedureMode(name) {
  procedureModes ??= new Map(execute('SHOW PROCEDURES').rows.map((row) => [row.name, row.mode]));
  return procedureModes.get(name) ?? 'UNKNOWN';
}

function planWrite({ operator, details }) {
  if (WRITE_OPERATOR.test(operator)) return details ? `${operator} ${details}` : operator;
  if (operator === 'Catalog' && !/^SHOW\b/i.test(details)) return `Catalog ${details}`;
  if (operator !== 'ProcedureCall') return null;
  const name = details.replace(/\(.*$/, '');
  const mode = procedureMode(name);
  return READ_PROCEDURE_MODES.has(mode) ? null : `ProcedureCall ${name} (${mode} mode)`;
}

function explainedPlan(body, params) {
  const nodes = planNodes(execute(`EXPLAIN ${body}`, params).plan.root);
  return { writes: [...new Set(nodes.map(planWrite).filter(Boolean))], opaque: nodes.some((node) => node.operator === OPAQUE_OPERATOR) };
}

const changesOf = (stats) => Object.entries(stats ?? {}).filter(([, count]) => count > 0).map(([counter, count]) => `${counter.replace(/_/g, ' ')} ${count}`);

const READ_ACCESS_REFUSAL = /AccessMode/;
const TIMED_OUT = /timed out/i;

function withTimeout(target, timeoutMs, work) {
  target.setStatementTimeout(timeoutMs ?? 0);
  try {
    return work();
  } catch (error) {
    if (timeoutMs && TIMED_OUT.test(String(error?.message ?? error))) {
      throw new Error(`Stopped after ${timeoutMs / 1000} s by Relate's statement timeout. The store in this tab is unchanged; add a LIMIT or a shorter path bound and run again.`);
    }
    throw error;
  } finally {
    target.setStatementTimeout(0);
  }
}

function dryRun(ran, params, timeoutMs) {
  if (!openedPayload) throw new Error('Read-only console: no company is loaded to copy for a dry run, so it was not run.');
  const scratch = new relate.RelateDb();
  try {
    ingest((text, values) => executeOn(scratch, text, values), openedPayload);
    const envelope = withTimeout(scratch, timeoutMs, () => executeOn(scratch, ran, params));
    return { envelope, changes: changesOf(envelope.stats) };
  } finally {
    scratch.free();
  }
}

function screenConsole(statement, params, mode, timeoutMs) {
  const bare = withoutLiterals(statement);
  const clause = bare.match(WRITE_CLAUSE)?.[1]?.toUpperCase() ?? null;
  const single = !/;\s*\S/.test(bare);
  const trimmed = statement.trim().replace(/;\s*$/, '');
  const typed = bare.match(PLAN_PREFIX)?.[1]?.toLowerCase();
  const runMode = typed ?? mode;
  const ran = (typed || mode === 'run') ? trimmed : `${PREFIX_OF[mode]} ${trimmed}`;
  let plan = null;
  let planError = null;
  if (single) {
    try {
      plan = explainedPlan(typed ? trimmed.replace(PLAN_PREFIX, '') : trimmed, params);
    } catch (error) {
      planError = error;
    }
  }
  let dry = null;
  if (plan?.opaque && !plan.writes.length && runMode !== 'explain') {
    try {
      dry = dryRun(ran, params, timeoutMs);
    } catch (error) {
      planError = error;
    }
  }
  const planRefusal = plan?.writes.length
    ? `the plan guard (Relate's EXPLAIN plan has ${plan.writes.join(', ')})`
    : dry?.changes.length ? `the plan guard (Relate's plan does not show inside CALL, and a dry run on a scratch copy of this company's graph counted ${dry.changes.join(', ')})` : null;
  const textRefusal = clause ? `the text guard (${clause} in the statement text)` : null;
  return { ran, typed, single, plan, planError, dry, planRefusal, textRefusal };
}

function consoleGuards({ statement, params, mode = 'run' }) {
  const screened = screenConsole(statement, params, mode);
  return {
    plan: screened.planRefusal ? 'refuse' : screened.planError ? 'error' : 'allow',
    planWrites: screened.plan?.writes ?? [],
    opaque: screened.plan?.opaque ?? false,
    dryRunChanges: screened.dry ? screened.dry.changes : null,
    planError: screened.planError ? String(screened.planError.message ?? screened.planError) : null,
    text: screened.textRefusal ? 'refuse' : 'allow',
    planRefusal: screened.planRefusal,
    textRefusal: screened.textRefusal,
  };
}

const refusedMessage = (refusals) => `Read-only console: refused by ${refusals.join(' and by ')}. It would change the store, so it was not run. Use MATCH, WITH, UNWIND, CALL subqueries and RETURN.`;

function readOnlyRun(ran, params, timeoutMs) {
  try {
    return withTimeout(db, timeoutMs, () => executeOn(db, ran, params, { readOnly: true }));
  } catch (error) {
    const message = String(error?.message ?? error);
    if (READ_ACCESS_REFUSAL.test(message)) throw new Error(refusedMessage([`Relate's read access mode (${message})`]));
    throw error;
  }
}

function consoleRun({ statement, params, mode = 'run', timeoutMs }) {
  const screened = screenConsole(statement, params, mode, timeoutMs);
  const refusals = [screened.planRefusal, screened.textRefusal].filter(Boolean);
  if (refusals.length) throw new Error(refusedMessage(refusals));
  if (!screened.single) throw new Error('Run one statement at a time.');
  if (screened.planError) throw screened.planError;
  const { ran, typed } = screened;
  const started = performance.now();
  const envelope = screened.dry ? screened.dry.envelope : readOnlyRun(ran, params, timeoutMs);
  const rows = envelope.rows ?? [];
  return {
    rows: rows.slice(0, CONSOLE_ROW_CAP),
    total: rows.length,
    capped: rows.length > CONSOLE_ROW_CAP,
    elapsedMs: envelope.elapsed_ms ?? performance.now() - started,
    mode: typed ?? mode,
    timing: { parseMs: envelope.parse_ms ?? null, planMs: envelope.plan_ms ?? null, executeMs: envelope.execute_ms ?? null, planCache: envelope.plan_cache ?? null },
    notifications: envelope.notifications ?? [],
    plan: envelope.plan ?? null,
  };
}

const WHAT_IF_DESIGNATE = "MATCH (p) WHERE coalesce(p.key, p.number) = $id CREATE (p)-[:LISTED_AS {exact_id: true, whatif: true}]->(:Sanctioned {sdn_id: 'what-if', name: 'WHAT-IF DESIGNATION', whatif: true})";
const WHAT_IF_COUNT = 'MATCH (s:Sanctioned {whatif: true}) RETURN count(s) AS n';
const WHAT_IF_DISCARD = 'MATCH (s:Sanctioned {whatif: true}) DETACH DELETE s';

function whatIf({ ofacStatement, number, ownerId }) {
  const screen = () => execute(ofacStatement, { number }).rows[0] ?? null;
  const before = screen();
  const countsBefore = JSON.stringify(counts());
  const created = execute(WHAT_IF_DESIGNATE, { id: ownerId }).stats.nodes_created;
  const insideNodes = execute(WHAT_IF_COUNT).rows[0].n;
  const after = screen();
  execute(WHAT_IF_DISCARD);
  const leftNodes = execute(WHAT_IF_COUNT).rows[0].n;
  const restored = JSON.stringify(screen()) === JSON.stringify(before) && JSON.stringify(counts()) === countsBefore;
  return { before, after, created, insideNodes, leftNodes, restored };
}

const RELATIONSHIP_TOTAL = 'MATCH ()-[r]->() RETURN count(r) AS n';

function setAside({ ofacStatement, number, records }) {
  if (!openedPayload || openedNumber !== number) throw new Error(`The graph loaded in this tab is not ${number}'s. Reload the memo and try again.`);
  const before = execute(ofacStatement, { number }).rows[0] ?? null;
  const relationshipsBefore = execute(RELATIONSHIP_TOTAL).rows[0].n;
  const { payload, removed } = withoutRecords(openedPayload, records);
  const scratch = new relate.RelateDb();
  try {
    const run = (statement, params) => executeOn(scratch, statement, params);
    ingest(run, payload);
    const screened = run(ofacStatement, { number });
    return {
      before,
      after: screened.rows[0] ?? null,
      removed,
      relationshipsBefore,
      relationshipsAfter: run(RELATIONSHIP_TOTAL).rows[0].n,
      engineMs: screened.elapsed_ms,
    };
  } finally {
    scratch.free();
  }
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    if (message.op === 'dataset') {
      datasetPrefix = message.prefix;
      manifest = undefined;
      shardCache.clear();
      send({ id: message.id, result: true });
    } else if (message.op === 'init') {
      send({ id: message.id, result: await init() });
    } else if (message.op === 'find') {
      send({ id: message.id, result: await find(message) });
    } else if (message.op === 'open') {
      send({ id: message.id, result: await openCompany(message) });
    } else if (message.op === 'console') {
      send({ id: message.id, result: consoleRun(message) });
    } else if (message.op === 'guards') {
      send({ id: message.id, result: consoleGuards(message) });
    } else if (message.op === 'setaside') {
      send({ id: message.id, result: setAside(message) });
    } else if (message.op === 'whatif') {
      send({ id: message.id, result: whatIf(message) });
    } else if (message.op === 'run') {
      const envelope = execute(message.statement, message.params);
      send({ id: message.id, result: envelope, wasmMemoryBytes: wasmMemory.buffer.byteLength });
    }
  } catch (error) {
    send({ id: message.id, failed: String(error?.message ?? error), trap: isWasmTrap(error) });
  }
};
