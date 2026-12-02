import template from './memo_template.md?raw';
import statementTemplate from './memo_statement.md?raw';
import { STATEMENTS, SOURCES, DEPTH } from './memo.js';

export const MEMO_STATEMENTS = ['effective_ownership', 'threshold_25', 'ownership_chains', 'control_paths', 'witness', 'ofac_50',
  'uk_owned_or_controlled', 'psc_flags', 'owners_on_designation_date'];

const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]);
const shellQuote = (text) => `'${text.replaceAll("'", "'\\''")}'`;

export function buildCommand(number, storePath) {
  const statements = MEMO_STATEMENTS.map((name) => STATEMENTS[name]).join('; ');
  return [
    'relate', '--database', shellQuote(storePath), '--read-only', '--mode', 'envelope',
    '--param', shellQuote(`number=${JSON.stringify(number)}`),
    '-c', shellQuote(statements),
  ].join(' ');
}

export function buildMarkdown(number, info) {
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
    statements,
    command: buildCommand(number, info.path),
  });
  return text.endsWith('\n') ? text : `${text}\n`;
}

export async function loadStoreInfo() {
  const response = await fetch(new URL('store-info.json', document.baseURI));
  if (!response.ok) throw new Error(`store-info.json: ${response.status}`);
  return response.json();
}
