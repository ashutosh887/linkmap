import { assetUrl } from './assets';
import { buildIndex, searchIndex, type NameIndex } from './nameIndex';
import type { CompanyHit } from './types';

const MIN_QUERY_LENGTH = 3;
const MAX_CHUNKS = 8;
const RESULT_LIMIT = 25;
const FETCH_ATTEMPTS = 4;
const FETCH_TIMEOUT_MS = 6000;
const WORD_SPLIT = /[^A-Z0-9]+/;
const SCAN_WORKERS = 6;
const ESCALATE_BELOW = 1;

type NameRow = [number: string, name: string, owned: number];
interface Manifest {
  starts: string[];
}
interface KeyedHit extends CompanyHit {
  key: string;
}

export interface NameSearch {
  rows: CompanyHit[];
  tooShort: boolean;
  ms?: number;
  total?: number;
  chunks?: number;
  fuzzy?: boolean;
}

export interface NameSearchOptions {
  escalate?: 'warm' | 'always';
}

export const normaliseName = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

let namesDirectory = 'names';
let manifestPromise: Promise<Manifest> | undefined;
const chunkCache = new Map<string, Promise<KeyedHit[]>>();

async function fetchWithRetry(url: string): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(attempt === 1 ? url : `${url}?retry=${attempt}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      if (attempt === FETCH_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }
}

const loadManifest = (): Promise<Manifest> => {
  manifestPromise ??= fetch(assetUrl(`${namesDirectory}/manifest.json`)).then((response) => {
    if (!response.ok) throw new Error(`names manifest: ${response.status}`);
    return response.json() as Promise<Manifest>;
  });
  return manifestPromise;
};

const chunkFile = (position: number) => `${String(position).padStart(3, '0')}.json.gz`;

async function readRows(position: number): Promise<NameRow[]> {
  const bytes = await fetchWithRetry(assetUrl(`${namesDirectory}/${chunkFile(position)}`));
  const text = await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text) as NameRow[];
}

function readChunk(position: number): Promise<KeyedHit[]> {
  const file = chunkFile(position);
  let cached = chunkCache.get(file);
  if (!cached) {
    cached = readRows(position).then((rows) => rows.map(([number, name, owned]) => ({ number, name, has_owners: owned === 1, key: normaliseName(name) })));
    chunkCache.set(file, cached);
  }
  return cached;
}

export const chunkRange = (starts: string[], key: string): [number, number] => {
  let first = 0;
  while (first + 1 < starts.length && (starts[first + 1] ?? '') <= key) first += 1;
  let last = first;
  const ceiling = `${key}\uffff`;
  while (last + 1 < starts.length && (starts[last + 1] ?? '') <= ceiling) last += 1;
  return [first, last];
};

export const rank = (a: CompanyHit, b: CompanyHit): number =>
  Number(b.has_owners) - Number(a.has_owners) || (a.name?.length ?? 0) - (b.name?.length ?? 0) || ((a.name ?? '') < (b.name ?? '') ? -1 : 1);

let indexPromise: Promise<NameIndex> | undefined;
let indexReady = false;

export function selectNamesDirectory(directory: string): void {
  if (directory === namesDirectory) return;
  namesDirectory = directory;
  manifestPromise = undefined;
  chunkCache.clear();
  indexPromise = undefined;
  indexReady = false;
}

export function loadNameIndex(onProgress: (fraction: number) => void = () => {}): Promise<NameIndex> {
  indexPromise ??= (async () => {
    const { starts } = await loadManifest();
    const chunks: NameRow[][] = new Array(starts.length);
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < starts.length) {
        const position = next;
        next += 1;
        chunks[position] = await readRows(position);
        done += 1;
        onProgress(done / starts.length);
      }
    };
    await Promise.all(Array.from({ length: SCAN_WORKERS }, worker));
    const built = buildIndex(chunks);
    indexReady = true;
    return built;
  })().catch((error) => {
    indexPromise = undefined;
    throw error;
  });
  return indexPromise;
}

export async function searchFuzzy(text: string, onProgress: (fraction: number) => void = () => {}): Promise<NameSearch> {
  const key = normaliseName(text);
  if (key.length < MIN_QUERY_LENGTH) return { rows: [], tooShort: true };
  const started = performance.now();
  const index = await loadNameIndex(onProgress);
  const found = searchIndex(index, text, { requireFuzzy: true });
  return { rows: found.rows, total: found.total, ms: performance.now() - started, tooShort: false, fuzzy: true };
}

export async function searchNames(text: string, options: NameSearchOptions = {}): Promise<NameSearch> {
  const prefix = await searchPrefix(text);
  if (prefix.tooShort || prefix.rows.length >= ESCALATE_BELOW) return prefix;
  if (options.escalate !== 'always' && !indexReady) return prefix;
  const started = performance.now();
  const fuzzy = await searchFuzzy(text);
  return fuzzy.rows.length ? { ...fuzzy, ms: (prefix.ms ?? 0) + (performance.now() - started) } : prefix;
}

async function searchPrefix(text: string): Promise<NameSearch> {
  const key = normaliseName(text);
  if (key.length < MIN_QUERY_LENGTH) return { rows: [], tooShort: true };
  const started = performance.now();
  const { starts } = await loadManifest();
  const [first, last] = chunkRange(starts, key);
  const positions: number[] = [];
  for (let position = first; position <= last && positions.length < MAX_CHUNKS; position += 1) positions.push(position);
  const chunks = await Promise.all(positions.map(readChunk));
  const rows = chunks.flat().filter((entry) => entry.key.startsWith(key));
  rows.sort(rank);
  return {
    rows: rows.slice(0, RESULT_LIMIT).map(({ number, name, has_owners }) => ({ number, name, has_owners })),
    total: rows.length,
    chunks: positions.length,
    ms: performance.now() - started,
    tooShort: false,
  };
}

const wordsOf = (text: string): string[] => text.toUpperCase().split(WORD_SPLIT).filter(Boolean);

export const everyWordMatches = (queryWords: string[], name: string): boolean => {
  const words = wordsOf(name);
  return queryWords.every((queryWord) => words.some((word) => word.startsWith(queryWord)));
};

export async function searchEveryWord(text: string, onProgress: (fraction: number) => void = () => {}): Promise<NameSearch> {
  const queryWords = wordsOf(text);
  if (normaliseName(text).length < MIN_QUERY_LENGTH) return { rows: [], tooShort: true, ms: 0 };
  const started = performance.now();
  const { starts } = await loadManifest();
  const found: CompanyHit[] = [];
  let next = 0;
  let done = 0;
  const scan = async () => {
    while (next < starts.length) {
      const position = next;
      next += 1;
      const rows = await readRows(position);
      for (const [number, name, owned] of rows) {
        if (everyWordMatches(queryWords, name)) found.push({ number, name, has_owners: owned === 1 });
      }
      done += 1;
      onProgress(done / starts.length);
    }
  };
  await Promise.all(Array.from({ length: SCAN_WORKERS }, scan));
  found.sort(rank);
  return { rows: found.slice(0, RESULT_LIMIT), total: found.length, ms: performance.now() - started, tooShort: false };
}
