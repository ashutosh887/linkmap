import type { RouteMeta } from '@/lib/routes';

export type CountryCode = 'lv' | 'ee' | 'sk';

export type MemoHook = 'lvMemoFor' | 'eeMemoFor' | 'skMemoFor';

export interface CountryExample {
  number: string;
  name: string;
}

export interface CountryConfig {
  code: CountryCode;
  path: `/${CountryCode}`;
  country: string;
  adjective: string;
  register: string;
  numberLabel: string;
  numberWord: string;
  numberShape: string;
  sampleNumber: string;
  regcode: RegExp;
  examples: CountryExample[];
  storeFile: string;
  memoHook: MemoHook;
  home: RouteMeta;
  memoDescription: (label: string) => string;
  sourceNote: string;
}

const homeMeta = (path: string, adjective: string, crumb: string, numberLabel: string): RouteMeta => ({
  path,
  title: `Screen a${/^[AEIOU]/.test(adjective) ? 'n' : ''} ${adjective} company for OFAC, UK and EU sanctions | LinkMap`,
  description: `Compliance analysts type a${/^[AEIOU]/.test(adjective) ? 'n' : ''} ${adjective} ${numberLabel} or name and see shareholders through every chain and the OFAC, UK and EU answers, in the browser.`,
  image: '/og/screen.png',
  crumb,
});

export const LATVIA: CountryConfig = {
  code: 'lv',
  path: '/lv',
  country: 'Latvia',
  adjective: 'Latvian',
  register: 'Latvia, Register of Enterprises',
  numberLabel: 'Registration number',
  numberWord: 'registration number',
  numberShape: 'Latvian registration numbers have 11 digits',
  sampleNumber: '40103836713',
  regcode: /^\d{11}$/,
  examples: [
    { number: '40103836713', name: 'SIA "SAHIN" (owned by an OFAC-listed company)' },
    { number: '40103486373', name: '"LEGAL INTELLIGENCE GROUP" SIA (owner matches a listed name)' },
    { number: '40103552058', name: 'SIA "TransBaltic OIL" (owner shares a name with a UK-listed company)' },
  ],
  storeFile: 'linkmap-lv.rl',
  memoHook: 'lvMemoFor',
  home: homeMeta('/lv', 'Latvian', 'Latvia', 'registration number'),
  memoDescription: (label) => `Who owns ${label}, a Latvian company, through every chain, and whether the OFAC 50% rule or the UK or EU test reaches it. For compliance analysts.`,
  sourceNote: 'A screening lead, not legal advice. Shareholders and percentages come from the Latvian Register of Enterprises open data (data.gov.lv, CC0), snapshot 1 Dec 2026. Birth data in the register is a masked code, so person matches against lists are name leads unless a birth month agrees.',
};

export const ESTONIA: CountryConfig = {
  code: 'ee',
  path: '/ee',
  country: 'Estonia',
  adjective: 'Estonian',
  register: 'Estonia, e-Business Register',
  numberLabel: 'Registry code',
  numberWord: 'registry code',
  numberShape: 'Estonian registry codes have 8 digits',
  sampleNumber: '14720672',
  regcode: /^\d{8}$/,
  examples: [
    { number: '14720672', name: 'Virmavia OÜ (on the UK list by its registry code)' },
    { number: '16125592', name: 'Funderbeam SPV Holding OÜ (held 100% by a UK company)' },
    { number: '12417834', name: 'Bolt Technology OÜ (87 foreign corporate shareholders)' },
  ],
  storeFile: 'linkmap-ee.rl',
  memoHook: 'eeMemoFor',
  home: homeMeta('/ee', 'Estonian', 'Estonia', 'registry code'),
  memoDescription: (label) => `Who owns ${label}, an Estonian company, through every chain, and whether the OFAC 50% rule or the UK or EU test reaches it. For compliance analysts.`,
  sourceNote: 'A screening lead, not legal advice. Shareholders and their stated percentages come from the Estonian e-Business Register open data (CC BY 4.0, Registrite ja Infosüsteemide Keskus), files of 3 Dec 2026. The open files carry no birth dates, so every match of a person against a list is a name-only lead.',
};

export const SLOVAKIA: CountryConfig = {
  code: 'sk',
  path: '/sk',
  country: 'Slovakia',
  adjective: 'Slovak',
  register: 'Slovakia, Register of Legal Entities',
  numberLabel: 'IČO',
  numberWord: 'IČO',
  numberShape: 'Slovak IČO numbers have 8 digits',
  sampleNumber: '45946892',
  regcode: /^\d{8}$/,
  examples: [
    { number: '45946892', name: 'Hotel Holding s.r.o. (on the OFAC list by its IČO)' },
    { number: '50878352', name: 'edere.M, s.r.o. (owner shares an OFAC-listed person\'s name, partly through a company)' },
    { number: '46384227', name: 'European Trading Company s. r. o. (owner shares a name with an EU-listed company)' },
  ],
  storeFile: 'linkmap-sk.rl',
  memoHook: 'skMemoFor',
  home: homeMeta('/sk', 'Slovak', 'Slovakia', 'IČO'),
  memoDescription: (label) => `Who owns ${label}, a Slovak company, through every chain, and whether the OFAC 50% rule or the UK or EU test reaches it. For compliance analysts.`,
  sourceNote: 'A screening lead, not legal advice. Shareholders come from the Slovak Register of Legal Entities (RPO) bulk export (CC BY 4.0), snapshot of 7 Nov 2026 with daily changes to 3 Dec 2026. The register states each member\'s deposit, not a share. The percentages here are deposit shares, which stand in for ownership unless the articles say otherwise. The file has no birth dates and no beneficial owners, so every match of a person against a list is a name-only lead.',
};

export const countryMeta = (config: CountryConfig, regcode: string | undefined, name?: string | null): RouteMeta =>
  regcode
    ? {
      ...config.home,
      path: `${config.path}/${regcode}`,
      title: `${name ?? `Company ${regcode}`} (${regcode}) screening memo | LinkMap`.slice(0, 80),
      description: config.memoDescription(`${name ?? regcode} (${regcode})`),
    }
    : config.home;
