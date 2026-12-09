import type { OpenInMcp, OpenInNeo4j } from './types';
import { bolt, formatInteger, mcpQuestions, roundtrip, savedQueries } from './measured';

export const openInNeo4j = {
  steps: [
    {
      text: `Serve the store read-only over Bolt. Wait for "Bolt enabled on 127.0.0.1:7687". It took ${bolt.readySeconds} s in our check.`,
      command: 'relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap',
    },
    {
      text: 'Open the hosted Neo4j Browser with the connection address filled in. Enter the password linkmap and press Connect. Choose bolt://, not neo4j://. Recent Chrome asks before an https page may reach localhost; allow it.',
      command: 'https://browser.neo4j.io/?connectURL=bolt://neo4j@localhost:7687',
    },
    {
      text: `In the Queries panel press Upload and choose the CSV in the repository. A LinkMap folder appears with ${savedQueries.entries} saved queries. ${savedQueries.pictures} draw a graph, ${savedQueries.setters} set $number to a real case, and ${savedQueries.statements} are the statements in queries/.`,
      command: 'scripts/bolt/linkmap_saved_queries.csv',
    },
    {
      text: 'Run a statement for any company in the register by setting the parameter first.',
      command: ":param number => '01544410'",
    },
    {
      text: 'Or read the store from code with the official driver. The check connects with neo4j-driver 6, counts the nodes and runs the designation query for 01544410.',
      command: 'cd scripts/bolt && npm install && node bolt_check.mjs',
    },
  ],
  facts: [
    { value: bolt.agent, label: `server agent the official driver reads, over Bolt ${bolt.protocol}`, source: 'results/bolt_check.txt' },
    { value: formatInteger(bolt.companies), label: 'Company nodes counted over Bolt by neo4j-driver 6', source: 'results/bolt_check.txt' },
    { value: `${savedQueries.passed} of ${savedQueries.runnable}`, label: 'runnable saved queries that pass on linkmap.rl', source: 'results/saved_queries_check.txt' },
    { value: roundtrip.countsMatch && roundtrip.memoIdentical ? 'identical' : 'different', label: `memo verdicts after the 02873779 closure goes to Neo4j Community ${roundtrip.neo4j} and comes back`, source: 'results/neo4j_roundtrip.txt' },
  ],
  shots: [
    { src: '/neo4j/neo4j-browser-50-percent-02873779.png', alt: 'Neo4j Browser showing the OFAC 50% path to Robinbest Limited (02873779) as a graph, served from linkmap.rl over Bolt', width: 1400, height: 800 },
    { src: '/neo4j/neo4j-browser-saved-queries.png', alt: 'Neo4j Browser with the LinkMap folder of saved queries and the ofac_50 statement run for 02873779', width: 1400, height: 800 },
  ],
  caveats: [
    'relate push in Relate 1.5.0 sends application/vnd.neo4j.query.v1.2. Neo4j 5.26 and 2025.12 answer HTTP 415. Neo4j 2026.10 accepts it.',
    'Neo4j Community cannot store vector properties, so the round trip drops name_vec from a temporary copy first. linkmap.rl does not change.',
    'The round trip covers one case, 02873779 and every owner above it, in Docker. Pushing the whole store and pushing to Aura are untested. Neo4j does not endorse this project.',
  ],
  source: { script: 'scripts/bolt/bolt_check.mjs', file: 'results/bolt_check.txt' },
} satisfies OpenInNeo4j;

export const openInMcp = {
  command: 'relate serve --mcp stdio --database ./linkmap.rl --read-only',
  tools: [
    { name: 'read_cypher', what: 'runs one read-only Cypher statement with bound parameters and returns rows' },
    { name: 'get_schema', what: 'returns node labels, property keys and relationship types' },
  ],
  questions: [
    {
      question: 'Does anyone cross 25% in company 00186222 only through a chain of companies, and how?',
      calls: 2,
      answer: 'One owner, a person, is a confirmed 56.25 to 100% through two 2-hop chains: 37.5 to 75% via one holding company and 18.75 to 50% via another.',
    },
    {
      question: "Is company 01573317 blocked under OFAC's 50 percent rule, and owned or controlled under the UK regime?",
      calls: 2,
      answer: 'OFAC: a lead to review. KALA LIMITED holds 75 to 100% of KALA PENSION TRUST LIMITED, matched by registration number, and the company is itself listed. UK: the statement returned no rows.',
    },
    {
      question: "Which company is 'selvic shipping', and what does its screening memo say?",
      calls: 5,
      answer: 'A name search finds SELVIC SHIPPING SERVICES LIMITED (01295372). One person owns 56.25 to 100% in one chain. OFAC returns no rows. UK: M9 LOGISTICS LIMITED holds 75 to 100% with voting rights over 50%, a lead to review. No register flags.',
    },
  ],
  writeAttempt: 'A write statement over the same server returns "Only MATCH queries are allowed for read-query".',
  skill: {
    command: 'relate skill install',
    note: `Copies the Relate skill bundle, SKILL.md plus its reference files, into each coding agent it detects, for example ~/.claude/skills/relate. relate skill list and relate skill check report its state. We tested install, list, check and remove with a temporary HOME. The transcript records ${mcpQuestions} agent questions.`,
  },
  source: { script: 'scripts/mcp_transcript.py', file: 'results/mcp_transcript.txt' },
} satisfies OpenInMcp;
