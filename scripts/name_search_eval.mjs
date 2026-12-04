import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const web = join(root, 'web');
const { build } = createRequire(join(web, 'package.json'))('esbuild');

const argument = (flag, fallback) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : fallback);
const SEED = Number(argument('--seed', 20261203));
const PER_KIND = 40;
const SUFFIXES = new Set(['LIMITED', 'LTD', 'LLP', 'PLC']);
const output = argument('--output', join(root, 'results', 'name_search_eval.txt'));

const work = mkdtempSync(join(tmpdir(), 'name-eval-'));
const entry = join(work, 'entry.ts');
writeFileSync(entry, `export * from ${JSON.stringify(join(web, 'src/engine/names.ts'))};\nexport * from ${JSON.stringify(join(web, 'src/engine/nameIndex.ts'))};\n`);
const bundle = join(work, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: bundle, define: { 'import.meta.env.BASE_URL': '"/"' }, logLevel: 'error' });
const engine = await import(pathToFileURL(bundle).href);

const manifest = JSON.parse(readFileSync(join(web, 'public/names/manifest.json'), 'utf8'));
const chunks = manifest.starts.map((_, position) =>
  JSON.parse(gunzipSync(readFileSync(join(web, 'public/names', `${String(position).padStart(3, '0')}.json.gz`))).toString('utf8')));
const rowCount = chunks.reduce((total, chunk) => total + chunk.length, 0);

let state = SEED;
const random = () => {
  state = (state * 1664525 + 1013904223) >>> 0;
  return state / 2 ** 32;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const shuffle = (list) => {
  const copy = [...list];
  for (let at = copy.length - 1; at > 0; at -= 1) {
    const other = Math.floor(random() * (at + 1));
    [copy[at], copy[other]] = [copy[other], copy[at]];
  }
  return copy;
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const typo = (word) => {
  const at = 1 + Math.floor(random() * (word.length - 2));
  const kind = Math.floor(random() * 4);
  if (kind === 0) return word.slice(0, at) + word.slice(at + 1);
  if (kind === 1) return word.slice(0, at) + pick([...LETTERS]) + word.slice(at + 1);
  if (kind === 2) return word.slice(0, at) + pick([...LETTERS]) + word.slice(at);
  return word.slice(0, at) + word[at + 1] + word[at] + word.slice(at + 2);
};

const keyCounts = new Map();
for (const chunk of chunks) for (const [, name] of chunk) {
  const key = engine.normaliseName(name);
  keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
}
const pool = [];
for (const chunk of chunks) {
  for (const [number, name, owned] of chunk) {
    if (owned !== 1 || keyCounts.get(engine.normaliseName(name)) !== 1) continue;
    const all = name.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    const core = all.filter((word) => !SUFFIXES.has(word));
    if (core.length < 2 || core.length > 5 || !core.some((word) => word.length >= 5) || all.length === core.length) continue;
    if (!/^[\x20-\x7e]+$/.test(name)) continue;
    pool.push({ number, name, all, core });
  }
}

const typoOf = (words) => {
  const long = words.map((word, at) => [word, at]).filter(([word]) => word.length >= 5);
  const [word, at] = pick(long);
  const copy = [...words];
  copy[at] = typo(word);
  return copy;
};
const reorder = (words) => {
  let shuffled = shuffle(words);
  if (shuffled.join(' ') === words.join(' ')) shuffled = [...words.slice(1), words[0]];
  return shuffled;
};
const KINDS = {
  'typo in one word': (entry) => typoOf(entry.all),
  'LIMITED dropped': (entry) => entry.core,
  'tokens reordered': (entry) => reorder(entry.core),
  'typo and LIMITED dropped': (entry) => typoOf(entry.core),
  'typo and tokens reordered': (entry) => reorder(typoOf(entry.core)),
};
const queries = [];
for (const [kind, make] of Object.entries(KINDS)) {
  for (const entry of shuffle(pool).slice(0, PER_KIND)) queries.push({ kind, query: make(entry).join(' '), number: entry.number, name: entry.name });
}

const names = chunks.flat();
const keys = names.map(([, name]) => engine.normaliseName(name));
let sorted = true;
for (let at = 1; at < keys.length; at += 1) if (keys[at - 1] > keys[at]) sorted = false;

const asHit = ([number, name, owned]) => ({ number, name, has_owners: owned === 1 });
const baselinePrefix = (query) => {
  const key = engine.normaliseName(query);
  const hits = [];
  for (let at = 0; at < names.length; at += 1) if (keys[at].startsWith(key)) hits.push(asHit(names[at]));
  return hits.sort(engine.rank).slice(0, 25);
};
const baselineEveryWord = (query) => {
  const words = query.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  return names.filter(([, name]) => engine.everyWordMatches(words, name)).map(asHit).sort(engine.rank).slice(0, 25);
};

const buildStarted = performance.now();
const index = engine.buildIndex(chunks);
const buildMs = performance.now() - buildStarted;

const afterFallback = (query) => {
  const prefix = baselinePrefix(query);
  if (prefix.length) return prefix;
  return engine.searchIndex(index, query, { requireFuzzy: true }).rows;
};
const afterFused = (query) => engine.searchIndex(index, query).rows;

const systems = [
  ['before: prefix only (typed search and Enter)', baselinePrefix],
  ['before: prefix, then "search every word" scan', (query) => {
    const prefix = baselinePrefix(query);
    return prefix.length ? prefix : baselineEveryWord(query);
  }],
  ['after: prefix, fuzzy RRF fallback (shipped path)', afterFallback],
  ['after: RRF always on (number, prefix, token, fuzzy)', afterFused],
];

const rankOf = (rows, number) => rows.findIndex((row) => row.number === number) + 1;
const percent = (count, total) => `${((100 * count) / total).toFixed(1)}%`;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))];

const lines = [
  `name search evaluation, seed ${SEED}`,
  `data: web/public/names, ${rowCount.toLocaleString('en-GB')} companies in ${chunks.length} shards, shard rows sorted by normalised name: ${sorted}`,
  `queries: ${queries.length} (${PER_KIND} per kind), built from companies with an owner record and a unique normalised name; a hit means the returned row has the source company number`,
  'before = web/src/engine/names.ts as committed at 6867178 (whole-name prefix match, ranked has_owners then length then name; prefix evaluated over all shards, ignoring its 8-chunk cap)',
  `after = nameIndex.ts: ${index.names.length.toLocaleString('en-GB')} rows, ${index.words.length.toLocaleString('en-GB')} distinct words, index built in ${buildMs.toFixed(0)} ms in node`,
  '',
];
const table = {};
for (const [label, run] of systems) {
  const perKind = {};
  const times = [];
  let at1 = 0;
  let at5 = 0;
  for (const item of queries) {
    const started = performance.now();
    const rows = run(item.query);
    times.push(performance.now() - started);
    const found = rankOf(rows, item.number);
    const bucket = (perKind[item.kind] ??= { total: 0, one: 0, five: 0 });
    bucket.total += 1;
    if (found === 1) { bucket.one += 1; at1 += 1; }
    if (found >= 1 && found <= 5) { bucket.five += 1; at5 += 1; }
  }
  table[label] = { perKind, at1, at5, times };
}
for (const [label, result] of Object.entries(table)) {
  lines.push(`${label}`);
  lines.push(`  overall recall@1 ${percent(result.at1, queries.length)} (${result.at1}/${queries.length}), recall@5 ${percent(result.at5, queries.length)} (${result.at5}/${queries.length})`);
  for (const [kind, bucket] of Object.entries(result.perKind)) {
    lines.push(`  ${kind.padEnd(28)} recall@1 ${percent(bucket.one, bucket.total).padStart(6)}  recall@5 ${percent(bucket.five, bucket.total).padStart(6)}`);
  }
  lines.push(`  per query time in node (index already built): median ${median(result.times).toFixed(1)} ms, p95 ${quantile(result.times, 0.95).toFixed(1)} ms, max ${Math.max(...result.times).toFixed(1)} ms`);
}

const guardrails = [
  ['saderat', 'single real word that is not a name prefix stays unmatched in the fallback'],
  ['zzqxv unmatched', 'nonsense stays unmatched'],
];
lines.push('', 'fallback guard checks (searchIndex with requireFuzzy)');
for (const [query, meaning] of guardrails) {
  lines.push(`  ${JSON.stringify(query)}: ${engine.searchIndex(index, query, { requireFuzzy: true }).rows.length} rows, expect 0 (${meaning})`);
}
const failures = queries.filter((item) => rankOf(afterFallback(item.query), item.number) !== 1);
lines.push('', `shipped path misses at rank 1: ${failures.length}`);
for (const item of failures) lines.push(`  [${item.kind}] ${JSON.stringify(item.query)} wanted ${item.number} ${item.name}`);
const examples = ['selvic shipin', 'shipping selvic', 'kentston properties', 'bank saderta'];
lines.push('', 'examples (fallback path)');
for (const query of examples) {
  const rows = afterFallback(query);
  lines.push(`  ${JSON.stringify(query)} -> ${rows.slice(0, 3).map((row) => `${row.number} ${row.name}`).join(' | ') || 'no rows'}`);
}

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
