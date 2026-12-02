import { examples as examplesContent } from '../content/examples';

export const ORIGIN = 'https://trylinkmap.vercel.app';

export interface RouteMeta {
  path: string;
  title: string;
  description: string;
}

export const ROUTES = {
  home: {
    path: '/',
    title: 'LinkMap: who owns a UK company, and do US or UK sanctions reach it?',
    description: 'A screening memo for any of 1,011,235 UK companies: beneficial owners through chains of companies, the OFAC 50 Percent Rule and the UK owned-or-controlled test, on one graph. Runs in your browser on Relate.',
  },
  screen: {
    path: '/screen',
    title: 'Screen a UK company for sanctions ownership | LinkMap',
    description: 'Enter a Companies House number or name. LinkMap traces owners through chains, rules on the OFAC 50% rule and the UK OFSI test, and gives a downloadable memo with every Cypher statement.',
  },
  portfolio: {
    path: '/portfolio',
    title: 'Screen a portfolio of UK companies for sanctions ownership | LinkMap',
    description: 'Paste or drop up to 500 Companies House numbers. Each gets the OFAC 50% and UK owned-or-controlled ruling, register flags and ownership loops, in your browser. Nothing is uploaded. Download a Markdown or CSV report.',
  },
  whatIf: {
    path: '/what-if',
    title: 'What if one party were designated? Top 200 by companies blocked | LinkMap',
    description: 'For each owner in the UK PSC register, how many companies the OFAC 50 Percent Rule would newly block if that one party were designated. Found in a rolled-back Relate transaction, checked 8 of 8 and 9 of 9 against live pages.',
  },
  howItWorks: {
    path: '/how-it-works',
    title: 'How LinkMap works: Relate, Cypher and the ownership graph | LinkMap',
    description: 'How the UK PSC register and the OFAC and UK sanctions lists become one Relate graph: chains with share bands, two sanctions tests, person matching by birth month, and the CLI, WASM, MCP and Bolt surfaces.',
  },
  results: {
    path: '/results',
    title: 'Measured results, each with its script | LinkMap',
    description: 'Every number behind LinkMap with the script that produced it and its output file: list lookup finds 3 of 28 blocked companies, 158 of 500 hold-out declarations recovered, 4.9 ms memos.',
  },
} satisfies Record<string, RouteMeta>;

export type RouteKey = keyof typeof ROUTES;

export const NOT_FOUND_TITLE = 'Page not found | LinkMap';
export const NOT_FOUND_DESCRIPTION = 'No page exists at this address. LinkMap has a landing page, a company screening page, a portfolio screening page, a what-if page, a how-it-works page and a results page.';

export const exampleFor = (number: string) => examplesContent.find((example) => example.number === number);

export const companyMeta = (number: string, name?: string | null): RouteMeta => {
  const example = exampleFor(number);
  const label = example?.name ?? name ?? `Company ${number}`;
  return {
    path: `/screen/${number}`,
    title: `${label} (${number}): screening memo | LinkMap`,
    description: example
      ? `${label} (${number}), ${example.chip.toLowerCase()}. ${example.story}`
      : `Who owns ${label} (${number}) through chains of companies, and whether the OFAC 50 Percent Rule or the UK owned-or-controlled test reaches it.`,
  };
};
