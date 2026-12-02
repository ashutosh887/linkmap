import type { FaqItem } from './types';

export const faq = [
  {
    question: 'Is this legal advice?',
    answer: 'No. A screening memo is a lead list for a compliance analyst, with every line re-runnable. It is not a sanctions determination, and a match to review is not an identity.',
  },
  {
    question: 'How are people matched to sanctions lists?',
    answer: 'By name plus birth month and year. Vector SEARCH finds close names among people born in the list entry\'s month, and a candidate stays only when at least 2 name tokens agree and the register surname appears in the list name. When the register\'s birth month and year fall inside a list date of birth, the edge is a match to review. When the list gives no usable date, the edge stays a lead. When every list date excludes the register date, the edge is dropped.',
  },
  {
    question: 'Why are stakes shown as bands?',
    answer: 'Companies House publishes bands such as 25-50%, not exact shares. Each chain is an interval: the product of the lower bounds and the product of the upper bounds. Confirmed means the lower bound reaches the threshold. Possible means only the upper bound does.',
  },
  {
    question: 'Why does the browser not need a server?',
    answer: 'The page fetches one static closure shard for the company (a median 365 KB), cuts out its upstream ownership closure of up to 6 hops, loads it into a Relate WASM store in the tab and runs the memo Cypher there. A Vercel function that ran the full store was killed for running out of memory on 3 of 3 requests, so the page uses static files instead.',
  },
  {
    question: 'What is a witness?',
    answer: 'Each stake carries the "k of N" ownership relationships that establish it, where N is the 1,204,014 ownership edges in the store. The count can be re-run as one query, so a number on the memo can be checked.',
  },
  {
    question: 'What are the limits?',
    answer: 'The data is a snapshot of 2026-12-01 and is not updated. Stakes are bands. A foreign parent ends a chain because it has no register entry above it. Designation dates cover the UK list only. Person matches are to review, never identities. See the limits on the results page for the full list.',
  },
  {
    question: 'What does INCOMPLETE on a memo mean?',
    answer: 'The screen reached an owner with no ownership record above it: a company outside the UK register data, or a UK company with no PSC record. The memo names that owner and how many hops away it is. A verdict of not blocked does not cover what sits behind it. A company with no owner and no register statement is INCOMPLETE as well. 384,404 of 1,011,235 companies carry the label.',
  },
  {
    question: 'What is the One designation away section?',
    answer: 'Up to 5 parties whose designation alone would put the company at a confirmed 50% or more under the OFAC rule. Any parent that holds 50% or more counts, so the section shows on 730,092 companies. It is a lower bound of what one designation would reach. It is not a risk score and it accuses no one.',
  },
  {
    question: 'Can I put the verdict on my own page?',
    answer: 'Yes. Each memo makes an SVG badge with the OFAC and UK rulings, and INCOMPLETE when it applies. Copy it as Markdown or HTML, or download the file. The badge links back to the memo. It is a screening lead, not a determination.',
  },
  {
    question: 'Is a portfolio uploaded anywhere?',
    answer: 'No. On the portfolio page the list of up to 500 company numbers stays in the browser. Each company is screened with the same Cypher as its memo, in Relate compiled to WebAssembly, and the page makes only static file requests for closure shards. In a check of 100 companies the verdicts equalled the command-line memo on all 100.',
  },
  {
    question: 'What does the what-if page show?',
    answer: 'For each owner in the register, how many companies the OFAC 50 Percent Rule would newly put at a confirmed 50% or more if that one party were designated. Each case runs in a Relate transaction on a copy of the store and is rolled back. It measures how much a party holds, not how likely a designation is. The entries are leads for an analyst and no party is accused.',
  },
  {
    question: 'Can I open the store in Neo4j or from my own agent?',
    answer: 'Yes. relate serve --bolt lets Neo4j Browser and the official Neo4j drivers read linkmap.rl, with 16 saved queries to import. relate serve --mcp stdio gives an MCP client two read-only tools, and relate skill install teaches a coding agent Relate. Steps and three recorded agent questions are on the how-it-works page. A push of one case to Neo4j Community round-trips; pushing the whole store or to Aura is untested.',
  },
] satisfies FaqItem[];
