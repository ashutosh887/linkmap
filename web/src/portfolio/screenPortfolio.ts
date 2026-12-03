import { pullCompany } from '@/engine/client';
import { incompleteCount } from '@/engine/incomplete';
import { buildMemo } from '@/engine/memo';
import { ensureEngine } from '@/engine/store';
import { euView, ofacView, ukView } from '@/engine/verdicts';
import { shardPosition } from '@/engine/closure.js';
import { assetUrl } from '@/engine/assets';
import { ownersAtThreshold, type StoredOwner } from './memory';

export const PORTFOLIO_LIMIT = 500;

export type OfacVerdict = 'blocked' | 'possibly blocked' | 'none';
export type UkVerdict = 'owned or controlled' | 'possibly owned' | 'none';
export type EuVerdict = 'owned or controlled' | 'possibly owned' | 'none' | 'not loaded';

export interface PortfolioRow {
  number: string;
  found: boolean;
  name: string | null;
  ofac: OfacVerdict;
  ofacLo: number | null;
  ofacHi: number | null;
  ofacDirect: boolean;
  uk: UkVerdict;
  ukDirect: boolean;
  eu: EuVerdict;
  euLo: number | null;
  euHi: number | null;
  euDirect: boolean;
  listedEu: boolean;
  listedOfac: boolean;
  listedUk: boolean;
  flags: number;
  flagTypes: string[];
  loops: number;
  incomplete: boolean;
  owners: number;
  ownersAtThreshold: StoredOwner[];
  shard: string;
  ms: number;
}

export interface PortfolioProgress {
  done: boolean;
  total: number;
  completed: number;
  ms: number;
  shardFetches: number;
  shards: number;
  rows: PortfolioRow[];
}

export interface ParsedList {
  numbers: string[];
  skipped: string[];
  duplicates: number;
  truncated: number;
}

const NUMBER_COLUMNS = ['number', 'company_number', 'companynumber', 'company number', 'company_no', 'registration_number'];
const VALID_NUMBER = /^[A-Z0-9]{8}$/;

const splitRow = (line: string, separator: string) => line.split(separator).map((cell) => cell.trim().replace(/^"(.*)"$/, '$1').trim());

const separatorOf = (line: string) => (line.includes('\t') ? '\t' : line.includes(';') && !line.includes(',') ? ';' : ',');

export const normaliseCompanyNumber = (text: string): string => {
  const value = text.trim().toUpperCase().replace(/\s+/g, '');
  if (/^\d{1,8}$/.test(value)) return value.padStart(8, '0');
  const prefixed = value.match(/^([A-Z]{2})(\d{1,6})$/);
  if (prefixed) {
    const [, letters = '', digits = ''] = prefixed;
    return `${letters}${digits.padStart(6, '0')}`;
  }
  return value;
};

export function parseCompanyList(text: string): ParsedList {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const [first] = lines;
  if (first == null) return { numbers: [], skipped: [], duplicates: 0, truncated: 0 };
  const header = splitRow(first, separatorOf(first)).map((cell) => cell.toLowerCase());
  const column = header.findIndex((cell) => NUMBER_COLUMNS.includes(cell));
  const cells = column >= 0
    ? lines.slice(1).map((line) => splitRow(line, separatorOf(line))[column] ?? '')
    : lines.map((line) => splitRow(line, separatorOf(line))[0] ?? '');
  const seen = new Set<string>();
  const skipped: string[] = [];
  let duplicates = 0;
  for (const cell of cells) {
    if (!cell) continue;
    const number = normaliseCompanyNumber(cell);
    if (!VALID_NUMBER.test(number)) {
      if (column >= 0 || !/^(number|company_number|company number)$/i.test(cell)) skipped.push(cell);
      continue;
    }
    if (seen.has(number)) duplicates += 1;
    else seen.add(number);
  }
  const all = [...seen];
  return { numbers: all.slice(0, PORTFOLIO_LIMIT), skipped, duplicates, truncated: Math.max(0, all.length - PORTFOLIO_LIMIT) };
}

let starts: Promise<string[]> | undefined;

const shardStarts = () => {
  starts ??= fetch(assetUrl('shards/manifest.json')).then((response) => {
    if (!response.ok) throw new Error(`shard manifest: ${response.status}`);
    return response.json() as Promise<{ starts: string[] }>;
  }).then((manifest) => manifest.starts);
  return starts;
};

export async function groupByShard(numbers: string[]): Promise<string[]> {
  const list = await shardStarts();
  const position = new Map(numbers.map((number) => [number, shardPosition(list, number) as number]));
  return [...numbers].sort((a, b) => position.get(a)! - position.get(b)! || (a < b ? -1 : a > b ? 1 : 0));
}

const missing = (number: string, ms: number): PortfolioRow => ({
  number, found: false, name: null, ofac: 'none', ofacLo: null, ofacHi: null, ofacDirect: false,
  uk: 'none', ukDirect: false, eu: 'none', euLo: null, euHi: null, euDirect: false, listedEu: false, listedOfac: false, listedUk: false, flags: 0, flagTypes: [], loops: 0, incomplete: false, owners: 0, ownersAtThreshold: [], shard: '', ms,
});

export async function screenOne(number: string, witnessTotalEdges: number) {
  const started = performance.now();
  const pulled = await pullCompany(number);
  if (!pulled.found) return { row: missing(number, performance.now() - started), fetched: false };
  const memo = await buildMemo(number, witnessTotalEdges);
  const ofac = ofacView(memo.ofac);
  const uk = ukView(memo.uk);
  const euLoaded = memo.regimesLoaded.eu;
  const eu = euLoaded ? euView(memo.eu) : null;
  const row: PortfolioRow = {
    number,
    found: true,
    name: memo.company?.name ?? null,
    ofac: ofac?.verdict ?? 'none',
    ofacLo: ofac ? ofac.lo : null,
    ofacHi: ofac ? ofac.hi : null,
    ofacDirect: ofac ? Boolean(ofac.directlyListed) : false,
    uk: uk?.verdict ?? 'none',
    ukDirect: uk ? Boolean(uk.directlyDesignated) : false,
    eu: euLoaded ? eu?.verdict ?? 'none' : 'not loaded',
    euLo: eu ? eu.lo : null,
    euHi: eu ? eu.hi : null,
    euDirect: eu ? Boolean(eu.directlyListed) : false,
    listedEu: euLoaded && Boolean(memo.eu?.directly_listed),
    listedOfac: memo.directListings.length > 0,
    listedUk: memo.directUkListings.length > 0,
    flags: memo.flags.length,
    flagTypes: memo.flags.map((flag) => flag.type),
    loops: memo.loops.length,
    incomplete: incompleteCount(memo.incomplete) > 0,
    owners: memo.owners.length,
    ownersAtThreshold: ownersAtThreshold(memo.owners.map((owner) => ({ ownerId: owner.ownerId, name: owner.name, lo: owner.lo, hi: owner.hi }))),
    shard: pulled.shard,
    ms: performance.now() - started,
  };
  return { row, fetched: !pulled.shardCached };
}

export async function screenPortfolio(numbers: string[], onProgress: (progress: PortfolioProgress) => void, isCancelled: () => boolean) {
  const started = performance.now();
  const stats = await ensureEngine();
  const ordered = await groupByShard(numbers);
  const progress: PortfolioProgress = { done: false, total: ordered.length, completed: 0, ms: 0, shardFetches: 0, shards: 0, rows: [] };
  const shards = new Set<string>();
  onProgress({ ...progress });
  for (const number of ordered) {
    if (isCancelled()) return;
    const { row, fetched } = await screenOne(number, stats.witnessTotalEdges);
    if (row.shard) shards.add(row.shard);
    progress.rows = [...progress.rows, row];
    progress.completed += 1;
    progress.shardFetches += fetched ? 1 : 0;
    progress.shards = shards.size;
    progress.ms = performance.now() - started;
    onProgress({ ...progress });
  }
  progress.done = true;
  progress.ms = performance.now() - started;
  onProgress({ ...progress });
}
