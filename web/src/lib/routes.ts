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
    title: 'LinkMap: who owns a company, and do sanctions reach it',
    description: 'Owners through chains on the UK, Latvia, Estonia and Slovakia registers, with OFAC 50%, UK and EU verdicts. Elsewhere: an LEI\'s declared parents only.',
    image: '/og/home.png',
    crumb: 'Home',
  },
  screen: {
    path: '/screen',
    title: 'Screen a UK company for OFAC, UK and EU sanctions | LinkMap',
    description: 'For compliance analysts: enter a Companies House number or name to see owners through chains, the OFAC, UK and EU verdicts, and the Cypher behind each line.',
    image: '/og/screen.png',
    crumb: 'Screen a company',
  },
  portfolio: {
    path: '/portfolio',
    title: 'Screen a list of UK companies for sanctions | LinkMap',
    description: 'For compliance analysts with a client list: paste Companies House numbers for OFAC 50% and UK verdicts, register flags and loops. Nothing leaves the browser.',
    image: '/og/portfolio.png',
    crumb: 'Screen a portfolio',
  },
  whatIf: {
    path: '/what-if',
    title: 'What if one owner were designated? | LinkMap',
    description: 'For analysts and Neo4j judges: owners ranked by how many companies one designation would newly block under the OFAC 50% rule, each a rolled-back transaction.',
    image: '/og/what-if.png',
    crumb: 'What if',
  },
  howItWorks: {
    path: '/how-it-works',
    title: 'How LinkMap screens ownership with Relate and Cypher',
    description: 'For Neo4j judges and analysts: how the PSC register, GLEIF and the OFAC, UK, EU and UN lists become one Relate store, how the tests run, and how to open it.',
    image: '/og/how-it-works.png',
    crumb: 'How it works',
  },
  results: {
    path: '/results',
    title: 'LinkMap results: each number with its script',
    description: 'Every LinkMap number with the script that prints it and its output: OFAC 50% counts, page-CLI parity, a mutation test, the same walk in SQL, Relate plans.',
    image: '/og/results.png',
    crumb: 'Results',
  },
  cases: {
    path: '/cases',
    title: 'Cases: companies a list lookup misses | LinkMap',
    description: 'Real UK and Latvian companies where a list lookup or a register page gives the wrong answer, each with its live memo and the results file behind every number.',
    image: '/og/results.png',
    crumb: 'Cases',
  },
  judges: {
    path: '/judges',
    title: 'For judges: LinkMap against the rubric, with evidence',
    description: 'For Relate judges: each rubric line with its evidence, from Relate plans and set-aside to a mutation test, SQL and a CI gate, then a 60-second memo walk.',
    image: '/og/results.png',
    crumb: 'For judges',
  },
} satisfies Record<string, RouteMeta>;

export type RouteKey = keyof typeof ROUTES;

export const NOT_FOUND_TITLE = 'Page not found | LinkMap';
export const NOT_FOUND_DESCRIPTION = 'No page exists at this address. A compliance analyst can screen one UK company or a portfolio here, or read how LinkMap works and what it measured.';

export const exampleFor = (number: string) => examplesContent.find((example) => example.number === number);

export const clip = (text: string, limit: number) => (text.length <= limit ? text : `${text.slice(0, text.lastIndexOf(' ', limit - 1))}…`);

export const companyMeta = (number: string, name?: string | null): RouteMeta => {
  const example = exampleFor(number);
  const label = example?.name ?? name ?? `Company ${number}`;
  const full = `${label} (${number}) screening memo | LinkMap`;
  return {
    path: `/screen/${number}`,
    title: full.length < 60 ? full : clip(`${label} (${number}) screening memo`, 59),
    description: example
      ? clip(`${example.chip}. ${example.story}`, 158)
      : clip(`For compliance analysts: who owns ${label} (${number}) through chains of companies, and whether the OFAC 50% rule or the UK or EU owned or controlled test reaches it.`, 158),
    image: example ? `/og/screen-${number}.png` : '/og/screen.png',
    crumb: label,
  };
};

