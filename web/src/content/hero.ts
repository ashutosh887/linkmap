import type { Hero } from './types';
import { fourRegisters, ofac50 } from './measured';

export const hero = {
  title: 'Check if sanctions block a company through its owners.',
  lede: `For compliance analysts. LinkMap follows every ownership chain on the UK, Latvian, Estonian and Slovak registers up to the people at the top. Elsewhere it checks a company with an LEI through the parents it declares to GLEIF, without percentages. The US 50% rule blocks ${ofac50.confirmed} UK companies, and ${ofac50.unlisted} of them are on no list. Across all four registers the same rule blocks ${fourRegisters.confirmed}.`,
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Try a real company',
} satisfies Hero;
