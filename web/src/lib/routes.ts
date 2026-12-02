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

export const companyMeta = (number: string, name?: string | null): RouteMeta => ({
  path: `/screen/${number}`,
  title: `${name ?? `Company ${number}`} (${number}): ownership and sanctions screening | LinkMap`,
  description: `Who owns ${name ?? `company ${number}`} through chains of companies, and whether the OFAC 50 Percent Rule or the UK owned-or-controlled test reaches it.`,
});
