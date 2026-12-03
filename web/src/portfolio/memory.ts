import type { OfacVerdict, PortfolioRow, UkVerdict } from './screenPortfolio';

export const MEMORY_KEY = 'linkmap.portfolio.runs';
export const MEMORY_VERSION = 1;
export const MAX_RUNS = 5;
export const MAX_CHARS = 900_000;
const MAX_OWNERS_PER_COMPANY = 20;
const MAX_NAME_CHARS = 120;
const BAND_EPSILON = 0.005;
export const OWNER_THRESHOLD = 25;

export interface StoredOwner {
  id: string;
  name: string;
  lo: number;
  hi: number;
}

export interface StoredCompany {
  number: string;
  found: boolean;
  name: string | null;
  ofac: OfacVerdict;
  uk: UkVerdict;
  listed: boolean;
  incomplete: boolean;
  owners: StoredOwner[];
}

export interface StoredRun {
  at: string;
  snapshot: string | null;
  companies: StoredCompany[];
}

export interface Memory {
  version: typeof MEMORY_VERSION;
  runs: StoredRun[];
}

export interface OwnerSighting {
  ownerId: string;
  name: string;
  lo: number;
  hi: number;
}

export const emptyMemory = (): Memory => ({ version: MEMORY_VERSION, runs: [] });

const clip = (text: string) => (text.length > MAX_NAME_CHARS ? text.slice(0, MAX_NAME_CHARS) : text);

export const ownersAtThreshold = (owners: OwnerSighting[]): StoredOwner[] =>
  owners
    .filter((owner) => owner.hi >= OWNER_THRESHOLD)
    .sort((a, b) => b.hi - a.hi || (a.ownerId < b.ownerId ? -1 : 1))
    .slice(0, MAX_OWNERS_PER_COMPANY)
    .map((owner) => ({ id: owner.ownerId, name: clip(owner.name), lo: owner.lo, hi: owner.hi }));

export const toStoredRun = (rows: PortfolioRow[], snapshot: string | null, at: Date): StoredRun => ({
  at: at.toISOString(),
  snapshot,
  companies: rows.map((row) => ({
    number: row.number,
    found: row.found,
    name: row.name == null ? null : clip(row.name),
    ofac: row.ofac,
    uk: row.uk,
    listed: row.listedOfac || row.listedUk,
    incomplete: row.incomplete,
    owners: row.ownersAtThreshold,
  })),
});

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const OFAC_VALUES: readonly string[] = ['blocked', 'possibly blocked', 'none'];
const UK_VALUES: readonly string[] = ['owned or controlled', 'possibly owned', 'none'];

const readOwner = (value: unknown): StoredOwner | null => {
  if (!isRecord(value)) return null;
  const { id, name, lo, hi } = value;
  if (typeof id !== 'string' || typeof name !== 'string' || typeof lo !== 'number' || typeof hi !== 'number') return null;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  return { id, name, lo, hi };
};

const readCompany = (value: unknown): StoredCompany | null => {
  if (!isRecord(value)) return null;
  const { number, found, name, ofac, uk, listed, incomplete, owners } = value;
  if (typeof number !== 'string' || typeof found !== 'boolean') return null;
  if (typeof ofac !== 'string' || !OFAC_VALUES.includes(ofac) || typeof uk !== 'string' || !UK_VALUES.includes(uk)) return null;
  if (typeof listed !== 'boolean' || typeof incomplete !== 'boolean' || !Array.isArray(owners)) return null;
  return {
    number,
    found,
    name: typeof name === 'string' ? name : null,
    ofac: ofac as OfacVerdict,
    uk: uk as UkVerdict,
    listed,
    incomplete,
    owners: owners.map(readOwner).filter((owner): owner is StoredOwner => owner !== null),
  };
};

const readRun = (value: unknown): StoredRun | null => {
  if (!isRecord(value)) return null;
  const { at, snapshot, companies } = value;
  if (typeof at !== 'string' || Number.isNaN(Date.parse(at)) || !Array.isArray(companies)) return null;
  return {
    at,
    snapshot: typeof snapshot === 'string' ? snapshot : null,
    companies: companies.map(readCompany).filter((company): company is StoredCompany => company !== null),
  };
};

export function parseMemory(raw: string | null | undefined): Memory {
  if (!raw) return emptyMemory();
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.version !== MEMORY_VERSION || !Array.isArray(value.runs)) return emptyMemory();
    const runs = value.runs.map(readRun).filter((run): run is StoredRun => run !== null);
    return { version: MEMORY_VERSION, runs: runs.slice(-MAX_RUNS) };
  } catch {
    return emptyMemory();
  }
}

export function appendRun(memory: Memory, run: StoredRun): { memory: Memory; stored: boolean; text: string } {
  let runs = [...memory.runs, run].slice(-MAX_RUNS);
  let text = JSON.stringify({ version: MEMORY_VERSION, runs });
  while (text.length > MAX_CHARS && runs.length > 1) {
    runs = runs.slice(1);
    text = JSON.stringify({ version: MEMORY_VERSION, runs });
  }
  const stored = text.length <= MAX_CHARS;
  return { memory: stored ? { version: MEMORY_VERSION, runs } : memory, stored, text };
}

export const isBlocked = (company: StoredCompany) => company.found && (company.ofac === 'blocked' || company.uk === 'owned or controlled' || company.listed);

export const statusOf = (company: StoredCompany): string => {
  if (!company.found) return 'not found';
  if (isBlocked(company)) return company.incomplete ? 'blocked, INCOMPLETE' : 'blocked';
  return company.incomplete ? 'not blocked, INCOMPLETE' : 'not blocked';
};

export interface StatusChange {
  number: string;
  name: string | null;
  before: string;
  after: string;
  incomplete: boolean;
}

export interface OwnerBandMove {
  id: string;
  name: string;
  before: [number, number];
  after: [number, number];
}

export interface OwnerChange {
  number: string;
  name: string | null;
  added: StoredOwner[];
  removed: StoredOwner[];
  moved: OwnerBandMove[];
}

export interface RunDiff {
  previousAt: string;
  previousSnapshot: string | null;
  currentSnapshot: string | null;
  compared: number;
  newToList: number;
  newlyBlocked: StatusChange[];
  cleared: StatusChange[];
  ownerChanges: OwnerChange[];
  newlyIncomplete: StatusChange[];
}

export const diffTotal = (diff: RunDiff) => diff.newlyBlocked.length + diff.cleared.length + diff.ownerChanges.length + diff.newlyIncomplete.length;

const change = (before: StoredCompany, after: StoredCompany): StatusChange => ({
  number: after.number,
  name: after.name,
  before: statusOf(before),
  after: statusOf(after),
  incomplete: after.incomplete,
});

const sameBand = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < BAND_EPSILON && Math.abs(a[1] - b[1]) < BAND_EPSILON;

const ownerChange = (before: StoredCompany, after: StoredCompany): OwnerChange | null => {
  const was = new Map(before.owners.map((owner) => [owner.id, owner]));
  const is = new Map(after.owners.map((owner) => [owner.id, owner]));
  const added = after.owners.filter((owner) => !was.has(owner.id));
  const removed = before.owners.filter((owner) => !is.has(owner.id));
  const moved: OwnerBandMove[] = [];
  for (const owner of after.owners) {
    const prior = was.get(owner.id);
    if (!prior) continue;
    const band: [number, number] = [owner.lo, owner.hi];
    const priorBand: [number, number] = [prior.lo, prior.hi];
    if (!sameBand(priorBand, band)) moved.push({ id: owner.id, name: owner.name, before: priorBand, after: band });
  }
  if (!added.length && !removed.length && !moved.length) return null;
  return { number: after.number, name: after.name, added, removed, moved };
};

export function diffRuns(previous: StoredRun, current: StoredRun): RunDiff {
  const earlier = new Map(previous.companies.map((company) => [company.number, company]));
  const diff: RunDiff = {
    previousAt: previous.at,
    previousSnapshot: previous.snapshot,
    currentSnapshot: current.snapshot,
    compared: 0,
    newToList: 0,
    newlyBlocked: [],
    cleared: [],
    ownerChanges: [],
    newlyIncomplete: [],
  };
  for (const now of current.companies) {
    const before = earlier.get(now.number);
    if (!before) {
      diff.newToList += 1;
      if (isBlocked(now)) diff.newlyBlocked.push({ number: now.number, name: now.name, before: 'not in the previous run', after: statusOf(now), incomplete: now.incomplete });
      if (now.found && now.incomplete) diff.newlyIncomplete.push({ number: now.number, name: now.name, before: 'not in the previous run', after: statusOf(now), incomplete: true });
      continue;
    }
    if (!now.found) continue;
    diff.compared += 1;
    if (isBlocked(now) && !isBlocked(before)) diff.newlyBlocked.push(change(before, now));
    if (!isBlocked(now) && isBlocked(before)) diff.cleared.push(change(before, now));
    if (now.incomplete && !(before.found && before.incomplete)) diff.newlyIncomplete.push(change(before, now));
    if (before.found) {
      const owners = ownerChange(before, now);
      if (owners) diff.ownerChanges.push(owners);
    }
  }
  return diff;
}

export const describeOwner = (owner: StoredOwner) => `${owner.name} (${owner.lo.toFixed(2)}-${owner.hi.toFixed(2)}%)`;

export const describeMove = (move: OwnerBandMove) => `${move.name}: ${move.before[0].toFixed(2)}-${move.before[1].toFixed(2)}% to ${move.after[0].toFixed(2)}-${move.after[1].toFixed(2)}%`;

export const readMemory = (storage: Pick<Storage, 'getItem'> | undefined): Memory => {
  try {
    return parseMemory(storage?.getItem(MEMORY_KEY));
  } catch {
    return emptyMemory();
  }
};

export const writeMemory = (storage: Pick<Storage, 'setItem'> | undefined, text: string): boolean => {
  try {
    storage?.setItem(MEMORY_KEY, text);
    return storage !== undefined;
  } catch {
    return false;
  }
};

export const clearMemory = (storage: Pick<Storage, 'removeItem'> | undefined): boolean => {
  try {
    storage?.removeItem(MEMORY_KEY);
    return storage !== undefined;
  } catch {
    return false;
  }
};

export const browserStorage = (): Storage | undefined => {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
};
