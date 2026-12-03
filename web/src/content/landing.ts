import { bolt, formatInteger, independentWalk, mcpQuestions, memoTiming, of, ofac50, parity, roundtrip, savedQueries, shardStats, store, usefulness, whatIf } from './measured';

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
  { value: `${ofac50.listed} of ${ofac50.confirmed}`, label: `UK companies blocked under the OFAC 50% rule that a list lookup finds, counting listed companies only. LinkMap finds all ${ofac50.confirmed}.`, file: 'results/ofac50_counts.txt' },
  { value: formatInteger(usefulness.confirmed), label: `companies whose register page names no person. LinkMap names a person with an effective stake of 25% or more for each.`, file: 'results/usefulness.txt' },
  { value: formatInteger(shardStats.companies ?? 0), label: 'UK companies you can open as a screening memo in the browser. No server runs a query.', file: 'results/shard_stats.txt' },
  { value: of({ matched: independentWalk.agree, total: independentWalk.total }), label: 'companies where a plain Python walk of the raw register gives the same OFAC aggregate as the graph.', file: 'results/independent_walk.txt' },
] as const;

export const steps = [
  {
    title: 'Load the public registers into one store',
    body: 'LinkMap loads the PSC register, company names, the OFAC, UK and EU lists and GLEIF declared parents into one Relate store. Companies and people are nodes. Each stake is an OWNS edge that carries its published band.',
    code: '(:Person)-[:OWNS {shares_lo: 75, shares_hi: 100}]->(:Company)',
  },
  {
    title: 'Follow each ownership chain up to the people',
    body: 'Cypher follows OWNS edges up from the company and multiplies the bands along each chain. A stake held through two holding companies becomes one effective stake, a lower and an upper bound.',
    code: 'MATCH p = (t:Company {number: $number})<-[:OWNS*1..4]-(o)',
  },
  {
    title: 'Run three regimes on the same graph',
    body: 'OFAC adds up the stakes of every listed party and blocks at 50%. The UK test takes one listed party at a time, needs more than 50% and checks control. The EU test adds stakes like OFAC and checks control like the UK.',
    code: 'sum(path_lo) * 100 AS lo_pct, lo_pct >= 50 AS confirmed',
  },
] as const;

export const surfaces = [
  { title: 'In the browser, on Relate WASM', body: 'The page loads one shard into Relate compiled to WebAssembly and runs the memo Cypher in your tab.', command: 'npm --prefix web run build', source: 'results/web_api_parity_local.txt', proof: `${of(parity.random)} memos equal the CLI` },
  { title: 'On the command line', body: `The whole graph is one ${store.sizeLabel} file in the repo. You open it read-only, with no server.`, command: 'relate --database ./linkmap.rl --read-only', source: 'results/memo_timing.txt', proof: `Full memo in ${memoTiming.medianMs} ms, median` },
  { title: 'Neo4j Browser and drivers over Bolt', body: `relate serve --bolt speaks the Neo4j protocol, so the official driver and Neo4j Browser read the same file. The repo ships ${savedQueries.entries} saved queries for the Browser.`, command: 'relate serve --database ./linkmap.rl --read-only --bolt 7687', source: 'results/bolt_check.txt', proof: `neo4j-driver 6 on Bolt ${bolt.protocol}` },
  { title: 'Push to Neo4j and pull back', body: 'We push one case, the Robinbest closure, to Neo4j Community in Docker and pull it back. The verdicts do not change.', command: 'python3 scripts/bolt/neo4j_roundtrip.py', source: 'results/neo4j_roundtrip.txt', proof: roundtrip.countsMatch && roundtrip.memoIdentical ? 'Counts and memo identical' : 'Counts or memo differ' },
  { title: 'Your own agent over MCP', body: 'An MCP client gets read_cypher and get_schema on the store. Relate rejects write and schema statements.', command: 'relate serve --mcp stdio --database ./linkmap.rl --read-only', source: 'results/mcp_transcript.txt', proof: `${mcpQuestions} recorded agent questions` },
  { title: 'What-if in a rolled-back transaction', body: 'Designate one party inside a transaction, rerun the OFAC statement, roll back and check that the store did not change.', command: 'python3 scripts/what_if.py 07343707', source: 'results/what_if_check.txt', proof: `${whatIf.agree} of ${whatIf.total} equal the ranking` },
] as const;

export const caseFilters = [
  { id: 'all', label: 'All' },
  { id: 'sanctions', label: 'Sanctions', numbers: ['02873779', '01126618', '01544410'] },
  { id: 'ownership', label: 'Ownership', numbers: ['07387595', '16268871'] },
  { id: 'register', label: 'Register flags', numbers: ['08539171'] },
] as const;
