import { examples as examplesContent } from '../content/examples';

export const ORIGIN = 'https://trylinkmap.vercel.app';

export interface RouteMeta {
  path: string;
  title: string;
  description: string;
  image?: string;
  crumb?: string;
}

export const ROUTES = {
  home: {
    path: '/',
    title: 'LinkMap: UK company ownership and sanctions screening',
    description: 'Free screening memo for any of 1,011,235 UK companies: owners through chains, the OFAC 50% rule and the UK and EU tests, on one Relate graph.',
    image: '/og/home.png',
    crumb: 'Home',
  },
  screen: {
    path: '/screen',
    title: 'Screen a UK company for sanctions ownership | LinkMap',
    description: 'Enter a Companies House number or name. Get owners through chains, the OFAC, UK and EU rulings, and a memo with every Cypher statement.',
    image: '/og/screen.png',
    crumb: 'Screen a company',
  },
  portfolio: {
    path: '/portfolio',
    title: 'Screen up to 500 UK companies at once | LinkMap',
    description: 'Paste up to 500 Companies House numbers for OFAC 50% and UK rulings, register flags and loops. Runs in your browser; nothing is uploaded.',
    image: '/og/portfolio.png',
    crumb: 'Screen a portfolio',
  },
  whatIf: {
    path: '/what-if',
    title: 'What if one owner were designated? | LinkMap',
    description: 'Owners ranked by how many UK companies the OFAC 50% rule would newly block if that one party were designated. Each case is a rolled-back transaction.',
    image: '/og/what-if.png',
    crumb: 'What if',
  },
  howItWorks: {
    path: '/how-it-works',
    title: 'How LinkMap works: Relate, Cypher and Neo4j | LinkMap',
    description: 'How the PSC register, GLEIF and the OFAC, UK and EU lists become one Relate graph, how the sanctions tests run, and how to open it in Neo4j or MCP.',
    image: '/og/how-it-works.png',
    crumb: 'How it works',
  },
  results: {
    path: '/results',
    title: 'Measured results, each with its script | LinkMap',
    description: 'Every LinkMap number with the script and output file behind it: a list lookup finds 3 of 28 blocked companies, 364 of 364 independent checks agree.',
    image: '/og/results.png',
    crumb: 'Results',
  },
} satisfies Record<string, RouteMeta>;

export type RouteKey = keyof typeof ROUTES;

export const NOT_FOUND_TITLE = 'Page not found | LinkMap';
export const NOT_FOUND_DESCRIPTION = 'No page exists at this address. LinkMap has a landing page, a company screening page, a portfolio screening page, a what-if page, a how-it-works page and a results page.';

export const exampleFor = (number: string) => examplesContent.find((example) => example.number === number);

const clip = (text: string, limit: number) => (text.length <= limit ? text : `${text.slice(0, text.lastIndexOf(' ', limit - 1))}…`);

export const companyMeta = (number: string, name?: string | null): RouteMeta => {
  const example = exampleFor(number);
  const label = example?.name ?? name ?? `Company ${number}`;
  const full = `${label} (${number}) screening memo | LinkMap`;
  return {
    path: `/screen/${number}`,
    title: full.length < 60 ? full : clip(`${label} (${number}) screening memo`, 59),
    description: example
      ? clip(`${example.chip}. ${example.story}`, 158)
      : clip(`Who owns ${label} (${number}) through chains of companies, and whether the OFAC 50 Percent Rule or the UK or EU owned-or-controlled test reaches it.`, 158),
    image: example ? `/og/screen-${number}.png` : '/og/screen.png',
    crumb: label,
  };
};
