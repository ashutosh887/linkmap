import template from './memo_template.md?raw';
import statementTemplate from './memo_statement.md?raw';
import { assetUrl } from './assets';
import { regimeHopsPhrase } from './depth';
import { STATEMENTS, SOURCES, DEPTH, type StatementName } from './memo';
import type { StoreInfo } from './types';

export const MEMO_STATEMENTS: StatementName[] = ['effective_ownership', 'threshold_25', 'ownership_chains', 'control_paths', 'witness', 'incomplete_branches', 'ofac_50',
  'uk_owned_or_controlled', 'psc_flags', 'owners_on_designation_date', 'ownership_loops'];

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(values[key]));
const shellQuote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

export function buildCommand(number: string, storePath: string): string {
  const statements = MEMO_STATEMENTS.map((name) => STATEMENTS[name]).join('; ');
  return [
    'relate', '--database', shellQuote(storePath), '--read-only', '--mode', 'envelope',
    '--param', shellQuote(`number=${JSON.stringify(number)}`),
    '-c', shellQuote(statements),
  ].join(' ');
}

export function buildMarkdown(number: string, info: StoreInfo): string {
  const statements = MEMO_STATEMENTS.map((name) =>
    fill(statementTemplate, { name, source: SOURCES[name], text: STATEMENTS[name] })).join('');
  const text = fill(template, {
    number,
    store_label: info.label,
    store_path: info.path,
    store_sha256: info.sha256,
    snapshot_date: info.snapshot_date,
    store_note: info.note,
    depth: DEPTH,
    regime_hops: regimeHopsPhrase,
    statements,
    command: buildCommand(number, info.path),
  });
  return text.endsWith('\n') ? text : `${text}\n`;
}

let storeInfo: Promise<StoreInfo> | undefined;

export function loadStoreInfo(): Promise<StoreInfo> {
  storeInfo ??= fetch(assetUrl('store-info.json')).then((response) => {
    if (!response.ok) throw new Error(`store-info.json: ${response.status}`);
    return response.json() as Promise<StoreInfo>;
  });
  return storeInfo;
}
