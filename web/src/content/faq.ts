import type { FaqItem } from './types';
import {
  agentAb, asOf, ciGate, citecheck, formatInteger, incomplete, memoPlans, memoTiming, mutation, of, ofac50, oneAway, portfolioCheck, savedQueries, setAside,
  shardStats, sqlBaseline, verdicts, whatIf,
  store,
} from './measured';
import { abStoreNote } from './results';

const scope = verdicts.companies;

export const faq = [
  {
    question: 'What is LinkMap?',
    answer: 'LinkMap is a free screening tool for UK companies, written for compliance analysts. It follows the Companies House register of people with significant control up through chains of owning companies. Then it runs the OFAC 50% rule and the UK and EU owned or controlled tests on the same graph. You get a screening memo, and every line of it is a Cypher statement you can run again on the store that ./setup.sh downloads.',
  },
  {
    question: 'Is this legal advice?',
    answer: 'No. A screening memo is a list of leads for a compliance analyst, and you can re-run every line. It is not a sanctions determination. A person match is a lead or a match to review, never an identity.',
  },
  {
    question: 'How is this different from searching a sanctions list?',
    answer: `A list names parties, not the companies they own. Counting every owner LinkMap treats as listed, company or person, the OFAC 50% rule blocks ${ofac50.confirmed} UK companies, and a list lookup finds ${ofac50.listed} of them. LinkMap finds all ${ofac50.confirmed} and shows the chain that blocks each one (results/ofac50_counts.txt).`,
  },
  {
    question: 'Why do the US and UK tests give different answers?',
    answer: `OFAC adds up the stakes of all listed parties and blocks a company they own 50% or more of in aggregate. The UK test looks at one listed party at a time, needs more than 50% and has a separate test for control. On the same graph, counting listed companies only, OFAC alone blocks ${scope.ofacOnly} companies, both regimes reach ${scope.both}, and the UK test alone reaches ${scope.ukOnly} (results/sanctions_verdict_counts.txt).`,
  },
  {
    question: 'How does LinkMap match people to sanctions lists?',
    answer: 'By name plus birth month and year. Relate vector SEARCH finds close names among people born in the list entry\'s month. A candidate stays only when 2 or more name tokens agree and the register surname appears in the list name. If the birth month and year fall inside a list date of birth, the link is a match to review. If the list gives no usable date, it stays a lead. If every list date excludes the register date, LinkMap drops the link.',
  },
  {
    question: 'Why does LinkMap show stakes as bands?',
    answer: 'Companies House publishes bands such as 25-50%, not exact shares. Each chain is an interval, the product of the lower bounds and the product of the upper bounds. Confirmed means the lower bound reaches the threshold. Possible means only the upper bound does.',
  },
  {
    question: 'Does the browser send company names to a server?',
    answer: `No. The page fetches one static file, the slice of the store that holds the company, a median ${formatInteger(shardStats.shard_bytes_median ?? 0)} bytes (results/shard_stats.txt). It loads every owner above the company into Relate compiled to WebAssembly in your tab and runs the memo Cypher there. A server function that loaded the full store ran out of memory, so the site serves static files instead.`,
  },
  {
    question: 'What does INCOMPLETE on a memo mean?',
    answer: `The screen reached an owner with no ownership record above it, so the answer does not cover what sits behind that owner. The owner is a company outside the UK register data or a UK company with no PSC record. The memo names it and says how many hops away it is. A company with no owner and no register statement is INCOMPLETE as well. ${formatInteger(incomplete.total)} of ${formatInteger(incomplete.companies)} companies carry the label (results/incomplete_counts.txt).`,
  },
  {
    question: 'What is the One designation away section?',
    answer: `It lists up to 5 parties whose designation alone would put the company at a confirmed 50% or more under the OFAC 50% rule. Any parent that holds 50% or more counts, so ${formatInteger(oneAway.shown)} companies show the section (results/one_away_counts.txt). It is a lower bound of what one designation would reach. It is not a risk score and accuses no one.`,
  },
  {
    question: 'What is an edge count?',
    answer: `An edge count reads "k of N". k is the number of ownership relationships behind a stake, and N is the ${formatInteger(memoTiming.witnessEdges)} OWNS edges in the store. One query re-runs the count, so you can check any number on the memo.`,
  },
  {
    question: 'Can I screen a whole portfolio?',
    answer: `Yes. The portfolio page takes up to 500 company numbers at once, and the list stays in your browser. Each company runs the same Cypher as its memo. In a check of ${portfolioCheck.total} companies the page's answers equalled the CLI memo for ${portfolioCheck.equal} (results/portfolio_check.txt).`,
  },
  {
    question: 'What does the what-if page show?',
    answer: `It ranks owners by how many companies the OFAC 50% rule would newly put at a confirmed 50% or more if that one party were designated. Each case runs in a Relate transaction on a copy of the store and rolls back. The transaction agreed with the ranking for ${whatIf.agree} of ${whatIf.total} top parties (results/what_if_check.txt). The ranking measures how much a party holds, not how likely a designation is.`,
  },
  {
    question: 'Can I open the store in Neo4j or from my own agent?',
    answer: `Yes. relate serve --bolt lets Neo4j Browser and the official Neo4j drivers read linkmap.rl, and the repo ships ${savedQueries.entries} saved queries for the Browser. relate serve --mcp stdio --read-only gives an MCP client read-only tools. One case pushed to Neo4j Community and pulled back gives the same answers (results/neo4j_roundtrip.txt). A whole-store push and Aura are untested. Neo4j does not endorse this project.`,
  },
  {
    question: 'Can I put the answer on my own page?',
    answer: 'Yes. Each memo makes an SVG badge with the OFAC and UK answers, plus INCOMPLETE when it applies. Copy it as Markdown or HTML, or download the file. The badge links back to the memo. It is a screening lead, not a determination.',
  },
  {
    question: 'Would SQL do the same?',
    answer: `It gets the same answer, and once the data is loaded SQLite is faster. On the ${formatInteger(sqlBaseline.edges)} banded OWNS edges Relate exports, ${sqlBaseline.sqlVariants} SQL versions of the OFAC 50% walk in SQLite and DuckDB find the same ${sqlBaseline.blocked} blocked companies with the same bands. SQLite's statement takes ${sqlBaseline.sqliteMs} ms against Relate's ${sqlBaseline.relateMs} ms. The cost is in writing it. SQLite rejects a sum inside a recursive query, so the SQL version unrolls the rule into ${sqlBaseline.rounds} rounds or loops it from Python. DuckDB's plain recursive query gives ${sqlBaseline.fixtureWrong} blocked parties where the answer is ${sqlBaseline.fixtureRight} on a four-company test case. An unbounded walk through an ownership loop never stops on its own (results/sql_baseline.txt).`,
  },
  {
    question: 'What happens if one record is wrong?',
    answer: `On a blocked memo, set that record aside. The page rebuilds the graph in your tab without it, reruns the OFAC 50% rule and says whether the company stays blocked. For ${setAside.agree} of ${setAside.total} blocked companies, the records that unblock a company alone are the same as the critical records in results/support_set.txt (results/setaside_check.txt). Across the whole rule, a mutation test alters ownership records in ${mutation.kinds} ways and compares Relate with a plain Python walk. They agree on ${of({ matched: mutation.agree, total: mutation.total })}, and the ${mutation.disagree} others sit deeper than the statement's ${mutation.hops} hops (results/mutation_check.txt).`,
  },
  {
    question: 'Was this company owned or controlled by a designated party on a past date?',
    answer: `On any memo with a UK-designated party in its graph, "The answer on a past date" runs the UK test on the graph as it stood on a date you pick. It counts stakes filed by then and not yet ended, and parties designated by then. Chelsea FC reads owned or controlled on 10 March 2022, the day the UK designated Roman Abramovich, and not the day before or today. Over all ${asOf.dates} designation dates, ${formatInteger(asOf.reached)} companies became owned or controlled on the day and the UK list named ${asOf.namedOnTheDay} of them (results/asof_replay.txt). It covers the UK only, because the OFAC list carries no designation dates.`,
  },
  {
    question: 'Can I see how Relate runs the memo queries?',
    answer: `Yes. In "The queries behind this memo", Profile every memo statement runs PROFILE on all ${memoPlans.perCompany} statements in Relate in your tab, with rows, query time and DB hits per operator and Relate's notices. Explain and Profile also work on any single statement in the console. A check returned a plan for ${memoPlans.explained} of ${memoPlans.statements} statements over ${memoPlans.companies.length} companies (results/memo_plans.txt).`,
  },
  {
    question: 'Can I run the screen in CI?',
    answer: `Yes. scripts/ci_gate.py reads a CSV of company numbers, screens each against linkmap.rl, read-only, and exits ${ciGate.blockedExit} when one is blocked or listed under OFAC, UK or EU rules, and ${ciGate.clearExit} when the list is clear. examples/ci-gate.yml is a GitHub Actions job that fails a pull request this way (results/ci_gate_example.txt).`,
  },
  {
    question: 'Does an agent answer better with LinkMap?',
    answer: `In a paired test, DeepSeek V3.2 answered ${agentAb.graph} of ${agentAb.questions} frozen questions right with LinkMap's graph tools and ${agentAb.flat} without them (results/agent_ab_summary_deepseek-v3.2.txt). With LinkMap, ${citecheck.graph.says} of the ${citecheck.graph.cited} records the answers cite say what the answer claims, ${citecheck.graph.pct}. Without it, ${citecheck.flat.says} of ${citecheck.flat.cited} do (results/citecheck.txt). ${abStoreNote}`,
  },
  {
    question: 'Does anyone else do this?',
    answer: 'Sayari, Moody\'s Orbis and Dow Jones publish about the OFAC 50% rule and may compute it inside their paid products. We found no open, re-runnable implementation that applies it to the UK register with the chain and the Cypher behind each answer.',
  },
  {
    question: 'What are the limits?',
    answer: `The register and lists are a snapshot of ${store.snapshot}, rechecked for every blocked chain against the live register on ${store.liveChecked} and the lists fetched ${store.listsFetched}, and not real-time. Stakes are bands. A foreign parent ends a chain because the UK register has no entry above it. Designation dates cover the UK list only. Person matches are leads or matches to review, never identities. The results page lists every limit.`,
  },
] satisfies FaqItem[];
