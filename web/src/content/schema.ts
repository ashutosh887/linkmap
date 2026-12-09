import type { SchemaCount, StoreFacts } from './types';
import identity from '../../../facts/identity.json';
import { formatInteger, graphCounts, schemaCountsMeasured, store } from './measured';
import { RELATE_WASM_VERSION } from '../lib/relateVersion';

const nodes = schemaCountsMeasured.nodes;
const relationships = schemaCountsMeasured.relationships;
const counted = (table: Record<string, number>, name: string): number => {
  const value = table[name];
  if (value === undefined) throw new Error(`results/schema_counts.json has no count for ${name}`);
  return value;
};

export const schemaCounts = [
  { name: 'Company', kind: 'node', count: counted(nodes, 'Company'), description: `A UK company or a legal-person owner. Of these, ${formatInteger(graphCounts.external)} are external, meaning not a register filer in the store, and ${formatInteger(graphCounts.unnamed)} have no name in BasicCompanyData.` },
  { name: 'Person', kind: 'node', count: counted(nodes, 'Person'), description: 'A natural person with significant control. The store identifies a person by normalised name plus birth year and month.' },
  { name: 'Sanctioned', kind: 'node', count: counted(nodes, 'Sanctioned'), description: 'An entry on the OFAC SDN list.' },
  { name: 'UKDesignated', kind: 'node', count: counted(nodes, 'UKDesignated'), description: 'An entry on the UK Sanctions List, with its designated_on date.' },
  { name: 'EUDesignated', kind: 'node', count: counted(nodes, 'EUDesignated'), description: 'An entry on the EU consolidated financial sanctions list, with its programme and listing date.' },
  { name: 'LegalEntity', kind: 'node', count: counted(nodes, 'LegalEntity'), description: 'A GLEIF LEI record: a UK company with a declared parent, or that parent. CC0.' },
  { name: 'ListedName', kind: 'node', count: counted(nodes, 'ListedName'), description: 'One per name or alias of a listed individual, with a 128-dimension vector and the list dates of birth. Vector SEARCH reads it.' },
  { name: 'Flag', kind: 'node', count: counted(nodes, 'Flag'), description: 'A register statement, super-secure record or exemption. The type is the source string.' },
  { name: 'OWNS', kind: 'relationship', count: counted(relationships, 'OWNS'), description: 'A stake with a published band, stored as shares_lo and shares_hi.' },
  { name: 'CONTROLS', kind: 'relationship', count: counted(relationships, 'CONTROLS'), description: 'Control without a stake: right to appoint directors, significant influence, voting rights.' },
  { name: 'OWNED', kind: 'relationship', count: counted(relationships, 'OWNED'), description: 'A ceased stake with notified_on and ceased_on, kept for companies tied to a listed party.' },
  { name: 'HAS_FLAG', kind: 'relationship', count: counted(relationships, 'HAS_FLAG'), description: 'Links a company to a current register flag, with since and until dates.' },
  { name: 'LISTED_AS', kind: 'relationship', count: counted(relationships, 'LISTED_AS'), description: 'Links a company or person to an OFAC entry, with exact_id and match_strength.' },
  { name: 'UK_LISTED_AS', kind: 'relationship', count: counted(relationships, 'UK_LISTED_AS'), description: 'Links a company or person to a UK Sanctions List entry.' },
  { name: 'EU_LISTED_AS', kind: 'relationship', count: counted(relationships, 'EU_LISTED_AS'), description: 'Links a company or person to an EU list entry, with country_conflict for name matches whose addresses are all outside the UK.' },
  { name: 'HAS_LEI', kind: 'relationship', count: counted(relationships, 'HAS_LEI'), description: 'Links a company to its GLEIF LEI record, joined by company number.' },
  { name: 'CONSOLIDATES', kind: 'relationship', count: counted(relationships, 'CONSOLIDATES'), description: 'A GLEIF direct or ultimate accounting parent, with in_psc_chain saying whether the PSC register shows it too. The memo shows it as a control path, never a share.' },
] satisfies SchemaCount[];

export const storeFacts = {
  name: 'linkmap.rl',
  url: identity.store_url,
  mode: 'Single file, opened read-only',
  bytes: store.bytes,
  sizeLabel: store.sizeLabel,
  sha256: store.sha256,
  where: 'Repo root, downloaded by ./setup.sh, which checks its sha256',
  snapshot: store.snapshot,
  relateVersion: `@relate/relate-wasm ${RELATE_WASM_VERSION} in the page`,
  note: 'Clone the repo and run ./setup.sh. It downloads the whole graph as one file and checks it against results/store_info.json. You need no server and no credentials, and no company name leaves your machine.',
} satisfies StoreFacts;
