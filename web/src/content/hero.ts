import type { Hero } from './types';

export const hero = {
  title: 'A screening memo for any UK company: who really owns it, and whether US or UK sanctions reach it.',
  lede: 'LinkMap follows the Companies House ownership register up through chains of companies, then applies the US OFAC 50% rule and the UK owned-or-controlled test to the same graph. It runs on Relate, and every line of the memo is a Cypher statement you can run again.',
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Or start from an example',
} satisfies Hero;
