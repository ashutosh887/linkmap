import type { Hero } from './types';
import { ofac50 } from './measured';

export const hero = {
  title: 'Check if sanctions block a UK company through its owners.',
  lede: `For compliance analysts: LinkMap follows each ownership chain on the UK register to the people at the top. ${ofac50.confirmed} companies are blocked under the US 50% rule, and ${ofac50.unlisted} of them are on no list.`,
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Try a real company',
} satisfies Hero;
