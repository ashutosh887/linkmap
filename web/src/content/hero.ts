import type { Hero } from './types';
import { fourRegisters, ofac50 } from './measured';

export const hero = {
  title: 'Check if sanctions block a company through its owners.',
  lede: `Follow every ownership chain on the UK, Latvian, Estonian and Slovak registers to the people at the top. Elsewhere, a company with an LEI is checked through the parents it declares to GLEIF, without percentages. ${ofac50.unlisted} of the ${ofac50.confirmed} UK companies blocked under the US 50% rule are on no list. Across all four registers the same rule blocks ${fourRegisters.confirmed}.`,
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Try a real company',
} satisfies Hero;
