import type { SchemaCount, StoreFacts } from './types';

export const schemaCounts = [
  { name: 'Company', kind: 'node', count: 1011235, description: 'A UK company or a legal-person owner. 288,422 are external (not a register filer in the store) and 201,955 have no name in BasicCompanyData.' },
  { name: 'Person', kind: 'node', count: 328129, description: 'A natural person with significant control. Identity is a normalised name plus birth year and month.' },
  { name: 'Sanctioned', kind: 'node', count: 17717, description: 'An entry on the OFAC SDN list.' },
  { name: 'UKDesignated', kind: 'node', count: 5764, description: 'An entry on the UK Sanctions List, with its designated_on date.' },
  { name: 'ListedName', kind: 'node', count: 25931, description: 'One per name or alias of a listed individual, with a 128-dimension vector and the list dates of birth. Used by vector SEARCH.' },
  { name: 'Flag', kind: 'node', count: 28, description: 'A register statement, super-secure record or exemption. The type is the source string.' },
  { name: 'OWNS', kind: 'relationship', count: 1028575, description: 'A stake with a published band, stored as shares_lo and shares_hi.' },
  { name: 'CONTROLS', kind: 'relationship', count: 175439, description: 'Control without a stake: right to appoint directors, significant influence, voting rights.' },
  { name: 'OWNED', kind: 'relationship', count: 652, description: 'A ceased stake with notified_on and ceased_on, kept for companies tied to a listed party.' },
  { name: 'HAS_FLAG', kind: 'relationship', count: 23617, description: 'Links a company to a current register flag, with since and until dates.' },
  { name: 'LISTED_AS', kind: 'relationship', count: 136, description: 'Links a company or person to an OFAC entry, with exact_id and match_strength.' },
  { name: 'UK_LISTED_AS', kind: 'relationship', count: 74, description: 'Links a company or person to a UK Sanctions List entry.' },
] satisfies SchemaCount[];

export const storeFacts = {
  file: 'linkmap.rl',
  mode: 'Single file, opened read-only',
  bytes: 92684288,
  sizeLabel: '92.7 MB',
  sha256: '4ecc7b768957394fc8f88fbd6fa33ad7b0c4785b82d0b06e9989d86e747e84b8',
  committedAt: 'Repo root, commit 3b537be',
  snapshot: '2026-12-01',
  relateVersion: 'Relate v1.5.0',
  note: 'Cloning the repo gives the whole graph. No server, no credentials, and no company name leaves the machine.',
} satisfies StoreFacts;
