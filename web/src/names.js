const MIN_QUERY_LENGTH = 3;
const MAX_CHUNKS = 8;
const RESULT_LIMIT = 25;
const FETCH_ATTEMPTS = 4;
const FETCH_TIMEOUT_MS = 6000;

export const normaliseName = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

let manifestPromise;
const chunkCache = new Map();

const nameUrl = (file) => new URL(`names/${file}`, document.baseURI).href;

async function fetchWithRetry(url) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(attempt === 1 ? url : `${url}?retry=${attempt}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      if (attempt === FETCH_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }
}

const manifest = () => {
  manifestPromise ??= fetch(nameUrl('manifest.json')).then((response) => {
    if (!response.ok) throw new Error(`names manifest: ${response.status}`);
    return response.json();
  });
  return manifestPromise;
};

async function readChunk(position) {
  const file = `${String(position).padStart(3, '0')}.json.gz`;
  if (!chunkCache.has(file)) {
    chunkCache.set(file, fetchWithRetry(nameUrl(file)).then(async (bytes) => {
      const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      return JSON.parse(text).map(([number, name, owned]) => ({ number, name, has_owners: owned === 1, key: normaliseName(name) }));
    }));
  }
  return chunkCache.get(file);
}

export const chunkRange = (starts, key) => {
  let first = 0;
  while (first + 1 < starts.length && starts[first + 1] <= key) first += 1;
  let last = first;
  const ceiling = `${key}\uffff`;
  while (last + 1 < starts.length && starts[last + 1] <= ceiling) last += 1;
  return [first, last];
};

export async function searchNames(text) {
  const key = normaliseName(text);
  if (key.length < MIN_QUERY_LENGTH) return { rows: [], tooShort: true };
  const started = performance.now();
  const { starts } = await manifest();
  const [first, last] = chunkRange(starts, key);
  const positions = [];
  for (let position = first; position <= last && positions.length < MAX_CHUNKS; position += 1) positions.push(position);
  const chunks = await Promise.all(positions.map(readChunk));
  const rows = chunks.flat().filter((entry) => entry.key.startsWith(key));
  rows.sort((a, b) => Number(b.has_owners) - Number(a.has_owners) || a.name.length - b.name.length || (a.name < b.name ? -1 : 1));
  return { rows: rows.slice(0, RESULT_LIMIT).map(({ number, name, has_owners }) => ({ number, name, has_owners })), total: rows.length, chunks: positions.length, ms: performance.now() - started, tooShort: false };
}

const WORD_SPLIT = /[^A-Z0-9]+/;
const SCAN_WORKERS = 6;

const wordsOf = (text) => text.toUpperCase().split(WORD_SPLIT).filter(Boolean);

export const everyWordMatches = (queryWords, name) => {
  const words = wordsOf(name);
  return queryWords.every((queryWord) => words.some((word) => word.startsWith(queryWord)));
};

async function scanChunk(position, queryWords) {
  const file = `${String(position).padStart(3, '0')}.json.gz`;
  const bytes = await fetchWithRetry(nameUrl(file));
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text)
    .filter(([, name]) => everyWordMatches(queryWords, name))
    .map(([number, name, owned]) => ({ number, name, has_owners: owned === 1 }));
}

export async function searchEveryWord(text, onProgress = () => {}) {
  const queryWords = wordsOf(text);
  if (normaliseName(text).length < MIN_QUERY_LENGTH) return { rows: [], tooShort: true, ms: 0 };
  const started = performance.now();
  const { starts } = await manifest();
  const found = [];
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < starts.length) {
      const position = next;
      next += 1;
      found.push(...await scanChunk(position, queryWords));
      done += 1;
      onProgress(done / starts.length);
    }
  };
  await Promise.all(Array.from({ length: SCAN_WORKERS }, worker));
  found.sort((a, b) => Number(b.has_owners) - Number(a.has_owners) || a.name.length - b.name.length || (a.name < b.name ? -1 : 1));
  return { rows: found.slice(0, RESULT_LIMIT), total: found.length, ms: performance.now() - started, tooShort: false };
}
