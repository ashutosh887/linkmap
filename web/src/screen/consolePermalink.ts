export const PERMALINK_PARAM = 'q';

export const encodeQuery = (statement: string): string => {
  const bytes = new TextEncoder().encode(statement);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const decodeQuery = (encoded: string): string | null => {
  if (!/^[A-Za-z0-9_-]*$/.test(encoded)) return null;
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};

export type PermalinkRead = { kind: 'none' } | { kind: 'query'; statement: string } | { kind: 'unreadable' };

export const readPermalink = (): PermalinkRead => {
  const encoded = new URLSearchParams(window.location.search).get(PERMALINK_PARAM);
  if (encoded === null || encoded === '') return { kind: 'none' };
  const statement = decodeQuery(encoded);
  return statement === null || !statement.trim() ? { kind: 'unreadable' } : { kind: 'query', statement };
};

export const permalinkUrl = (statement: string): URL => {
  const url = new URL(window.location.href);
  url.searchParams.set(PERMALINK_PARAM, encodeQuery(statement));
  url.hash = 'run-cypher';
  return url;
};

export const writePermalink = (statement: string) => {
  const url = permalinkUrl(statement);
  url.hash = window.location.hash;
  window.history.replaceState(window.history.state, '', url);
};
