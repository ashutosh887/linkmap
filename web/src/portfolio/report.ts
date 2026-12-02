import { ORIGIN } from '@/lib/routes';
import { site } from '@/content';
import type { StoreInfo } from '@/engine/types';
import type { PortfolioProgress, PortfolioRow } from './screenPortfolio';

export type RiskLevel = 'hit' | 'review' | 'clear' | 'missing';

export const riskOf = (row: PortfolioRow): RiskLevel => {
  if (!row.found) return 'missing';
  if (row.ofac === 'blocked' || row.uk === 'owned or controlled' || row.listedOfac || row.listedUk) return 'hit';
  if (row.ofac === 'possibly blocked' || row.uk === 'possibly owned' || row.flags > 0 || row.loops > 0) return 'review';
  return 'clear';
};

export const RISK_ORDER: RiskLevel[] = ['hit', 'review', 'clear', 'missing'];
export const RISK_WORDS: Record<RiskLevel, string> = { hit: 'Sanctions hit', review: 'To review', clear: 'Clear', missing: 'Not found' };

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

const cell = (text: string | number) => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const csvCell = (text: string | number | boolean | null) => {
  const value = text == null ? '' : String(text);
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
};

const sortForReport = (rows: PortfolioRow[]) =>
  [...rows].sort((a, b) => RISK_ORDER.indexOf(riskOf(a)) - RISK_ORDER.indexOf(riskOf(b)) || (a.number < b.number ? -1 : 1));

export function buildPortfolioMarkdown(progress: PortfolioProgress, info: StoreInfo | null, generatedAt: Date): string {
  const rows = sortForReport(progress.rows);
  const count = (level: RiskLevel) => rows.filter((row) => riskOf(row) === level).length;
  const lines = [
    '# LinkMap portfolio screening report',
    '',
    `Generated ${generatedAt.toISOString()} in the browser at ${ORIGIN}/portfolio. No company list left the browser.`,
    '',
    info ? `Store: ${info.label}, snapshot ${info.snapshot_date}, sha256 ${info.sha256}.` : '',
    '',
    `Companies screened: ${rows.length}. Sanctions hits: ${count('hit')}. To review: ${count('review')}. Clear: ${count('clear')}. Not found: ${count('missing')}.`,
    `Run time: ${(progress.ms / 1000).toFixed(1)} s; shard downloads: ${progress.shardFetches} for ${progress.shards} shards.`,
    '',
    'OFAC: the 50 Percent Rule, listed parties\' stakes added together through chains of up to 6 hops; blocked at 50% or more for certain, possibly blocked when the upper band reaches 50%.',
    'UK: OFSI owned-or-controlled test, one designated person holding more than 50% or having control; holdings are not aggregated.',
    'Flags: current PSC register statements, super-secure records and exemptions. Loops: companies that own each other round a loop through this company.',
    '',
    '| Number | Company | Result | OFAC 50% | UK owned or controlled | Flags | Loops | Memo |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row.number} | ${cell(row.name ?? (row.found ? '(name not in snapshot)' : 'not in the register snapshot'))} | ${RISK_WORDS[riskOf(row)]} | ${cell(ofacText(row))} | ${cell(ukText(row))} | ${row.flags}${row.flagTypes.length ? ` (${cell([...new Set(row.flagTypes)].join(', '))})` : ''} | ${row.loops} | ${row.found ? `${ORIGIN}/screen/${row.number}` : ''} |`),
    '',
    'Each memo link opens the full ruling with the ownership chains, the matched list entries and the Cypher statements behind every figure.',
    '',
    site.disclaimer,
    '',
  ];
  return lines.filter((line, index, all) => !(line === '' && all[index - 1] === '')).join('\n');
}

export function buildPortfolioCsv(progress: PortfolioProgress): string {
  const header = ['number', 'name', 'found', 'result', 'ofac_verdict', 'ofac_lo_pct', 'ofac_hi_pct', 'ofac_listed_directly', 'uk_verdict', 'uk_designated_directly', 'flags', 'flag_types', 'loops', 'memo_url'];
  const rows = sortForReport(progress.rows).map((row) => [
    row.number, row.name, row.found, RISK_WORDS[riskOf(row)], row.found ? row.ofac : '', row.ofacLo?.toFixed(2) ?? '', row.ofacHi?.toFixed(2) ?? '',
    row.listedOfac, row.found ? row.uk : '', row.listedUk, row.flags, [...new Set(row.flagTypes)].join('; '), row.loops,
    row.found ? `${ORIGIN}/screen/${row.number}` : '',
  ].map(csvCell).join(','));
  return `${[header.join(','), ...rows].join('\n')}\n`;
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
