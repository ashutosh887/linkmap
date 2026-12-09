import statements from '../data/register_statements.json';
import { INCOMPLETE_DEPTH } from './depth';
import type { IncompleteBranch, IncompleteRow, IncompleteView, RootGap } from './types';

const NO_OWNER_STATEMENTS = new Set<string>(statements.noOwnerOrExempt);
const OWNER_UNKNOWN_STATEMENTS = new Set<string>(statements.ownerUnknown);

export const ownerUnknownFlags = (kinds: string[]): string[] => kinds.filter((kind) => OWNER_UNKNOWN_STATEMENTS.has(kind));

export function incompleteView(rows: IncompleteRow[], hasOwners: boolean, flagTypes: string[], hasControls: boolean): IncompleteView {
  const branches: IncompleteBranch[] = rows.map((row) => ({
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    external: Boolean(row.external),
    beyondCap: Boolean(row.beyond_cap),
    flagTypes: [...(row.flag_types ?? [])].sort(),
    controlled: Boolean(row.controlled),
    chains: row.chains,
    hops: row.hops,
  }));
  const rootFlagTypes = [...new Set(flagTypes.filter((kind) => OWNER_UNKNOWN_STATEMENTS.has(kind)))].sort();
  const explained = flagTypes.some((kind) => NO_OWNER_STATEMENTS.has(kind));
  let rootGap: RootGap | null = null;
  if (rootFlagTypes.length) rootGap = 'owner_unknown_statement';
  else if (!hasOwners && !branches.length && !explained) rootGap = hasControls ? 'control_only' : 'no_record';
  return { branches, rootGap, rootFlagTypes };
}

export const incompleteCount = (view: IncompleteView): number => view.branches.length + (view.rootGap ? 1 : 0);

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const statementWords = (kinds: string[]) => kinds.map((kind) => kind.replace(/-/g, ' ')).join(', ');

export const incompleteHeadline = (view: IncompleteView): string =>
  `INCOMPLETE: the screen stops at ${plural(incompleteCount(view), 'point')} where ownership is missing or unknown. A verdict of not blocked does not cover what sits behind`;

export const INCOMPLETE_ABSENT_NOTE = 'No INCOMPLETE label does not mean the ownership record is complete. It means the screen found no missing or unknown owner within its limits.';

export const incompleteRootLine = (view: IncompleteView): string => {
  if (view.rootGap === 'no_record') return 'this company: no owner is recorded and the register carries no statement about why';
  if (view.rootGap === 'control_only') return 'this company: no ownership stake is recorded, only a control record (see control paths), so its owners are not known';
  return `this company: the register says its owner is unknown or unconfirmed (${statementWords(view.rootFlagTypes)})`;
};

const branchReason = (branch: IncompleteBranch): string => {
  if (branch.beyondCap) return `the chain continues past the ${INCOMPLETE_DEPTH}-hop screening limit, so the owners above it were not screened`;
  if (branch.external) return 'outside the UK register data (foreign or unresolved)';
  const unknown = ownerUnknownFlags(branch.flagTypes);
  if (unknown.length) return `the register says its owner is unknown or unconfirmed (${statementWords(unknown)})`;
  if (branch.flagTypes.length) return `the register states ${statementWords(branch.flagTypes)}, and names no owner above it`;
  if (branch.controlled) return 'no ownership stake is recorded above it, only a control record';
  return 'no PSC record held for it';
};

export const incompleteBranchLine = (branch: IncompleteBranch): string =>
  `${branch.ownerName || branch.ownerId} (${branch.ownerId}): ${branchReason(branch)}; ${plural(branch.chains, 'chain')}, nearest at ${plural(branch.hops, 'hop')}`;
