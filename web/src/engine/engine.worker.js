import { extractClosure, indexShard, hasOwners, shardFile, shardPosition, TABLE_NAMES } from './closure.js';

const engineUrl = (file) => new URL(`/relate/${file}`, self.location.origin).href;
const BATCH = 5000;
const OWN_FIELDS = 'shares_lo: r[2], shares_hi: r[3], voting_lo: r[4], voting_hi: r[5], appoints: r[6], influence: r[7], notified_on: r[8]';
const OWNED_FIELDS = `${OWN_FIELDS}, ceased_on: r[9]`;
const LISTED_FIELDS = 'method: r[2], normalised_name: r[3], confidence: r[4], candidates: r[5], alias_only: r[6], exact_id: r[7], match_strength: r[8]';
const EU_LISTED_FIELDS = `${LISTED_FIELDS}, country_conflict: r[9]`;
const ROW_WIDTHS = {
  ukdesignated: 8, eudesignated: 5, legal_entities: 5, eu_listed_person: 10, eu_listed_company: 10, consolidates: 4, owned_person: 10, owned_company: 10,
  listed_person: 10, listed_company: 10, uk_listed_person: 9, uk_listed_company: 9,
};

const NODE_STATEMENTS = [
  ['companies', 'UNWIND $rows AS r CREATE (:Company {number: r[0], name: r[1], external: r[2], status: r[3]})'],
  ['persons', 'UNWIND $rows AS r CREATE (:Person {key: r[0], name: r[1], birth_year: r[2], birth_month: r[3]})'],
  ['sanctioned', 'UNWIND $rows AS r CREATE (:Sanctioned {sdn_id: r[0], name: r[1], type: r[2], programs: r[3]})'],
  ['ukdesignated', 'UNWIND $rows AS r CREATE (:UKDesignated {id: r[0], uk_id: r[1], name: r[2], type: r[3], regime: r[4], designation_source: r[5], sanctions_imposed: r[6], designated_on: r[7]})'],
  ['eudesignated', 'UNWIND $rows AS r CREATE (:EUDesignated {id: r[0], name: r[1], type: r[2], programme: r[3], listed_on: r[4]})'],
  ['flags', 'UNWIND $rows AS r CREATE (:Flag {id: r[0], type: r[1], category: r[2], description: r[3]})'],
  ['legal_entities', 'UNWIND $rows AS r CREATE (:LegalEntity {lei: r[0], name: r[1], country: r[2], ra: r[3], ra_entity_id: r[4]})'],
];

const relationshipStatement = (type, from, fromProperty, to, toProperty, fields) =>
  `UNWIND $rows AS r MATCH (a:${from} {${fromProperty}: r[0]}) MATCH (b:${to} {${toProperty}: r[1]}) CREATE (a)-[:${type} {${fields}}]->(b)`;

const RELATIONSHIP_STATEMENTS = [
  ['owns_person', relationshipStatement('OWNS', 'Person', 'key', 'Company', 'number', OWN_FIELDS)],
  ['owns_company', relationshipStatement('OWNS', 'Company', 'number', 'Company', 'number', OWN_FIELDS)],
  ['owned_person', relationshipStatement('OWNED', 'Person', 'key', 'Company', 'number', OWNED_FIELDS)],
  ['owned_company', relationshipStatement('OWNED', 'Company', 'number', 'Company', 'number', OWNED_FIELDS)],
  ['controls_person', relationshipStatement('CONTROLS', 'Person', 'key', 'Company', 'number', OWN_FIELDS)],
  ['controls_company', relationshipStatement('CONTROLS', 'Company', 'number', 'Company', 'number', OWN_FIELDS)],
  ['listed_person', relationshipStatement('LISTED_AS', 'Person', 'key', 'Sanctioned', 'sdn_id', EU_LISTED_FIELDS)],
  ['listed_company', relationshipStatement('LISTED_AS', 'Company', 'number', 'Sanctioned', 'sdn_id', EU_LISTED_FIELDS)],
  ['uk_listed_person', relationshipStatement('UK_LISTED_AS', 'Person', 'key', 'UKDesignated', 'id', LISTED_FIELDS)],
  ['uk_listed_company', relationshipStatement('UK_LISTED_AS', 'Company', 'number', 'UKDesignated', 'id', LISTED_FIELDS)],
  ['eu_listed_person', relationshipStatement('EU_LISTED_AS', 'Person', 'key', 'EUDesignated', 'id', EU_LISTED_FIELDS)],
  ['eu_listed_company', relationshipStatement('EU_LISTED_AS', 'Company', 'number', 'EUDesignated', 'id', EU_LISTED_FIELDS)],
  ['has_flag', relationshipStatement('HAS_FLAG', 'Company', 'number', 'Flag', 'id', 'since: r[2], until: r[3]')],
  ['has_lei', 'UNWIND $rows AS r MATCH (a:Company {number: r[0]}) MATCH (b:LegalEntity {lei: r[1]}) CREATE (a)-[:HAS_LEI]->(b)'],
  ['consolidates', relationshipStatement('CONSOLIDATES', 'LegalEntity', 'lei', 'LegalEntity', 'lei', 'kind: r[2], in_psc_chain: r[3]')],
];

let relate;
let isWasmTrap = () => false;
let db;
let wasmMemory;
let manifest;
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

const execute = (statement, params) => {
  const envelope = JSON.parse(db.execute(statement, params ? JSON.stringify(params) : null));
  if (envelope.error) throw new Error(envelope.error);
  return envelope;
};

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

function ingest(payload) {
  const run = (name, statement) => {
    const width = ROW_WIDTHS[name];
    const rows = width ? payload[name].map((row) => (row.length >= width ? row : [...row, ...Array(width - row.length).fill(null)])) : payload[name];
    for (let offset = 0; offset < rows.length; offset += BATCH) execute(statement, { rows: rows.slice(offset, offset + BATCH) });
  };
  for (const [name, statement] of NODE_STATEMENTS) run(name, statement);
  for (const [name, statement] of RELATIONSHIP_STATEMENTS) run(name, statement);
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
  ingest(payload);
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

function consoleRun({ statement, params }) {
  const bare = withoutLiterals(statement);
  const write = bare.match(WRITE_CLAUSE);
  if (write) throw new Error(`Read-only console: ${write[1].toUpperCase()} would change the store, so it was not run. Use MATCH, WITH, UNWIND, CALL subqueries and RETURN.`);
  if (/;\s*\S/.test(bare)) throw new Error('Run one statement at a time.');
  const started = performance.now();
  const envelope = execute(statement.trim().replace(/;\s*$/, ''), params);
  const rows = envelope.rows ?? [];
  return { rows: rows.slice(0, CONSOLE_ROW_CAP), total: rows.length, capped: rows.length > CONSOLE_ROW_CAP, elapsedMs: envelope.elapsed_ms ?? performance.now() - started };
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
