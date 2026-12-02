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
] satisfies FaqItem[];
