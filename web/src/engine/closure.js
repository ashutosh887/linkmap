export const OWNER_HOPS = 7;

export const TABLE_NAMES = [
  'companies', 'persons', 'sanctioned', 'ukdesignated', 'eudesignated', 'flags', 'legal_entities',
  'owns_person', 'owns_company', 'owned_person', 'owned_company', 'controls_person', 'controls_company',
  'listed_person', 'listed_company', 'uk_listed_person', 'uk_listed_company', 'eu_listed_person', 'eu_listed_company', 'has_flag', 'has_lei', 'consolidates',
];

const LISTING_TABLES = [
  ['listed_company', 'companies', 'sanctioned'],
  ['listed_person', 'persons', 'sanctioned'],
  ['uk_listed_company', 'companies', 'ukdesignated'],
  ['uk_listed_person', 'persons', 'ukdesignated'],
  ['eu_listed_company', 'companies', 'eudesignated'],
  ['eu_listed_person', 'persons', 'eudesignated'],
];

const OWNERSHIP_TABLES = ['owns_company', 'owns_person', 'owned_company', 'owned_person'];
const CONTROL_TABLES = ['controls_company', 'controls_person'];
const COMPANY_OWNER_TABLES = new Set(['owns_company', 'owned_company', 'controls_company']);

const byFirst = (rows) => new Map(rows.map((row) => [row[0], row]));

export function indexShard(raw) {
  const shard = Object.fromEntries(TABLE_NAMES.map((name) => [name, raw[name] ?? []]));
  const incoming = new Map();
  for (const table of OWNERSHIP_TABLES) {
    for (const row of shard[table]) {
      if (!incoming.has(row[1])) incoming.set(row[1], []);
      incoming.get(row[1]).push([table, row]);
    }
  }
  const controllers = new Map();
  for (const table of CONTROL_TABLES) {
    for (const row of shard[table]) {
      if (!controllers.has(row[1])) controllers.set(row[1], []);
      controllers.get(row[1]).push([table, row]);
    }
  }
  return {
    shard,
    incoming,
    controllers,
    companies: byFirst(shard.companies),
    persons: byFirst(shard.persons),
    sanctioned: byFirst(shard.sanctioned),
    ukdesignated: byFirst(shard.ukdesignated),
    eudesignated: byFirst(shard.eudesignated),
    flags: byFirst(shard.flags),
    legalEntities: byFirst(shard.legal_entities),
  };
}

export const hasOwners = (indexed, number) => indexed.incoming.has(number);

export function extractClosure(indexed, number) {
  const payload = Object.fromEntries(TABLE_NAMES.map((name) => [name, []]));
  if (!indexed.companies.has(number)) return null;
  const companies = new Set([number]);
  const persons = new Set();
  const seen = new Set([number]);
  const taken = new Set();
  let frontier = [number];
  for (let hop = 0; hop < OWNER_HOPS && frontier.length; hop += 1) {
    const following = [];
    for (const target of frontier) {
      for (const [table, row] of [...(indexed.incoming.get(target) ?? []), ...(indexed.controllers.get(target) ?? [])]) {
        if (taken.has(row)) continue;
        taken.add(row);
        payload[table].push(row);
        if (COMPANY_OWNER_TABLES.has(table)) {
          companies.add(row[0]);
          if (!seen.has(row[0])) {
            seen.add(row[0]);
            following.push(row[0]);
          }
        } else {
          persons.add(row[0]);
        }
      }
    }
    frontier = following;
  }
  for (const table of CONTROL_TABLES) {
    for (const row of indexed.shard[table]) {
      if (!companies.has(row[1]) || taken.has(row)) continue;
      taken.add(row);
      payload[table].push(row);
      (table === 'controls_company' ? companies : persons).add(row[0]);
    }
  }
  const listed = { sanctioned: new Set(), ukdesignated: new Set(), eudesignated: new Set() };
  for (const [table, nodeKind, listKind] of LISTING_TABLES) {
    const scope = nodeKind === 'companies' ? companies : persons;
    for (const row of indexed.shard[table]) {
      if (!scope.has(row[0])) continue;
      payload[table].push(row);
      listed[listKind].add(row[1]);
    }
  }
  const leis = new Set();
  for (const row of indexed.shard.has_lei) {
    if (row[0] !== number) continue;
    payload.has_lei.push(row);
    leis.add(row[1]);
  }
  const entities = new Set(leis);
  for (const row of indexed.shard.consolidates) {
    if (!leis.has(row[1])) continue;
    payload.consolidates.push(row);
    entities.add(row[0]);
  }
  const flagIds = new Set();
  for (const row of indexed.shard.has_flag) {
    if (!companies.has(row[0])) continue;
    payload.has_flag.push(row);
    flagIds.add(row[1]);
  }
  const pick = (map, ids) => [...ids].map((id) => map.get(id)).filter(Boolean);
  payload.companies = pick(indexed.companies, companies);
  payload.persons = pick(indexed.persons, persons);
  payload.sanctioned = pick(indexed.sanctioned, listed.sanctioned);
  payload.ukdesignated = pick(indexed.ukdesignated, listed.ukdesignated);
  payload.eudesignated = pick(indexed.eudesignated, listed.eudesignated);
  payload.flags = pick(indexed.flags, flagIds);
  payload.legal_entities = pick(indexed.legalEntities, entities);
  payload.nodes = ['companies', 'persons', 'sanctioned', 'ukdesignated', 'eudesignated', 'flags', 'legal_entities'].reduce((sum, name) => sum + payload[name].length, 0);
  return payload;
}

export const shardPosition = (starts, number) => {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= number) low = middle;
    else high = middle - 1;
  }
  return low;
};

export const shardFile = (position) => `${String(position).padStart(4, '0')}.json.gz`;
