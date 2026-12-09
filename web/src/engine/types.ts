import type { LoopRow } from '@/features/rings/types';

export interface EngineStats {
  engineMs: number;
  companies: number;
  witnessTotalEdges: number;
  regimesLoaded: RegimesLoaded;
  totalMs: number;
}

export interface RegimesLoaded {
  eu: boolean;
  un: boolean;
}

export interface PullStats {
  found: boolean;
  nodes: number;
  shard: string;
  shardCached: boolean;
  shardWireBytes: number;
  totalMs: number;
}

export interface CompanyHit {
  number: string;
  name: string | null;
  has_owners: boolean;
}

export interface Envelope<Row> {
  rows: Row[];
  elapsed_ms: number;
}

export interface OwnerRow {
  owner_id: string;
  owner_name: string | null;
  owner_type: 'Person' | 'Company';
  chains: number;
  eff_lo: number;
  eff_hi: number;
}

export interface VerdictRow {
  owner_id: string;
  verdict: 'confirmed' | 'possible';
}

export interface ChainRow {
  owner_id: string;
  hops: number;
  path: string[];
  lo_stakes: number[];
  hi_stakes: number[];
  chain_lo: number;
  chain_hi: number;
  rel_ids: string[];
}

export interface ControlRow {
  controller_id: string;
  controller_name: string | null;
  controller_type: string;
  appoints: number | null;
  influence: number | null;
  voting_lo: number | null;
  voting_hi: number | null;
  notified_on: string | null;
  rel_id: string;
}

export interface IncompleteRow {
  owner_id: string;
  owner_name: string | null;
  external: boolean | null;
  beyond_cap: boolean;
  flag_types: string[];
  controlled: boolean;
  chains: number;
  hops: number;
}

export interface IncompleteBranch {
  ownerId: string;
  ownerName: string | null;
  external: boolean;
  beyondCap: boolean;
  flagTypes: string[];
  controlled: boolean;
  chains: number;
  hops: number;
}

export type RootGap = 'no_record' | 'control_only' | 'owner_unknown_statement';

export interface IncompleteView {
  branches: IncompleteBranch[];
  rootGap: RootGap | null;
  rootFlagTypes: string[];
}

export interface OneAwayRow {
  party_id: string;
  party_name: string | null;
  party_kind: 'Person' | 'Company';
  lo_pct: number;
}

export interface OneAwayParty extends OneAwayRow {
  what_if_rank: number | null;
}

export interface WitnessRow {
  owner_id: string;
  k: number;
  n: number;
}

export interface OfacBlocker {
  name: string;
  kind: 'Person' | 'Company' | null;
  exact_id: boolean;
  dob_match: boolean;
  blocked_by_rule?: boolean;
  chains: number;
  lo_pct: number;
  hi_pct: number;
  paths: string[][];
}

export interface OfacRow {
  lo_pct: number;
  hi_pct: number;
  directly_listed: boolean;
  blockers: OfacBlocker[];
}

export interface UkBlocker {
  name: string;
  kind: 'Person' | 'Company' | null;
  exact_id: boolean;
  dob_match: boolean;
  blocked_by_rule?: boolean;
  lo_pct: number;
  hi_pct: number;
  holds_over_50: boolean;
  may_hold_over_50: boolean;
  controls: boolean;
  control_basis: string[];
  paths: string[][];
}

export interface EuBlocker extends OfacBlocker {
  controls: boolean;
  control_basis: string[];
}

export interface EuRow {
  directly_listed: boolean;
  blockers: EuBlocker[];
}

export interface DeclaredParentRow {
  lei: string;
  kind: 'direct' | 'ultimate';
  parent_lei: string;
  parent_name: string | null;
  country: string | null;
  registration_authority: string | null;
  registration_id: string | null;
  in_psc_chain: string;
}

export interface UkRow {
  directly_designated: boolean;
  blockers: UkBlocker[];
}

export interface FlagRow {
  type: string;
  category: string;
  description: string | null;
  since: string | null;
  until: string | null;
}

export interface DesignationOwnerRow {
  name: string;
  kind: string;
  shares_lo: number | null;
  shares_hi: number | null;
  notified_on: string | null;
  ceased_on: string | null;
}

export interface DesignationRow {
  designated_party: string;
  designation: string;
  designated_on: string;
  strength: string;
  match_strength?: string | null;
  owners: (DesignationOwnerRow | null)[];
}

export interface GraphEdgeRow {
  rel_id: number | string;
  from_id: string;
  from_name: string;
  from_type: 'Person' | 'Company';
  to_id: string;
  to_name: string;
  to_type: 'Person' | 'Company';
  shares_lo: number;
  shares_hi: number;
}

export interface Listing {
  sdn_name?: string;
  uk_name?: string;
  method: string;
  confidence: string;
  alias_only: boolean;
  exact_id: boolean;
  kind: 'Person' | 'Company';
  match_strength: string | null;
  name_lead?: boolean;
}

export interface Owner {
  ownerId: string;
  name: string;
  type: 'Person' | 'Company';
  lo: number;
  hi: number;
  chainCount: number;
  verdict: 'confirmed' | 'possible' | 'below 25%';
  witnessK: number;
  witnessN: number;
  chains: ChainRow[];
  listings: Listing[];
  ukListings: Listing[];
}

export interface CompanyRecord {
  number: string;
  name: string | null;
  status: string | null;
  external: boolean | null;
}

export interface Memo {
  number: string;
  company: CompanyRecord | undefined;
  owners: Owner[];
  incomplete: IncompleteView;
  oneAway: OneAwayParty[];
  controls: ControlRow[];
  ofac: OfacRow | null;
  uk: UkRow | null;
  eu: EuRow | null;
  regimesLoaded: RegimesLoaded;
  declaredParents: DeclaredParentRow[];
  flags: FlagRow[];
  loops: LoopRow[];
  onDesignationDate: DesignationRow[];
  directListings: Listing[];
  directUkListings: Listing[];
  edges: GraphEdgeRow[];
  timings: Record<string, number>;
  totalMs: number;
  pulled?: PullStats;
}

export interface StoreInfo {
  label: string;
  path: string;
  sha256: string;
  snapshot_date: string;
  note: string;
  bytes: number;
}
