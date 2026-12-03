import type { RelateSurface } from './types';
import { store } from './measured';

export const relateUsage = [
  {
    id: 'cli',
    title: 'CLI on a single-file .rl store',
    why: 'The whole graph is one file in the repo. A judge, an analyst or an agent opens it with no server and no credentials. A memo is a set of read-only statements, so no writer lease is needed.',
    language: 'bash',
    code: 'relate --database ./linkmap.rl --read-only --mode envelope "MATCH (n) RETURN count(n) AS n"',
  },
  {
    id: 'wasm',
    title: 'WASM in the browser',
    why: 'The page loads @relate/relate-wasm 1.5.0, fetches one closure shard for the company, imports it into a fresh store in the tab and runs the memo Cypher. No server runs queries and no company name leaves the browser.',
    language: 'bash',
    code: 'python3 scripts/build_shards.py   # 204 closure shards + 103 name files, 86 MB, served as static files',
  },
  {
    id: 'mcp',
    title: 'MCP server, read-only',
    why: 'An agent can query the store without write access. Relate exposes read_cypher and get_schema, and rejects write and schema statements.',
    language: 'bash',
    code: 'relate serve --mcp stdio --database ./linkmap.rl --read-only',
  },
  {
    id: 'fulltext',
    title: 'Full-text index',
    why: 'Finds a company by name. Fixed Cypher takes over after the hit. The index is rebuilt each time the store opens, which is why CLI name search takes about 4.6 s.',
    language: 'cypher',
    code: "MATCH (c:Company)\nSEARCH c IN (FULLTEXT INDEX company_name FOR $q LIMIT 10) SCORE AS score\nRETURN c.number AS number, c.name AS name, c.status AS status, score\nORDER BY score DESC, number",
  },
  {
    id: 'vector',
    title: 'Vector index and SEARCH',
    why: 'Matches people to list entries by name and birth month and year. The birth-month filter goes inside SEARCH, so 25,931 searches replace 327,855. The index uses hashed trigram vectors of 128 dimensions with cosine similarity.',
    language: 'cypher',
    code: "CREATE VECTOR INDEX person_name_vec IF NOT EXISTS FOR (n:Person) ON (n.name_vec) WITH [n.birth_ym]\nOPTIONS {indexConfig: {`vector.dimensions`: 128, `vector.similarity_function`: 'cosine'}}\n\nMATCH (p:Person) SEARCH p IN (VECTOR INDEX person_name_vec FOR ln.vec\n  WHERE p.birth_ym = ym LIMIT 10) SCORE AS similarity\nWHERE similarity >= 0.9 RETURN p.id AS person, similarity",
  },
  {
    id: 'extension',
    title: 'Extension: relate run linkmap',
    why: 'Anyone can rebuild the graph from the staged source files with one command. It runs the graph build only; person matching and ceased owners are not in it yet.',
    language: 'bash',
    code: 'relate extension install linkmap --github ashutosh887/linkmap@v1.0.0\nRELATE_LOAD_CSV_DIR=$PWD/data/work relate run linkmap --database my.rl\nrelate clone my.rl linkmap.rl',
  },
  {
    id: 'clone',
    title: 'relate clone',
    why: `Compacts a store into a smaller file. The extension wrote 306.9 MB uncompacted, and the final store, after the EU list and GLEIF layer, is ${store.sizeLabel}.`,
    language: 'bash',
    code: 'relate clone my.rl linkmap.rl',
  },
  {
    id: 'bolt',
    title: 'Bolt: Neo4j drivers and Neo4j Browser',
    why: 'relate serve --bolt speaks the Neo4j wire protocol, so the official Neo4j drivers and Neo4j Browser open linkmap.rl unchanged. scripts/bolt/bolt_check.mjs connects with neo4j-driver 6, reads the server agent Relate/1.5.0 over Bolt 5.4, counts the nodes and runs queries/owners_on_designation_date.cypher for 01544410.',
    language: 'bash',
    code: 'relate serve --database ./linkmap.rl --read-only --bolt 7687\n# Neo4j Browser: connect to bolt://127.0.0.1:7687 as user relate with the printed token\ncd scripts/bolt && npm install && node bolt_check.mjs',
  },
] satisfies RelateSurface[];
