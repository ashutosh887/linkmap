import storeInfo from '../../../results/store_info.json';
import schemaCountsFile from '../../../results/schema_counts.json';
import shardStatsText from '../../../results/shard_stats.txt?raw';
import parityText from '../../../results/web_api_parity_local.txt?raw';
import fourRegimeText from '../../../results/four_regime_counts.txt?raw';
import gleifText from '../../../results/gleif_layer_counts.txt?raw';
import timingText from '../../../results/web_api_timing.txt?raw';

const capturedPair = (text: string, file: string, pattern: RegExp): [number, number] => {
  const match = text.match(pattern);
  if (!match?.[1]) throw new Error(`${file} has no line matching ${pattern}`);
  return [Number(match[1]), Number(match[2] ?? Number.NaN)];
};
const captured = (text: string, file: string, pattern: RegExp): number => capturedPair(text, file, pattern)[0];

const keyValues = (text: string): Record<string, number> =>
  Object.fromEntries(text.split('\n').filter((line) => line.includes(': ')).map((line) => {
    const [key, value] = line.split(': ');
    return [key, Number(value)];
  }));

const parityLine = (label: string): { matched: number; total: number } => {
  const match = parityText.match(new RegExp(`memos identical, ${label}[^:]*: (\\d+)/(\\d+)`));
  if (!match) throw new Error(`results/web_api_parity_local.txt has no line for ${label}`);
  return { matched: Number(match[1]), total: Number(match[2]) };
};

export const store = {
  bytes: storeInfo.bytes,
  sha256: storeInfo.sha256,
  snapshot: storeInfo.snapshot_date,
  sizeLabel: `${(storeInfo.bytes / 1e6).toFixed(1)} MB`,
};

export const schemaCountsMeasured: { nodes: Record<string, number>; relationships: Record<string, number> } = schemaCountsFile;

export const shardStats = keyValues(shardStatsText);

export const parity = {
  random: parityLine('random sample'),
  screened: parityLine('companies with an'),
  loops: parityLine('every company in an ownership loop'),
};

const regimeCompanies = captured(fourRegimeText, 'results/four_regime_counts.txt', /^\[all-blockers\] companies with a verdict under at least one regime: (\d+)$/m);
const [euOwned, euPossible] = capturedPair(fourRegimeText, 'results/four_regime_counts.txt', /^\[all-blockers\] EU owned or controlled: (\d+); possible only: (\d+)$/m);
const euOnly = captured(fourRegimeText, 'results/four_regime_counts.txt', /^\[all-blockers\] EU owned or controlled with no verdict under OFAC, UK or UN: (\d+)$/m);
const euCompanyOwned = captured(fourRegimeText, 'results/four_regime_counts.txt', /^\[company-blockers-only\] EU owned or controlled: (\d+);/m);
const disagree = captured(fourRegimeText, 'results/four_regime_counts.txt', /^\[all-blockers\] all four regimes settled: \d+; regimes disagree: (\d+)$/m);

export const regimes = { companies: regimeCompanies, euOwned, euPossible, euOnly, euCompanyOwned, disagree };

const ukLeis = captured(gleifText, 'results/gleif_layer_counts.txt', /^UK LEIs \(registration authority RA000585\) matched to a Company node by number: (\d+)$/m);
const withParent = captured(gleifText, 'results/gleif_layer_counts.txt', /^matched UK LEIs with a GLEIF parent: (\d+)$/m);
const absent = captured(gleifText, 'results/gleif_layer_counts.txt', /^matched UK LEIs with at least one GLEIF parent absent from their PSC chain[^:]*: (\d+)$/m);
const [absentParents, outsideCh] = capturedPair(gleifText, 'results/gleif_layer_counts.txt', /^distinct absent parents: (\d+); registered outside Companies House: (\d+)$/m);

export const gleif = { ukLeis, withParent, absent, absentParents, outsideCh };

const TIMING = 'results/web_api_timing.txt';
const [openMedian] = capturedPair(timingText, TIMING, /^open to memo data \(pull, import and all queries\), ms wall: median (\d+), p95 (\d+)/m);
const [queryMedian] = capturedPair(timingText, TIMING, /^memo query time in WASM, ms: median ([\d.]+), p95 ([\d.]+)/m);
const [coldMs] = capturedPair(timingText, TIMING, /^cold: navigation to first memo on screen, ms: (\d+) \(page script clock (\d+)\)/m);
const [opened] = capturedPair(timingText, TIMING, /^memos opened: (\d+) \((\d+) needed a shard fetch/m);

export const liveTiming = { openMedian, queryMedian, coldMs, opened };

export const formatInteger = (value: number): string => value.toLocaleString('en-GB');
