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

const basisOf = (blocker) => (blocker.exact_id ? 'registration number' : blocker.kind === 'Person' ? 'name lead' : 'name match');
const fixed = (value) => Number(value).toFixed(2);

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

const pyBool = (value) => (value ? 'True' : 'False');

export function describeOfac(view) {
  if (!view) return { headline: 'OFAC: no stake held by a listed party through OWNS chains of up to 6 hops', blockers: [] };
  return {
    headline: `OFAC: ${view.verdict}, aggregate ${fixed(view.lo)}% to ${fixed(view.hi)}% (50% or more in aggregate); directly listed: ${pyBool(view.directlyListed)}`,
    blockers: view.blockers.map((blocker) => ({
      line: `${blocker.name} [${blocker.kind ?? '?'}, ${basisOf(blocker)}]: ${fixed(blocker.lo_pct)}% to ${fixed(blocker.hi_pct)}% over ${blocker.chains} chain(s)`,
      paths: [...blocker.paths].sort(byPath).map(describePath),
    })),
  };
}

export function describeUk(view, ofac) {
  if (!view) {
    if (ofac && ofac.verdict === 'blocked' && ofac.largestSingleLo <= 50) {
      return {
        headline: `UK: not owned or controlled by any one designated person. The largest single holding is ${fixed(ofac.largestSingleLo)}% and there is no control limb; OFAC adds separate holdings together, OFSI 4.1.4 does not.`,
        blockers: [],
      };
    }
    return { headline: 'UK: no UK-designated person holds more than 50% or controls this company', blockers: [] };
  }
  return {
    headline: `UK: ${view.verdict} (more than 50% held by one designated person, or control); directly designated: ${pyBool(view.directlyDesignated)}`,
    blockers: view.blockers.map((blocker) => {
      const parts = [];
      if (blocker.holds_over_50) parts.push(`holds ${fixed(blocker.lo_pct)}% to ${fixed(blocker.hi_pct)}%, more than 50% for certain`);
      else if (blocker.may_hold_over_50) parts.push(`may hold more than 50% (${fixed(blocker.lo_pct)}% to ${fixed(blocker.hi_pct)}%)`);
      parts.push(...[...new Set(blocker.control_basis)].sort());
      return {
        line: `${blocker.name} [${blocker.kind ?? '?'}, ${basisOf(blocker)}]: ${parts.join('; ')}`,
        paths: [...blocker.paths].filter((path) => path.length > 1).sort(byPath).map(describePath),
      };
    }),
  };
}

export const statusOf = (headline) => {
  if (/: blocked|owned or controlled \(/.test(headline)) return 'blocked';
  if (/possibly/.test(headline)) return 'possible';
  return 'ok';
};

export function flagLine(flag) {
  const since = flag.since ? ` (since ${flag.since})` : '';
  const until = flag.until ? ` (until ${flag.until})` : '';
  return `[${flag.category}] ${flag.type}: ${flag.description}${since}${until}`;
}
