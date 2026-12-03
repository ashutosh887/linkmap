import type { RouteMeta } from '@/lib/routes';

export const LV_REGCODE = /^\d{11}$/;

export const LV_EXAMPLES = [
  { number: '40103836713', name: 'SIA "SAHIN" (owned by an OFAC-listed company)' },
  { number: '40103486373', name: '"LEGAL INTELLIGENCE GROUP" SIA (owner matches a listed name)' },
  { number: '40103552058', name: 'SIA "TransBaltic OIL" (owner shares a name with a UK-listed company)' },
];

export const LV_HOME: RouteMeta = {
  path: '/lv',
  title: 'Screen a Latvian company for OFAC, UK and EU sanctions | LinkMap',
  description: 'For compliance analysts: enter a Latvian registration number or name to see shareholders through chains and the OFAC, UK and EU verdicts, run in your browser.',
  image: '/og/screen.png',
  crumb: 'Latvia',
};

export const lvMeta = (regcode: string | undefined, name?: string | null): RouteMeta =>
  regcode
    ? {
      ...LV_HOME,
      path: `/lv/${regcode}`,
      title: `${name ?? `Company ${regcode}`} (${regcode}) screening memo | LinkMap`.slice(0, 80),
      description: `For compliance analysts: who owns ${name ?? regcode} (${regcode}), a Latvian company, through chains, and whether the OFAC 50% rule or the UK or EU test reaches it.`,
    }
    : LV_HOME;
