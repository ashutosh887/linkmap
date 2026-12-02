import type { HowItWorksSection } from './types';

export const howItWorks = [
  {
    id: 'build',
    title: 'Build the graph',
    paragraphs: ['scripts/build_graph.py reads the Companies House PSC snapshot and turns each statement of control into OWNS, with a share band, or CONTROLS, with no share. BasicCompanyData supplies names. build_sanctions.py and build_uk_sanctions.py add the OFAC and UK lists.'],
  },
  {
    id: 'match',
    title: 'Match companies to the lists',
    paragraphs: ['A company is joined to a list entry by exact registration number where the entry has one that exists in Companies House data. Otherwise it is joined by an exact normalised name with a single candidate, of at least two tokens, not through an alias alone. Weaker name matches stay in the store, marked weak, and are never used as blockers.'],
  },
  {
    id: 'chains',
    title: 'Follow chains and multiply bands',
    paragraphs: ['Chains run up to 4 OWNS hops for ownership and 6 for the OFAC test, with no repeated node on a chain. Each stake is an interval, so a chain is the product of the lower bounds and the product of the upper bounds. Chains sum per owner and cap at 100.'],
    code: '75-100% x 50-75% = 37.5-75%',
  },
  {
    id: 'verdicts',
    title: 'Give two verdicts',
    paragraphs: ['The 25% rule gives confirmed or possible. The OFAC test sums over all of a blocked party\'s chains and over blocked intermediaries, and caps at 100. The UK test counts a single designated person\'s own chains only, and adds a control limb for the right to appoint or remove directors, significant influence or control, or voting rights over 50%.'],
  },
  {
    id: 'witness',
    title: 'Show the witness',
    paragraphs: ['Each stake carries the counted k of N relationships that establish it, so the number can be re-run as one query.'],
  },
  {
    id: 'people',
    title: 'Match people by name and birth month and year',
    paragraphs: ['Vector SEARCH runs from each listed name into a Person index filtered to the list birth month. A candidate stays when at least 2 name tokens agree and the register surname appears in the list name. A date of birth match is a match to review. A name-only match is a lead.'],
  },
  {
    id: 'ceased',
    title: 'Keep ceased owners',
    paragraphs: ['OWNED edges record stakes that ended, and UK designations carry their designation date. The memo lists the owners on that date and flags stakes that ended afterwards as a divestment to review.'],
  },
  {
    id: 'browser',
    title: 'Run it in the tab',
    paragraphs: ['The page fetches one closure shard, loads the company\'s upstream closure into a fresh Relate WASM store and runs the same Cypher. It has no server and no keys. Parity with the CLI is checked on screening values.'],
  },
] satisfies HowItWorksSection[];
