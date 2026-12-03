import type { HowItWorksSection } from './types';

export const howItWorks = [
  {
    id: 'build',
    title: 'Build the graph',
    paragraphs: ['scripts/build_graph.py reads the Companies House PSC snapshot and turns each statement of control into OWNS, with a share band, or CONTROLS, with no share. BasicCompanyData supplies names. build_sanctions.py and build_uk_sanctions.py add the OFAC and UK lists, and later steps add the EU list and GLEIF declared parents.'],
  },
  {
    id: 'match',
    title: 'Match companies to the lists',
    paragraphs: ['LinkMap joins a company to a list entry by exact registration number when the entry has one that exists in Companies House data. Otherwise it joins by an exact normalised name with a single candidate, of at least two tokens, not through an alias alone. Weaker name matches stay in the store, marked weak, and never count as a listed party.'],
  },
  {
    id: 'chains',
    title: 'Follow chains and multiply bands',
    paragraphs: ['Chains run up to 4 OWNS hops for ownership and 6 for the OFAC 50% rule, with no repeated node on a chain. Each stake is an interval, so a chain is the product of the lower bounds and the product of the upper bounds. The chains of one owner sum to its effective stake, capped at 100.'],
    code: '75-100% x 50-75% = 37.5-75%',
  },
  {
    id: 'verdicts',
    title: 'Give a verdict under each regime',
    paragraphs: ['The 25% rule gives confirmed or possible. The OFAC 50% rule sums over all chains of every listed party and over listed intermediaries, and caps at 100. The UK test counts one listed party\'s own chains only, and adds a control test for the right to appoint or remove directors, significant influence or control, or voting rights over 50%. The EU test sums like OFAC and checks control like the UK.'],
  },
  {
    id: 'witness',
    title: 'Show the witness count',
    paragraphs: ['Each stake carries its witness count, k of N: the OWNS edges behind the stake out of all OWNS edges in the store. One query re-runs the count.'],
  },
  {
    id: 'people',
    title: 'Match people by name and birth month and year',
    paragraphs: ['Vector SEARCH runs from each listed name into a Person index filtered to the list birth month. A candidate stays when at least 2 name tokens agree and the register surname appears in the list name. A date of birth match is a match to review. A match by name alone is a lead. Neither is an identity.'],
  },
  {
    id: 'ceased',
    title: 'Keep ceased owners',
    paragraphs: ['OWNED edges record stakes that ended, and UK designations carry their designation date. The memo lists the owners on that date and flags stakes that ended afterwards as a divestment to review.'],
  },
  {
    id: 'browser',
    title: 'Run it in the tab',
    paragraphs: ['The page fetches one shard, loads the company\'s upstream ownership into a fresh Relate WASM store and runs the same Cypher. It needs no server and no keys. We check that the browser and the CLI return the same screening values.'],
  },
] satisfies HowItWorksSection[];
