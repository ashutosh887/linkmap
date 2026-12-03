const engineUrl = (file) => new URL(`/relate/${file}`, self.location.origin).href;
const shardUrl = (name) => new URL(`/global/shards/${name}`, self.location.origin).href;
const CHAIN_HOPS = 12;
const FETCH_ATTEMPTS = 4;
const FETCH_TIMEOUT_MS = 8000;
const SHARD_CACHE_LIMIT = 6;
const LIST_LABELS = { Sanctioned: 'Sanctioned', UKDesignated: 'UKDesignated', EUDesignated: 'EUDesignated' };
const LISTING_TYPES = ['LISTED_AS', 'UK_LISTED_AS', 'EU_LISTED_AS'];

const ENTITY_STATEMENT = 'UNWIND $rows AS r CREATE (:Entity {lei: r[0], name: r[1], country: r[2], jurisdiction: r[3], city: r[4], category: r[5], '
  + 'legal_form: r[6], entity_status: r[7], registration_status: r[8], ra: r[9], ra_entity_id: r[10], direct_parent_exception: r[11], ultimate_parent_exception: r[12]})';
const EDGE_STATEMENT = 'UNWIND $rows AS r MATCH (p:Entity {lei: r[0]}) MATCH (c:Entity {lei: r[1]}) '
  + 'CREATE (p)-[:CONSOLIDATES {kind: r[2], relationship_status: r[3], accounting_standard: r[4]}]->(c)';
const listStatement = (label) => `UNWIND $rows AS r CREATE (:${label} {id: r[0], list_id: r[2], name: r[3], type: r[4], programme: r[5], listed_on: r[6]})`;
const listingStatement = (type) => `UNWIND $rows AS r MATCH (e:Entity {lei: r[0]}) MATCH (d {id: r[1]}) CREATE (e)-[:${type} {method: r[3], match_strength: r[4], `
  + 'normalised_name: r[5], name_field: r[6], candidates: r[7], lei_candidates: r[8], alias_only: r[9], country_conflict: r[10], list_countries: r[11], strong: r[12], exact_id: r[13]}]->(d)';

let relate;
let db;
let manifest;
const shardCache = new Map();

const send = (message) => self.postMessage(message);

const execute = (statement, params) => {
  const envelope = JSON.parse(db.execute(statement, params ? JSON.stringify(params) : null));
  if (envelope.error) throw new Error(typeof envelope.error === 'string' ? envelope.error : envelope.error.message ?? JSON.stringify(envelope.error));
  return envelope;
};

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

async function gunzipJson(bytes) {
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text);
}

async function loadManifest() {
  if (!manifest) {
    const response = await fetch(shardUrl('manifest.json'));
    if (!response.ok) throw new Error(`global shard manifest: ${response.status}`);
    manifest = await response.json();
  }
  return manifest;
}

const shardPosition = (starts, lei) => {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= lei) low = middle;
    else high = middle - 1;
  }
  return low;
};

function indexShard(raw) {
  const decodeEntity = (row) => raw.entity_columns.map((column, i) => (column in raw.entity_codes ? raw.entity_codes[column][row[i]] : row[i]));
  const decodeEdge = (row) => [row[0], raw.entities[row[1]][0], ...raw.edge_columns.map((column, i) => raw.edge_codes[column][row[2 + i]])];
  const members = new Map(raw.entities.map((row, i) => [row[0], i]));
  const parents = new Map();
  for (const row of raw.consolidates) {
    if (!parents.has(row[1])) parents.set(row[1], []);
    parents.get(row[1]).push(decodeEdge(row));
  }
  const listings = new Map();
  for (const row of raw.listings) {
    if (!listings.has(row[0])) listings.set(row[0], []);
    listings.get(row[0]).push([raw.entities[row[0]][0], ...row.slice(1)]);
  }
  const lists = new Map(raw.lists.map((row) => [row[0], row]));
  return {
    lookup(lei) {
      const index = members.get(lei);
      if (index === undefined) return null;
      return { entity: decodeEntity(raw.entities[index]), parents: parents.get(index) ?? [], listings: listings.get(index) ?? [] };
    },
    lists,
  };
}

async function shardFor(lei) {
  const { starts } = await loadManifest();
  const name = `${String(shardPosition(starts, lei)).padStart(4, '0')}.json.gz`;
  if (shardCache.has(name)) {
    const cached = shardCache.get(name);
    shardCache.delete(name);
    shardCache.set(name, cached);
    return cached;
  }
  const started = performance.now();
  const bytes = await fetchBytes(shardUrl(name));
  const entry = { name, indexed: indexShard(await gunzipJson(bytes)), wireBytes: bytes.byteLength, fetchMs: performance.now() - started };
  shardCache.set(name, entry);
  if (shardCache.size > SHARD_CACHE_LIMIT) shardCache.delete(shardCache.keys().next().value);
  return entry;
}

async function closure(lei) {
  const entities = new Map();
  const edges = [];
  const listings = [];
  const lists = new Map();
  const shards = new Set();
  let frontier = [lei];
  for (let hop = 0; hop <= CHAIN_HOPS && frontier.length; hop += 1) {
    const following = [];
    for (const target of frontier) {
      if (entities.has(target)) continue;
      const shard = await shardFor(target);
      shards.add(shard.name);
      const found = shard.indexed.lookup(target);
      if (!found) {
        if (target === lei) return null;
        continue;
      }
      entities.set(target, found.entity);
      for (const row of found.listings) {
        listings.push(row);
        lists.set(row[1], shard.indexed.lists.get(row[1]));
      }
      if (hop === CHAIN_HOPS) continue;
      for (const edge of found.parents) {
        edges.push(edge);
        if (!entities.has(edge[0])) following.push(edge[0]);
      }
    }
    frontier = following;
  }
  return { entities: [...entities.values()], edges: edges.filter((edge) => entities.has(edge[0])), listings, lists: [...lists.values()], shards: [...shards] };
}

function ingest(payload) {
  db?.free();
  db = new relate.RelateDb();
  execute('CREATE INDEX IF NOT EXISTS FOR (e:Entity) ON (e.lei)');
  execute(ENTITY_STATEMENT, { rows: payload.entities });
  if (payload.edges.length) execute(EDGE_STATEMENT, { rows: payload.edges });
  for (const label of Object.keys(LIST_LABELS)) {
    const rows = payload.lists.filter((row) => row[1] === label);
    if (rows.length) execute(listStatement(label), { rows });
  }
  for (const type of LISTING_TYPES) {
    const rows = payload.listings.filter((row) => row[2] === type);
    if (rows.length) execute(listingStatement(type), { rows });
  }
}

async function init() {
  const started = performance.now();
  if (!relate) {
    const engine = await import(/* @vite-ignore */ engineUrl('relate.js'));
    await engine.default();
    relate = engine;
  }
  const loaded = await loadManifest();
  return { entities: loaded.entities, storeSha256: loaded.store_sha256, goldenCopy: loaded.golden_copy, totalMs: performance.now() - started };
}

async function memo({ lei, statements }) {
  const started = performance.now();
  const payload = await closure(lei);
  if (!payload) return { lei, found: false, totalMs: performance.now() - started };
  ingest(payload);
  const queryStarted = performance.now();
  const results = {};
  for (const [name, statement] of Object.entries(statements)) results[name] = execute(statement, { lei }).rows;
  return {
    lei,
    found: true,
    results,
    closure: { entities: payload.entities.length, edges: payload.edges.length, listings: payload.listings.length, shards: payload.shards },
    queryMs: performance.now() - queryStarted,
    totalMs: performance.now() - started,
  };
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    if (message.op === 'init') send({ id: message.id, result: await init() });
    else if (message.op === 'memo') send({ id: message.id, result: await memo(message) });
  } catch (error) {
    send({ id: message.id, failed: String(error?.message ?? error) });
  }
};
