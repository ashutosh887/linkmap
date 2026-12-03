import whatIf from '../data/what_if.json';
import { ofacView } from './verdicts';
import type { OfacRow, OneAwayParty, OneAwayRow } from './types';

const RANKS = new Map<string, number>(whatIf.rows.filter((row) => row.memo).map((row): [string, number] => [row.memo, row.rank]));

export function oneAwayView(rows: OneAwayRow[], ofac: OfacRow | null): OneAwayParty[] {
  if (ofacView(ofac)?.verdict === 'blocked') return [];
  return rows.map((row) => ({ ...row, what_if_rank: row.party_kind === 'Company' ? RANKS.get(row.party_id) ?? null : null }));
}

export function oneAwayOpen(parties: OneAwayParty[], ofac: OfacRow | null): boolean {
  return parties.length > 0 && ofacView(ofac)?.verdict === 'possibly blocked';
}
