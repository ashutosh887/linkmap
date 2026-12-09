import type { Problem } from './types';
import { formatInteger, ofac50, usefulness, verdicts } from './measured';

const scope = verdicts.companies;

export const problems = [
  {
    title: `The register page names no person for ${formatInteger(usefulness.population)} UK companies. LinkMap names one for ${formatInteger(usefulness.confirmed)}.`,
    body: 'For these companies the only owner on the Companies House page is another company. The people behind it sit further up the chain. LinkMap follows the chain and multiplies the bands to give each person an effective stake.',
    number: { value: `${formatInteger(usefulness.confirmed)} of ${formatInteger(usefulness.population)}`, label: 'companies whose register page names no person, where LinkMap names a person with a confirmed effective stake of 25% or more' },
    source: { script: 'scripts/usefulness.py', file: 'results/usefulness.txt' },
  },
  {
    title: `A list lookup finds ${ofac50.listed} of ${ofac50.confirmed} blocked companies. LinkMap finds all ${ofac50.confirmed}.`,
    body: 'The OFAC 50% rule blocks a company that listed parties own 50% or more of in aggregate, whether or not a list names the company. A search of the lists for the company\'s own name misses those companies.',
    number: { value: `${ofac50.listed} of ${ofac50.confirmed}`, label: `UK companies blocked through listed owners that a list lookup finds. LinkMap finds all ${ofac50.confirmed} and shows the chain behind each` },
    source: { script: 'scripts/ofac50.py', file: 'results/ofac50_counts.txt' },
  },
  {
    title: `OFAC and the UK disagree on ${scope.ofacOnly + scope.ukOnly} of ${scope.total} companies.`,
    body: 'OFAC adds up the stakes of every listed party. The UK test looks at one listed party at a time and has a separate test for control. On the same graph the two regimes often give different answers.',
    number: { value: `${scope.ofacOnly} / ${scope.both} / ${scope.ukOnly}`, label: `OFAC only, both and UK only, of ${scope.total} companies with a result under either, counting listed companies only` },
    source: { script: 'scripts/sanctions_verdicts.py', file: 'results/sanctions_verdict_counts.txt' },
  },
] satisfies Problem[];
