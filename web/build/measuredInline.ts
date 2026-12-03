import type { Plugin } from 'vite';
import * as measured from '../src/content/measured';

const TARGET = /\/src\/content\/measured\.ts$/;
const FORMATTERS = new Set(['formatInteger', 'of']);

const literal = (value: unknown): string => {
  if (value === undefined) return 'undefined';
  if (typeof value === 'number') return Number.isNaN(value) ? 'NaN' : Number.isFinite(value) ? String(value) : value > 0 ? 'Infinity' : '-Infinity';
  if (Array.isArray(value)) return `[${value.map(literal).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}:${literal(item)}`).join(',')}}`;
  if (typeof value === 'function') throw new Error('measured.ts exports a function the inliner cannot serialise');
  return JSON.stringify(value);
};

export const measuredModule = (): string => {
  const lines = Object.entries(measured)
    .filter(([name]) => !FORMATTERS.has(name))
    .map(([name, value]) => `export const ${name} = ${literal(value)};`);
  return [`export { formatInteger, of } from './numberFormat';`, ...lines].join('\n');
};

export function measuredInline(): Plugin {
  return {
    name: 'linkmap-measured-inline',
    apply: (_, env) => env.command === 'build' && process.env.LINKMAP_MEASURED_INLINE !== 'off',
    enforce: 'pre',
    load(id) {
      return TARGET.test(id.split('?')[0] ?? id) ? measuredModule() : null;
    },
  };
}
