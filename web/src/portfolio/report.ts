import { ORIGIN } from '@/lib/routes';
import { site } from '@/content';
import { UN_NOT_LOADED } from '@/engine/verdicts';
import type { StoreInfo } from '@/engine/types';
import { describeMove, describeOwner, diffTotal, type RunDiff, type StatusChange } from './memory';
import type { PortfolioProgress, PortfolioRow } from './screenPortfolio';
import { MATCH_ORDER, matchSummary, type NameMatch } from './matchNames';

export type RiskLevel = 'hit' | 'review' | 'incomplete' | 'clear' | 'missing';

export const riskOf = (row: PortfolioRow): RiskLevel => {
  if (!row.found) return 'missing';
  if (row.ofac === 'blocked' || row.uk === 'owned or controlled' || row.eu === 'owned or controlled' || row.listedOfac || row.listedUk || row.listedEu) return 'hit';
  if (row.ofac === 'possibly blocked' || row.uk === 'possibly owned' || row.eu === 'possibly owned' || row.flags > 0 || row.loops > 0) return 'review';
  if (row.incomplete) return 'incomplete';
  return 'clear';
};

export const RISK_ORDER: RiskLevel[] = ['hit', 'review', 'incomplete', 'clear', 'missing'];
export const RISK_WORDS: Record<RiskLevel, string> = { hit: 'Blocked or listed', review: 'To review', incomplete: 'Not blocked, INCOMPLETE', clear: 'Clear', missing: 'Not found' };

export interface PortfolioSummary {
  total: number;
  risk: Record<RiskLevel, number>;
  ofacBlocked: number;
  ofacPossible: number;
  ukOwned: number;
  ukPossible: number;
  euOwned: number;
  euPossible: number;
  incomplete: number;
}

export const summarise = (rows: PortfolioRow[]): PortfolioSummary => {
  const summary: PortfolioSummary = { total: rows.length, risk: { hit: 0, review: 0, incomplete: 0, clear: 0, missing: 0 }, ofacBlocked: 0, ofacPossible: 0, ukOwned: 0, ukPossible: 0, euOwned: 0, euPossible: 0, incomplete: 0 };
  for (const row of rows) {
    summary.risk[riskOf(row)] += 1;
    if (row.ofac === 'blocked') summary.ofacBlocked += 1;
    if (row.ofac === 'possibly blocked') summary.ofacPossible += 1;
    if (row.uk === 'owned or controlled') summary.ukOwned += 1;
    if (row.uk === 'possibly owned') summary.ukPossible += 1;
    if (row.eu === 'owned or controlled') summary.euOwned += 1;
    if (row.eu === 'possibly owned') summary.euPossible += 1;
    if (row.incomplete) summary.incomplete += 1;
  }
  return summary;
};

export const ofacText = (row: PortfolioRow) => {
  if (!row.found) return '';
  if (row.ofac === 'none') return row.listedOfac ? 'listed directly' : 'not blocked';
  return `${row.ofac} (${row.ofacLo!.toFixed(2)}-${row.ofacHi!.toFixed(2)}%)${row.listedOfac ? ', listed directly' : ''}`;
};

export const ukText = (row: PortfolioRow) => {
  if (!row.found) return '';
  if (row.uk === 'none') return row.listedUk ? 'designated directly' : 'not owned or controlled';
  return `${row.uk}${row.listedUk ? ', designated directly' : ''}`;
};

export const euText = (row: PortfolioRow) => {
  if (!row.found) return '';
  if (row.eu === 'not loaded') return 'not loaded';
  if (row.eu === 'none') return row.listedEu ? 'listed directly' : 'not owned or controlled';
  return `${row.eu} (${row.euLo!.toFixed(2)}-${row.euHi!.toFixed(2)}%)${row.listedEu ? ', listed directly' : ''}`;
};

const cell = (text: string | number) => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const csvCell = (text: string | number | boolean | null) => {
  const value = text == null ? '' : String(text);
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
};

const sortForReport = (rows: PortfolioRow[]) =>
  [...rows].sort((a, b) => RISK_ORDER.indexOf(riskOf(a)) - RISK_ORDER.indexOf(riskOf(b)) || (a.number < b.number ? -1 : 1));

const changeTable = (heading: string, changes: StatusChange[]) => [
  `### ${heading} (${changes.length})`,
  '',
  ...(changes.length
    ? ['| Number | Company | Before | Now |', '| --- | --- | --- | --- |', ...changes.map((entry) => `| ${entry.number} | ${cell(entry.name ?? '(name not in snapshot)')} | ${cell(entry.before)} | ${cell(entry.after)} |`)]
    : ['None.']),
  '',
];

export function diffMarkdown(diff: RunDiff | null): string[] {
  if (!diff) return ['## Changes since the previous run', '', 'No earlier run was saved in this browser, so there is nothing to compare. This run is saved here for next time.', ''];
  const snapshots = diff.previousSnapshot === diff.currentSnapshot
    ? `Same register snapshot (${diff.currentSnapshot ?? 'date unknown'}), so any change comes from the sanctions lists or from LinkMap itself.`
    : `Register snapshot ${diff.previousSnapshot ?? 'date unknown'} before, ${diff.currentSnapshot ?? 'date unknown'} now.`;
  return [
    '## Changes since the previous run',
    '',
    `Previous run ${diff.previousAt}. ${snapshots} Compared ${diff.compared} companies in both runs; ${diff.newToList} not in the previous run. ${diffTotal(diff)} change${diffTotal(diff) === 1 ? '' : 's'} listed. A company that stops being blocked but is INCOMPLETE reads "not blocked, INCOMPLETE", never clear.`,
    '',
    ...changeTable('Newly blocked', diff.newlyBlocked),
    ...changeTable('No longer blocked', diff.cleared),
    `### Owner changes at 25% or more (${diff.ownerChanges.length})`,
    '',
    ...(diff.ownerChanges.length
      ? ['| Number | Company | Owners added | Owners removed | Bands moved |', '| --- | --- | --- | --- | --- |', ...diff.ownerChanges.map((entry) => `| ${entry.number} | ${cell(entry.name ?? '(name not in snapshot)')} | ${cell(entry.added.map(describeOwner).join('; ') || '-')} | ${cell(entry.removed.map(describeOwner).join('; ') || '-')} | ${cell(entry.moved.map(describeMove).join('; ') || '-')} |`)]
      : ['None.']),
    '',
    ...changeTable('Newly INCOMPLETE', diff.newlyIncomplete),
  ];
}

const pickedName = (match: NameMatch) => match.candidates.find((candidate) => candidate.number === match.picked)?.name ?? null;

const sortMatches = (names: NameMatch[]) => [...names].sort((a, b) => Number(Boolean(a.picked)) - Number(Boolean(b.picked)) || MATCH_ORDER.indexOf(a.level) - MATCH_ORDER.indexOf(b.level));

export const sourcesByNumber = (names: NameMatch[] | undefined) => {
  const sources = new Map<string, NameMatch[]>();
  for (const match of names ?? []) {
    if (match.picked) sources.set(match.picked, [...(sources.get(match.picked) ?? []), match]);
  }
  return sources;
};

export function namesMarkdown(names: NameMatch[] | undefined): string[] {
  if (!names?.length) return [];
  const unmatched = names.filter((match) => !match.picked);
  return [
    '## Names matched',
    '',
    `${names.length} names from your list. ${names.length - unmatched.length} matched to a UK company by spelling, ${unmatched.length} not matched. A name match is a match to review, never an identity. Check each number before you rely on its result.`,
    '',
    '| Your name | Company | Number | Match |',
    '| --- | --- | --- | --- |',
    ...sortMatches(names).map((match) => `| ${cell(match.input)} | ${cell(pickedName(match) ?? 'not matched')} | ${match.picked ?? ''} | ${cell(matchSummary(match))} |`),
    '',
  ];
}

export function buildPortfolioMarkdown(progress: PortfolioProgress, info: StoreInfo | null, generatedAt: Date, diff: RunDiff | null = null): string {
  const rows = sortForReport(progress.rows);
  const count = (level: RiskLevel) => rows.filter((row) => riskOf(row) === level).length;
  const lines = [
    '# LinkMap portfolio screening report',
    '',
    `Generated ${generatedAt.toISOString()} in the browser at ${ORIGIN}/portfolio. No company list left the browser.`,
    '',
    info ? `Store: ${info.label}, snapshot ${info.snapshot_date}, sha256 ${info.sha256}.` : '',
    '',
    `Companies screened: ${rows.length}. Blocked or listed: ${count('hit')}. To review: ${count('review')}. Not blocked, INCOMPLETE: ${count('incomplete')}. Clear: ${count('clear')}. Not found: ${count('missing')}.`,
    `INCOMPLETE companies (all rows with the label, including those counted above as blocked or listed, or to review): ${rows.filter((row) => row.incomplete).length}. For these the ownership record stops early or names an unknown owner, so finding no hit says nothing about the owners behind that point. Clear means no hit, no flag, no loop and no INCOMPLETE label. It does not guarantee that LinkMap found every owner.`,
    `Run time: ${(progress.ms / 1000).toFixed(1)} s; register slices downloaded: ${progress.shardFetches}, covering ${progress.shards} slices.`,
    '',
    'OFAC: the 50 Percent Rule, listed parties\' stakes added together through chains of up to 6 hops; blocked at 50% or more for certain, possibly blocked when the upper band reaches 50%.',
    'UK: OFSI owned-or-controlled test, one designated person holding more than 50% or having control; holdings are not aggregated.',
    `EU: Council best practices, listed parties' stakes added together, owned at 50% or more or controlled. UN: ${UN_NOT_LOADED}`,
    'Flags: current PSC register statements, super-secure records and exemptions. Loops: companies that own each other round a loop through this company.',
    '',
    '| Number | Company | Result | OFAC 50% | UK owned or controlled | EU owned or controlled | Flags | Loops | Memo |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row.number} | ${cell(row.name ?? (row.found ? '(name not in snapshot)' : 'not in the register snapshot'))} | ${RISK_WORDS[riskOf(row)]} | ${cell(ofacText(row))} | ${cell(ukText(row))} | ${cell(euText(row))} | ${row.flags}${row.flagTypes.length ? ` (${cell([...new Set(row.flagTypes)].join(', '))})` : ''} | ${row.loops} | ${row.found ? `${ORIGIN}/screen/${row.number}` : ''} |`),
    '',
    'Each memo link opens the full ruling with the ownership chains, the matched list entries and the Cypher statements behind every figure.',
    '',
    ...namesMarkdown(progress.names),
    ...diffMarkdown(diff),
    site.disclaimer,
    '',
  ];
  return lines.filter((line, index, all) => !(line === '' && all[index - 1] === '')).join('\n');
}

export function buildPortfolioCsv(progress: PortfolioProgress): string {
  const header = ['number', 'name', 'found', 'result', 'ofac_verdict', 'ofac_lo_pct', 'ofac_hi_pct', 'ofac_listed_directly', 'uk_verdict', 'uk_designated_directly', 'eu_verdict', 'eu_lo_pct', 'eu_hi_pct', 'eu_listed_directly', 'flags', 'flag_types', 'loops', 'incomplete', 'memo_url', 'your_name', 'name_match'];
  const sources = sourcesByNumber(progress.names);
  const unmatched = sortMatches((progress.names ?? []).filter((match) => !match.picked)).map((match) => [
    '', '', false, 'Not matched', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', match.input, matchSummary(match),
  ].map(csvCell).join(','));
  const rows = sortForReport(progress.rows).map((row) => [
    row.number, row.name, row.found, RISK_WORDS[riskOf(row)], row.found ? row.ofac : '', row.ofacLo?.toFixed(2) ?? '', row.ofacHi?.toFixed(2) ?? '',
    row.listedOfac, row.found ? row.uk : '', row.listedUk,
    row.found ? row.eu : '', row.euLo?.toFixed(2) ?? '', row.euHi?.toFixed(2) ?? '', row.listedEu, row.flags, [...new Set(row.flagTypes)].join('; '), row.loops, row.incomplete,
    row.found ? `${ORIGIN}/screen/${row.number}` : '',
    (sources.get(row.number) ?? []).map((match) => match.input).join('; '),
    (sources.get(row.number) ?? []).map(matchSummary).join('; '),
  ].map(csvCell).join(','));
  return `${[header.join(','), ...rows, ...unmatched].join('\n')}\n`;
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
