import { formatInteger, parity, store } from './measured';

export const trustRow = [
  { name: 'Companies House', detail: 'PSC register, 1 Dec 2026', url: 'https://download.companieshouse.gov.uk/en_pscdata.html' },
  { name: 'OFAC SDN', detail: 'US Treasury list', url: 'https://sanctionslistservice.ofac.treas.gov/' },
  { name: 'UK Sanctions List', detail: 'FCDO, with designation dates', url: 'https://www.gov.uk/government/publications/the-uk-sanctions-list' },
  { name: 'EU sanctions list', detail: 'Consolidated financial sanctions', url: 'https://data.europa.eu/data/datasets/consolidated-list-of-persons-groups-and-entities-subject-to-eu-financial-sanctions' },
  { name: 'GLEIF', detail: 'Declared parents, CC0', url: 'https://www.gleif.org/en/lei-data/gleif-golden-copy' },
  { name: 'Relate', detail: 'Embedded Cypher graph database', url: 'https://relatedb.ai' },
  { name: 'Neo4j', detail: 'Browser and drivers over Bolt', url: 'https://neo4j.com' },
] as const;

export const measuredStrip = [
  { value: '3 of 28', label: 'companies blocked through company blockers that a sanctions list lookup finds. LinkMap finds all 28.', file: 'results/ofac50_counts.txt' },
  { value: '124,042', label: 'companies whose register page names no person, where LinkMap names one holding 25% or more.', file: 'results/usefulness.txt' },
  { value: '1,011,235', label: 'UK companies that open as a memo in the browser, with no server running queries.', file: 'results/shard_stats.txt' },
  { value: '364 of 364', label: 'companies where a plain Python walk of the raw register agrees with the graph on the OFAC aggregate.', file: 'results/independent_walk.txt' },
] as const;

export const steps = [
  {
    title: 'One graph from public registers',
    body: 'The PSC register, company names, the OFAC, UK and EU lists and GLEIF parents load into one Relate store: companies and people as nodes, each stake an OWNS edge with its published band.',
    code: '(:Person)-[:OWNS {shares_lo: 75, shares_hi: 100}]->(:Company)',
  },
  {
    title: 'Walk the chains up to the people',
    body: 'Cypher follows OWNS edges upward from the company and multiplies the bands along each chain, so a share through two holding companies becomes one interval.',
    code: 'MATCH p = (t:Company {number: $number})<-[:OWNS*1..4]-(o)',
  },
  {
    title: 'Apply three tests to the same graph',
    body: 'OFAC adds up every blocked party\'s share and blocks at 50%. The UK test takes one designated person at a time, needs more than 50%, and checks control. The EU test adds shares like OFAC and checks control like the UK.',
    code: 'sum(path_lo) * 100 AS lo_pct, lo_pct >= 50 AS confirmed',
  },
] as const;

export const surfaces = [
  { title: 'In the browser, as WebAssembly', body: 'The page loads one closure shard into Relate WASM and runs the memo Cypher in the tab.', command: 'npm --prefix web run build', source: 'results/web_api_parity_local.txt', proof: `${formatInteger(parity.random.matched)} of ${formatInteger(parity.random.total)} memos equal the CLI` },
  { title: 'On the command line', body: `The whole graph is one ${store.sizeLabel} file in the repo, opened read-only with no server.`, command: 'relate --database ./linkmap.rl --read-only', source: 'results/memo_timing.txt', proof: 'Full memo in 4.9 ms, median' },
  { title: 'Neo4j Browser and drivers over Bolt', body: 'relate serve --bolt speaks the Neo4j protocol, so the official driver and Neo4j Browser read the same file. 20 saved queries ship for the Browser.', command: 'relate serve --database ./linkmap.rl --read-only --bolt 7687', source: 'results/bolt_check.txt', proof: 'neo4j-driver 6 on Bolt 5.4' },
  { title: 'Push to Neo4j and pull back', body: 'One case, the Robinbest closure, goes to Neo4j Community in Docker and comes back with the same verdicts.', command: 'python3 scripts/bolt/neo4j_roundtrip.py', source: 'results/neo4j_roundtrip.txt', proof: 'Counts and memo identical' },
  { title: 'Your own agent over MCP', body: 'An MCP client gets read_cypher and get_schema on the store. Write and schema statements are rejected.', command: 'relate serve --mcp stdio --database ./linkmap.rl --read-only', source: 'results/mcp_transcript.txt', proof: '3 recorded agent questions' },
  { title: 'What-if in a rolled-back transaction', body: 'Designate one party inside a transaction, rerun the OFAC statement, roll back and prove the store is unchanged.', command: 'python3 scripts/what_if.py 07343707', source: 'results/what_if_check.txt', proof: '8 of 8 equal the ranking' },
] as const;

export const caseFilters = [
  { id: 'all', label: 'All' },
  { id: 'sanctions', label: 'Sanctions', numbers: ['02873779', '01126618', '01544410'] },
  { id: 'ownership', label: 'Ownership', numbers: ['07387595', '16268871'] },
  { id: 'register', label: 'Register flags', numbers: ['08539171'] },
] as const;
