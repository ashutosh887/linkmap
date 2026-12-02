import type { Problem } from './types';

export const problems = [
  {
    title: 'The register shows only the immediate parent',
    body: 'For many companies the only owner on the Companies House page is another company. The people behind it sit further up the chain, and the page does not show them.',
    number: { value: '124,042 of 460,100', label: 'companies whose register page names no person, where LinkMap names a person holding 25% or more (confirmed)' },
    source: { script: 'scripts/usefulness.py', file: 'results/usefulness.txt' },
  },
  {
    title: 'Sanctions lists name parties, not the companies they own',
    body: 'The US 50% rule blocks a company owned 50% or more in aggregate by blocked parties, whether or not any list names it. A lookup against the lists does not find those companies.',
    number: { value: '3 of 28', label: 'companies blocked through company blockers that a list lookup finds. LinkMap finds all 28, each with its chain' },
    source: { script: 'scripts/ofac50.py', file: 'results/ofac50_counts.txt' },
  },
  {
    title: 'The US and UK rules give different answers',
    body: 'OFAC adds up the stakes of several blocked parties. The UK test looks at one designated person at a time, with a separate limb for control.',
    number: { value: '25 / 3 / 4', label: 'of 42 companies with a verdict using company blockers: OFAC only, both, UK only' },
    source: { script: 'scripts/sanctions_verdicts.py', file: 'results/sanctions_verdict_counts.txt' },
  },
] satisfies Problem[];
