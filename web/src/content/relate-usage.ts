import type { RelateSurface } from './types';
import { RELATE_WASM_VERSION } from '../lib/relateVersion';
import { extension, formatInteger, schemaCountsMeasured, searchTiming, shardStats, store } from './measured';

export const relateUsage = [
  {
    id: 'cli',
    title: 'CLI on a single-file .rl store',
    why: 'The whole graph is one file that ./setup.sh downloads to the repo root. An analyst, a judge or an agent opens it with no server and no credentials. A memo is a set of read-only statements, so it needs no writer lease.',
    language: 'bash',
    code: 'relate --database ./linkmap.rl --read-only --mode envelope "MATCH (n) RETURN count(n) AS n"',
  },
  {
    id: 'wasm',
    title: 'WASM in the browser',
    why: `The page loads @relate/relate-wasm ${RELATE_WASM_VERSION}, fetches the slice of the store that holds the company, imports it into a fresh store in the tab and runs the memo Cypher. No server runs a query and no company name leaves the browser.`,
    language: 'bash',
    code: `python3 scripts/build_shards.py   # ${formatInteger(shardStats.shard_files ?? 0)} shard files + ${formatInteger(shardStats.name_files ?? 0)} name files, ${((shardStats.bytes_total ?? 0) / 1e6).toFixed(1)} MB, served as static files`,
  },
  {
    id: 'mcp',
    title: 'MCP server, read-only',
    why: 'An agent queries the store without write access. Relate exposes read_cypher and get_schema and rejects write and schema statements.',
    language: 'bash',
    code: 'relate serve --mcp stdio --database ./linkmap.rl --read-only',
  },
  {
    id: 'fulltext',
    title: 'Full-text index',
    why: `The index finds a company by name, and the memo's fixed Cypher runs from that match. Relate rebuilds the index each time it opens the store, so a CLI name search takes ${((searchTiming.selvicWallMs) / 1000).toFixed(1)} s of wall-clock time.`,
    language: 'cypher',
    code: "MATCH (c:Company)\nSEARCH c IN (FULLTEXT INDEX company_name FOR $q LIMIT 10) SCORE AS score\nRETURN c.number AS number, c.name AS name, c.status AS status, score\nORDER BY score DESC, number",
  },
  {
    id: 'vector',
    title: 'Vector index and SEARCH',
    why: `Matches people to list entries by name plus birth month and year. The birth-month filter sits inside SEARCH, so Relate runs one search per listed name, ${formatInteger(schemaCountsMeasured.nodes.ListedName ?? 0)} in all. The index uses hashed trigram vectors of 128 dimensions with cosine similarity.`,
    language: 'cypher',
    code: "CREATE VECTOR INDEX person_name_vec IF NOT EXISTS FOR (n:Person) ON (n.name_vec) WITH [n.birth_ym]\nOPTIONS {indexConfig: {`vector.dimensions`: 128, `vector.similarity_function`: 'cosine'}}\n\nMATCH (p:Person) SEARCH p IN (VECTOR INDEX person_name_vec FOR ln.vec\n  WHERE p.birth_ym = ym LIMIT 10) SCORE AS similarity\nWHERE similarity >= 0.9 RETURN p.id AS person, similarity",
  },
  {
    id: 'extension',
    title: 'The relate run linkmap extension',
    why: `Anyone can rebuild the graph from the staged source files with one command, person matching and ceased owners included. The result matches linkmap.rl on ${extension.matched} of ${extension.compared} counted lines.`,
    language: 'bash',
    code: 'relate extension install linkmap --github ashutosh887/linkmap@v1.0.0\nRELATE_LOAD_CSV_DIR=$PWD/data/work relate run linkmap --database my.rl\nrelate clone my.rl linkmap.rl',
  },
  {
    id: 'clone',
    title: 'relate clone',
    why: `It compacts a store into a smaller file. The extension writes ${extension.uncompactedMb} MB uncompacted, and the compacted store is ${store.sizeLabel}.`,
    language: 'bash',
    code: 'relate clone my.rl linkmap.rl',
  },
  {
    id: 'bolt',
    title: 'Bolt for Neo4j drivers and Neo4j Browser',
    why: 'relate serve --bolt speaks the Neo4j wire protocol, so the official Neo4j drivers and Neo4j Browser open linkmap.rl unchanged. scripts/bolt/bolt_check.mjs connects with neo4j-driver 6, reads the server agent, counts the nodes and runs queries/owners_on_designation_date.cypher for 01544410.',
    language: 'bash',
    code: 'relate serve --database ./linkmap.rl --read-only --bolt 7687\n# Neo4j Browser: connect to bolt://127.0.0.1:7687 as user relate with the printed token\ncd scripts/bolt && npm install && node bolt_check.mjs',
  },
] satisfies RelateSurface[];
