import ownersAsOf from '../../../queries/owners_as_of.cypher?raw';
import postDesignationTransfers from '../../../queries/post_designation_transfers.cypher?raw';
import ownershipRings from '../../../queries/ownership_rings.cypher?raw';
import ofac50All from '../../../queries/ofac_50_all.cypher?raw';
import ukOwnedOrControlledAll from '../../../queries/uk_owned_or_controlled_all.cypher?raw';
import setAsideRecords from '@/engine/setaside_records.cypher?raw';
import { DEMO_COMPANY } from '@/content/demo';
import { SOURCES, STATEMENTS, ranStatement, type StatementName } from '@/engine/memo';

export type ParamValue = string | number;

export interface LibraryQuery {
  id: string;
  source: string;
  statement: string;
  defaults: Record<string, ParamValue>;
  group: 'memo' | 'repo';
  scope: 'company' | 'loaded graph';
  checkedOn: string;
}

const MEMO_CHECKED_ON: Record<StatementName, string> = {
  effective_ownership: '01544410',
  threshold_25: '01544410',
  ownership_chains: '01544410',
  control_paths: '16268871',
  witness: '01544410',
  incomplete_branches: '01544410',
  ofac_50: '02873779',
  uk_owned_or_controlled: '08311287',
  eu_owned_or_controlled: '06296371',
  declared_parents: '00000950',
  psc_flags: '08539171',
  owners_on_designation_date: '01544410',
  one_designation_away: '01544410',
  ownership_loops: '00238937',
  graph_edges: '01544410',
};

const memoQueries: LibraryQuery[] = (Object.keys(STATEMENTS) as StatementName[]).map((name) => ({
  id: name,
  source: SOURCES[name],
  statement: ranStatement(name),
  defaults: {},
  group: 'memo',
  scope: 'company',
  checkedOn: MEMO_CHECKED_ON[name],
}));

const extraQueries: LibraryQuery[] = [
  {
    id: 'owners_as_of',
    source: 'queries/owners_as_of.cypher',
    statement: ownersAsOf.trim(),
    defaults: { date: '2022-03-01' },
    group: 'repo',
    scope: 'company',
    checkedOn: '01544410',
  },
  {
    id: 'post_designation_transfers',
    source: 'queries/post_designation_transfers.cypher',
    statement: postDesignationTransfers.trim(),
    defaults: { window: 365 },
    group: 'repo',
    scope: 'loaded graph',
    checkedOn: '01544410',
  },
  {
    id: 'ownership_rings',
    source: 'queries/ownership_rings.cypher',
    statement: ownershipRings.trim(),
    defaults: {},
    group: 'repo',
    scope: 'loaded graph',
    checkedOn: '00238937',
  },
  {
    id: 'setaside_records',
    source: 'web/src/engine/setaside_records.cypher',
    statement: setAsideRecords.trim(),
    defaults: {},
    group: 'repo',
    scope: 'company',
    checkedOn: DEMO_COMPANY,
  },
  {
    id: 'ofac_50_all',
    source: 'queries/ofac_50_all.cypher',
    statement: ofac50All.trim(),
    defaults: {},
    group: 'repo',
    scope: 'loaded graph',
    checkedOn: '02873779',
  },
  {
    id: 'uk_owned_or_controlled_all',
    source: 'queries/uk_owned_or_controlled_all.cypher',
    statement: ukOwnedOrControlledAll.trim(),
    defaults: {},
    group: 'repo',
    scope: 'loaded graph',
    checkedOn: '08311287',
  },
];

export const LIBRARY: LibraryQuery[] = [...memoQueries, ...extraQueries];

export const DEFAULT_QUERY_ID = 'ofac_50';

export const libraryQuery = (id: string): LibraryQuery | undefined => LIBRARY.find((query) => query.id === id);

export const matchingQuery = (statement: string): LibraryQuery | undefined => LIBRARY.find((query) => query.statement === statement.trim());

export const referencedParams = (statement: string): string[] => [...new Set([...statement.matchAll(/\$([A-Za-z_][A-Za-z0-9_]*)/g)].flatMap((match) => (match[1] ? [match[1]] : [])))];

export function paramsFor(statement: string, queryId: string, number: string): Record<string, ParamValue> {
  const known: Record<string, ParamValue> = {
    number,
    total: window.__linkmap?.witnessTotalEdges ?? 0,
    ...Object.assign({}, ...LIBRARY.map((query) => query.defaults)),
    ...(libraryQuery(queryId)?.defaults ?? {}),
  };
  const supplied: Record<string, ParamValue> = {};
  for (const name of referencedParams(statement)) {
    const value = known[name];
    if (value !== undefined) supplied[name] = value;
  }
  return supplied;
}
