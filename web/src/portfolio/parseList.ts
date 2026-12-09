import { normaliseKey } from '@/engine/nameIndex';
import { PORTFOLIO_LIMIT, normaliseCompanyNumber } from './screenPortfolio';

export type ListEntry =
  | { kind: 'number'; number: string; label: string | null }
  | { kind: 'name'; name: string };

export interface ParsedList {
  entries: ListEntry[];
  numbers: string[];
  names: string[];
  skipped: string[];
  duplicates: number;
  truncated: number;
}

const NUMBER_COLUMNS = ['number', 'company_number', 'companynumber', 'company number', 'company_no', 'company no', 'registration_number', 'registration number', 'crn'];
const NAME_COLUMNS = ['name', 'company', 'company_name', 'companyname', 'company name', 'counterparty', 'counterparty_name', 'counterparty name', 'entity', 'entity_name', 'entity name', 'legal_name', 'legal name', 'organisation', 'organization', 'account', 'account_name', 'account name', 'customer', 'customer_name', 'customer name', 'supplier', 'supplier_name', 'supplier name'];
const VALID_NUMBER = /^[A-Z0-9]{8}$/;
const NUMBER_SHAPE = /^[A-Z]{0,2}\d{1,8}$/;
const LETTERED_NUMBER = /^(?=(?:\D*\d){4})[A-Z0-9]{8}$/;
const MIN_NAME_KEY = 3;

const splitRow = (line: string, separator: string) => line.split(separator).map((cell) => cell.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"').trim());

const separatorOf = (line: string) => (line.includes('\t') ? '\t' : line.includes(';') && !line.includes(',') ? ';' : ',');

export const asCompanyNumber = (cell: string): string | null => {
  const compact = cell.trim().toUpperCase().replace(/\s+/g, '');
  if (!NUMBER_SHAPE.test(compact) && !LETTERED_NUMBER.test(compact)) return null;
  const number = normaliseCompanyNumber(compact);
  return VALID_NUMBER.test(number) ? number : null;
};

const unquote = (text: string) => text.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"').trim();

const headerOf = (line: string) => {
  const cells = splitRow(line, separatorOf(line)).map((cell) => cell.toLowerCase());
  return { number: cells.findIndex((cell) => NUMBER_COLUMNS.includes(cell)), name: cells.findIndex((cell) => NAME_COLUMNS.includes(cell)) };
};

function readLine(line: string, columns: { number: number; name: number } | null): ListEntry | string | null {
  const separator = separatorOf(line);
  const cells = splitRow(line, separator);
  if (columns) {
    const number = columns.number >= 0 ? asCompanyNumber(cells[columns.number] ?? '') : null;
    const name = columns.name >= 0 ? cells[columns.name] ?? '' : '';
    if (number) return { kind: 'number', number, label: name || null };
    if (name) return { kind: 'name', name };
    const raw = columns.number >= 0 ? cells[columns.number] ?? '' : '';
    return raw || null;
  }
  const whole = asCompanyNumber(unquote(line));
  if (whole) return { kind: 'number', number: whole, label: null };
  if (cells.length > 1) {
    const at = cells.findIndex((cell) => asCompanyNumber(cell));
    if (at >= 0) {
      const label = cells.find((cell, position) => position !== at && cell && !asCompanyNumber(cell)) ?? null;
      return { kind: 'number', number: asCompanyNumber(cells[at] ?? '')!, label };
    }
  }
  const name = separator === ',' && cells.length < 3 ? unquote(line) : cells.find(Boolean) ?? '';
  return name ? { kind: 'name', name } : null;
}

export function parseCounterpartyList(text: string): ParsedList {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const [first] = lines;
  const empty: ParsedList = { entries: [], numbers: [], names: [], skipped: [], duplicates: 0, truncated: 0 };
  if (first == null) return empty;
  const header = headerOf(first);
  const columns = header.number >= 0 || header.name >= 0 ? header : null;
  const seen = new Set<string>();
  const entries: ListEntry[] = [];
  const skipped: string[] = [];
  let duplicates = 0;
  for (const line of columns ? lines.slice(1) : lines) {
    const entry = readLine(line, columns);
    if (entry == null) continue;
    if (typeof entry === 'string') {
      skipped.push(entry);
      continue;
    }
    if (entry.kind === 'name' && normaliseKey(entry.name).length < MIN_NAME_KEY) {
      skipped.push(entry.name);
      continue;
    }
    const key = entry.kind === 'number' ? `#${entry.number}` : normaliseKey(entry.name);
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    entries.push(entry);
  }
  const kept = entries.slice(0, PORTFOLIO_LIMIT);
  return {
    entries: kept,
    numbers: kept.flatMap((entry) => (entry.kind === 'number' ? [entry.number] : [])),
    names: kept.flatMap((entry) => (entry.kind === 'name' ? [entry.name] : [])),
    skipped,
    duplicates,
    truncated: Math.max(0, entries.length - PORTFOLIO_LIMIT),
  };
}
