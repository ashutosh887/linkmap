import { describeEu, describeOfac, describeUk, designationView, euView, ofacView, ukView, UN_NOT_LOADED, type Description, type Status } from '@/engine/verdicts';
import { incompleteCount, ownerUnknownFlags } from '@/engine/incomplete';
import { INCOMPLETE_DEPTH } from '@/engine/depth';
import { band, keepDate } from '@/lib/format';
import type { IncompleteBranch, IncompleteView, Memo } from '@/engine/types';
import { formatCompanyName } from '@/lib/companyName';
import { OFAC_WORDS, UK_WORDS } from './helpers';

const NOT_LOADED_WORD = 'Not loaded';
import type { StampTone } from '@/components/Pill';

export interface Ruling {
  word: string;
  short: string;
  description: Description;
  caveat: string | null;
  loaded: boolean;
}

export interface Rulings {
  ofac: Ruling;
  uk: Ruling;
  eu: Ruling;
  un: Ruling;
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
      if (party.lead) {
        const holder = owner.name === party.party ? 'It' : formatCompanyName(owner.name);
        const after = owner.ceasedOn ? `; the stake ended ${keepDate(owner.ceasedOn)}` : ' and still holds it';
        lines.push(`A lead, not a designation: ${formatCompanyName(party.party)} shares a name with the UK list entry ${party.designation} (${party.strengthWords}). ${holder} held ${band(owner.lo, owner.hi)} on that entry's designation date (${keepDate(party.designatedOn)})${after}.`);
        continue;
      }
      const matched = `${formatCompanyName(party.party)}, ${party.strengthWords} to the UK list entry ${party.designation}`;
      const direct = owner.name === party.party;
      const held = `${direct ? matched + ',' : formatCompanyName(owner.name)} held ${band(owner.lo, owner.hi)} on the designation date (${keepDate(party.designatedOn)})`;
      const above = direct ? '' : ` Above it is ${matched}.`;
      if (!owner.ceasedOn) {
        lines.push(`${held} and still holds it.${above}`);
        continue;
      }
      const days = daysBetween(party.designatedOn, owner.ceasedOn);
      if (days == null) continue;
      divestments += 1;
      const timing = days === 0 ? 'on the same day' : days > 0 ? `${plural(days, 'day')} later` : `${plural(-days, 'day')} earlier`;
      lines.push(`${held}; the stake ended ${timing}.${above}${days >= 0 ? ' Divestment to review.' : ''}`);
    }
  }
  return { lines, divestments };
}

const stopReason = (branch: IncompleteBranch): string => {
  if (branch.beyondCap) return `where the chain runs on past the ${INCOMPLETE_DEPTH}-hop limit of the screen`;
  if (branch.external) return 'which is outside the UK register data, so its owners are unknown';
  if (ownerUnknownFlags(branch.flagTypes).length) return 'whose owner the register lists as unknown';
  if (branch.flagTypes.length) return 'whose register entry names no owner above it';
  if (branch.controlled) return 'which has only a control record above it and no recorded stake';
  return 'which has no ownership record';
};

const ROOT_REASON: Record<NonNullable<IncompleteView['rootGap']>, string> = {
  no_record: 'the register records no owner for this company and gives no reason',
  control_only: 'this company has only a control record and no recorded stake',
  owner_unknown_statement: "the register says this company's owner is unknown",
};

export function incompleteReason(view: IncompleteView): string | null {
  const nearest = [...view.branches].sort((left, right) => left.hops - right.hops)[0];
  const first = view.rootGap
    ? ROOT_REASON[view.rootGap]
    : nearest ? `the screen stops at ${formatCompanyName(nearest.ownerName || nearest.ownerId)}, ${plural(nearest.hops, 'hop')} up, ${stopReason(nearest)}` : null;
  if (!first) return null;
  const more = incompleteCount(view) - 1;
  return `Incomplete because ${first}.${more ? ` The ruling lists ${more} more place${more === 1 ? '' : 's'} where it stops.` : ''}`;
}

export function rulingsOf(memo: Memo): Rulings {
  const ofac = ofacView(memo.ofac);
  const uk = ukView(memo.uk);
  const listed = memo.directListings.length > 0;
  const designated = memo.directUkListings.length > 0;
  const ofacText = describeOfac(ofac, listed);
  const ukText = describeUk(uk, ofac, designated);
  const eu = euView(memo.eu);
  const euText = describeEu(eu);
  const { lines: finding, divestments } = designationFindings(memo);
  const incomplete = incompleteCount(memo.incomplete) > 0;
  const statuses = [ofacText.status, ukText.status, ...(memo.regimesLoaded.eu ? [euText.status] : [])];
  const allClear = statuses.every((status) => status === 'ok');
  const summary = allClear
    ? divestments > 0 ? 'No listed owner in this snapshot, but a designated owner left after designation'
      : incomplete ? 'No regime finds a listed owner among the owners the screen could see'
      : 'No regime finds a listed owner'
    : statuses.every((status) => status === statuses[0]) ? 'The regimes reach the same answer' : 'The regimes disagree';
  const caveat = 'Not a full clearance. The screen did not reach every owner.';
  const rule = (status: Description, seenWord: string, word: string): Ruling => {
    const unfinished = incomplete && status.status === 'ok';
    return {
      word: unfinished ? seenWord : word,
      short: word,
      description: unfinished ? { ...status, status: 'possible' } : status,
      caveat: unfinished ? caveat : null,
      loaded: true,
    };
  };
  const notLoaded = (headline: string): Ruling => ({
    word: NOT_LOADED_WORD, short: NOT_LOADED_WORD, caveat: null, loaded: false,
    description: { status: 'ok', values: { verdict: 'not loaded' }, headline, blockers: [] },
  });
  return {
    ofac: rule(ofacText, 'Not blocked in what the screen could see', ofac ? OFAC_WORDS[ofac.verdict] : listed ? 'Listed directly' : 'Not blocked'),
    uk: rule(ukText, 'Not owned or controlled in what the screen could see', uk ? UK_WORDS[uk.verdict] : designated ? 'Designated directly' : 'Not owned or controlled'),
    eu: memo.regimesLoaded.eu
      ? rule(euText, 'Not owned or controlled in what the screen could see', eu ? UK_WORDS[eu.verdict] : 'Not owned or controlled')
      : notLoaded('The EU list is not loaded in this store; run scripts/expand_store.sh.'),
    un: notLoaded(UN_NOT_LOADED),
    summary,
    finding,
  };
}
