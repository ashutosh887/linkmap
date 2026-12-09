import { MEMO_STATEMENTS } from '@/engine/markdown';
import { SOURCES, STATEMENTS } from '@/engine/memo';
import type { Memo, StoreInfo } from '@/engine/types';
import type { Rulings } from './rulingModel';

export const MEMO_JSON_FORMAT = 'linkmap-memo/1';

export function buildMemoJson(memo: Memo, rulings: Rulings, info: StoreInfo, link: string) {
  const record = {
    format: MEMO_JSON_FORMAT,
    disclaimer: 'Not legal advice. LinkMap gives a compliance analyst leads to review, and you can re-run every line.',
    link,
    store: { path: info.path, sha256: info.sha256, snapshot_date: info.snapshot_date },
    company: { number: memo.number, name: memo.company?.name ?? null, status: memo.company?.status ?? null },
    rulings: {
      ofac: { word: rulings.ofac.word, status: rulings.ofac.description.status, caveat: rulings.ofac.caveat },
      uk: { word: rulings.uk.word, status: rulings.uk.description.status, caveat: rulings.uk.caveat },
      eu: { word: rulings.eu.word, status: rulings.eu.loaded ? rulings.eu.description.status : 'not loaded', caveat: rulings.eu.caveat },
      un: { word: rulings.un.word, status: 'not loaded', caveat: rulings.un.description.headline },
      summary: rulings.summary,
      findings: rulings.finding,
    },
    incomplete: memo.incomplete,
    owners: memo.owners.map((owner) => ({
      id: owner.ownerId, name: owner.name, type: owner.type, lo_pct: owner.lo, hi_pct: owner.hi, verdict: owner.verdict, chains: owner.chains.map((chain) => chain),
      ofac_listings: owner.listings, uk_listings: owner.ukListings,
    })),
    one_designation_away: memo.oneAway,
    ofac_50: memo.ofac,
    uk_owned_or_controlled: memo.uk,
    eu_owned_or_controlled: memo.eu,
    regimes_loaded: memo.regimesLoaded,
    declared_parents: memo.declaredParents,
    control_paths: memo.controls.map(({ rel_id: _, ...control }) => control),
    psc_flags: memo.flags,
    ownership_loops: memo.loops,
    owners_on_designation_date: memo.onDesignationDate,
    statements: MEMO_STATEMENTS.map((name) => ({ name, source: SOURCES[name], text: STATEMENTS[name], params: { number: memo.number } })),
  };
  return `${JSON.stringify(record, null, 2)}\n`;
}
