import { band, keepDate, pct } from '@/lib/format';
import type { DesignationRow, EuBlocker, EuRow, FlagRow, Listing, OfacBlocker, OfacRow, UkBlocker, UkRow } from './types';
import { ofacHopsPhrase } from './depth';

const cap = (value: number) => (value > 100 ? 100 : value);
const byName = <Item extends { name: string }>(a: Item, b: Item) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const describePath = (path: unknown[]) => path.map(String).join(' > ');
const byPath = (a: unknown[], b: unknown[]) => {
  const left = describePath(a);
  const right = describePath(b);
  return left < right ? -1 : left > right ? 1 : 0;
};

export const OFAC_RULE = 'OFAC 50 Percent Rule: entities owned 50 percent or more, in the aggregate, directly or indirectly, by one or more blocked persons are themselves blocked.';
export const OFAC_RULE_URL = 'https://ofac.treasury.gov/faqs/topic/1521';
export const UK_RULE = 'OFSI general guidance 4.1: an entity is owned or controlled when the person holds (directly or indirectly) more than 50% of the shares or voting rights, has the right to appoint or remove a majority of the board of directors, or it is reasonable to expect the person would be able to ensure the affairs of the entity are conducted in accordance with the person\'s wishes. OFSI 4.1.4: "OFSI would not simply aggregate different designated persons\' holdings in a company, unless, for example, the shares or rights are subject to a joint arrangement between the designated parties or one party controls the rights of another."';
export const UK_RULE_URL = 'https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance';

export const EU_RULE = 'EU Best Practices for the effective implementation of restrictive measures (Council doc. 11623/24, 3 July 2024), para 63: ownership is "the possession of 50% or more of the proprietary rights of an entity or having majority interest in it", and "the aggregated ownership of the entity should, also be taken into account"; para 64: control includes the right to appoint or remove a majority of the board, a majority of voting rights, or a dominant influence.';
export const EU_RULE_URL = 'https://data.consilium.europa.eu/doc/document/ST-11623-2024-INIT/en/pdf';
export const UN_RULE = 'UN Security Council asset freezes reach the listed party and what it owns or controls, directly or indirectly, but the Council sets no percentage. LinkMap applies the EU test (50% or more in aggregate, or control) to parties on the UN Security Council Consolidated List, because the EU carries UN listings into EU law and applies its own ownership test to them.';
export const UN_RULE_URL = 'https://main.un.org/securitycouncil/en/content/un-sc-consolidated-list';
export const UN_NOT_LOADED = 'The UN terms of use do not allow redistribution, so the published store leaves the UN list out. Add it to a local copy with REGIMES=eu,un scripts/expand_store.sh.';

export type Basis = 'registration number' | 'owned by listed parties' | 'name + DOB month/year match, to review' | 'name lead' | 'name match';
export type Status = 'blocked' | 'possible' | 'ok';

const DOB_BASIS = 'name + DOB month/year match, to review';
const matchBasis = (exactId: boolean, kind: string | null, dobMatch: boolean, blockedByRule = false): Basis =>
  blockedByRule ? 'owned by listed parties' : exactId ? 'registration number' : kind === 'Person' ? (dobMatch ? DOB_BASIS : 'name lead') : 'name match';

export const basisOf = (blocker: { exact_id: boolean; kind: string | null; dob_match: boolean; blocked_by_rule?: boolean }): Basis =>
  matchBasis(blocker.exact_id, blocker.kind, blocker.dob_match, blocker.blocked_by_rule);
export const listingBasis = (listing: Listing): Basis => matchBasis(listing.exact_id, listing.kind, listing.match_strength === 'dob_match');
export const isStrongListing = (listing: Listing): boolean =>
  listing.exact_id || (listingBasis(listing) !== 'name lead' && !listing.name_lead && (!listing.alias_only || listing.match_strength === 'dob_match'));

export const BASIS_WORDS: Record<Basis, string> = {
  'registration number': 'matched by registration number',
  'owned by listed parties': 'not listed, owned by listed parties',
  [DOB_BASIS]: 'name and birth month/year match, to review',
  'name lead': 'name match only, a lead to verify',
  'name match': 'matched by name',
};
export const BASIS_BADGES: Record<Basis, string> = {
  'registration number': 'registration match',
  'owned by listed parties': 'owned by listed parties',
  [DOB_BASIS]: 'name + birth month/year, to review',
  'name lead': 'name lead',
  'name match': 'name match',
};
export const BASIS_RANK: Basis[] = ['registration number', 'owned by listed parties', DOB_BASIS, 'name match', 'name lead'];

const kindWord = (kind: string | null) => (kind ? kind.toLowerCase() : 'party');
const chainsWord = (count: number) => `${count} chain${Number(count) === 1 ? '' : 's'}`;
const blockerLabel = (blocker: OfacBlocker | UkBlocker | EuBlocker) => `${blocker.name} (${kindWord(blocker.kind)}, ${BASIS_WORDS[basisOf(blocker)]})`;
const blockerValues = (blocker: OfacBlocker | UkBlocker | EuBlocker) => ({
  name: blocker.name,
  kind: blocker.kind ?? '?',
  basis: basisOf(blocker),
  lo: pct(blocker.lo_pct),
  hi: pct(blocker.hi_pct),
});

export interface OfacView {
  lo: number;
  hi: number;
  verdict: 'blocked' | 'possibly blocked';
  directlyListed: boolean;
  blockers: OfacBlocker[];
  largestSingleLo: number;
}

export interface UkView {
  verdict: 'owned or controlled' | 'possibly owned';
  directlyDesignated: boolean;
  blockers: UkBlocker[];
}

export function ofacView(row: OfacRow | null): OfacView | null {
  if (!row) return null;
  const blockers = [...row.blockers].sort(byName);
  if (!blockers.length) return null;
  const lo = cap(blockers.reduce((sum, blocker) => sum + blocker.lo_pct, 0));
  const hi = cap(blockers.reduce((sum, blocker) => sum + blocker.hi_pct, 0));
  if (hi < 50) return null;
  return {
    lo, hi, verdict: lo >= 50 ? 'blocked' : 'possibly blocked', directlyListed: row.directly_listed, blockers,
    largestSingleLo: Math.max(...blockers.map((blocker) => blocker.lo_pct)),
  };
}

export function ukView(row: UkRow | null): UkView | null {
  if (!row) return null;
  const blockers = [...row.blockers].sort(byName);
  const owned = blockers.some((blocker) => blocker.holds_over_50);
  const possible = blockers.some((blocker) => blocker.may_hold_over_50);
  const controlled = blockers.some((blocker) => blocker.controls);
  if (!(possible || controlled)) return null;
  return {
    verdict: owned || controlled ? 'owned or controlled' : 'possibly owned',
    directlyDesignated: row.directly_designated, blockers,
  };
}

export interface EuView {
  lo: number;
  hi: number;
  verdict: 'owned or controlled' | 'possibly owned';
  controlled: boolean;
  directlyListed: boolean;
  blockers: EuBlocker[];
}

export function euView(row: EuRow | null): EuView | null {
  if (!row) return null;
  const blockers = [...row.blockers].sort(byName);
  if (!blockers.length) return null;
  const lo = cap(blockers.reduce((sum, blocker) => sum + blocker.lo_pct, 0));
  const hi = cap(blockers.reduce((sum, blocker) => sum + blocker.hi_pct, 0));
  const controlled = blockers.some((blocker) => blocker.controls);
  if (hi < 50 && !controlled) return null;
  return { lo, hi, verdict: lo >= 50 || controlled ? 'owned or controlled' : 'possibly owned', controlled, directlyListed: row.directly_listed, blockers };
}

export interface BlockerDescription {
  values: Record<string, unknown>;
  line: string;
  paths: string[];
}

export interface Description {
  status: Status;
  values: Record<string, unknown>;
  headline: string;
  blockers: BlockerDescription[];
}

export function describeOfac(view: OfacView | null, listedDirectly = false): Description {
  if (!view) {
    return {
      status: listedDirectly ? 'blocked' : 'ok',
      values: { verdict: 'none' },
      headline: listedDirectly ? `No other listed party holds a stake through ${ofacHopsPhrase}.` : `No listed party holds a stake through ${ofacHopsPhrase}.`,
      blockers: [],
    };
  }
  return {
    status: view.verdict === 'blocked' ? 'blocked' : 'possible',
    values: { verdict: view.verdict, lo: pct(view.lo), hi: pct(view.hi), direct: Boolean(view.directlyListed) },
    headline: `Listed parties hold ${band(view.lo, view.hi)} in aggregate; the rule applies at 50% or more.${view.directlyListed ? '' : ' Not listed itself.'}`,
    blockers: view.blockers.map((blocker) => ({
      values: { ...blockerValues(blocker), chains: Number(blocker.chains) },
      line: `${blockerLabel(blocker)}: ${band(blocker.lo_pct, blocker.hi_pct)} over ${chainsWord(blocker.chains)}`,
      paths: [...blocker.paths].sort(byPath).map(describePath),
    })),
  };
}

export function describeUk(view: UkView | null, ofac: OfacView | null, designatedDirectly = false): Description {
  if (!view) {
    let headline = designatedDirectly
      ? 'No other designated person holds more than 50% or controls this company.'
      : 'No UK-designated person holds more than 50% or controls this company.';
    if (!designatedDirectly && ofac && ofac.verdict === 'blocked' && ofac.largestSingleLo <= 50) {
      headline = `No single designated person holds more than 50%. The largest single holding is ${pct(ofac.largestSingleLo)}%, and none has control. OFAC adds separate holdings together; OFSI 4.1.4 does not.`;
    }
    return { status: designatedDirectly ? 'blocked' : 'ok', values: { verdict: 'none' }, headline, blockers: [] };
  }
  return {
    status: view.verdict === 'owned or controlled' ? 'blocked' : 'possible',
    values: { verdict: view.verdict, direct: Boolean(view.directlyDesignated) },
    headline: `${view.verdict === 'owned or controlled' ? 'One designated person holds more than 50%, or has control.' : 'One designated person may hold more than 50%.'}${view.directlyDesignated ? '' : ' Not designated itself.'}`,
    blockers: view.blockers.map((blocker) => {
      const parts: string[] = [];
      if (blocker.holds_over_50) parts.push(`holds ${band(blocker.lo_pct, blocker.hi_pct)}, more than 50% for certain`);
      else if (blocker.may_hold_over_50) parts.push(`may hold more than 50% (${band(blocker.lo_pct, blocker.hi_pct)})`);
      const control = [...new Set(blocker.control_basis)].sort();
      parts.push(...control);
      const share = blocker.holds_over_50 ? 'certain' : blocker.may_hold_over_50 ? 'may' : null;
      const { lo, hi, ...identity } = blockerValues(blocker);
      return {
        values: { ...identity, ...(share ? { share, lo, hi } : {}), control },
        line: `${blockerLabel(blocker)}: ${parts.join('; ')}`,
        paths: [...blocker.paths].filter((path) => path.length > 1).sort(byPath).map(describePath),
      };
    }),
  };
}

export function describeEu(view: EuView | null): Description {
  if (!view) {
    return { status: 'ok', values: { verdict: 'none' }, headline: 'No EU-listed party holds 50% or more in aggregate or controls this company.', blockers: [] };
  }
  const control = view.controlled ? ', or one has control' : '';
  return {
    status: view.verdict === 'owned or controlled' ? 'blocked' : 'possible',
    values: { verdict: view.verdict, lo: pct(view.lo), hi: pct(view.hi), controlled: view.controlled, direct: Boolean(view.directlyListed) },
    headline: `EU-listed parties hold ${band(view.lo, view.hi)} in aggregate${control}; the test applies at 50% or more, or control.${view.directlyListed ? '' : ' Not listed itself.'}`,
    blockers: view.blockers.map((blocker) => {
      const control = [...new Set(blocker.control_basis)].sort();
      return {
        values: { ...blockerValues(blocker), chains: Number(blocker.chains), control },
        line: `${blockerLabel(blocker)}: ${[`${band(blocker.lo_pct, blocker.hi_pct)} over ${chainsWord(blocker.chains)}`, ...control].join('; ')}`,
        paths: [...blocker.paths].sort(byPath).map(describePath),
      };
    }),
  };
}

export function flagLine(flag: FlagRow): string {
  const since = flag.since ? ` Since ${keepDate(flag.since)}.` : '';
  const until = flag.until ? ` Until ${keepDate(flag.until)}.` : '';
  const text = String(flag.description ?? flag.type).replace(/\.?$/, '.');
  const description = text.charAt(0).toUpperCase() + text.slice(1);
  return `${description}${since}${until}`;
}

export const flagValues = (flag: FlagRow) => ({
  category: flag.category, type: flag.type, description: flag.description, since: flag.since ?? null, until: flag.until ?? null,
});

const STRENGTH_WORDS: Record<string, string> = {
  'registration-number match': 'matched by registration number',
  'unique name match': 'matched by unique name',
  'weak name match': 'name match only, a lead to verify',
};

export const MATCH_STRENGTH_WORDS: Record<string, string> = {
  registration_number: 'matched by registration number',
  dob_match: 'name and birth month/year match',
  name_only: 'name match',
  dob_conflict: 'name match, birth month/year differs',
  common_name: 'name and birth month/year match, but many holders share that name',
  nationality_conflict: 'name and birth month/year match, but their nationality and residence differ from the list',
};

export const matchStrengthWords = (strength: string | null | undefined) => (strength ? MATCH_STRENGTH_WORDS[strength] ?? strength.replaceAll('_', ' ') : '');

export interface DesignatedParty {
  party: string;
  designation: string;
  designatedOn: string;
  strength: string;
  strengthWords: string;
  lead: boolean;
  owners: { name: string; kind: string; lo: number | null; hi: number | null; notifiedOn: string | null; ceasedOn: string | null }[];
}

export function designationView(rows: DesignationRow[]): DesignatedParty[] {
  return rows.map((row) => {
    const owners = row.owners.filter((owner) => owner != null).sort(byName);
    return {
      party: row.designated_party,
      designation: row.designation,
      designatedOn: row.designated_on,
      strength: row.strength,
      strengthWords: row.strength === 'weak name match' && row.match_strength ? matchStrengthWords(row.match_strength) : STRENGTH_WORDS[row.strength] ?? row.strength,
      lead: row.strength === 'weak name match',
      owners: owners.map((owner) => ({
        name: owner.name, kind: owner.kind, lo: owner.shares_lo, hi: owner.shares_hi,
        notifiedOn: owner.notified_on ?? null, ceasedOn: owner.ceased_on ?? null,
      })),
    };
  });
}
