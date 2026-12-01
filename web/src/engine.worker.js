const engineUrl = (file) => new URL(`../relate/${file}`, self.location.href).href;
const BATCH = 5000;
const FETCH_SHARE = 0.2;
const OWN_FIELDS = 'shares_lo: r[2], shares_hi: r[3], voting_lo: r[4], voting_hi: r[5], appoints: r[6], influence: r[7], notified_on: r[8]';
const LISTED_FIELDS = 'method: r[2], normalised_name: r[3], confidence: r[4], candidates: r[5], alias_only: r[6], exact_id: r[7]';
const FULLTEXT_STATEMENT = "CREATE FULLTEXT INDEX company_name IF NOT EXISTS FOR (c:Company) ON EACH [c.name] OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-folding'}}";

const NODE_STATEMENTS = [
  ['companies', 'UNWIND $rows AS r CREATE (:Company {number: r[0], name: r[1], external: r[2], status: r[3]})'],
  ['persons', 'UNWIND $rows AS r CREATE (:Person {key: r[0], name: r[1], birth_year: r[2], birth_month: r[3]})'],
  ['sanctioned', 'UNWIND $rows AS r CREATE (:Sanctioned {sdn_id: r[0], name: r[1], type: r[2], programs: r[3]})'],
  ['ukdesignated', 'UNWIND $rows AS r CREATE (:UKDesignated {id: r[0], uk_id: r[1], name: r[2], type: r[3], regime: r[4], designation_source: r[5], sanctions_imposed: r[6]})'],
  ['flags', 'UNWIND $rows AS r CREATE (:Flag {id: r[0], type: r[1], category: r[2], description: r[3]})'],
];

const INDEX_STATEMENTS = [
  'CREATE INDEX FOR (c:Company) ON (c.number)',
  'CREATE INDEX FOR (p:Person) ON (p.key)',
  'CREATE INDEX FOR (s:Sanctioned) ON (s.sdn_id)',
  'CREATE INDEX FOR (u:UKDesignated) ON (u.id)',
  'CREATE INDEX FOR (f:Flag) ON (f.id)',
  FULLTEXT_STATEMENT,
];

const relationshipStatement = (type, from, fromProperty, to, toProperty, fields) =>
  `UNWIND $rows AS r MATCH (a:${from} {${fromProperty}: r[0]}) MATCH (b:${to} {${toProperty}: r[1]}) CREATE (a)-[:${type} {${fields}}]->(b)`;

const RELATIONSHIP_STATEMENTS = [
  ['owns_person', relationshipStatement('OWNS', 'Person', 'key', 'Company', 'number', OWN_FIELDS)],
  ['owns_company', relationshipStatement('OWNS', 'Company', 'number', 'Company', 'number', OWN_FIELDS)],
  ['controls_person', relationshipStatement('CONTROLS', 'Person', 'key', 'Company', 'number', OWN_FIELDS)],
  ['controls_company', relationshipStatement('CONTROLS', 'Company', 'number', 'Company', 'number', OWN_FIELDS)],
  ['listed_person', relationshipStatement('LISTED_AS', 'Person', 'key', 'Sanctioned', 'sdn_id', LISTED_FIELDS)],
  ['listed_company', relationshipStatement('LISTED_AS', 'Company', 'number', 'Sanctioned', 'sdn_id', LISTED_FIELDS)],
  ['uk_listed_person', relationshipStatement('UK_LISTED_AS', 'Person', 'key', 'UKDesignated', 'id', LISTED_FIELDS)],
  ['uk_listed_company', relationshipStatement('UK_LISTED_AS', 'Company', 'number', 'UKDesignated', 'id', LISTED_FIELDS)],
  ['has_flag', relationshipStatement('HAS_FLAG', 'Company', 'number', 'Flag', 'id', 'since: r[2], until: r[3]')],
];

let relate;
let isWasmTrap = () => false;
let db;
let wasmMemory;

const send = (message) => self.postMessage(message);

async function loadEngine() {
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

async function fetchPayload(url, id) {
  const started = performance.now();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`fetch ${url}: ${response.status}`);
  const compressed = url.endsWith('.gz');
  const expectedBytes = Number(response.headers.get('content-length')) || 0;
  let receivedBytes = 0;
  const counted = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      receivedBytes += chunk.byteLength;
      if (expectedBytes) send({ id, progress: { fraction: FETCH_SHARE * Math.min(receivedBytes / expectedBytes, 1) } });
      controller.enqueue(chunk);
    },
  }));
  const stream = compressed ? counted.pipeThrough(new DecompressionStream('gzip')) : counted;
  const text = await new Response(stream).text();
  const fetchMs = performance.now() - started;
  const parseStarted = performance.now();
  const payload = JSON.parse(text);
  return { payload, fetchMs, parseMs: performance.now() - parseStarted, jsonBytes: text.length };
}

function ingest(payload, id) {
  const tables = [...NODE_STATEMENTS, ...RELATIONSHIP_STATEMENTS].map(([name]) => name);
  const totalRows = tables.reduce((sum, name) => sum + payload[name].length, 0);
  let doneRows = 0;
  const run = (name, statement) => {
    const rows = payload[name];
    for (let offset = 0; offset < rows.length; offset += BATCH) {
      const batch = rows.slice(offset, offset + BATCH);
      execute(statement, { rows: batch });
      doneRows += batch.length;
      send({ id, progress: { fraction: FETCH_SHARE + (1 - FETCH_SHARE) * (doneRows / totalRows) } });
    }
  };
  for (const [name, statement] of NODE_STATEMENTS) run(name, statement);
  for (const statement of INDEX_STATEMENTS) execute(statement);
  for (const [name, statement] of RELATIONSHIP_STATEMENTS) run(name, statement);
}

const counts = () => {
  const nodes = execute('MATCH (n) WHERE NOT n:Meta RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label').rows;
  const relationships = execute('MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS n ORDER BY type').rows;
  return { nodes, relationships };
};

async function openStore(storage) {
  if (storage === 'opfs') {
    try {
      return { handle: await relate.RelateDb.open('opfs://linkmap'), backing: 'opfs' };
    } catch (error) {
      return { handle: new relate.RelateDb(), backing: `memory (opfs unavailable: ${error.message})` };
    }
  }
  return { handle: new relate.RelateDb(), backing: 'memory' };
}

async function load({ id, url, storage, version: storeVersion }) {
  const started = performance.now();
  await loadEngine();
  const engineMs = performance.now() - started;
  const opened = await openStore(storage);
  db = opened.handle;
  const stats = { backing: opened.backing, engineMs, cached: false };
  const version = `${url}#${storeVersion ?? ''}`;
  const meta = execute('MATCH (m:Meta) RETURN m.version AS version').rows;
  if (meta.length && meta[0].version === version) {
    stats.cached = true;
  } else {
    if (meta.length || execute('MATCH (n) RETURN count(n) AS n').rows[0].n > 0) db.reset();
    const fetched = await fetchPayload(url, id);
    Object.assign(stats, { fetchMs: fetched.fetchMs, parseMs: fetched.parseMs, jsonBytes: fetched.jsonBytes });
    const importStarted = performance.now();
    ingest(fetched.payload, id);
    stats.importMs = performance.now() - importStarted;
    execute('CREATE (:Meta {version: $version})', { version });
  }
  stats.totalMs = performance.now() - started;
  stats.wasmMemoryBytes = wasmMemory.buffer.byteLength;
  stats.counts = counts();
  return stats;
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    if (message.op === 'load') {
      send({ id: message.id, result: await load(message) });
    } else if (message.op === 'run') {
      const envelope = execute(message.statement, message.params);
      send({ id: message.id, result: envelope, wasmMemoryBytes: wasmMemory.buffer.byteLength });
    }
  } catch (error) {
    send({ id: message.id, failed: String(error?.message ?? error), trap: isWasmTrap(error) });
  }
};
