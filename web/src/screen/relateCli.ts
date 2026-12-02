import type { ParamValue } from './consoleLibrary';

const doubleQuoted = (text: string) => `"${text.replace(/[\\"$`]/g, (char) => `\\${char}`)}"`;

const singleQuoted = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

const shellQuoted = (text: string) => (text.includes('!') ? singleQuoted(text) : doubleQuoted(text));

export const relateCommand = (statement: string, params: Record<string, ParamValue>): string => {
  const flags = Object.entries(params).map(([name, value]) => `--param ${singleQuoted(`${name}=${JSON.stringify(value)}`)}`);
  return ['relate --database ./linkmap.rl --read-only --mode envelope', ...flags, shellQuoted(statement.trim().replace(/;\s*$/, ''))].join(' ');
};
