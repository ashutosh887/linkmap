import effectiveOwnership from '../../queries/effective_ownership.cypher?raw';
import threshold25 from '../../queries/threshold_25.cypher?raw';
import ownershipChains from '../../queries/ownership_chains.cypher?raw';
import controlPaths from '../../queries/control_paths.cypher?raw';
import witness from '../../queries/witness.cypher?raw';
import ofac50 from '../../queries/ofac_50.cypher?raw';
import ukOwnedOrControlled from '../../queries/uk_owned_or_controlled.cypher?raw';
import pscFlags from '../../queries/psc_flags.cypher?raw';
import searchCompany from '../../queries/search_company.cypher?raw';
import graphEdges from '../queries/graph_edges.cypher?raw';
import findCompany from '../queries/find_company.cypher?raw';
import listedParty from '../queries/listed_party.cypher?raw';
import ukListedParty from '../queries/uk_listed_party.cypher?raw';
import { run } from './engine.js';

const DEPTH_PATTERN = /\*1\.\.\d+/;
export const DEPTH = 4;

const withDepth = (text) => text.trim().replace(DEPTH_PATTERN, `*1..${DEPTH}`);

export const STATEMENTS = {
  effective_ownership: withDepth(effectiveOwnership),
  threshold_25: withDepth(threshold25),
  ownership_chains: withDepth(ownershipChains),
  control_paths: controlPaths.trim(),
  witness: withDepth(witness),
  ofac_50: ofac50.trim(),
  uk_owned_or_controlled: ukOwnedOrControlled.trim(),
  psc_flags: pscFlags.trim(),
  graph_edges: withDepth(graphEdges),
};

export const SOURCES = {
  effective_ownership: 'queries/effective_ownership.cypher',
  threshold_25: 'queries/threshold_25.cypher',
  ownership_chains: 'queries/ownership_chains.cypher',
  control_paths: 'queries/control_paths.cypher',
  witness: 'queries/witness.cypher',
  ofac_50: 'queries/ofac_50.cypher',
  uk_owned_or_controlled: 'queries/uk_owned_or_controlled.cypher',
  psc_flags: 'queries/psc_flags.cypher',
  graph_edges: 'web/queries/graph_edges.cypher (drawing only)',
};

export const normaliseNumber = (text) => {
  const value = text.trim().toUpperCase();
  return /^\d+$/.test(value) ? value.padStart(8, '0') : value;
};

const FULLTEXT_SLOW_MS = 1500;
let fulltextUsable = true;

const fulltextQuery = (text) => {
  const tokens = text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return tokens.length ? `${tokens.slice(0, -1).join(' ')} ${tokens.at(-1)}*`.trim() : '';
};

export async function search(text) {
  const trimmed = text.trim();
  const query = normaliseNumber(trimmed);
  if (/^[A-Z0-9]{6,8}$/.test(query)) {
    const byNumber = (await run(findCompany.trim(), { query })).rows;
    if (byNumber.length) return { rows: byNumber, mode: 'number' };
  }
  const started = performance.now();
  if (fulltextUsable) {
    try {
      const q = fulltextQuery(trimmed);
      const rows = q ? (await run(searchCompany.trim(), { q })).rows : [];
      const elapsed = performance.now() - started;
      if (elapsed > FULLTEXT_SLOW_MS) fulltextUsable = false;
      if (rows.length) return { rows, mode: 'fulltext', ms: elapsed };
    } catch {
      fulltextUsable = false;
    }
  }
  const rows = (await run(findCompany.trim(), { query: trimmed })).rows;
  return { rows, mode: 'contains', ms: performance.now() - started };
}

export async function buildMemo(number) {
  const names = Object.keys(STATEMENTS);
  const envelopes = {};
  for (const name of names) envelopes[name] = await run(STATEMENTS[name], { number });
  const rows = (name) => envelopes[name].rows;
  const verdicts = new Map(rows('threshold_25').map((row) => [row.owner_id, row]));
  const witnesses = new Map(rows('witness').map((row) => [row.owner_id, row]));
  const chainsByOwner = new Map();
  for (const chain of rows('ownership_chains')) {
    if (!chainsByOwner.has(chain.owner_id)) chainsByOwner.set(chain.owner_id, []);
    chainsByOwner.get(chain.owner_id).push(chain);
  }
  const listings = new Map();
  for (const owner of rows('effective_ownership')) {
    const listed = await run(listedParty.trim(), { owner_id: owner.owner_id });
    listings.set(owner.owner_id, listed.rows);
  }
  const owners = rows('effective_ownership').map((row) => {
    const sighting = witnesses.get(row.owner_id) ?? {};
    return {
      ownerId: row.owner_id,
      name: row.owner_name ?? row.owner_id,
      type: row.owner_type,
      lo: row.eff_lo,
      hi: row.eff_hi,
      chainCount: row.chains,
      verdict: verdicts.get(row.owner_id)?.verdict ?? 'below 25%',
      witnessK: sighting.k,
      witnessN: sighting.n,
      chains: chainsByOwner.get(row.owner_id) ?? [],
      listings: listings.get(row.owner_id) ?? [],
    };
  });
  const company = (await run('MATCH (c:Company {number: $number}) RETURN c.number AS number, c.name AS name, c.status AS status, c.external AS external', { number })).rows[0];
  const timings = Object.fromEntries(names.map((name) => [name, envelopes[name].elapsed_ms]));
  return {
    number,
    company,
    owners,
    controls: rows('control_paths'),
    ofac: rows('ofac_50')[0] ?? null,
    uk: rows('uk_owned_or_controlled')[0] ?? null,
    flags: rows('psc_flags'),
    directListings: (await run(listedParty.trim(), { owner_id: number })).rows,
    directUkListings: (await run(ukListedParty.trim(), { owner_id: number })).rows,
    edges: rows('graph_edges'),
    timings,
    totalMs: Object.values(timings).reduce((sum, value) => sum + value, 0),
  };
}
