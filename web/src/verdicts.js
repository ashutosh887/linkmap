import { band, pct } from './dom.js';

const cap = (value) => (value > 100 ? 100 : value);
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const describePath = (path) => path.map(String).join(' > ');
const byPath = (a, b) => {
  const left = describePath(a);
  const right = describePath(b);
  return left < right ? -1 : left > right ? 1 : 0;
};

export const OFAC_RULE = 'OFAC 50 Percent Rule: entities owned 50 percent or more, in the aggregate, directly or indirectly, by one or more blocked persons are themselves blocked.';
export const OFAC_RULE_URL = 'https://ofac.treasury.gov/faqs/topic/1521';
export const UK_RULE = 'OFSI general guidance 4.1: an entity is owned or controlled when the person holds (directly or indirectly) more than 50% of the shares or voting rights, has the right to appoint or remove a majority of the board of directors, or it is reasonable to expect the person would be able to ensure the affairs of the entity are conducted in accordance with the person\u2019s wishes. OFSI 4.1.4: \u201cOFSI would not simply aggregate different designated persons\u2019 holdings in a company, unless, for example, the shares or rights are subject to a joint arrangement between the designated parties or one party controls the rights of another.\u201d';
export const UK_RULE_URL = 'https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance';

const DOB_BASIS = 'name + DOB month/year match, to review';
const matchBasis = (exactId, kind, dobMatch) => (exactId ? 'registration number' : kind === 'Person' ? (dobMatch ? DOB_BASIS : 'name lead') : 'name match');
export const basisOf = (blocker) => matchBasis(blocker.exact_id, blocker.kind, blocker.dob_match);
export const listingBasis = (listing) => matchBasis(listing.exact_id, listing.kind, listing.match_strength === 'dob_match');
export const BASIS_WORDS = {
  'registration number': 'matched by registration number',
  [DOB_BASIS]: 'name and birth month/year match, to review',
  'name lead': 'name match only, a lead to verify',
  'name match': 'matched by name',
};
export const BASIS_BADGES = {
  'registration number': 'registration match',
  [DOB_BASIS]: 'name + birth month/year, to review',
  'name lead': 'name lead',
  'name match': 'name match',
};
const kindWord = (kind) => (kind ? kind.toLowerCase() : 'party');
const chainsWord = (count) => `${count} chain${Number(count) === 1 ? '' : 's'}`;
const blockerLabel = (blocker) => `${blocker.name} (${kindWord(blocker.kind)}, ${BASIS_WORDS[basisOf(blocker)]})`;
const blockerValues = (blocker) => ({ name: blocker.name, kind: blocker.kind ?? '?', basis: basisOf(blocker), lo: pct(blocker.lo_pct), hi: pct(blocker.hi_pct) });

export function ofacView(row) {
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

export function ukView(row) {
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

const HOPS = 'ownership chains of up to 6 hops';

export function describeOfac(view, listedDirectly = false) {
  if (!view) {
    return {
      status: listedDirectly ? 'blocked' : 'ok',
      values: { verdict: 'none' },
      headline: listedDirectly ? `No other listed party holds a stake through ${HOPS}.` : `No listed party holds a stake through ${HOPS}.`,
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

export function describeUk(view, ofac, designatedDirectly = false) {
  if (!view) {
    let headline = designatedDirectly
      ? 'No other designated person holds more than 50% or controls this company.'
      : 'No UK-designated person holds more than 50% or controls this company.';
    if (!designatedDirectly && ofac && ofac.verdict === 'blocked' && ofac.largestSingleLo <= 50) {
      headline = `No single designated person holds more than 50%: the largest single holding is ${pct(ofac.largestSingleLo)}%, and none has control. OFAC adds separate holdings together; OFSI 4.1.4 does not.`;
    }
    return { status: designatedDirectly ? 'blocked' : 'ok', values: { verdict: 'none' }, headline, blockers: [] };
  }
  return {
    status: view.verdict === 'owned or controlled' ? 'blocked' : 'possible',
    values: { verdict: view.verdict, direct: Boolean(view.directlyDesignated) },
    headline: `${view.verdict === 'owned or controlled' ? 'One designated person holds more than 50%, or has control.' : 'One designated person may hold more than 50%.'}${view.directlyDesignated ? '' : ' Not designated itself.'}`,
    blockers: view.blockers.map((blocker) => {
      const parts = [];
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

export function flagLine(flag) {
  const keepTogether = (date) => String(date).replaceAll('-', '\u2011');
  const since = flag.since ? ` Since ${keepTogether(flag.since)}.` : '';
  const until = flag.until ? ` Until ${keepTogether(flag.until)}.` : '';
  const text = String(flag.description ?? flag.type).replace(/\.?$/, '.');
  const description = text.charAt(0).toUpperCase() + text.slice(1);
  return `${description}${since}${until}`;
}

export function flagValues(flag) {
  return { category: flag.category, type: flag.type, description: flag.description, since: flag.since ?? null, until: flag.until ?? null };
}

const STRENGTH_WORDS = {
  'registration-number match': 'matched by registration number',
  'unique name match': 'matched by unique name',
  'weak name match': 'name match only, a lead to verify',
};

export function designationView(rows) {
  return rows.map((row) => {
    const owners = [...row.owners].filter(Boolean).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    return {
      party: row.designated_party,
      designation: row.designation,
      designatedOn: row.designated_on,
      strength: row.strength,
      strengthWords: STRENGTH_WORDS[row.strength] ?? row.strength,
      owners: owners.map((owner) => ({
        name: owner.name, kind: owner.kind, lo: owner.shares_lo, hi: owner.shares_hi,
        notifiedOn: owner.notified_on ?? null, ceasedOn: owner.ceased_on ?? null,
      })),
    };
  });
}
