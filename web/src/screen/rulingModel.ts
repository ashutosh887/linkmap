import { describeOfac, describeUk, designationView, ofacView, ukView, type Description, type Status } from '@/engine/verdicts';
import { incompleteCount } from '@/engine/incomplete';
import { band, keepDate } from '@/lib/format';
import type { Memo } from '@/engine/types';
import { OFAC_WORDS, UK_WORDS } from './helpers';
import type { StampTone } from '@/components/Stamp';

export interface Ruling {
  word: string;
  short: string;
  description: Description;
  caveat: string | null;
}

export interface Rulings {
  ofac: Ruling;
  uk: Ruling;
  summary: string;
  finding: string[];
}

export const toneOf = (status: Status): StampTone => (status === 'blocked' ? 'blocked' : status === 'possible' ? 'possible' : 'clear');

const DAY_MS = 86_400_000;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const daysBetween = (from: string, to: string): number | null => {
  const span = (Date.parse(to) - Date.parse(from)) / DAY_MS;
  return Number.isFinite(span) ? Math.round(span) : null;
};

export function designationFindings(memo: Memo): { lines: string[]; divestments: number } {
  const lines: string[] = [];
  let divestments = 0;
  for (const party of designationView(memo.onDesignationDate)) {
    for (const owner of party.owners) {
      if (owner.lo == null || owner.hi == null) continue;
      const holder = owner.name === party.party ? 'A UK-designated owner' : `An owner of the UK-designated ${party.party}`;
      const held = `${holder} held ${band(owner.lo, owner.hi)} on the designation date (${keepDate(party.designatedOn)})`;
      if (!owner.ceasedOn) {
        lines.push(`${held} and still holds it.`);
        continue;
      }
      const days = daysBetween(party.designatedOn, owner.ceasedOn);
      if (days == null) continue;
      divestments += 1;
      const timing = days === 0 ? 'on the same day' : days > 0 ? `${plural(days, 'day')} later` : `${plural(-days, 'day')} earlier`;
      lines.push(`${held}; the stake ended ${timing}.${days >= 0 ? ' Divestment to review.' : ''}`);
    }
  }
  return { lines, divestments };
}

export function rulingsOf(memo: Memo): Rulings {
  const ofac = ofacView(memo.ofac);
  const uk = ukView(memo.uk);
  const listed = memo.directListings.length > 0;
  const designated = memo.directUkListings.length > 0;
  const ofacText = describeOfac(ofac, listed);
  const ukText = describeUk(uk, ofac, designated);
  const { lines: finding, divestments } = designationFindings(memo);
  const incomplete = incompleteCount(memo.incomplete) > 0;
  const bothClear = ofacText.status === 'ok' && ukText.status === 'ok';
  const summary = bothClear
    ? divestments > 0 ? 'No listed owner in this snapshot, but a designated owner left after designation'
      : incomplete ? 'Neither law finds a listed owner among the owners the screen could see'
      : 'Neither law finds a listed owner'
    : ofacText.status === ukText.status ? 'Both laws reach the same answer' : 'The two laws disagree';
  const caveat = 'Not a full clearance: the screen did not reach every owner.';
  const rule = (status: Description, seenWord: string, word: string): Ruling => {
    const unfinished = incomplete && status.status === 'ok';
    return {
      word: unfinished ? seenWord : word,
      short: word,
      description: unfinished ? { ...status, status: 'possible' } : status,
      caveat: unfinished ? caveat : null,
    };
  };
  return {
    ofac: rule(ofacText, 'Not blocked in what the screen could see', ofac ? OFAC_WORDS[ofac.verdict] : listed ? 'Listed directly' : 'Not blocked'),
    uk: rule(ukText, 'Not owned or controlled in what the screen could see', uk ? UK_WORDS[uk.verdict] : designated ? 'Designated directly' : 'Not owned or controlled'),
    summary,
    finding,
  };
}
