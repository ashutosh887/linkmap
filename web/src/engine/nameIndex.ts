import type { CompanyHit } from './types';

export type NameRow = [number: string, name: string, owned: number];

const WORD_SPLIT = /[^A-Z0-9]+/;
const NUMBER_SHAPE = /^[A-Z]{0,2}\d{4,8}$/;
const SUFFIX_WORDS = new Set(['LIMITED', 'LTD', 'LLP', 'PLC']);
const RRF_K = 60;
const LIST_DEPTH = 50;
const CANDIDATE_CAP = 20000;
const PREFIX_WORD_CAP = 2000;
const PREFIX_COST = 0.25;
const MISSING_TOKEN_COST = 3;
const DICE_POOL = 400;
const MAX_WORD_LENGTH = 40;

export const RESULT_LIMIT = 25;

export const normaliseKey = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const wordsOf = (text: string): string[] => text.toUpperCase().split(WORD_SPLIT).filter(Boolean);

export const rankHits = (a: CompanyHit, b: CompanyHit): number =>
  Number(b.has_owners) - Number(a.has_owners) || (a.name?.length ?? 0) - (b.name?.length ?? 0) || ((a.name ?? '') < (b.name ?? '') ? -1 : 1);

export interface NameIndex {
  numbers: string[];
  names: string[];
  owned: Uint8Array;
  words: string[];
  wordIds: Map<string, number>;
  wordsByLength: Int32Array[];
  sortedWords: string[];
  sortedWordIds: Int32Array;
  postingStart: Int32Array;
  postings: Int32Array;
  rowStart: Int32Array;
  rowWords: Int32Array;
}

export interface IndexedSearch {
  rows: CompanyHit[];
  total: number;
  lists: Record<'number' | 'prefix' | 'token' | 'fuzzy', number>;
  fuzzyUsed: boolean;
}

export function buildIndex(chunks: NameRow[][]): NameIndex {
  const numbers: string[] = [];
  const names: string[] = [];
  const ownedList: number[] = [];
  const wordIds = new Map<string, number>();
  const words: string[] = [];
  const rowStartList: number[] = [0];
  const rowWordList: number[] = [];
  for (const chunk of chunks) {
    for (const [number, name, flag] of chunk) {
      numbers.push(number);
      names.push(name);
      ownedList.push(flag);
      const seen = new Set<number>();
      for (const word of wordsOf(name)) {
        let id = wordIds.get(word);
        if (id === undefined) {
          id = words.length;
          wordIds.set(word, id);
          words.push(word);
        }
        if (!seen.has(id)) {
          seen.add(id);
          rowWordList.push(id);
        }
      }
      rowStartList.push(rowWordList.length);
    }
  }
  const rowStart = Int32Array.from(rowStartList);
  const rowWords = Int32Array.from(rowWordList);
  const postingStart = new Int32Array(words.length + 1);
  for (const id of rowWords) postingStart[id + 1] = (postingStart[id + 1] ?? 0) + 1;
  for (let id = 0; id < words.length; id += 1) postingStart[id + 1] = (postingStart[id + 1] ?? 0) + (postingStart[id] ?? 0);
  const fill = postingStart.slice(0, words.length);
  const postings = new Int32Array(rowWords.length);
  for (let row = 0; row < names.length; row += 1) {
    for (let at = rowStart[row] ?? 0; at < (rowStart[row + 1] ?? 0); at += 1) {
      const id = rowWords[at] ?? 0;
      postings[fill[id] ?? 0] = row;
      fill[id] = (fill[id] ?? 0) + 1;
    }
  }
  const order = Int32Array.from(words.keys()).sort((a, b) => ((words[a] ?? '') < (words[b] ?? '') ? -1 : 1));
  const byLength: number[][] = [];
  words.forEach((word, id) => {
    const length = Math.min(word.length, MAX_WORD_LENGTH);
    (byLength[length] ??= []).push(id);
  });
  return {
    numbers,
    names,
    owned: Uint8Array.from(ownedList),
    words,
    wordIds,
    wordsByLength: byLength.map((ids) => Int32Array.from(ids)),
    sortedWords: Array.from(order, (id) => words[id] ?? ''),
    sortedWordIds: order,
    postingStart,
    postings,
    rowStart,
    rowWords,
  };
}

export const maxEdits = (length: number): number => (length >= 8 ? 2 : length >= 4 ? 1 : 0);

const previousRow = new Int32Array(MAX_WORD_LENGTH + 2);
const currentRow = new Int32Array(MAX_WORD_LENGTH + 2);
const olderRow = new Int32Array(MAX_WORD_LENGTH + 2);

export function editDistance(a: string, b: string, limit: number): number {
  const lengthA = a.length;
  const lengthB = b.length;
  if (Math.abs(lengthA - lengthB) > limit) return limit + 1;
  if (lengthB > MAX_WORD_LENGTH || lengthA > MAX_WORD_LENGTH) return limit + 1;
  let older = olderRow;
  let previous = previousRow;
  let current = currentRow;
  for (let j = 0; j <= lengthB; j += 1) previous[j] = j;
  for (let i = 1; i <= lengthA; i += 1) {
    current[0] = i;
    let rowMinimum = i;
    const charA = a.charCodeAt(i - 1);
    for (let j = 1; j <= lengthB; j += 1) {
      const same = charA === b.charCodeAt(j - 1) ? 0 : 1;
      let value = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + same);
      if (i > 1 && j > 1 && charA === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
        value = Math.min(value, (older[j - 2] ?? 0) + 1);
      }
      current[j] = value;
      if (value < rowMinimum) rowMinimum = value;
    }
    if (rowMinimum > limit) return limit + 1;
    const spare = older;
    older = previous;
    previous = current;
    current = spare;
  }
  return previous[lengthB] ?? limit + 1;
}

const trigrams = (key: string): Set<string> => {
  const padded = `  ${key} `;
  const grams = new Set<string>();
  for (let at = 0; at + 3 <= padded.length; at += 1) grams.add(padded.slice(at, at + 3));
  return grams;
};

export const trigramDice = (a: string, b: string): number => {
  const left = trigrams(a);
  const right = trigrams(b);
  let shared = 0;
  for (const gram of left) if (right.has(gram)) shared += 1;
  return (2 * shared) / (left.size + right.size);
};

const lowerBound = (sorted: string[], key: string): number => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((sorted[middle] ?? '') < key) low = middle + 1;
    else high = middle;
  }
  return low;
};

interface TokenMatch {
  token: string;
  cost: Map<number, number>;
  fuzzy: boolean;
  weight: number;
}

function matchToken(index: NameIndex, token: string, fuzzKnown: boolean): TokenMatch {
  const cost = new Map<number, number>();
  let fuzzy = false;
  const exact = index.wordIds.get(token);
  if (exact !== undefined) cost.set(exact, 0);
  if (token.length >= 2) {
    const first = lowerBound(index.sortedWords, token);
    for (let at = first; at < index.sortedWords.length && cost.size < PREFIX_WORD_CAP; at += 1) {
      if (!(index.sortedWords[at] ?? '').startsWith(token)) break;
      const id = index.sortedWordIds[at] ?? 0;
      if (!cost.has(id)) cost.set(id, PREFIX_COST);
    }
  }
  const limit = maxEdits(token.length);
  if ((exact === undefined || fuzzKnown) && limit > 0) {
    for (let length = token.length - limit; length <= token.length + limit; length += 1) {
      const ids = index.wordsByLength[length];
      if (!ids) continue;
      for (const id of ids) {
        const distance = editDistance(token, index.words[id] ?? '', limit);
        if (distance <= limit && !cost.has(id)) {
          cost.set(id, distance);
          fuzzy = true;
        }
      }
    }
  }
  let weight = 0;
  for (const id of cost.keys()) weight += (index.postingStart[id + 1] ?? 0) - (index.postingStart[id] ?? 0);
  return { token, cost, fuzzy, weight };
}

const hitAt = (index: NameIndex, row: number): CompanyHit => ({
  number: index.numbers[row] ?? '',
  name: index.names[row] ?? '',
  has_owners: index.owned[row] === 1,
});

const rankRows = (index: NameIndex, a: number, b: number): number =>
  (index.owned[b] ?? 0) - (index.owned[a] ?? 0) ||
  (index.names[a]?.length ?? 0) - (index.names[b]?.length ?? 0) ||
  ((index.names[a] ?? '') < (index.names[b] ?? '') ? -1 : 1);

export function queryTokens(text: string): string[] {
  const all = wordsOf(text);
  const trimmed = all.filter((word) => !SUFFIX_WORDS.has(word));
  return trimmed.length ? trimmed : all;
}

export function numberList(index: NameIndex, text: string): number[] {
  const compact = text.trim().toUpperCase().replace(/\s+/g, '');
  if (!NUMBER_SHAPE.test(compact)) return [];
  const padded = /^\d+$/.test(compact) ? compact.padStart(8, '0') : compact;
  const exact: number[] = [];
  const near: number[] = [];
  for (let row = 0; row < index.numbers.length; row += 1) {
    const number = index.numbers[row] ?? '';
    if (number === padded) exact.push(row);
    else if (compact.length >= 5 && number.startsWith(compact)) near.push(row);
  }
  near.sort((a, b) => rankRows(index, a, b));
  return [...exact, ...near].slice(0, LIST_DEPTH);
}

export function prefixList(index: NameIndex, text: string): number[] {
  const key = normaliseKey(text);
  if (key.length < 2) return [];
  let low = 0;
  let high = index.names.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (normaliseKey(index.names[middle] ?? '') < key) low = middle + 1;
    else high = middle;
  }
  const rows: number[] = [];
  for (let row = low; row < index.names.length && rows.length < CANDIDATE_CAP; row += 1) {
    if (!normaliseKey(index.names[row] ?? '').startsWith(key)) break;
    rows.push(row);
  }
  rows.sort((a, b) => rankRows(index, a, b));
  return rows.slice(0, LIST_DEPTH);
}

interface WordListing {
  tokenRows: number[];
  fuzzyRows: number[];
  fuzzyUsed: boolean;
}

function wordLists(index: NameIndex, text: string): WordListing {
  const first = wordListsWith(index, text, false);
  if (first.fuzzyRows.length || queryTokens(text).length < 2) return first;
  return wordListsWith(index, text, true);
}

function wordListsWith(index: NameIndex, text: string, fuzzKnown: boolean): WordListing {
  const tokens = queryTokens(text);
  const empty: WordListing = { tokenRows: [], fuzzyRows: [], fuzzyUsed: false };
  if (!tokens.length) return empty;
  let matches = tokens.map((token) => matchToken(index, token, fuzzKnown));
  let missing = 0;
  if (matches.length >= 3) {
    const present = matches.filter((match) => match.cost.size > 0);
    if (present.length >= 2 && present.length < matches.length) {
      missing = matches.length - present.length;
      matches = present;
    }
  }
  if (matches.some((match) => match.cost.size === 0)) return empty;
  matches.sort((a, b) => a.weight - b.weight);
  const lead = matches[0];
  if (!lead) return empty;
  const candidates = new Set<number>();
  for (const id of lead.cost.keys()) {
    for (let at = index.postingStart[id] ?? 0; at < (index.postingStart[id + 1] ?? 0) && candidates.size < CANDIDATE_CAP * 5; at += 1) {
      candidates.add(index.postings[at] ?? 0);
    }
  }
  const scored: { row: number; cost: number }[] = [];
  for (const row of candidates) {
    let total = missing * MISSING_TOKEN_COST;
    let all = true;
    for (const match of matches) {
      let best = Infinity;
      for (let at = index.rowStart[row] ?? 0; at < (index.rowStart[row + 1] ?? 0); at += 1) {
        const found = match.cost.get(index.rowWords[at] ?? -1);
        if (found !== undefined && found < best) best = found;
      }
      if (best === Infinity) {
        all = false;
        break;
      }
      total += best;
    }
    if (all) scored.push({ row, cost: total });
  }
  const fuzzyUsed = matches.some((match) => match.fuzzy);
  const tokenRows = scored
    .filter((entry) => entry.cost < 1)
    .map((entry) => entry.row)
    .sort((a, b) => rankRows(index, a, b))
    .slice(0, LIST_DEPTH);
  scored.sort((a, b) => a.cost - b.cost || rankRows(index, a.row, b.row));
  const pool = scored.slice(0, DICE_POOL);
  const queryKey = tokens.join('');
  const dice = new Map<number, number>();
  for (const entry of pool) dice.set(entry.row, trigramDice(queryKey, normaliseKey(index.names[entry.row] ?? '')));
  pool.sort((a, b) => a.cost - b.cost || (dice.get(b.row) ?? 0) - (dice.get(a.row) ?? 0) || rankRows(index, a.row, b.row));
  return { tokenRows, fuzzyRows: pool.slice(0, LIST_DEPTH).map((entry) => entry.row), fuzzyUsed };
}

export function fuse(index: NameIndex, lists: number[][]): number[] {
  const score = new Map<number, number>();
  for (const list of lists) {
    list.forEach((row, position) => score.set(row, (score.get(row) ?? 0) + 1 / (RRF_K + position + 1)));
  }
  return [...score.keys()].sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0) || rankRows(index, a, b));
}

export function searchIndex(index: NameIndex, text: string, options: { requireFuzzy?: boolean } = {}): IndexedSearch {
  const numbers = numberList(index, text);
  const prefix = prefixList(index, text);
  const { tokenRows, fuzzyRows, fuzzyUsed } = wordLists(index, text);
  const singleExactWord = queryTokens(text).length === 1 && !fuzzyUsed;
  const suppress = options.requireFuzzy === true && singleExactWord && !numbers.length;
  const fused = suppress ? [] : fuse(index, [numbers, prefix, tokenRows, fuzzyRows]);
  return {
    rows: fused.slice(0, RESULT_LIMIT).map((row) => hitAt(index, row)),
    total: fused.length,
    lists: { number: numbers.length, prefix: prefix.length, token: tokenRows.length, fuzzy: fuzzyRows.length },
    fuzzyUsed,
  };
}
