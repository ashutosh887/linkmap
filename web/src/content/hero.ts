import type { Hero } from './types';
import { ofac50 } from './measured';

export const hero = {
  title: `A list lookup finds ${ofac50.listed} of ${ofac50.confirmed} blocked UK companies. LinkMap finds ${ofac50.confirmed}.`,
  lede: `${ofac50.unlisted} of them are on no sanctions list. The listed party sits further up the ownership chain: a listed company, or a person whose name and birth month and year match a list entry. LinkMap follows the company register up that chain and shows the path that blocks each one.`,
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Try a real company',
} satisfies Hero;
