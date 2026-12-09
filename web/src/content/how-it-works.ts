import type { HowItWorksSection } from './types';
import { asOf, ceasedParity, ciGate, formatInteger, memoPlans, mutation, of, setAside, sqlBaseline } from './measured';

export const howItWorks = [
  {
    id: 'build',
    title: 'Build the graph',
    paragraphs: ['scripts/build_graph.py reads the Companies House PSC snapshot and turns each statement of control into OWNS, with a share band, or CONTROLS, with no share. BasicCompanyData supplies names. build_sanctions.py and build_uk_sanctions.py add the OFAC and UK lists, and later steps add the EU list and GLEIF declared parents.'],
  },
  {
    id: 'match',
    title: 'Match companies to the lists',
    paragraphs: ['LinkMap joins a company to a list entry by exact registration number when the entry has one that exists in Companies House data. Otherwise it joins by an exact normalised name with a single candidate, of at least two tokens, not through an alias alone. A person counts only when the birth month and year on the list also agree with the register, and the name is not so common in the register that a shared month is likely. A person matched by name alone is a lead to review and never gives a verdict. Weaker name matches stay in the store, marked weak, and never count as a listed party.'],
  },
  {
    id: 'chains',
    title: 'Follow chains and multiply bands',
    paragraphs: ['Chains run up to 4 OWNS hops for ownership and 6 for the OFAC 50% rule, with no repeated node on a chain. Each stake is an interval, so a chain is the product of the lower bounds and the product of the upper bounds. The chains of one owner sum to its effective stake, capped at 100.'],
    code: '75-100% x 50-75% = 37.5-75%',
  },
  {
    id: 'verdicts',
    title: 'Give a verdict under each regime',
    paragraphs: ['The 25% rule gives confirmed or possible. The OFAC 50% rule sums over all chains of every listed party and over listed intermediaries, and caps at 100. The UK test counts one listed party\'s own chains only, and adds a control test for the right to appoint or remove directors, significant influence or control, or voting rights over 50%. The EU test sums like OFAC and checks control like the UK.'],
  },
  {
    id: 'witness',
    title: 'Show the witness count',
    paragraphs: ['Each stake carries its witness count, k of N: the OWNS edges behind the stake out of all OWNS edges in the store. One query re-runs the count.'],
  },
  {
    id: 'set-aside',
    title: 'Set a record aside',
    paragraphs: [
      'A blocked memo lists the records its block rests on: every ownership record on a chain of up to 6 hops from a strongly listed party, and each such party\'s OFAC list match. Set one aside and the page rebuilds the loaded graph without it in a scratch Relate database in the tab, reruns queries/ofac_50.cypher and says whether the company stays blocked. Nothing is written to the loaded copy.',
      `A check runs this for every blocked company through the page's own worker: for ${setAside.agree} of ${setAside.total}, the records that unblock the company alone are exactly the critical records in results/support_set.txt (results/setaside_check.txt).`,
    ],
  },
  {
    id: 'as-of',
    title: 'Run the verdict on a past date',
    paragraphs: [
      'queries/uk_owned_or_controlled_as_of.cypher takes a date. A stake counts if Companies House was notified of it on or before that date and it had not ended by then; ended stakes stay in the store as OWNED for companies tied to a listed party. A party counts if its UK Sanctions List entry was designated on or before that date. The memo runs it in the tab for the day before and the day of each designation, today, or any date you type.',
      `scripts/asof_replay.py runs it for all ${asOf.dates} designation dates: ${formatInteger(asOf.reached)} companies became owned or controlled on the day, and the UK list named ${asOf.namedOnTheDay} of them that day. On today's date it returns the same ${asOf.todayCompanies} companies as the current statement (results/asof_replay.txt). UK only, because the OFAC list carries no designation dates.`,
    ],
  },
  {
    id: 'people',
    title: 'Match people by name and birth month and year',
    paragraphs: ['Vector SEARCH runs from each listed name into a Person index filtered to the list birth month. A candidate stays when at least 2 name tokens agree and the register surname appears in the list name. A date of birth match is a match to review. A match by name alone is a lead. Neither is an identity.'],
  },
  {
    id: 'ceased',
    title: 'Keep ceased owners',
    paragraphs: [`OWNED edges record stakes that ended, and UK designations carry their designation date. The memo lists the owners on that date and flags stakes that ended afterwards as a divestment to review. The page and the CLI give the same owners on that date for ${of({ matched: ceasedParity.agree, total: ceasedParity.total })} companies whose chain crosses an ended stake (results/ceased_chain_parity.txt).`],
  },
  {
    id: 'browser',
    title: 'Run it in the tab',
    paragraphs: ['The page fetches one shard, loads the company\'s upstream ownership into a fresh Relate WASM store and runs the same Cypher. It needs no server and no keys. We check that the browser and the CLI return the same screening values.'],
  },
  {
    id: 'plans',
    title: "Read Relate's plan",
    paragraphs: [
      `In the memo, Explain shows the operator tree Relate plans for a statement without running it, and Profile runs it and adds rows, time and DB hits per operator, with Relate's own notices such as a missing index. Profile every memo statement does this for all ${memoPlans.perCompany} statements at once, live on @relate/relate-wasm in the tab.`,
      `For ${memoPlans.companies.length} companies, EXPLAIN returned a plan for ${memoPlans.explained} of ${memoPlans.statements} memo statements and PROFILE for ${memoPlans.profiled} of ${memoPlans.profileTotal} (results/memo_plans.txt).`,
    ],
  },
] satisfies HowItWorksSection[];

export const howItWorksChecks: HowItWorksSection[] = [
  {
    id: 'sql',
    title: 'Check the walk in SQL',
    paragraphs: [
      `The OFAC 50% walk also runs as recursive SQL in SQLite and DuckDB, on the ${formatInteger(sqlBaseline.edges)} banded OWNS edges Relate exports. Each of the ${sqlBaseline.sqlVariants} SQL versions finds the same ${sqlBaseline.blocked} blocked companies with the same bands. Once loaded, SQLite's statement is faster: ${sqlBaseline.sqliteMs} ms against Relate's ${sqlBaseline.relateMs} ms.`,
    ],
    bullets: [
      `SQLite rejects a sum inside a recursive query, and the 50% rule sums the stakes of every blocked owner, so the rule is unrolled into ${sqlBaseline.rounds} rounds or looped from Python.`,
      `DuckDB accepts the sum in a plain recursive step, but each step sees only the last step's rows: on a four-company fixture it finds ${sqlBaseline.fixtureWrong} blocked parties where the answer is ${sqlBaseline.fixtureRight}. The correct single statement needs DuckDB's own USING KEY extension.`,
      `Ownership loops: an unbounded walk from a company in a loop was still producing rows at ${formatInteger(sqlBaseline.cycleRows)} when stopped (results/sql_baseline.txt).`,
    ],
  },
  {
    id: 'mutation',
    title: 'Alter the records and compare',
    paragraphs: [
      `A mutation test alters each target's ownership records in ${mutation.kinds} ways, such as dropping a stake, moving a band, adding a loop or repointing a stake to a listed party, and in combinations. Relate screens each version with the OFAC 50% statement, and a plain Python walk with no graph and no Cypher screens the same records.`,
      `They agree on ${of({ matched: mutation.agree, total: mutation.total })}. The ${mutation.disagree} that disagree reach a company deeper than the statement's ${mutation.hops} OWNS hops below a listed party, where the walk has no limit, and ${mutation.unexplained} are unexplained (results/mutation_check.txt).`,
    ],
  },
  {
    id: 'ci-gate',
    title: 'Gate a pipeline',
    paragraphs: [
      `scripts/ci_gate.py reads a CSV of company numbers, screens each against linkmap.rl, read-only, with the memo's OFAC, UK and EU statements, and exits ${ciGate.blockedExit} when one is blocked or listed (${ciGate.clearExit} when all are clear). examples/ci-gate.yml runs it in GitHub Actions on every change to a counterparty list, so the pull request fails (results/ci_gate_example.txt).`,
    ],
  },
];
