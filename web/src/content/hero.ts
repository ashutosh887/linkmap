import type { Hero } from './types';

export const hero = {
  title: 'See who really owns a UK company, and whether sanctions reach it.',
  lede: 'LinkMap follows the Companies House register up through chains of owning companies, then applies the US 50% rule and the UK and EU owned-or-controlled tests to the same graph. Every line of the memo is a Cypher query you can run again.',
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Or start from an example',
} satisfies Hero;
