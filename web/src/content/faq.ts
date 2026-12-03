import type { FaqItem } from './types';

export const faq = [
  {
    question: 'What is LinkMap?',
    answer: 'LinkMap is a free screening tool for UK companies. It follows the Companies House register of people with significant control up through chains of owning companies, then applies the US OFAC 50 Percent Rule and the UK owned-or-controlled test to the same graph. The output is a screening memo, and every line of it is a Cypher statement you can run again on the store in the repository.',
  },
  {
    question: 'Is this legal advice?',
    answer: 'No. A screening memo is a lead list for a compliance analyst, with every line re-runnable. It is not a sanctions determination, and a person match is a lead to review, never an identity.',
  },
  {
    question: 'How is this different from searching a sanctions list?',
    answer: 'A list names parties, not the companies they own. Of 28 UK companies that the OFAC 50 Percent Rule blocks through company blockers, a list lookup finds 3. LinkMap finds all 28, each with the chain that blocks it (results/ofac50_counts.txt).',
  },
  {
    question: 'Why do the US and UK tests give different answers?',
    answer: 'OFAC adds up the stakes of all blocked parties, and a company owned 50% or more in aggregate is blocked. The UK test looks at one designated person at a time, needs more than 50%, and has a separate control limb. On the same graph, 25 companies are blocked by OFAC only, 3 by both and 4 by the UK only (results/sanctions_verdict_counts.txt, company blockers).',
  },
  {
    question: 'How are people matched to sanctions lists?',
    answer: 'By name plus birth month and year. Relate vector SEARCH finds close names among people born in the list entry\'s month. A candidate stays only when 2 or more name tokens agree and the register surname appears in the list name. If the birth month and year fall inside a list date of birth, the edge is a match to review. If the list gives no usable date, it stays a lead. If every list date excludes the register date, the edge is dropped.',
  },
  {
    question: 'Why are stakes shown as bands?',
    answer: 'Companies House publishes bands such as 25-50%, not exact shares. Each chain is an interval: the product of the lower bounds and the product of the upper bounds. Confirmed means the lower bound reaches the threshold. Possible means only the upper bound does.',
  },
  {
    question: 'Does the browser send company names to a server?',
    answer: 'No. The page fetches one static closure shard for the company (median 388,157 bytes, results/shard_stats.txt), loads the company\'s upstream ownership into Relate compiled to WebAssembly in the tab, and runs the memo Cypher there. A server function that loaded the full store ran out of memory on 3 of 3 requests, so the site uses static files instead.',
  },
  {
    question: 'What does INCOMPLETE on a memo mean?',
    answer: 'It means the screen reached an owner with no ownership record above it, so the verdict does not cover what sits behind that owner. The owner is a company outside the UK register data or a UK company with no PSC record, and the memo names it and how many hops away it is. A company with no owner and no register statement is INCOMPLETE as well. 432,110 of 1,011,235 companies carry the label (results/incomplete_counts.txt).',
  },
  {
    question: 'What is the One designation away section?',
    answer: 'It lists up to 5 parties whose designation alone would put the company at a confirmed 50% or more under the OFAC rule. Any parent that holds 50% or more counts, so the section shows on 730,063 companies (results/one_away_counts.txt). It is a lower bound of what one designation would reach. It is not a risk score and it accuses no one.',
  },
  {
    question: 'What is a witness?',
    answer: 'A witness is the "k of N" count of ownership relationships behind a stake, where N is the 1,204,014 ownership edges in the store. The count re-runs as one query, so a number on the memo can be checked.',
  },
  {
    question: 'Can I screen a whole portfolio?',
    answer: 'Yes, up to 500 company numbers at once on the portfolio page, and the list never leaves the browser. Each company runs the same Cypher as its memo. In a check of 100 companies the verdicts equalled the command-line memo on all 100 (results/portfolio_check.txt).',
  },
  {
    question: 'What does the what-if page show?',
    answer: 'It ranks owners by how many companies the OFAC 50 Percent Rule would newly put at a confirmed 50% or more if that one party were designated. Each case runs in a Relate transaction on a copy of the store and is rolled back, and the transaction agreed with the ranking for 8 of 8 top parties (results/what_if_check.txt). It measures how much a party holds, not how likely a designation is.',
  },
  {
    question: 'Can I open the store in Neo4j or from my own agent?',
    answer: 'Yes. relate serve --bolt lets Neo4j Browser and the official Neo4j drivers read linkmap.rl, and 20 saved queries ship for the Browser. relate serve --mcp stdio --read-only gives an MCP client read-only tools. One case pushed to Neo4j Community and pulled back gives the same verdicts (results/neo4j_roundtrip.txt); a whole-store push and Aura are untested.',
  },
  {
    question: 'Can I put the verdict on my own page?',
    answer: 'Yes. Each memo makes an SVG badge with the OFAC and UK rulings, and INCOMPLETE when it applies. Copy it as Markdown or HTML, or download the file. The badge links back to the memo. It is a screening lead, not a determination.',
  },
  {
    question: 'What are the limits?',
    answer: 'The data is a snapshot of 1 December 2026 and is not updated. Stakes are bands. A foreign parent ends a chain because it has no register entry above it. Designation dates cover the UK list only. Person matches are leads to review, never identities. The results page lists every limit.',
  },
] satisfies FaqItem[];
