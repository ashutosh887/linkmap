export const formatCount = (value: number | string): string => Number(value).toLocaleString('en-GB');

export const pct = (value: number | string): string =>
  Number(value).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');

export const band = (lo: number, hi: number): string => (lo === hi ? `${pct(lo)}%` : `${pct(lo)}\u2013${pct(hi)}%`);

export const keepDate = (date: string): string => String(date).replaceAll('-', '\u2011');
