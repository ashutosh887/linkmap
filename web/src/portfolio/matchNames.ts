import { normaliseKey, queryTokens, searchIndex, trigramDice, type NameIndex } from '@/engine/nameIndex';

export type MatchLevel = 'same' | 'similar' | 'unsure' | 'none';

export interface NameCandidate {
  number: string;
  name: string;
  hasOwners: boolean;
  similarity: number;
  key: string;
}

export interface NameMatch {
  input: string;
  candidates: NameCandidate[];
  picked: string | null;
  level: MatchLevel;
  sharedName: number;
  byHand: boolean;
}

export const CANDIDATE_LIMIT = 5;
export const SIMILAR_AT = 0.7;
export const MATCH_WORDS: Record<MatchLevel, string> = {
  same: 'Same name',
  similar: 'Similar name',
  unsure: 'No close match',
  none: 'No match',
};
export const MATCH_ORDER: MatchLevel[] = ['unsure', 'none', 'similar', 'same'];

export const NAME_SAMPLES = [
  'Chelsea Football Club',
  'Volga-Dnepr UK',
  'John Lewis Partnership',
  'Dyson Technology',
  'Nord Gold',
  'Tesco',
  'Rolls-Royce',
  'Marks & Spencer',
  'Jagaur Land Rover',
  'Gazprom Neft',
];

const SUFFIX_KEYS = ['', 'LIMITED', 'LTD', 'PLC', 'LLP', 'LIMITEDLIABILITYPARTNERSHIP', 'PUBLICLIMITEDCOMPANY'];
const UK_NUMBER = /^[A-Z0-9]{8}$/;

const spellings = (text: string): string[] => {
  const worded = text.replace(/&/g, ' AND ');
  const plain = text.replace(/&/g, ' ');
  return worded === plain ? [text] : [worded, plain];
};

export const coreKey = (text: string): string => queryTokens(text.replace(/&/g, ' AND ')).join('');

const firstAtLeast = (index: NameIndex, key: string): number => {
  let low = 0;
  let high = index.names.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (normaliseKey(index.names[middle] ?? '') < key) low = middle + 1;
    else high = middle;
  }
  return low;
};

export function sameNameRows(index: NameIndex, text: string): number[] {
  const rows = new Set<number>();
  for (const spelling of spellings(text)) {
    const core = queryTokens(spelling).join('');
    if (core.length < 2) continue;
    for (const suffix of SUFFIX_KEYS) {
      const key = core + suffix;
      for (let row = firstAtLeast(index, key); row < index.names.length && normaliseKey(index.names[row] ?? '') === key; row += 1) rows.add(row);
    }
  }
  return [...rows];
}

export function matchName(index: NameIndex, input: string): NameMatch {
  const core = coreKey(input);
  const empty: NameMatch = { input, candidates: [], picked: null, level: 'none', sharedName: 0, byHand: false };
  if (core.length < 2) return empty;
  const same: NameCandidate[] = sameNameRows(index, input).map((row) => ({
    number: index.numbers[row] ?? '',
    name: index.names[row] ?? '',
    hasOwners: index.owned[row] === 1,
    similarity: 1,
    key: core,
  }));
  same.sort((a, b) => Number(b.hasOwners) - Number(a.hasOwners) || a.name.length - b.name.length || (a.name < b.name ? -1 : 1));
  const searched = spellings(input).flatMap((spelling) => searchIndex(index, spelling).rows).map((hit, position) => {
    const key = coreKey(hit.name ?? '');
    return { position, candidate: { number: hit.number, name: hit.name ?? '', hasOwners: hit.has_owners, similarity: key === core ? 1 : trigramDice(core, key), key } };
  });
  searched.sort((a, b) => b.candidate.similarity - a.candidate.similarity || a.position - b.position);
  const seen = new Set<string>();
  const candidates: NameCandidate[] = [];
  for (const candidate of [...same, ...searched.map((entry) => entry.candidate)]) {
    if (!UK_NUMBER.test(candidate.number) || seen.has(candidate.number)) continue;
    seen.add(candidate.number);
    candidates.push(candidate);
  }
  const best = candidates[0];
  if (!best) return empty;
  const sharedName = candidates.filter((candidate) => candidate.key === best.key).length;
  const level: MatchLevel = best.similarity === 1 ? 'same' : best.similarity >= SIMILAR_AT ? 'similar' : 'unsure';
  return { input, candidates: candidates.slice(0, CANDIDATE_LIMIT), picked: level === 'unsure' ? null : best.number, level, sharedName, byHand: false };
}

export const pickCandidate = (match: NameMatch, number: string | null): NameMatch => ({ ...match, picked: number, byHand: true });

export const matchDetail = (match: NameMatch): string | null => {
  if (match.byHand) return match.picked ? 'You picked this company' : 'You left this name out';
  if (match.level === 'none') return 'No company in LinkMap has a name like this';
  if (match.level === 'unsure') return 'The names found are not close enough to pick one';
  const parts = [
    match.level === 'similar' ? `${Math.round((match.candidates[0]?.similarity ?? 0) * 100)}% alike by spelling` : null,
    match.sharedName > 1 ? `${match.sharedName} companies share this name` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
};

export const matchSummary = (match: NameMatch): string => {
  if (match.byHand) return match.picked ? 'Picked by you' : 'Left out by you';
  const detail = matchDetail(match);
  return match.level === 'none' || match.level === 'unsure' ? detail ?? MATCH_WORDS[match.level] : [MATCH_WORDS[match.level], detail].filter(Boolean).join(', ');
};
