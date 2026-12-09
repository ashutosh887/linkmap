import effectiveOwnership from '../../../queries/effective_ownership.cypher?raw';
import threshold25 from '../../../queries/threshold_25.cypher?raw';
import incompleteBranches from '../../../queries/incomplete_branches.cypher?raw';
import oneDesignationAway from '../../../queries/one_designation_away.cypher?raw';
import ownershipChains from '../../../queries/ownership_chains.cypher?raw';
import controlPaths from '../../../queries/control_paths.cypher?raw';
import witness from '../../../queries/witness.cypher?raw';
import ofac50 from '../../../queries/ofac_50.cypher?raw';
import ukOwnedOrControlled from '../../../queries/uk_owned_or_controlled.cypher?raw';
import euOwnedOrControlled from '../../../queries/eu_owned_or_controlled.cypher?raw';
import declaredParents from '../../../queries/declared_parents.cypher?raw';
import ownersOnDesignationDate from '../../../queries/owners_on_designation_date.cypher?raw';
import pscFlags from '../../../queries/psc_flags.cypher?raw';
import graphEdges from '../../queries/graph_edges.cypher?raw';
import listedParty from '../../queries/listed_party.cypher?raw';
import ukListedParty from '../../queries/uk_listed_party.cypher?raw';
import { OWNERSHIP_LOOPS_SOURCE, OWNERSHIP_LOOPS_STATEMENT, type LoopRow } from '../features/rings';
import { findCompany, regimesLoaded, run } from './client';
import { OWNERS_DEPTH } from './depth';
import { incompleteView } from './incomplete';
import { oneAwayView } from './oneAway';
import { searchNames, searchEveryWord, type NameSearch } from './names';
import type {
  ChainRow, CompanyHit, CompanyRecord, ControlRow, DeclaredParentRow, DesignationRow, Envelope, EuRow, FlagRow, GraphEdgeRow, IncompleteRow, Listing, Memo, OfacRow, OneAwayRow,
  OwnerRow, UkRow, VerdictRow, WitnessRow,
} from './types';

export { searchEveryWord };

const DEPTH_PATTERN = /\*1\.\.\d+/;
export const DEPTH = OWNERS_DEPTH;

const withDepth = (text: string) => text.trim().replace(DEPTH_PATTERN, `*1..${DEPTH}`);

export const STATEMENTS = {
  effective_ownership: withDepth(effectiveOwnership),
  threshold_25: withDepth(threshold25),
  ownership_chains: withDepth(ownershipChains),
  control_paths: controlPaths.trim(),
  witness: withDepth(witness),
  incomplete_branches: incompleteBranches.trim(),
  ofac_50: ofac50.trim(),
  uk_owned_or_controlled: ukOwnedOrControlled.trim(),
  eu_owned_or_controlled: euOwnedOrControlled.trim(),
  declared_parents: declaredParents.trim(),
  psc_flags: pscFlags.trim(),
  owners_on_designation_date: ownersOnDesignationDate.trim(),
  one_designation_away: oneDesignationAway.trim(),
  ownership_loops: OWNERSHIP_LOOPS_STATEMENT,
  graph_edges: withDepth(graphEdges),
};

export type StatementName = keyof typeof STATEMENTS;

const WITNESS_COUNT_BLOCK = /CALL \{.*?\}\s*(?=MATCH p)/s;
const RUN_STATEMENTS: Partial<Record<StatementName, string>> = { witness: STATEMENTS.witness.replace(WITNESS_COUNT_BLOCK, 'WITH $total AS n\n') };

export const ranStatement = (name: StatementName): string => RUN_STATEMENTS[name] ?? STATEMENTS[name];

export const SOURCES: Record<StatementName, string> = {
  effective_ownership: 'queries/effective_ownership.cypher',
  threshold_25: 'queries/threshold_25.cypher',
  ownership_chains: 'queries/ownership_chains.cypher',
  control_paths: 'queries/control_paths.cypher',
  witness: 'queries/witness.cypher',
  incomplete_branches: 'queries/incomplete_branches.cypher',
  ofac_50: 'queries/ofac_50.cypher',
  uk_owned_or_controlled: 'queries/uk_owned_or_controlled.cypher',
  eu_owned_or_controlled: 'queries/eu_owned_or_controlled.cypher',
  declared_parents: 'queries/declared_parents.cypher',
  psc_flags: 'queries/psc_flags.cypher',
  owners_on_designation_date: 'queries/owners_on_designation_date.cypher',
  one_designation_away: 'queries/one_designation_away.cypher',
  ownership_loops: OWNERSHIP_LOOPS_SOURCE,
  graph_edges: 'web/queries/graph_edges.cypher (drawing only)',
};

export const normaliseNumber = (text: string): string => {
  const value = text.trim().toUpperCase();
  return /^\d+$/.test(value) ? value.padStart(8, '0') : value;
};

export const numberCandidates = (text: string): string[] => {
  const raw = text.trim().toUpperCase();
  const padded = normaliseNumber(text);
  return padded === raw ? [raw] : [padded, raw];
};

export interface SearchOutcome extends NameSearch {
  mode: 'number' | 'name';
  ms: number;
}

export async function search(text: string): Promise<SearchOutcome> {
  const trimmed = text.trim();
  const started = performance.now();
  const found: CompanyHit | null = await findCompany(numberCandidates(trimmed));
  if (found) return { rows: [found], mode: 'number', ms: performance.now() - started, tooShort: false };
  const names = await searchNames(trimmed, { escalate: 'always' });
  return { ...names, mode: 'name', ms: names.ms ?? performance.now() - started };
}

export async function buildMemo(number: string, witnessTotalEdges: number): Promise<Memo> {
  const names = Object.keys(STATEMENTS) as StatementName[];
  const envelopes = {} as Record<StatementName, Envelope<unknown>>;
  for (const name of names) {
    envelopes[name] = await run(ranStatement(name), name === 'witness' ? { number, total: witnessTotalEdges } : { number });
  }
  const rows = <Row>(name: StatementName) => envelopes[name].rows as Row[];
  const verdicts = new Map(rows<VerdictRow>('threshold_25').map((row) => [row.owner_id, row]));
  const witnesses = new Map(rows<WitnessRow>('witness').map((row) => [row.owner_id, row]));
  const chainsByOwner = new Map<string, ChainRow[]>();
  for (const chain of rows<ChainRow>('ownership_chains')) {
    const list = chainsByOwner.get(chain.owner_id) ?? [];
    list.push(chain);
    chainsByOwner.set(chain.owner_id, list);
  }
  const listings = new Map<string, Listing[]>();
  const ukListings = new Map<string, Listing[]>();
  const ownerRows = rows<OwnerRow>('effective_ownership');
  for (const owner of ownerRows) {
    listings.set(owner.owner_id, (await run<Listing>(listedParty.trim(), { owner_id: owner.owner_id })).rows);
    ukListings.set(owner.owner_id, (await run<Listing>(ukListedParty.trim(), { owner_id: owner.owner_id })).rows);
  }
  const owners = ownerRows.map((row) => {
    const sighting = witnesses.get(row.owner_id);
    return {
      ownerId: row.owner_id,
      name: row.owner_name ?? row.owner_id,
      type: row.owner_type,
      lo: row.eff_lo,
      hi: row.eff_hi,
      chainCount: row.chains,
      verdict: verdicts.get(row.owner_id)?.verdict ?? ('below 25%' as const),
      witnessK: sighting?.k ?? 0,
      witnessN: sighting?.n ?? 0,
      chains: chainsByOwner.get(row.owner_id) ?? [],
      listings: listings.get(row.owner_id) ?? [],
      ukListings: ukListings.get(row.owner_id) ?? [],
    };
  });
  const company = (await run<CompanyRecord>('MATCH (c:Company {number: $number}) RETURN c.number AS number, c.name AS name, c.status AS status, c.external AS external', { number })).rows[0];
  const ofac = rows<OfacRow>('ofac_50')[0] ?? null;
  const directListings = (await run<Listing>(listedParty.trim(), { owner_id: number })).rows;
  const timings = Object.fromEntries(names.map((name) => [name, envelopes[name].elapsed_ms]));
  return {
    number,
    company,
    owners,
    incomplete: incompleteView(rows<IncompleteRow>('incomplete_branches'), owners.length > 0, rows<FlagRow>('psc_flags').map((flag) => flag.type), rows<ControlRow>('control_paths').length > 0),
    oneAway: oneAwayView(rows<OneAwayRow>('one_designation_away'), ofac),
    controls: rows<ControlRow>('control_paths'),
    ofac,
    uk: rows<UkRow>('uk_owned_or_controlled')[0] ?? null,
    eu: rows<EuRow>('eu_owned_or_controlled')[0] ?? null,
    regimesLoaded: regimesLoaded(),
    declaredParents: rows<DeclaredParentRow>('declared_parents'),
    flags: rows<FlagRow>('psc_flags'),
    loops: rows<LoopRow>('ownership_loops'),
    onDesignationDate: rows<DesignationRow>('owners_on_designation_date'),
    directListings,
    directUkListings: (await run<Listing>(ukListedParty.trim(), { owner_id: number })).rows,
    edges: rows<GraphEdgeRow>('graph_edges'),
    timings,
    totalMs: Object.values(timings).reduce((sum, value) => sum + value, 0),
  };
}
