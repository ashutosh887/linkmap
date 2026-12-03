import type { Hero } from './types';
import { ofac50 } from './measured';

export const hero = {
  title: `A list lookup finds ${ofac50.listed} of ${ofac50.confirmed} blocked UK companies. LinkMap finds ${ofac50.confirmed}.`,
  lede: `The OFAC 50% rule blocks a company that listed parties own 50% or more of, even when no list names it. ${ofac50.unlisted} of the ${ofac50.confirmed} blocked UK companies are on no list. LinkMap follows the Companies House register up through owning companies to find them, and every line of the memo is a Cypher statement you can rerun.`,
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Or open an example',
} satisfies Hero;
