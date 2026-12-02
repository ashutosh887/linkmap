import { band, pct } from '@/lib/format';
import type { LoopRow } from './types';

export const MAJORITY = 50;

export interface LoopView {
  key: string;
  size: 2 | 3;
  members: { number: string; label: string }[];
  links: string[];
  circular: string;
  mutualMajority: boolean;
  summary: string;
}

export const sortLoops = (rows: LoopRow[]): LoopRow[] =>
  [...rows].sort((a, b) => a.size - b.size || a.numbers.join().localeCompare(b.numbers.join()));

export function loopView(row: LoopRow): LoopView {
  const mutualMajority = Math.min(...row.lo_stakes) >= MAJORITY;
  const members = row.numbers.map((number, index) => ({ number, label: row.names[index] || `Company ${number}` }));
  const circular = row.circular_lo === row.circular_hi ? `${pct(row.circular_lo)}%` : `${pct(row.circular_lo)}\u2013${pct(row.circular_hi)}%`;
  return {
    key: row.numbers.join('-'),
    size: row.size,
    members,
    links: row.lo_stakes.map((lo, index) => band(lo, row.hi_stakes[index] ?? lo)),
    circular,
    mutualMajority,
    summary: `${row.size === 2 ? 'Two companies hold' : 'Three companies each hold'} a stake in ${row.size === 2 ? 'each other' : 'the next, round to the first'}`,
  };
}

export const loopValues = (row: LoopRow) => ({
  numbers: row.numbers,
  lo_stakes: row.lo_stakes,
  hi_stakes: row.hi_stakes,
  circular_lo: Number(row.circular_lo.toFixed(4)),
  circular_hi: Number(row.circular_hi.toFixed(4)),
});
