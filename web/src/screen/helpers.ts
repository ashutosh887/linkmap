import { BASIS_BADGES, BASIS_RANK, BASIS_WORDS, basisOf, isStrongListing, listingBasis, type Basis } from '@/engine/verdicts';
import type { Listing, Memo } from '@/engine/types';
import type { Marks } from './OwnershipGraph';

export const listingText = (listing: Listing): string => {
  const detail = listing.exact_id ? '' : `; ${listing.method}, ${listing.confidence} confidence${listing.alias_only ? ', alias only' : ''}`;
  return `${listing.sdn_name ?? listing.uk_name ?? 'listed party'} (${BASIS_WORDS[listingBasis(listing)]}${detail})`;
};

export const strongestBasis = (listings: Listing[]): Basis =>
  [...listings].map(listingBasis).sort((a, b) => BASIS_RANK.indexOf(a) - BASIS_RANK.indexOf(b))[0] ?? 'name match';

export const listingBadge = (list: string, listings: Listing[]): string => {
  const strong = listings.filter(isStrongListing);
  return strong.length ? `${list} ${BASIS_BADGES[strongestBasis(strong)]}` : `${list} ${BASIS_BADGES['name lead']}`;
};

export function graphMarks(memo: Memo): Marks {
  const marks: Marks = new Map();
  const add = (key: string | null | undefined, tag: 'OFAC' | 'UK') => {
    if (!key) return;
    marks.set(key, [...(marks.get(key) ?? []), tag]);
  };
  for (const blocker of memo.ofac?.blockers ?? []) add(blocker.name, 'OFAC');
  for (const blocker of memo.uk?.blockers ?? []) add(blocker.name, 'UK');
  for (const owner of memo.owners) {
    if (owner.listings.some(isStrongListing) && !(marks.get(owner.name) ?? []).includes('OFAC')) add(owner.name, 'OFAC');
  }
  if (memo.directListings.some(isStrongListing)) add(memo.company?.name, 'OFAC');
  if (memo.directUkListings.some(isStrongListing)) add(memo.company?.name, 'UK');
  return marks;
}

export function leadNotes(memo: Memo): string[] {
  const blockers = [...(memo.ofac?.blockers ?? []), ...(memo.uk?.blockers ?? []), ...(memo.eu?.blockers ?? [])];
  const listings = [...memo.owners.flatMap((owner) => [...owner.listings, ...owner.ukListings]), ...memo.directListings, ...memo.directUkListings];
  const bases = new Set<Basis>([...blockers.map(basisOf), ...listings.map(listingBasis)]);
  const notes: string[] = [];
  if (bases.has('name lead')) notes.push('A person matched by name only is a lead to verify, not a finding.');
  if (bases.has('name + DOB month/year match, to review')) notes.push('A person whose name and birth month and year agree with the list is a match to review, because two people can share both.');
  return notes;
}

export const OFAC_WORDS = { blocked: 'Blocked', 'possibly blocked': 'Possibly blocked' } as const;
export const UK_WORDS = { 'owned or controlled': 'Owned or controlled', 'possibly owned': 'Possibly owned' } as const;
