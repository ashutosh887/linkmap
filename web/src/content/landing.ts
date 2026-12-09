import { agentAb, bolt, contracts, directOwnerScreen, formatInteger, httpCheck, mcpQuestions, memoTiming, of, ofac50, parity, usefulness } from './measured';

export interface Comparison {
  id: string;
  question: string;
  lookup: string;
  linkmap: string;
  linkmapTone: 'found' | 'incomplete';
  file: string;
}

export const comparisons: Comparison[] = [
  {
    id: 'blocked',
    question: 'UK companies blocked under the OFAC 50% rule, found',
    lookup: `${ofac50.listed} of ${ofac50.confirmed}`,
    linkmap: `${ofac50.confirmed} of ${ofac50.confirmed}`,
    linkmapTone: 'found',
    file: 'results/ofac50_counts.txt',
  },
  {
    id: 'direct-owners',
    question: `Of the ${directOwnerScreen.unlisted} blocked companies on no list, found by looking up each company's direct owners on the lists. ${directOwnerScreen.chainOnlyMiddleGone === directOwnerScreen.chainOnly ? 'Each' : directOwnerScreen.chainOnlyMiddleGone} of the ${directOwnerScreen.chainOnly} found only through a chain runs through a middle company since dissolved or converted`,
    lookup: `${directOwnerScreen.caught} of ${directOwnerScreen.unlisted}`,
    linkmap: `${directOwnerScreen.unlisted} of ${directOwnerScreen.unlisted}`,
    linkmapTone: 'found',
    file: 'results/direct_owner_screen.txt',
  },
  {
    id: 'agent',
    question: `An agent answering ${agentAb.questions} frozen ownership and sanctions questions, correct`,
    lookup: `${agentAb.flat} of ${agentAb.questions} with list search and raw register rows`,
    linkmap: `${agentAb.graph} of ${agentAb.questions} with LinkMap's graph tools`,
    linkmapTone: 'found',
    file: 'results/agent_ab_summary_deepseek-v3.2.txt',
  },
  {
    id: 'contracts',
    question: 'UK public contract awards to companies whose controlling owner is registered outside the UK',
    lookup: 'Not blocked',
    linkmap: `INCOMPLETE: ${formatInteger(contracts.awards)} awards to ${formatInteger(contracts.suppliers)} companies`,
    linkmapTone: 'incomplete',
    file: 'results/contracts_counts.txt',
  },
  {
    id: 'named',
    question: `Of ${formatInteger(usefulness.population)} companies whose register page names no person, a person named at 25% or more`,
    lookup: 'None',
    linkmap: formatInteger(usefulness.confirmed),
    linkmapTone: 'found',
    file: 'results/usefulness.txt',
  },
];

export const surfaces = [
  { title: 'Browser, on Relate WASM', body: 'Relate loads the slice of the store that holds the company into your tab and runs the memo Cypher there.', command: 'npm --prefix web run build', proof: `${of(parity.random)} memos equal the CLI`, source: 'results/web_api_parity_local.txt' },
  { title: 'Command line', body: 'The whole graph is one file. Relate opens it read-only, with no server.', command: 'relate --database ./linkmap.rl --read-only', proof: `Full memo in ${memoTiming.medianMs} ms, median`, source: 'results/memo_timing.txt' },
  { title: 'MCP agent tools', body: 'An MCP client gets read_cypher and get_schema. Relate refuses writes.', command: 'relate serve --mcp stdio --database ./linkmap.rl --read-only', proof: `${mcpQuestions} recorded agent questions`, source: 'results/mcp_transcript.txt' },
  { title: 'Neo4j Browser over Bolt', body: 'The official driver and Neo4j Browser read the same file.', command: 'relate serve --database ./linkmap.rl --read-only --bolt 7687', proof: `neo4j-driver 6 on Bolt ${bolt.protocol}`, source: 'results/bolt_check.txt' },
  { title: 'HTTP Query API', body: 'The Neo4j Query API v2 shape, read-only, with a credential.', command: 'relate serve --database ./linkmap.rl --read-only --http 7474 --auth linkmap:$PASSWORD', proof: `${httpCheck.passed} of ${httpCheck.total} checks pass, rows equal the CLI`, source: 'results/relate_http_check.txt' },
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

export const LANDING_FEATURES = ['two-laws', 'chains', 'as-of', 'set-aside', 'relate-plan', 'ci-gate', 'mutation-test', 'portfolio', 'what-if'] as const;
