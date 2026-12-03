import entityStatement from '../../../queries/global_entity.cypher?raw';
import chainStatement from '../../../queries/global_parent_chain.cypher?raw';
import listingsStatement from '../../../queries/global_listings.cypher?raw';
import screenStatement from '../../../queries/global_screen.cypher?raw';

export const GLOBAL_STATEMENTS = {
  global_entity: entityStatement.trim(),
  global_parent_chain: chainStatement.trim(),
  global_listings: listingsStatement.trim(),
  global_screen: screenStatement.trim(),
};

export const LEI_SHAPE = /^[A-Z0-9]{18}[0-9]{2}$/;

export interface EntityRow {
  lei: string;
  name: string;
  country: string | null;
  jurisdiction: string | null;
  city: string | null;
  category: string | null;
  legal_form: string | null;
  entity_status: string | null;
  registration_status: string | null;
  registration_authority: string | null;
  registration_id: string | null;
  direct_parent_exception: string | null;
  ultimate_parent_exception: string | null;
}

export interface ChainRow {
  lei: string;
  name: string;
  country: string | null;
  entity_status: string | null;
  registration_authority: string | null;
  registration_id: string | null;
  hops: number;
  direct_hops: number | null;
  direct_parent: boolean;
  ultimate_parent: boolean;
  accounting_standard: string | null;
  relationship_status: string | null;
}

export interface ListingRow {
  regime: 'OFAC' | 'UK' | 'EU';
  lei: string;
  name: string;
  country: string | null;
  hops: number;
  list_id: string | number;
  list_name: string;
  programme: string | null;
  method: string;
  match_strength: string;
  normalised_name: string | null;
  name_field: string | null;
  candidates: number;
  lei_candidates: number;
  alias_only: boolean;
  country_conflict: boolean;
  list_countries: string | null;
  strong: boolean;
}

export interface ScreenRow {
  regime: 'EU' | 'OFAC' | 'UK';
  verdict: 'LISTED' | 'CONTROL INDICATED, PERCENTAGE UNKNOWN' | 'LEAD ONLY' | 'NO LISTING FOUND';
  self_listed: boolean;
  listed_parents: number;
  lead_entities: number;
}

export type GlobalMemo =
  | { lei: string; found: false; totalMs: number }
  | {
    lei: string;
    found: true;
    entity: EntityRow;
    chain: ChainRow[];
    listings: ListingRow[];
    screen: ScreenRow[];
    closure: { entities: number; edges: number; listings: number; shards: string[] };
    queryMs: number;
    totalMs: number;
  };

export interface GlobalStats {
  entities: number;
  storeSha256: string;
  goldenCopy: string;
  totalMs: number;
}

interface Reply {
  id: number;
  result?: unknown;
  failed?: string;
}

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>();

function call<Result>(message: Record<string, unknown>): Promise<Result> {
  worker ??= (() => {
    const created = new Worker(new URL('./global.worker.js', import.meta.url), { type: 'module' });
    created.onmessage = (event: MessageEvent<Reply>) => {
      const entry = pending.get(event.data.id);
      pending.delete(event.data.id);
      if (!entry) return;
      if (event.data.failed) entry.reject(new Error(event.data.failed));
      else entry.resolve(event.data.result as never);
    };
    return created;
  })();
  const target = worker;
  return new Promise<Result>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    target.postMessage({ id, ...message });
  });
}

let starting: Promise<GlobalStats> | undefined;

export const initGlobal = (): Promise<GlobalStats> => {
  starting ??= call<GlobalStats>({ op: 'init' }).catch((error: unknown) => {
    starting = undefined;
    throw error;
  });
  return starting;
};

interface RawMemo {
  lei: string;
  found: boolean;
  results?: Record<keyof typeof GLOBAL_STATEMENTS, unknown[]>;
  closure?: { entities: number; edges: number; listings: number; shards: string[] };
  queryMs?: number;
  totalMs: number;
}

export async function globalMemo(lei: string): Promise<GlobalMemo> {
  await initGlobal();
  const raw = await call<RawMemo>({ op: 'memo', lei, statements: GLOBAL_STATEMENTS });
  if (!raw.found || !raw.results || !raw.closure) return { lei, found: false, totalMs: raw.totalMs };
  return {
    lei,
    found: true,
    entity: raw.results.global_entity[0] as EntityRow,
    chain: raw.results.global_parent_chain as ChainRow[],
    listings: raw.results.global_listings as ListingRow[],
    screen: raw.results.global_screen as ScreenRow[],
    closure: raw.closure,
    queryMs: raw.queryMs ?? 0,
    totalMs: raw.totalMs,
  };
}

export interface GleifRecord {
  lei: string;
  name: string;
  country: string | null;
  jurisdiction: string | null;
  city: string | null;
  entityStatus: string | null;
  registrationStatus: string | null;
}

const GLEIF_API = 'https://api.gleif.org/api/v1';

export async function gleifRecord(lei: string): Promise<GleifRecord | null> {
  const response = await fetch(`${GLEIF_API}/lei-records/${encodeURIComponent(lei)}`, { headers: { Accept: 'application/vnd.api+json' } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GLEIF API ${response.status}`);
  const { data } = await response.json();
  const entity = data.attributes.entity;
  return {
    lei: data.attributes.lei,
    name: entity.legalName?.name ?? '',
    country: entity.legalAddress?.country ?? null,
    jurisdiction: entity.jurisdiction ?? null,
    city: entity.legalAddress?.city ?? null,
    entityStatus: entity.status ?? null,
    registrationStatus: data.attributes.registration?.status ?? null,
  };
}

export interface NameHit {
  lei: string;
  name: string;
}

export async function searchGleif(text: string, signal?: AbortSignal): Promise<NameHit[]> {
  const url = `${GLEIF_API}/autocompletions?field=fulltext&q=${encodeURIComponent(text)}`;
  const response = await fetch(url, { signal, headers: { Accept: 'application/vnd.api+json' } });
  if (!response.ok) throw new Error(`GLEIF API ${response.status}`);
  const { data } = await response.json();
  const hits: NameHit[] = [];
  for (const item of data ?? []) {
    const lei = item.relationships?.['lei-records']?.data?.id;
    if (lei && !hits.some((hit) => hit.lei === lei)) hits.push({ lei, name: item.attributes.value });
  }
  return hits;
}

declare global {
  interface Window {
    __linkmapGlobal?: { memoFor: (lei: string) => Promise<GlobalMemo> };
  }
}

if (typeof window !== 'undefined') window.__linkmapGlobal = { memoFor: globalMemo };
