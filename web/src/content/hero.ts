import type { Hero } from './types';
import { ofac50 } from './measured';

export const hero = {
  title: `A list lookup shows compliance analysts ${ofac50.listed} of ${ofac50.confirmed} blocked UK companies. LinkMap shows all ${ofac50.confirmed}.`,
  lede: `The OFAC 50% rule blocks a company that listed parties own 50% or more of, even when no list names it. Counting listed companies only, ${ofac50.unlisted} of the ${ofac50.confirmed} blocked UK companies appear on no list. LinkMap finds them by following the Companies House register up through owning companies. The same graph gives the UK and EU owned or controlled verdicts, and each line of the screening memo is a Cypher statement you can run again.`,
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Or open an example',
} satisfies Hero;
